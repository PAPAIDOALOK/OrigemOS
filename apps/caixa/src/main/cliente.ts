// Rotas do cliente (QR do balcão e das mesas): /api/cliente/*. O cliente do Wi-Fi é anônimo: estas rotas nunca usam as
// sessões, os aparelhos nem as rotas da equipe, e nunca devolvem custo, estoque em número, pessoas nem outras comandas.
// Nada aqui loga corpo nem cabeçalho.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { balcaoAberto, FUSO_DA_LOJA, type Contexto } from '@origem/core';
import {
  cardapioPublico, comandoJaExecutado, listarMesas, mesaDoToken, minhaLojaDaLoja, MSG_BALCAO_FECHADO, MSG_CAIXA_FECHADO, receberPedidoCliente,
  sessaoAberta, statusPedidoCliente, type AlvoPedidoCliente, type ItemPedidoCliente, type PedidoCliente, type SqlDriver,
} from '@origem/db';
import { MSG_BLOQUEADO, MSG_RESTAURANDO } from '../shared/api';
import { ErroAcesso } from './acesso';

export const LIMITE_CORPO_CLIENTE = 32 * 1024;
export const MSG_QR_INVALIDO_MESA = 'Este QR não vale mais. Chame o garçom';
export const MSG_QR_DESLIGADO = 'Pedidos pelo QR estão desligados';
export const MSG_MUITOS_PEDIDOS = 'Muitos pedidos agora. Tente de novo em instantes';
const MSG_NAO_ENCONTRADO = 'Não encontrado';
const MSG_PEDIDO_INVALIDO = 'Confira o pedido e tente de novo';
const JANELA_MS = 60_000;

/** Conta quantas vezes uma chave apareceu no último minuto; passou do máximo, 429. */
function criarContador(max: number, agora: () => number): (chave: string) => void {
  const marcas = new Map<string, number[]>();
  return (chave) => {
    const t = agora();
    if (marcas.size > 2000) for (const [k, v] of marcas) if (v.every((x) => t - x >= JANELA_MS)) marcas.delete(k);
    const recentes = (marcas.get(chave) ?? []).filter((x) => t - x < JANELA_MS);
    if (recentes.length >= max) {
      marcas.set(chave, recentes);
      throw new ErroAcesso(429, MSG_MUITOS_PEDIDOS);
    }
    recentes.push(t);
    marcas.set(chave, recentes);
  };
}

export interface OpcoesCliente {
  db: SqlDriver;
  lojaId: string;
  agora: () => number;
  /** reinstalação puxando dados da nuvem: nenhuma rota do cliente responde (503), nada é gravado */
  restaurando?: () => boolean;
  /** a licença deixa vender? Bloqueada, o pedido do QR é recusado (422); padrão: sempre */
  podeVender?: () => boolean;
  lerCorpo: (req: IncomingMessage, limite: number) => Promise<unknown>;
  /** pedido gravado: o caixa avisa os celulares, a janela e a impressão da cozinha */
  aoPedido: (comandaId: string, mesa: number | null) => void;
}

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const listaDeTextos = (x: unknown): x is string[] => Array.isArray(x) && x.every((t) => typeof t === 'string');
const escolhasValidas = (x: unknown): boolean => ehObjeto(x) && Object.values(x).every(listaDeTextos);

/** Copia só os campos conhecidos do corpo (nada de preço, nem campo a mais passa); formato torto vira 400. */
function pedidoDoCorpo(corpo: unknown): PedidoCliente {
  if (!ehObjeto(corpo) || typeof corpo['pedidoId'] !== 'string' || !Array.isArray(corpo['itens'])
    || typeof corpo['totalVistoCentavos'] !== 'number') throw new ErroAcesso(400, MSG_PEDIDO_INVALIDO);
  const itens = corpo['itens'].map((i: unknown): ItemPedidoCliente => {
    if (!ehObjeto(i) || typeof i['produtoId'] !== 'string' || typeof i['quantidade'] !== 'number') throw new ErroAcesso(400, MSG_PEDIDO_INVALIDO);
    const { escolhas, escolhasCombo, sabores, removidos, observacao, precoVistoCentavos } = i;
    if ((escolhas !== undefined && !escolhasValidas(escolhas)) || (sabores !== undefined && !listaDeTextos(sabores))
      || (removidos !== undefined && !listaDeTextos(removidos)) || (observacao !== undefined && typeof observacao !== 'string')
      || (precoVistoCentavos !== undefined && typeof precoVistoCentavos !== 'number')
      || (escolhasCombo !== undefined && escolhasCombo !== null && !(Array.isArray(escolhasCombo)
        && escolhasCombo.every((e) => ehObjeto(e) && typeof e['produtoId'] === 'string' && escolhasValidas(e['escolhas']))))) {
      throw new ErroAcesso(400, MSG_PEDIDO_INVALIDO);
    }
    return {
      produtoId: i['produtoId'], quantidade: i['quantidade'],
      ...(observacao !== undefined ? { observacao: observacao as string } : {}),
      ...(escolhas !== undefined ? { escolhas: escolhas as ItemPedidoCliente['escolhas'] } : {}),
      ...(escolhasCombo !== undefined ? { escolhasCombo: escolhasCombo as ItemPedidoCliente['escolhasCombo'] } : {}),
      ...(sabores !== undefined ? { sabores: sabores as string[] } : {}),
      ...(removidos !== undefined ? { removidos: removidos as string[] } : {}),
      ...(precoVistoCentavos !== undefined ? { precoVistoCentavos: precoVistoCentavos as number } : {}),
    };
  });
  const nome = corpo['nome'];
  const telefone = corpo['telefone'];
  if ((nome !== undefined && typeof nome !== 'string') || (telefone !== undefined && typeof telefone !== 'string')) {
    throw new ErroAcesso(400, MSG_PEDIDO_INVALIDO);
  }
  return {
    pedidoId: corpo['pedidoId'], itens, totalVistoCentavos: corpo['totalVistoCentavos'],
    ...(nome !== undefined ? { nome } : {}), ...(telefone !== undefined ? { telefone: telefone.trim().slice(0, 20) } : {}),
  };
}

