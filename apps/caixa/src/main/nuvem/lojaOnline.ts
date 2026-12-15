// Os laços da loja online no main: publica o cardápio, manda o batimento (`aceita_ate`), puxa os pedidos novos, devolve o
// status do quadro e limpa os dados pessoais antigos. Sem internet nada lança para fora: o estado mostra o erro e o
// próximo ciclo tenta de novo.
import { randomUUID } from 'node:crypto';
import {
  aceitaAte, FUSO_DA_LOJA, MSG_PEDIDO_ONLINE_INVALIDO, validarPedidoOnline, type PedidoOnlineNuvem,
} from '@origem/core';
import { configDaMinhaLoja, receberPedidoOnline, sessaoAberta, statusParaNuvem, type SqlDriver } from '@origem/db';
import type { AvisoPedidoOnline, EstadoNuvem, NOMES_API } from '../../shared/api';
import { publicarCardapio, type CacheDeHash } from './publicar';
import { ehErroDeRede, pedidoDaLinha, tipoDoErro, type RemotoLoja } from './remoto';

export const INTERVALOS_LOJA_ONLINE = {
  /** publica de novo mesmo sem mudança (promoções que começam ou acabam, cadastros vindos da nuvem) */
  publicar: 5 * 60_000,
  /** espera depois de uma mudança, para juntar várias numa publicação */
  esperaPublicar: 5_000,
  batimento: 60_000,
  puxar: 10_000,
  limpar: 24 * 3600_000,
} as const;
const DIA = 24 * 3600_000;
/** os dados pessoais saem da nuvem 30 dias depois de o pedido acabar */
const DIAS_DADOS_PESSOAIS = 30;
/** o status de volta olha as comandas online abertas nos últimos 3 dias */
const DIAS_STATUS = 3;
/** fechar o caixa não espera a nuvem mais que isto */
const ESPERA_FECHAR_MS = 15_000;
/** O pedido puxado com a licença bloqueada é recusado com isto. */
export const MSG_LOJA_NAO_ACEITA = 'A loja não pode aceitar pedidos agora';

/** Os métodos da ponte que mudam o que o cardápio online mostra: depois deles, publica (com a espera de 5 s). */
export const METODOS_QUE_MUDAM_O_CARDAPIO: ReadonlySet<(typeof NOMES_API)[number]> = new Set<(typeof NOMES_API)[number]>([
  // cadastro, preço, promoção e Leve N
  'salvarProduto', 'salvarInsumo', 'salvarRegraLeveN',
  // Minha loja: configuração (entrega, pedido mínimo, horário, ligar), visibilidade, fotos e categorias
  'configurarMinhaLoja', 'definirVisibilidade', 'enviarFoto', 'removerFoto', 'organizarCategorias', 'renomearCategoria', 'apagarCategorias',
  // tema e logos
  'salvarTema', 'enviarLogo',
  // estoque (esgotados)
  'registrarEntrada', 'registrarPerda', 'registrarContagem', 'produzir', 'lancarCompra', 'estornarCompra', 'registrarVenda',
]);

export interface LojaOnline {
  /** publica daqui a 5 s (várias chamadas nesse tempo dão uma publicação só) */
  publicarJa(): void;
  /** puxa os pedidos novos e devolve o status agora (espera a rodada que estiver andando) */
  puxarJa(): Promise<void>;
  estado(): EstadoNuvem;
  /** manda o batimento agora (a loja ligou ou desligou, o caixa abriu ou fechou): o site não espera os 60 s */
  batimentoJa(): Promise<void>;
  /**
   * Fechar o caixa: tira a loja do ar primeiro (`aceita_ate = null`, nenhum pedido novo entra), puxa uma vez o que já
   * estava na nuvem e só então roda `fechar`. Sem internet não trava: depois de 15 s fecha assim mesmo.
   */
  fecharCaixa<T>(fechar: () => T): Promise<T>;
  parar(): void;
}

export interface OpcoesLojaOnline {
  db: SqlDriver;
  lojaId: string;
  /** o remoto das credenciais salvas; null = a nuvem não está conectada (os laços esperam) */
  remoto: () => RemotoLoja | null;
  /** o relógio (ms); padrão `Date.now` */
  relogio?: () => number;
  pastaFotos?: string;
  pastaMarca?: string;
  /** o aviso "Pedido online N · Entrega · <bairro>" */
  avisarPedido(p: AvisoPedidoOnline): void;
  /** a via do entregador (só na entrega) */
  imprimirVia(comandaId: string): void;
  /** comanda aberta por um pedido online (o main avisa as telas e roda a fila de impressão da cozinha) */
  aoMudar?(comandaIds: string[]): void;
  /** a licença deixa vender? Bloqueada, o batimento manda null e o pedido puxado é recusado; padrão: sempre */
  podeVender?: () => boolean;
}

