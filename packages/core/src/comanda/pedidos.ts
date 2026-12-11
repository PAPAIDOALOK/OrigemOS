import type { Produto } from '../tipos';
import type { DadosOnline } from '../lojaOnline/pedidoOnline';
import { ID_CLIENTE_ONLINE, ID_CLIENTE_QR } from './cliente';
import { estadoComanda } from './estado';
import type { EscolhaComponente, Evento, ItemLancado, Mesa } from './tipos';

/**
 * Pedido da cozinha = um lançamento (`itens_lancados`, pelo `loteId`) que ganhou `numeroCozinha` (tinha item da cozinha).
 * O status gravado é o do último `pedido_status` do lote; sem nenhum, `novo`. `cancelado` é derivado (todos os itens da
 * cozinha do lançamento foram cancelados) e nunca é gravado.
 */
export type StatusGravado = 'novo' | 'em_preparo' | 'em_entrega' | 'finalizado';
export type StatusPedido = StatusGravado | 'cancelado';
export type TipoVenda = 'mesa' | 'comanda' | 'balcao' | 'entrega' | 'retirada';

export const STATUS_GRAVAVEIS: readonly StatusGravado[] = ['novo', 'em_preparo', 'em_entrega', 'finalizado'];

/** Os nomes das telas e dos avisos. */
export const NOME_STATUS: Record<StatusPedido, string> = {
  novo: 'Novo', em_preparo: 'Em preparo', em_entrega: 'Em entrega', finalizado: 'Finalizado', cancelado: 'Cancelado',
};

export const MSG_PEDIDO_CANCELADO = 'Este pedido foi cancelado';
export const MSG_PEDIDO_FINALIZADO = 'Este pedido já está finalizado';

/**
 * O número lido de um código (papel da cozinha ou digitado): só dígitos, de qualquer tamanho, zeros à esquerda valem
 * ("000123" e "1234567"). Outro texto → null.
 */
export function numeroDoCodigo(texto: string): number | null {
  const t = texto.trim();
  if (!/^[0-9]{1,15}$/.test(t)) return null;
  return Number(t);
}

/** Cada tipo de venda diz se usa `Em preparo` e `Em entrega`; `Finalizado` é sempre o último. */
export interface FluxoTipo { preparo: boolean; entrega: boolean }
export interface FluxoPedidos { mesa: FluxoTipo; comanda: FluxoTipo; balcao: FluxoTipo; entrega: FluxoTipo; retirada: FluxoTipo }

/** O nome do status na tela de cada tipo: `em_entrega` é "Saiu para entrega" na Entrega e "Pronto: retire na loja" na Retirada. */
export function rotuloDoStatus(tipo: TipoVenda, s: StatusPedido): string {
  if (s === 'em_entrega' && tipo === 'entrega') return 'Saiu para entrega';
  if (s === 'em_entrega' && tipo === 'retirada') return 'Pronto: retire na loja';
  return NOME_STATUS[s];
}

/**
 * Padrão: Mesa, Comanda, Entrega e Retirada passam por Em preparo e Em entrega; Balcão só por Em preparo. Na Retirada o
 * `Em entrega` é o "Pronto: retire na loja".
 */
export const FLUXO_PADRAO: FluxoPedidos = {
  mesa: { preparo: true, entrega: true },
  comanda: { preparo: true, entrega: true },
  balcao: { preparo: true, entrega: false },
  entrega: { preparo: true, entrega: true },
  retirada: { preparo: true, entrega: true },
};

/** Fluxo como veio (do banco ou da nuvem): o que faltar ou não for booleano vale o padrão. */
export function normalizarFluxo(f: unknown): FluxoPedidos {
  const o = typeof f === 'object' && f !== null ? (f as Record<string, unknown>) : {};
  const tipo = (t: TipoVenda): FluxoTipo => {
    const v = typeof o[t] === 'object' && o[t] !== null ? (o[t] as Record<string, unknown>) : {};
    return {
      preparo: typeof v.preparo === 'boolean' ? v.preparo : FLUXO_PADRAO[t].preparo,
      entrega: typeof v.entrega === 'boolean' ? v.entrega : FLUXO_PADRAO[t].entrega,
    };
  };
  return { mesa: tipo('mesa'), comanda: tipo('comanda'), balcao: tipo('balcao'), entrega: tipo('entrega'), retirada: tipo('retirada') };
}