/** Devolve o tratador de `/api/cliente/*`. */
export function criarRotasCliente(o: OpcoesCliente): (req: IncomingMessage, metodo: string, caminho: string) => Promise<unknown> {
  const { db, lojaId } = o;
  const leituras = criarContador(60, o.agora);
  const pedidosPorIp = criarContador(5, o.agora);
  const pedidosTotal = criarContador(120, o.agora);
  const ctxDe = (aparelho: string): Contexto => ({ lojaId, aparelho, agora: new Date(o.agora()).toISOString(), novoId: () => randomUUID() });

  /** O alvo do QR: sem `m` é o balcão; com `m`, a mesa do token (token que não vale: 403). */
  function alvoDoQr(req: IncomingMessage, ip: string): { alvo: AlvoPedidoCliente; numero: number | null } {
    const m = new URL(req.url ?? '/', 'http://loja').searchParams.get('m');
    if (m === null || m === '') return { alvo: { tipo: 'balcao' }, numero: null };
    const mesaId = mesaDoToken(db, lojaId, m, ctxDe(`cardapio:${ip}`));
    const mesa = mesaId ? listarMesas(db, lojaId).find((x) => x.id === mesaId && x.ativo) : undefined;
    if (!mesaId || !mesa) throw new ErroAcesso(403, MSG_QR_INVALIDO_MESA);
    return { alvo: { tipo: 'mesa', mesaId }, numero: mesa.numero };
  }

  return async (req, metodo, caminho) => {
    // antes de tudo: nem pedido, nem leitura com `?m=` (que pode gravar o token de uma mesa nova)
    if (o.restaurando?.()) throw new ErroAcesso(503, MSG_RESTAURANDO);
    const ip = req.socket.remoteAddress ?? '?';
    const status = /^\/api\/cliente\/pedido\/([^/]+)$/.exec(caminho);

    if (metodo === 'GET' && caminho === '/api/cliente/cardapio') {
      leituras(ip);
      const { alvo, numero } = alvoDoQr(req, ip);
      const cfg = minhaLojaDaLoja(db, lojaId);
      const agoraIso = new Date(o.agora()).toISOString();
      const caixaAberto = sessaoAberta(db, lojaId) !== null;
      let aberto: boolean;
      let textoStatus: string;
      if (alvo.tipo === 'balcao') {
        const h = balcaoAberto(cfg.balcao.horario, agoraIso, FUSO_DA_LOJA);
        aberto = h.aberto && caixaAberto;
        textoStatus = !h.aberto ? MSG_BALCAO_FECHADO : caixaAberto ? h.texto : MSG_CAIXA_FECHADO;
      } else {
        aberto = caixaAberto;
        textoStatus = caixaAberto ? `Mesa ${numero} · aberta` : MSG_CAIXA_FECHADO;
      }
      return {
        loja: { nome: 'Origem' },
        alvo: alvo.tipo === 'balcao' ? { tipo: 'balcao' } : { tipo: 'mesa', numero },
        aberto, textoStatus,
        aceitaPedidos: alvo.tipo === 'balcao' ? cfg.balcao.aceitarPedidos : cfg.mesas.aceitarPedidos,
        cardapio: cardapioPublico(db, lojaId, 'balcao', agoraIso),
      };
    }

    if (metodo === 'POST' && caminho === '/api/cliente/pedido') {
      pedidosPorIp(ip);
      pedidosTotal('total');
      const { alvo, numero } = alvoDoQr(req, ip);
      const cfg = minhaLojaDaLoja(db, lojaId);
      if (!(alvo.tipo === 'balcao' ? cfg.balcao.aceitarPedidos : cfg.mesas.aceitarPedidos)) throw new ErroAcesso(403, MSG_QR_DESLIGADO);
      const pedido = pedidoDoCorpo(await o.lerCorpo(req, LIMITE_CORPO_CLIENTE));
      // licença bloqueada: recusa, a não ser a repetição de um pedido que já entrou antes do bloqueio
      if (o.podeVender && !o.podeVender() && !comandoJaExecutado(db, lojaId, `cliente:${pedido.pedidoId}`)) {
        throw new ErroAcesso(422, MSG_BLOQUEADO);
      }
      // recusa do core (ErroComando) vira 422 com o texto, no tratador do servidor
      const r = receberPedidoCliente(db, alvo, pedido, `cardapio:${ip}`, ctxDe(`cardapio:${ip}`));
      if (!r.jaExecutado) o.aoPedido(r.comandaId, numero);
      return { pedidoId: r.loteId, numero: r.numeroCozinha };
    }

    if (metodo === 'GET' && status) {
      leituras(ip);
      let id: string;
      try { id = decodeURIComponent(status[1]!); } catch { throw new ErroAcesso(404, MSG_NAO_ENCONTRADO); }
      const s = /^[A-Za-z0-9_-]{8,64}$/.test(id) ? statusPedidoCliente(db, lojaId, id) : null;
      if (!s) throw new ErroAcesso(404, 'Pedido não encontrado');
      return s;
    }
    throw new ErroAcesso(404, MSG_NAO_ENCONTRADO);
  };
}
