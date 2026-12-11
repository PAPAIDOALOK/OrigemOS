import type { SqlDriver } from '@origem/db';
import type { Largura } from './escpos';
import {
  montarCancelamento, montarComprovanteAReceber, montarComprovanteFiado, montarConferencia, montarPedidoCozinha, montarViaEntrega,
  type ComprovanteAReceber, type Conferencia, type ViaEntrega,
} from './layouts';
import { logoNoPapel, type Imagem1Bit } from './imagem';
import type { Transporte } from './transporte';

/** Opções da fila. `logoCupom`: o logo do cupom e a % da largura do papel; null ou erro: imprime sem logo. */
export interface OpcoesFila {
  logoCupom?: () => { imagem: Imagem1Bit; porcento: number } | null;
}

interface LinhaFila {
  id: string;
  loja_id: string;
  papel: 'cozinha' | 'caixa';
  conteudo: Uint8Array;
  impressora_id: string | null;
  estado: 'pendente' | 'erro';
  tentativas: number;
  tentado_em: string | null;
}

/** Espera de uma linha com erro antes da próxima tentativa: 2^tentativas x 3 s, no máximo 60 s. */
export function esperaAposErroMs(tentativas: number): number {
  return Math.min(2 ** tentativas * 3000, 60_000);
}

const aguardando = (l: LinhaFila, agora: number): boolean =>
  l.estado === 'erro' && l.tentado_em !== null && agora < Date.parse(l.tentado_em) + esperaAposErroMs(l.tentativas);

/**
 * `removidos`: nomes do que o cliente tirou; ausente nos pedidos antigos e quando não tirou nada. `sabores`: só
 * combinação, um texto por unidade ("½ Batata + ½ Calabresa"); ausente nos outros itens e nos pedidos antigos. `peso`:
 * só item por quilo ("0,679 kg × R$ 59,90/kg"); ausente nos outros
 */
interface ItemPayload {
  produto: string; quantidade: number; escolhas: string[]; removidos?: string[]; sabores?: string[]; peso?: string; observacao: string;
}
type Payload =
  /** `numeroCozinha`: o número do pedido da cozinha (código de barras); ausente nos pedidos antigos */
  | { tipo: 'pedido'; comanda: string; garcom: string; hora: string; numeroCozinha?: number; itens: ItemPayload[] }
  | { tipo: 'cancelamento'; comanda: string; garcom: string; hora: string; itens: ItemPayload[]; motivo: string }
  | ({ tipo: 'conferencia' } & Conferencia)
  | ({ tipo: 'via_entrega' } & Omit<ViaEntrega, 'logo'>)
  | {
      tipo: 'comprovante_fiado'; cliente: string; devidoCentavos: number;
      compras: { comandaId: string; em: string; valorCentavos: number; quitadoCentavos: number }[];
      recebimentos: { em: string; valorCentavos: number; forma: string }[];
    }
  | ({ tipo: 'comprovante_a_receber' } & ComprovanteAReceber);