/**
 * Fluxo vindo de uma tela: Mesa, Comanda e Balcão com as duas chaves booleanas, senão erro. Entrega e Retirada podem faltar
 * (telas antigas; `normalizarFluxo` completa), mas, se vierem, também têm de estar certas.
 */
export function fluxoValido(f: unknown): boolean {
  if (typeof f !== 'object' || f === null) return false;
  const certo = (v: unknown): boolean => typeof v === 'object' && v !== null
    && typeof (v as FluxoTipo).preparo === 'boolean' && typeof (v as FluxoTipo).entrega === 'boolean';
  const o = f as Record<string, unknown>;
  return (['mesa', 'comanda', 'balcao'] as const).every((t) => certo(o[t]))
    && (['entrega', 'retirada'] as const).every((t) => o[t] === undefined || certo(o[t]));
}

/** O caminho do tipo: Novo → (Em preparo) → (Em entrega) → Finalizado. */
export function caminhoDoTipo(fluxo: FluxoPedidos, tipo: TipoVenda): StatusGravado[] {
  const f = fluxo[tipo];
  return ['novo', ...(f.preparo ? ['em_preparo' as const] : []), ...(f.entrega ? ['em_entrega' as const] : []), 'finalizado'];
}

const ORDEM: Record<StatusGravado, number> = { novo: 0, em_preparo: 1, em_entrega: 2, finalizado: 3 };

/**
 * O próximo status do caminho do tipo; null no último (finalizado) e no cancelado. Um status que saiu do caminho
 * (a configuração mudou depois) segue para o primeiro do caminho que vem depois dele.
 */
export function proximoStatus(fluxo: FluxoPedidos, tipo: TipoVenda, atual: StatusPedido): StatusGravado | null {
  if (atual === 'cancelado' || atual === 'finalizado') return null;
  return caminhoDoTipo(fluxo, tipo).find((s) => ORDEM[s] > ORDEM[atual]) ?? null;
}

/** Unidades de componente de um combo cujo produto é de categoria da cozinha (na ordem das escolhas). */
export function componentesDaCozinha(
  i: { escolhasCombo?: EscolhaComponente[] | null; retrato?: ItemLancado['retrato'] }, produtos: Map<string, Produto>, cozinha: Set<string>,
): EscolhaComponente[] {
  if (!i.retrato?.combo) return [];
  return (i.escolhasCombo ?? []).filter((e) => cozinha.has(produtos.get(e.produtoId)?.categoria ?? ''));
}

/** O produto fixo da taxa de entrega da loja online: nunca vai para a cozinha, qualquer que seja a categoria dele. */
export const ID_PRODUTO_TAXA_ENTREGA = 'taxa-entrega';

/** O item vai para a cozinha: o produto é de categoria da cozinha ou é um combo com algum componente dela. */
export function vaiParaCozinha(
  i: { produtoId: string; escolhasCombo?: EscolhaComponente[] | null; retrato?: ItemLancado['retrato'] },
  produtos: Map<string, Produto>, cozinha: Set<string>,
): boolean {
  if (i.produtoId === ID_PRODUTO_TAXA_ENTREGA) return false;
  return cozinha.has(produtos.get(i.produtoId)?.categoria ?? '') || componentesDaCozinha(i, produtos, cozinha).length > 0;
}

/** Um pedido da cozinha derivado dos eventos (sem os textos de exibição dos itens). */
export interface PedidoDerivado {
  numero: number; loteId: string; comandaId: string; tipo: TipoVenda;
  /** "Mesa 4", "C: 24 Walter", "Cartão 12" ou "Balcão" */
  label: string;
  criadoEm: string;
  /** feito pelo cliente no celular (QR): o quadro mostra a etiqueta `QR` */
  qr?: 'balcao' | 'mesa';
  /** feito pelo cliente na loja online (Entrega ou Retirada): o quadro mostra a etiqueta `Online` */
  online?: true;
  /** só os itens da cozinha do lançamento, como foram lançados */
  itens: ItemLancado[];
  status: StatusPedido;
  /** quando entrou no status atual (o lançamento, o último pedido_status ou o último cancelamento) */
  statusEm: string;
}

/** Pedido online → `entrega` ou `retirada`; mesa → `mesa`; balcão → `balcao`; aberta por cartão ou por nome → `comanda`. */
export function tipoDeVenda(c: { mesaId: string | null; balcao: boolean; online?: Pick<DadosOnline, 'tipo'> }): TipoVenda {
  if (c.online) return c.online.tipo;
  if (c.mesaId !== null) return 'mesa';
  return c.balcao ? 'balcao' : 'comanda';
}

