import { ErroComando } from '../comanda/comandos';
import type { ItemLancadoEntrada } from '../comanda/tipos';

export type TipoOnline = 'entrega' | 'retirada';
export type FormaPrevista = 'dinheiro' | 'cartao' | 'pix';

export interface EnderecoOnline {
  cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string;
  lat: number; lng: number;
}

/** O que a comanda aberta por um pedido online guarda (`comanda_aberta.online`). */
export interface DadosOnline {
  tipo: TipoOnline;
  /** o id do pedido na nuvem: evita abrir duas comandas para o mesmo pedido */
  pedidoNuvemId: string;
  numero: number;
  telefone: string;
  endereco: EnderecoOnline | null;
  pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null };
  taxaCentavos: number;
  /** de onde o cliente veio (o link: whatsapp, instagram…) */
  de: string;
}

/** O que o celular do cliente manda: nunca o preço (só o que ele viu, para o caixa conferir). Igual no QR e na loja online. */
export type ItemPedidoCliente = {
  produtoId: string; quantidade: number; observacao?: string;
  /** as escolhas que o `LancarItem` produz, passadas sem mexer ao `lancar` (o core confere cada uma) */
  escolhas?: ItemLancadoEntrada['escolhas']; escolhasCombo?: ItemLancadoEntrada['escolhasCombo'];
  sabores?: ItemLancadoEntrada['sabores']; removidos?: ItemLancadoEntrada['removidos'];
  /** o preço de uma unidade que o celular mostrou (só para dizer qual item mudou de preço) */
  precoVistoCentavos?: number;
};

/** O pedido como a nuvem entrega ao caixa. */
export interface PedidoOnlineNuvem {
  id: string; numero: number; criadoEm: string; tipo: TipoOnline; nome: string; telefone: string;
  endereco: EnderecoOnline | null; pagamento: DadosOnline['pagamento']; taxaCentavos: number; de: string;
  itens: ItemPedidoCliente[]; totalVistoCentavos: number;
}

export const MSG_PEDIDO_ONLINE_INVALIDO = 'Pedido inválido';

export const LIMITES_ONLINE = {
  unidadesPorItem: 30, itens: 40, observacao: 140, nome: 60,
  rua: 80, bairro: 80, cidade: 80, numero: 10, complemento: 60, referencia: 100, de: 60,
} as const;

const invalido = (): never => { throw new ErroComando(MSG_PEDIDO_ONLINE_INVALIDO); };
const objeto = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : invalido());
const texto = (v: unknown, max: number, vazioOk = true): string => {
  if (typeof v !== 'string' || v.length > max || (!vazioOk && v.trim() === '')) return invalido();
  return v;
};
const inteiro = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : invalido();

function validarEndereco(v: unknown): EnderecoOnline {
  const e = objeto(v);
  const coord = (x: unknown, lim: number): number => (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= lim ? x : invalido());
  const cep = texto(e.cep, 8);
  if (!/^[0-9]{8}$/.test(cep)) invalido();
  return {
    cep, rua: texto(e.rua, LIMITES_ONLINE.rua, false), numero: texto(e.numero, LIMITES_ONLINE.numero, false),
    complemento: texto(e.complemento ?? '', LIMITES_ONLINE.complemento), bairro: texto(e.bairro, LIMITES_ONLINE.bairro, false),
    cidade: texto(e.cidade, LIMITES_ONLINE.cidade, false), referencia: texto(e.referencia ?? '', LIMITES_ONLINE.referencia),
    lat: coord(e.lat, 90), lng: coord(e.lng, 180),
  };
}

function validarItem(v: unknown): ItemPedidoCliente {
  const i = objeto(v);
  const item: ItemPedidoCliente = { produtoId: texto(i.produtoId, 100, false), quantidade: inteiro(i.quantidade, 1, LIMITES_ONLINE.unidadesPorItem) };
  if (i.observacao !== undefined) item.observacao = texto(i.observacao, LIMITES_ONLINE.observacao);
  if (i.precoVistoCentavos !== undefined) item.precoVistoCentavos = inteiro(i.precoVistoCentavos, 0);
  // as escolhas passam sem mexer: o core as confere ao lançar (aqui só o formato geral)
  for (const k of ['escolhas', 'escolhasCombo', 'sabores', 'removidos'] as const) {
    if (i[k] !== undefined && i[k] !== null) {
      if (typeof i[k] !== 'object') invalido();
      (item as Record<string, unknown>)[k] = i[k];
    }
  }
  return item;
}

/**
 * Confere o formato e os limites de um pedido que veio da nuvem (nada de confiar no que o navegador mandou). Qualquer
 * falha: `ErroComando('Pedido inválido')`. O preço não é conferido aqui (é o `receberPedidoCliente`, com o `precoVisto`).
 */
export function validarPedidoOnline(entrada: unknown): PedidoOnlineNuvem {
  const p = objeto(entrada);
  const tipo = p.tipo === 'entrega' || p.tipo === 'retirada' ? p.tipo : invalido();
  const telefone = texto(p.telefone, 11);
  if (!/^[0-9]{10,11}$/.test(telefone)) invalido();
  if (!Array.isArray(p.itens) || p.itens.length < 1 || p.itens.length > LIMITES_ONLINE.itens) invalido();
  const itens = (p.itens as unknown[]).map(validarItem);
  const endereco = p.endereco === null || p.endereco === undefined ? null : validarEndereco(p.endereco);
  if (tipo === 'entrega' && !endereco) invalido();

  const pg = objeto(p.pagamento);
  const forma = pg.forma === 'dinheiro' || pg.forma === 'cartao' || pg.forma === 'pix' ? pg.forma : invalido();
  const troco = pg.trocoParaCentavos === null || pg.trocoParaCentavos === undefined ? null : inteiro(pg.trocoParaCentavos, 0);
  if (troco !== null && forma !== 'dinheiro') invalido();

  const taxaCentavos = inteiro(p.taxaCentavos, 0);
  const totalVistoCentavos = inteiro(p.totalVistoCentavos, 0);
  if (troco !== null && troco < totalVistoCentavos + taxaCentavos) invalido();
  const criadoEm = texto(p.criadoEm, 40, false);
  if (Number.isNaN(Date.parse(criadoEm))) invalido();

  return {
    id: texto(p.id, 100, false), numero: inteiro(p.numero, 1), criadoEm, tipo, nome: texto(p.nome, LIMITES_ONLINE.nome, false), telefone,
    endereco, pagamento: { forma, trocoParaCentavos: troco }, taxaCentavos, de: texto(p.de ?? '', LIMITES_ONLINE.de), itens, totalVistoCentavos,
  };
}
