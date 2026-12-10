// A conversa do celular com as rotas /api/cliente/* do caixa. `m` é o token do QR da mesa (sem ele, é o balcão):
// vem da própria página e é repassado sem mexer.
import type { CardapioPublico } from '@origem/core';
import type { TemaPublico } from '@origem/ui';

export type Alvo = { tipo: 'balcao' } | { tipo: 'mesa'; numero: number };

export interface RespostaCardapio {
  loja: { nome: string };
  alvo: Alvo;
  aberto: boolean;
  textoStatus: string;
  aceitaPedidos: boolean;
  cardapio: CardapioPublico;
}

export interface ItemEnviado {
  produtoId: string; quantidade: number; observacao?: string; precoVistoCentavos: number;
  escolhas?: Record<string, string[]>;
  escolhasCombo?: { produtoId: string; escolhas: Record<string, string[]> }[] | null;
  sabores?: string[]; removidos?: string[];
}
export interface PedidoEnviado {
  pedidoId: string; itens: ItemEnviado[]; totalVistoCentavos: number; nome?: string; telefone?: string;
}

export type StatusPedido = 'recebido' | 'em_preparo' | 'pronto' | 'retirado' | 'cancelado';

export type Buscar = (url: string, init?: RequestInit) => Promise<Response>;

/** Recusa do caixa (ou da rede): `mensagem` já é o texto para mostrar. */
export class ErroApi extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

const MSG_SEM_REDE = 'Sem conexão com a loja. Confira o Wi-Fi e tente de novo';

function comToken(caminho: string, m: string | null): string {
  return m ? `${caminho}?m=${encodeURIComponent(m)}` : caminho;
}

async function chamar<T>(buscar: Buscar, url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await buscar(url, init); } catch { throw new ErroApi(0, MSG_SEM_REDE); }
  let corpo: unknown = null;
  try { corpo = await r.json(); } catch { /* sem corpo */ }
  if (!r.ok) {
    const erro = corpo !== null && typeof corpo === 'object' && 'erro' in corpo ? (corpo as { erro: unknown }).erro : null;
    throw new ErroApi(r.status, typeof erro === 'string' && erro !== '' ? erro : MSG_SEM_REDE);
  }
  return corpo as T;
}

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
/** só aceita o que tem o formato de `TemaPublico` (um servidor antigo ou outra resposta vira `null`) */
export function temaValido(t: unknown): t is TemaPublico {
  return ehObjeto(t) && ehObjeto(t['variaveis']) && ehObjeto(t['variaveis']['claro']) && ehObjeto(t['variaveis']['escuro'])
    && ehObjeto(t['logos']) && ehObjeto(t['logoMenu']);
}

/** o tema da loja (público); `null` se o caixa não responde: fica o estilo.css, sem erro na tela */
export async function buscarTema(buscar: Buscar): Promise<TemaPublico | null> {
  try {
    const r = await buscar('/api/tema', { cache: 'no-store' });
    if (!r.ok) return null;
    const t: unknown = await r.json();
    return temaValido(t) ? t : null;
  } catch {
    return null;
  }
}

export function criarApi(buscar: Buscar, m: string | null) {
  return {
    tema: () => buscarTema(buscar),
    cardapio: () => chamar<RespostaCardapio>(buscar, comToken('/api/cliente/cardapio', m)),
    enviar: (p: PedidoEnviado) => chamar<{ pedidoId: string; numero: number | null }>(buscar, comToken('/api/cliente/pedido', m), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p),
    }),
    status: (id: string) => chamar<{ numero: number | null; status: StatusPedido }>(buscar, `/api/cliente/pedido/${encodeURIComponent(id)}`),
  };
}
export type Api = ReturnType<typeof criarApi>;