function labelDe(c: { mesaId: string | null; balcao: boolean; cartao: number | null; nome: string | null; numeroNome: number | null; qr?: 'balcao' | 'mesa'; online?: Pick<DadosOnline, 'tipo'> }, mesas: Mesa[]): string {
  if (c.online) return `${c.online.tipo === 'entrega' ? 'Entrega' : 'Retirada'} · ${c.nome ?? 'Cliente'}`;
  if (c.mesaId !== null) {
    const m = mesas.find((x) => x.id === c.mesaId);
    return m ? `Mesa ${m.numero}` : 'Mesa';
  }
  if (c.balcao) return c.qr === 'balcao' && c.nome ? `Balcão · ${c.nome}` : 'Balcão';
  if (c.nome) return c.numeroNome !== null ? `C: ${c.numeroNome} ${c.nome}` : c.nome;
  if (c.cartao !== null) return `Cartão ${c.cartao}`;
  return 'Comanda';
}

/**
 * Os pedidos da cozinha das comandas cujos eventos vieram (em ordem de gravação; os de cada comanda, como
 * `eventosDaComanda`). Só o lançamento com `numeroCozinha` e `itensPedido` é pedido (eventos antigos nunca), e o pedido
 * são só os itens de `itensPedido`, gravados na hora do lançamento: mudar as categorias da cozinha depois não muda nada.
 * Itens transferidos continuam no pedido de origem.
 */
export function derivarPedidos(eventos: Evento[], mesas: Mesa[] = []): PedidoDerivado[] {
  const porComanda = new Map<string, Evento[]>();
  for (const e of eventos) {
    if (e.comandaId === null) continue;
    const lista = porComanda.get(e.comandaId) ?? [];
    lista.push(e);
    porComanda.set(e.comandaId, lista);
  }
  const pedidos: PedidoDerivado[] = [];
  for (const [comandaId, evs] of porComanda) {
    if (!evs.some((e) => e.tipo === 'comanda_aberta')) continue;
    const lotes = evs.filter((e): e is Extract<Evento, { tipo: 'itens_lancados' }> =>
      e.tipo === 'itens_lancados' && e.comandaId === comandaId && typeof e.numeroCozinha === 'number' && Array.isArray(e.itensPedido));
    if (lotes.length === 0) continue;
    const estado = estadoComanda(evs);
    // quando cada item foi cancelado (item_cancelado, ou a comanda inteira)
    const canceladoEm = new Map<string, string>();
    for (const e of evs) {
      if (e.comandaId !== comandaId) continue;
      if (e.tipo === 'item_cancelado') canceladoEm.set(e.itemId, e.criadoEm);
      if (e.tipo === 'comanda_cancelada') {
        for (const i of estado.itens) if (!canceladoEm.has(i.id)) canceladoEm.set(i.id, e.criadoEm);
      }
    }
    const tipo = tipoDeVenda(estado);
    const label = labelDe(estado, mesas);
    for (const l of lotes) {
      const ids = new Set(l.itensPedido);
      const itens = l.itens.filter((i) => ids.has(i.id));
      const ultimo = [...evs].reverse().find((e): e is Extract<Evento, { tipo: 'pedido_status' }> =>
        e.tipo === 'pedido_status' && e.comandaId === comandaId && e.loteId === l.loteId);
      // cancelado: cada item do pedido está na comanda e cancelado (o que foi todo transferido continua valendo)
      const cancelados = itens.map((i) => {
        const atual = estado.itens.find((x) => x.id === i.id);
        return atual?.cancelado ? canceladoEm.get(i.id) ?? l.criadoEm : null;
      });
      const cancelado = itens.length > 0 && cancelados.every((c) => c !== null);
      pedidos.push({
        numero: l.numeroCozinha!, loteId: l.loteId, comandaId, tipo, label, criadoEm: l.criadoEm, ...(l.pessoaId === ID_CLIENTE_ONLINE ? { online: true as const } : {}), ...(l.pessoaId === ID_CLIENTE_QR ? { qr: estado.qr ?? (estado.mesaId !== null ? 'mesa' as const : 'balcao' as const) } : {}), itens: structuredClone(itens),
        status: cancelado ? 'cancelado' : ultimo?.status ?? 'novo',
        statusEm: cancelado ? cancelados.reduce<string>((m, c) => (c! > m ? c! : m), l.criadoEm) : ultimo?.criadoEm ?? l.criadoEm,
      });
    }
  }
  return pedidos.sort((a, b) => a.numero - b.numero);
}