/**
 * Uma tarefa que nunca roda duas vezes ao mesmo tempo: `ja()` entra na fila, `tique()` pula se já tem uma andando e
 * `deNovo()` garante mais uma rodada depois da que está andando (que pode ter lido os dados antes da mudança); se já tem
 * uma esperando, ela basta.
 */
function serial(fn: () => Promise<void>): { ja(): Promise<void>; tique(): void; deNovo(): void } {
  let cadeia = Promise.resolve();
  let pendentes = 0;
  const ja = (): Promise<void> => {
    pendentes += 1;
    cadeia = cadeia.then(fn).finally(() => { pendentes -= 1; });
    return cadeia;
  };
  return { ja, tique: () => { if (pendentes === 0) void ja(); }, deNovo: () => { if (pendentes < 2) void ja(); } };
}

export function iniciarLojaOnline(o: OpcoesLojaOnline): LojaOnline {
  const { db, lojaId } = o;
  const agoraMs = o.relogio ?? Date.now;
  const agora = (): string => new Date(agoraMs()).toISOString();
  const ultimoNoBanco = db.get<{ em: string | null }>(
    `SELECT MAX(criado_em) AS em FROM eventos WHERE loja_id = ? AND tipo = 'comanda_aberta' AND json_extract(dados, '$.online') IS NOT NULL`,
    [lojaId],
  )?.em ?? null;
  const estado: EstadoNuvem = { conectado: o.remoto() !== null, publicadoEm: null, ultimoPedidoEm: ultimoNoBanco, erro: null };
  /** o último status mandado de cada pedido (só manda quando muda) */
  const statusEnviado = new Map<string, string>();
  const hashes: CacheDeHash = new Map();
  const enviadas = new Map<string, { hash: string; url: string }>();
  /** fechando o caixa: o batimento manda null até o fechamento acabar */
  let fechando = false;
  /** o remoto da última rodada: outro projeto (conectou de novo) envia as fotos, os status e o cardápio de novo */
  let ultimoRemoto: RemotoLoja | null = null;
  /** a versão do último cardápio gravado neste remoto (igual: não grava de novo) */
  let versaoPublicada: string | null = null;

  /**
   * Roda `fn` com o remoto; sem nuvem não faz nada e nunca lança. Erro da nuvem ou da rede vira o estado da aba; erro
   * local (banco do caixa, arquivo de foto) vai para o log e o estado fica como estava, porque a internet não tem culpa.
   */
  const comRemoto = (fn: (r: RemotoLoja) => Promise<void>) => async (): Promise<void> => {
    const r = o.remoto();
    estado.conectado = r !== null;
    if (!r) { estado.erro = null; return; }
    if (r !== ultimoRemoto) {
      ultimoRemoto = r;
      enviadas.clear();
      statusEnviado.clear();
      versaoPublicada = null;
    }
    try {
      await fn(r);
      estado.erro = null;
    } catch (e) {
      if (ehErroDeRede(e)) estado.erro = tipoDoErro(e);
      else console.error('loja online:', e instanceof Error ? e.message : e);
    }
  };

  const publicar = serial(comRemoto(async (r) => {
    const em = agora();
    versaoPublicada = await publicarCardapio(r, db, lojaId, em, {
      pastaFotos: o.pastaFotos, pastaMarca: o.pastaMarca, hashes, enviadas, ultimaVersao: versaoPublicada,
    });
    // sem mudança o cardápio não sobe de novo, mas continua valendo agora
    estado.publicadoEm = em;
  }));

  const batimento = serial(comRemoto(async (r) => {
    const config = configDaMinhaLoja(db, lojaId);
    const bloqueada = o.podeVender ? !o.podeVender() : false;
    const ate = fechando || bloqueada ? null : aceitaAte({
      ligada: config.lojaOnlineLigada, caixaAberto: sessaoAberta(db, lojaId) !== null, horario: config.balcao.horario,
      agora: agora(), fuso: FUSO_DA_LOJA,
    });
    await r.batimento(lojaId, ate);
  }));

  /** um pedido da nuvem: vira comanda (ou é recusado) e a nuvem fica sabendo */
  async function receber(r: RemotoLoja, linha: unknown): Promise<void> {
    const id = typeof linha === 'object' && linha !== null ? (linha as { id?: unknown }).id : undefined;
    if (typeof id !== 'string') return;
    let p: PedidoOnlineNuvem;
    try {
      p = validarPedidoOnline(pedidoDaLinha(linha));
    } catch {
      await r.marcar(id, 'recusado', MSG_PEDIDO_ONLINE_INVALIDO);
      return;
    }
    // licença bloqueada: recusa, a não ser que o pedido já tenha virado comanda antes (puxado de novo depois de a rede cair)
    if (o.podeVender && !o.podeVender()
      && !db.get('SELECT 1 FROM comandos_executados WHERE loja_id = ? AND id = ?', [lojaId, `online:${p.id}`])) {
      await r.marcar(id, 'recusado', MSG_LOJA_NAO_ACEITA);
      return;
    }
    const em = agora();
    let res: ReturnType<typeof receberPedidoOnline>;
    try {
      res = receberPedidoOnline(db, p, { lojaId, aparelho: 'loja-online', agora: em, novoId: () => randomUUID() });
    } catch (e) {
      // erro do banco do caixa (não do pedido): fica na nuvem como novo e tenta no próximo ciclo
      console.error('pedido online:', e instanceof Error ? e.message : e);
      return;
    }
    if (!res.aceito) {
      await r.marcar(id, 'recusado', res.motivo);
      return;
    }
    // puxado de novo (a rede caiu antes do "recebido"): a comanda já abriu e já avisou
    if (!res.jaExecutado) {
      estado.ultimoPedidoEm = em;
      o.aoMudar?.([res.comandaId]);
      o.avisarPedido({ numero: p.numero, tipo: p.tipo, bairro: p.endereco?.bairro ?? null });
      if (p.tipo === 'entrega') o.imprimirVia(res.comandaId);
    }
    await r.marcar(id, 'recebido');
  }

  const puxar = serial(comRemoto(async (r) => {
    for (const linha of await r.pedidosNovos(lojaId)) await receber(r, linha);
    const desde = new Date(agoraMs() - DIAS_STATUS * DIA).toISOString();
    for (const s of statusParaNuvem(db, lojaId, desde)) {
      if (statusEnviado.get(s.pedidoNuvemId) === s.status) continue;
      await r.marcar(s.pedidoNuvemId, s.status);
      statusEnviado.set(s.pedidoNuvemId, s.status);
    }
  }));

  const limpar = serial(comRemoto(async (r) => {
    await r.limparPessoais(lojaId, new Date(agoraMs() - DIAS_DADOS_PESSOAIS * DIA).toISOString());
  }));

  let espera: ReturnType<typeof setTimeout> | null = null;
  const timers = [
    setInterval(publicar.tique, INTERVALOS_LOJA_ONLINE.publicar),
    setInterval(batimento.tique, INTERVALOS_LOJA_ONLINE.batimento),
    setInterval(puxar.tique, INTERVALOS_LOJA_ONLINE.puxar),
    setInterval(limpar.tique, INTERVALOS_LOJA_ONLINE.limpar),
  ];
  publicar.tique();
  batimento.tique();
  puxar.tique();
  limpar.tique();

  /** espera `p`, mas não mais que `ms` */
  const noMaximo = (p: Promise<void>, ms: number): Promise<void> => new Promise((ok) => {
    const t = setTimeout(ok, ms);
    void p.finally(() => { clearTimeout(t); ok(); });
  });

  return {
    publicarJa() {
      if (espera) return;
      // deNovo: se uma publicação está andando, ela leu o banco antes desta mudança; publica outra vez depois dela
      espera = setTimeout(() => { espera = null; publicar.deNovo(); }, INTERVALOS_LOJA_ONLINE.esperaPublicar);
    },
    puxarJa: () => puxar.ja(),
    batimentoJa: () => batimento.ja(),
    estado: () => ({ ...estado }),
    async fecharCaixa(fechar) {
      fechando = true;
      try {
        // primeiro fecha a porta (null), depois puxa o que entrou antes dela fechar
        await noMaximo((async () => {
          await batimento.ja();
          await puxar.ja();
        })(), ESPERA_FECHAR_MS);
        return fechar();
      } finally {
        fechando = false;
        // o caixa fechou (ou não): o batimento conta de novo pelo estado do caixa
        void batimento.ja();
      }
    },
    parar() {
      for (const t of timers) clearInterval(t);
      if (espera) clearTimeout(espera);
    },
  };
}