/** "20:15" a partir do instante ISO guardado na fila, no fuso do aparelho. */
function horaLocal(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** "29/11/26" (dd/mm/aa) a partir do instante ISO, no fuso do aparelho: o comprovante pode cobrir mais de um ano. */
function dataLocal(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** O banco guarda o pedido como JSON; os bytes ESC/POS são montados só na hora de imprimir, na largura da impressora. */
function renderizar(conteudo: Uint8Array, largura: Largura, logoCupom?: OpcoesFila['logoCupom']): Uint8Array {
  const p = JSON.parse(new TextDecoder().decode(conteudo)) as Payload;
  if (p.tipo === 'pedido') {
    return montarPedidoCozinha({
      comanda: p.comanda, garcom: p.garcom, hora: horaLocal(p.hora),
      ...(typeof p.numeroCozinha === 'number' && Number.isInteger(p.numeroCozinha) && p.numeroCozinha >= 0 ? { numeroCozinha: p.numeroCozinha } : {}),
      itens: p.itens.map((i) => ({
        quantidade: i.quantidade, nome: i.produto, escolhas: i.escolhas, removidos: i.removidos ?? [], sabores: i.sabores ?? [],
        ...(i.peso ? { peso: i.peso } : {}), observacao: i.observacao,
      })),
    }, largura);
  }
  if (p.tipo === 'cancelamento') {
    const i = p.itens[0];
    return montarCancelamento({
      comanda: p.comanda, garcom: p.garcom, hora: horaLocal(p.hora),
      item: i ? `${i.quantidade}x ${i.produto}` : '', ...(i?.sabores ? { sabores: i.sabores } : {}),
      ...(i?.peso ? { peso: i.peso } : {}), motivo: p.motivo,
    }, largura);
  }
  // o logo só sai nos comprovantes do caixa, nunca na cozinha nem no cancelamento; se falhar, imprime sem ele
  const logo = (): { logo: Imagem1Bit } | Record<string, never> => {
    try {
      const l = logoCupom?.();
      return l ? { logo: logoNoPapel(l.imagem, largura, l.porcento) } : {};
    } catch (e) {
      console.warn('Logo do cupom não saiu; imprimindo sem ele:', e);
      return {};
    }
  };
  if (p.tipo === 'conferencia') return montarConferencia({ ...p, ...logo() }, largura);
  if (p.tipo === 'via_entrega') return montarViaEntrega({ ...p, ...logo() }, largura);
  if (p.tipo === 'comprovante_fiado') {
    return montarComprovanteFiado({
      cliente: p.cliente, devidoCentavos: p.devidoCentavos,
      compras: p.compras.map((c) => ({ data: dataLocal(c.em), valorCentavos: c.valorCentavos, quitadoCentavos: c.quitadoCentavos })),
      recebimentos: p.recebimentos.map((r) => ({ data: dataLocal(r.em), valorCentavos: r.valorCentavos, forma: r.forma })),
      ...logo(),
    }, largura);
  }
  if (p.tipo === 'comprovante_a_receber') return montarComprovanteAReceber({ ...p, ...logo() }, largura);
  throw new Error('Conteúdo de impressão desconhecido');
}

/**
 * Imprime o que está pendente ou com erro. Linha sem impressora ativa do papel (ou sem transporte para ela) continua
 * pendente, sem tentativa gasta: aparece na lista do caixa. Linha marcada como vista não imprime. Linha com erro
 * espera `esperaAposErroMs` desde a última tentativa (`agora`, em ms); reimprimir a volta a pendente, sem espera.
 */
export function processarFila(
  db: SqlDriver, transportes: (impressoraId: string) => Transporte | null, agora: number = Date.now(),
  opcoes: OpcoesFila = {},
): Promise<{ impressos: number; erros: number }> {
  // chamadas sobrepostas (timer + botão) dividem a mesma rodada: senão a mesma linha sairia duas vezes
  const rodando = emAndamento.get(db);
  if (rodando) return rodando;
  const rodada = processar(db, transportes, agora, opcoes).finally(() => emAndamento.delete(db));
  emAndamento.set(db, rodada);
  return rodada;
}

const emAndamento = new WeakMap<SqlDriver, Promise<{ impressos: number; erros: number }>>();

async function processar(
  db: SqlDriver, transportes: (impressoraId: string) => Transporte | null, agora: number, opcoes: OpcoesFila,
): Promise<{ impressos: number; erros: number }> {
  const linhas = db.all<LinhaFila>(
    `SELECT id, loja_id, papel, conteudo, impressora_id, estado, tentativas, tentado_em FROM fila_impressao
     WHERE estado IN ('pendente', 'erro') AND visto = 0 ORDER BY criado_em, rowid`,
  );
  const tentadoEm = new Date(agora).toISOString();
  let impressos = 0;
  let erros = 0;
  for (const l of linhas) {
    if (aguardando(l, agora)) continue;
    // linha com impressora definida (página de teste, ou a da última tentativa) usa essa, se ainda ativa;
    // as demais, a primeira ativa do papel
    const definida = l.impressora_id === null ? undefined : db.get<{ id: string; largura: Largura }>(
      'SELECT id, largura FROM impressoras WHERE loja_id = ? AND id = ? AND ativo = 1', [l.loja_id, l.impressora_id],
    );
    const impressora = definida ?? db.get<{ id: string; largura: Largura }>(
      'SELECT id, largura FROM impressoras WHERE loja_id = ? AND papel = ? AND ativo = 1 ORDER BY rowid LIMIT 1', [l.loja_id, l.papel],
    );
    const transporte = impressora ? transportes(impressora.id) : null;
    if (!impressora || !transporte) continue;
    // a rodada espera cada envio: a linha pode ter mudado nesse meio-tempo (item cancelado, visto no caixa)
    const atual = db.get<{ conteudo: Uint8Array }>(
      "SELECT conteudo FROM fila_impressao WHERE id = ? AND visto = 0 AND estado IN ('pendente', 'erro')", [l.id],
    );
    if (!atual) continue;
    try {
      await transporte.enviar(renderizar(atual.conteudo, impressora.largura, opcoes.logoCupom));
      db.run(
        `UPDATE fila_impressao SET estado = 'impresso', ja_impresso = 1, erro = NULL, impressora_id = ?, tentativas = tentativas + 1,
           tentado_em = ? WHERE id = ?`,
        [impressora.id, tentadoEm, l.id],
      );
      impressos++;
    } catch (e) {
      db.run(
        `UPDATE fila_impressao SET estado = 'erro', erro = ?, impressora_id = ?, tentativas = tentativas + 1, tentado_em = ? WHERE id = ?`,
        [e instanceof Error ? e.message : String(e), impressora.id, tentadoEm, l.id],
      );
      erros++;
    }
  }
  return { impressos, erros };
}

/** O caixa viu o pedido na lista e deu por entregue sem imprimir: o item conta como impresso, a linha não imprime. */
export function marcarVisto(db: SqlDriver, id: string): void {
  db.run('UPDATE fila_impressao SET visto = 1, ja_impresso = 1 WHERE id = ?', [id]);
}

/** Manda de novo para a fila (as tentativas ficam). Também desfaz o "visto"; `ja_impresso` fica, então o item segue contando como impresso. */
export function reimprimir(db: SqlDriver, id: string): void {
  db.run(`UPDATE fila_impressao SET estado = 'pendente', visto = 0, erro = NULL WHERE id = ?`, [id]);
}
