// A conversa do site da loja online com as 4 funções públicas do Supabase (0009): `POST {url}/rest/v1/rpc/<função>`, só
// com a chave anon (pública). Por `fetch`, sem o supabase-js no site. O endereço, a chave e a loja vêm do `config.json`
// que o caixa grava ao lado do index.html ("Preparar o site").
import type { CardapioPublico, EnderecoOnline, EntregaConfig, FormaPrevista, TipoOnline } from '@origem/core';
import type { TemaPublico } from '@origem/ui';
import type { Buscar, ItemEnviado } from '../api';

export interface ConfigOnline { url: string; anon: string; loja: string }

/** O cardápio publicado pelo caixa (`montarPublicacao`), com o `aberto` da nuvem. */
export interface DadosOnline {
  loja: { nome: string; endereco: string };
  cardapio: CardapioPublico;
  precos: Record<string, number>;
  esgotados: string[];
  pedidoMinimoCentavos: number;
  entrega: EntregaConfig;
  retirada: boolean;
  tema: TemaPublico | null;
  horarioTexto: string;
  /** aberto: a hora em que fecha hoje ('HH:MM'); null no dia todo (ou publicado antes de existir) */
  fechaAs?: string | null;
  /** fechado: 'hoje às 18:00', 'amanhã às 18:00', 'seg às 18:00' ou null */
  abreEm?: string | null;
  fotos: Record<string, string>;
  aberto: boolean;
}

/** O que `fazer_pedido` recebe em `p`. O telefone vai só com os dígitos; `totalVistoCentavos` é só dos itens. */
export interface PedidoOnlineEnviado {
  tipo: TipoOnline; nome: string; telefone: string;
  endereco: EnderecoOnline | null;
  pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null };
  itens: ItemEnviado[]; totalVistoCentavos: number; de: string;
  /** a chave desta tentativa de envio (uuid): repetir o envio da mesma sacola devolve o mesmo pedido */
  chave: string;
}

export type StatusNuvem = 'novo' | 'recebido' | 'em_preparo' | 'em_entrega' | 'finalizado' | 'cancelado' | 'recusado';

/** O que `status_pedido` devolve (nunca nome, telefone nem endereço). */
export interface StatusOnline {
  numero: number; status: StatusNuvem; tipo: TipoOnline; motivo: string | null;
  itens: { produtoId: string; nome?: string; quantidade: number; precoVistoCentavos?: number | null }[];
  totalVistoCentavos: number; taxaCentavos: number;
  pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null };
}

/** Recusa do banco (a mensagem do raise, para mostrar) ou falta de rede. */
export class ErroOnline extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

export const MSG_SEM_INTERNET = 'Sem conexão com a internet. Confira e tente de novo';
/** a nuvem respondeu com erro, mas sem a mensagem do banco */
export const MSG_SEM_RESPOSTA = 'Não foi possível falar com a loja';
export const MSG_SEM_CONFIG = 'Não foi possível abrir a loja';

const texto = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** Lê o `config.json` ao lado do index.html. */
export async function lerConfig(buscar: Buscar): Promise<ConfigOnline> {
  let corpo: unknown;
  try {
    const r = await buscar('./config.json', { cache: 'no-store' });
    if (!r.ok) throw new Error();
    corpo = await r.json();
  } catch {
    throw new ErroOnline(0, MSG_SEM_CONFIG);
  }
  const c = (typeof corpo === 'object' && corpo !== null ? corpo : {}) as Record<string, unknown>;
  if (!texto(c['url']) || !texto(c['anon']) || !texto(c['loja'])) throw new ErroOnline(0, MSG_SEM_CONFIG);
  return { url: c['url'].trim().replace(/\/+$/, ''), anon: c['anon'].trim(), loja: c['loja'] };
}

export function criarApiOnline(buscar: Buscar, cfg: ConfigOnline) {
  async function rpc<T>(funcao: string, corpo: Record<string, unknown>): Promise<T> {
    let r: Response;
    try {
      r = await buscar(`${cfg.url}/rest/v1/rpc/${funcao}`, {
        method: 'POST',
        headers: { apikey: cfg.anon, Authorization: `Bearer ${cfg.anon}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });
    } catch {
      throw new ErroOnline(0, MSG_SEM_INTERNET);
    }
    const bruto = await r.text().catch(() => '');
    let dados: unknown = null;
    try { dados = bruto === '' ? null : JSON.parse(bruto); } catch { /* sem corpo */ }
    if (!r.ok) {
      // o PostgREST devolve o raise como { message }
      const msg = typeof dados === 'object' && dados !== null && 'message' in dados ? (dados as { message: unknown }).message : null;
      throw new ErroOnline(r.status, typeof msg === 'string' && msg !== '' ? msg : MSG_SEM_RESPOSTA);
    }
    return dados as T;
  }
  return {
    /** null: a loja ainda não publicou */
    cardapio: () => rpc<DadosOnline | null>('cardapio_online', { p_loja: cfg.loja }),
    fazerPedido: (p: PedidoOnlineEnviado) => rpc<{ numero: number; codigo: string }>('fazer_pedido', { p_loja: cfg.loja, p }),
    /** null: código que não existe */
    status: (codigo: string) => rpc<StatusOnline | null>('status_pedido', { p_codigo: codigo }),
    contarVisita: (visitante: string, de: string) => rpc<null>('contar_visita', { p_loja: cfg.loja, p_visitante: visitante, p_de: de }),
  };
}
export type ApiOnline = ReturnType<typeof criarApiOnline>;
