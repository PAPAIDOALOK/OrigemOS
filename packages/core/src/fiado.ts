import type { Devedor, Evento } from './comanda/tipos';

export interface SaldoFiado { lancadoCentavos: number; recebidoCentavos: number; devidoCentavos: number }
export interface CompraAPrazo { comandaId: string; em: string; valorCentavos: number; quitadoCentavos: number }

const mesmoDevedor = (a: Devedor | undefined, b: Devedor): boolean => !!a && a.tipo === b.tipo && a.id === b.id;

type PagamentoFiado = Extract<Evento, { tipo: 'pagamento' }>;
type Recebimento = Extract<Evento, { tipo: 'fiado_recebido' }>;

/**
 * O que vale do fiado de um devedor: pagamentos em fiado não estornados e recebimentos não estornados.
 * A loja (consumo da casa) nunca deve nada; fiado antigo sem devedor não conta para ninguém.
 */
function fiadoDe(eventos: Evento[], devedor: Devedor): { compras: PagamentoFiado[]; recebimentos: Recebimento[] } {
  if (devedor.tipo === 'loja') return { compras: [], recebimentos: [] };
  const pagamentosEstornados = new Set<string>();
  const recebimentosEstornados = new Set<string>();
  for (const e of eventos) {
    if (e.tipo === 'pagamento_estornado') pagamentosEstornados.add(e.pagamentoId);
    else if (e.tipo === 'fiado_recebimento_estornado') recebimentosEstornados.add(e.recebimentoId);
  }
  const compras: PagamentoFiado[] = [];
  const recebimentos: Recebimento[] = [];
  for (const e of eventos) {
    if (e.tipo === 'pagamento' && e.forma === 'fiado' && mesmoDevedor(e.devedor, devedor)
        && !pagamentosEstornados.has(e.pagamentoId)) compras.push(e);
    else if (e.tipo === 'fiado_recebido' && mesmoDevedor(e.devedor, devedor)
        && !recebimentosEstornados.has(e.recebimentoId)) recebimentos.push(e);
  }
  return { compras, recebimentos };
}

const soma = (xs: { valorCentavos: number }[]): number => xs.reduce((t, x) => t + x.valorCentavos, 0);

/** Quanto o devedor pendurou, quanto já pagou e quanto ainda deve (eventos de qualquer sessão). */
export function saldoFiado(eventos: Evento[], devedor: Devedor): SaldoFiado {
  const { compras, recebimentos } = fiadoDe(eventos, devedor);
  const lancadoCentavos = soma(compras);
  const recebidoCentavos = soma(recebimentos);
  return { lancadoCentavos, recebidoCentavos, devidoCentavos: lancadoCentavos - recebidoCentavos };
}

/** Compras a prazo do devedor, da mais antiga para a mais nova; o total recebido quita as mais antigas primeiro. */
export function comprasAPrazo(eventos: Evento[], devedor: Devedor): CompraAPrazo[] {
  const { compras, recebimentos } = fiadoDe(eventos, devedor);
  let saldo = soma(recebimentos);
  return [...compras]
    .sort((a, b) => (a.criadoEm < b.criadoEm ? -1 : a.criadoEm > b.criadoEm ? 1 : 0))
    .map((c) => {
      const quitadoCentavos = Math.max(0, Math.min(c.valorCentavos, saldo));
      saldo -= quitadoCentavos;
      return { comandaId: c.comandaId ?? '', em: c.criadoEm, valorCentavos: c.valorCentavos, quitadoCentavos };
    });
}
