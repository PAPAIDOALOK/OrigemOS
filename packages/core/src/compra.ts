import type { Evento } from './comanda/tipos';
import { formatarReais } from './dinheiro';

export type FormaPagamentoCompra = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'boleto' | 'cheque' | 'transferencia' | 'dinheiro_caixa';

export interface ItemCompra {
  /** null = Não entra no estoque */
  insumoId: string | null; embalagem: string | null; quantidade: number;
  custoTotalCentavos: number; descricao: string; codigoNota: string | null; ean: string | null;
}

export interface Parcela { numero: number; vencimento: string /* AAAA-MM-DD */; valorCentavos: number }

export interface NotaDaCompra { chave: string; numero: string; serie: string; emitidaEm: string }

export interface NovaCompra {
  compraId: string; fornecedorId: string | null; numeroPedido: string | null; nota: NotaDaCompra | null;
  dataEntrada: string; itens: ItemCompra[];
  pagamento: { tipo: 'pago'; forma: FormaPagamentoCompra; pagoEm: string } | { tipo: 'a_prazo'; parcelas: Parcela[] };
}

export function totalDaCompra(itens: ItemCompra[]): number {
  return itens.reduce((soma, i) => soma + i.custoTotalCentavos, 0);
}

/** Compra paga vira uma parcela única, vencida no dia do pagamento. */
export function parcelasDe(c: NovaCompra): Parcela[] {
  if (c.pagamento.tipo === 'pago') {
    return [{ numero: 1, vencimento: c.pagamento.pagoEm, valorCentavos: totalDaCompra(c.itens) }];
  }
  return c.pagamento.parcelas;
}

/** Data AAAA-MM-DD que existe no calendário. */
export function dataValida(d: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return false;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(ano, mes - 1, dia));
  return t.getUTCFullYear() === ano && t.getUTCMonth() === mes - 1 && t.getUTCDate() === dia;
}

const reais = (c: number) => formatarReais(c).replace(/ /g, ' ');

export function validarCompra(c: NovaCompra): void {
  if (c.itens.length === 0) throw new Error('Bipe ou pesquise os produtos da compra.');
  for (const i of c.itens) {
    if (!(i.quantidade > 0) || !Number.isFinite(i.quantidade)) throw new Error('Quantidade inválida');
    if (!Number.isInteger(i.custoTotalCentavos) || i.custoTotalCentavos < 0) throw new Error('Custo inválido');
  }
  if (!dataValida(c.dataEntrada)) throw new Error('Data inválida');
  if (c.pagamento.tipo === 'pago') {
    if (!dataValida(c.pagamento.pagoEm)) throw new Error('Data inválida');
    return;
  }
  const parcelas = c.pagamento.parcelas;
  const numeros = new Set(parcelas.map((p) => p.numero));
  if (parcelas.length === 0 || numeros.size !== parcelas.length
    || parcelas.some((p) => !Number.isInteger(p.numero) || p.numero < 1 || p.numero > parcelas.length
      || !Number.isInteger(p.valorCentavos) || p.valorCentavos <= 0)) {
    throw new Error('Parcelas inválidas');
  }
  for (const p of parcelas) {
    if (!dataValida(p.vencimento)) throw new Error('Vencimento inválido');
  }
  const total = totalDaCompra(c.itens);
  const soma = parcelas.reduce((s, p) => s + p.valorCentavos, 0);
  if (soma !== total) throw new Error(`As parcelas somam ${reais(soma)}; a compra é ${reais(total)}.`);
}

export interface PagamentoConta {
  pagamentoId: string; valorCentavos: number; forma: FormaPagamentoCompra; pagoEm: string; estornado: boolean; criadoEm: string;
}

export interface ContaAPagar {
  compraId: string; fornecedorId: string | null; parcela: number; vencimento: string; valorCentavos: number;
  pagoCentavos: number; saldoCentavos: number; pagamentos: PagamentoConta[];
}

type CompraLancada = Extract<Evento, { tipo: 'compra_lancada' }>;

/** Parcelas de compras não estornadas, com o que já foi pago; ordenadas por vencimento (estável). */
export function contasAPagar(eventos: Evento[]): ContaAPagar[] {
  const lancadas: CompraLancada[] = [];
  const estornadas = new Set<string>();
  const pagamentosEstornados = new Set<string>();
  for (const e of eventos) {
    if (e.tipo === 'compra_lancada') lancadas.push(e);
    else if (e.tipo === 'compra_estornada') estornadas.add(e.compraId);
    else if (e.tipo === 'conta_pagamento_estornado') pagamentosEstornados.add(e.pagamentoId);
  }
  const contas: ContaAPagar[] = [];
  for (const l of lancadas) {
    if (estornadas.has(l.compraId)) continue;
    for (const p of l.parcelas) {
      const pagamentos: PagamentoConta[] = [];
      for (const e of eventos) {
        if (e.tipo === 'conta_paga' && e.compraId === l.compraId && e.parcela === p.numero) {
          pagamentos.push({
            pagamentoId: e.pagamentoId, valorCentavos: e.valorCentavos, forma: e.forma, pagoEm: e.pagoEm,
            estornado: pagamentosEstornados.has(e.pagamentoId), criadoEm: e.criadoEm,
          });
        }
      }
      const pago = pagamentos.filter((x) => !x.estornado).reduce((s, x) => s + x.valorCentavos, 0);
      contas.push({
        compraId: l.compraId, fornecedorId: l.fornecedorId, parcela: p.numero, vencimento: p.vencimento,
        valorCentavos: p.valorCentavos, pagoCentavos: pago, saldoCentavos: p.valorCentavos - pago, pagamentos,
      });
    }
  }
  return contas.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
}

export function contaVencida(c: ContaAPagar, hoje: string): boolean {
  return c.saldoCentavos > 0 && c.vencimento < hoje;
}

export interface CompraResumo {
  compraId: string; fornecedorId: string | null; numeroPedido: string | null; nota: NotaDaCompra | null;
  dataEntrada: string; criadoEm: string; itens: ItemCompra[]; totalCentavos: number; situacao: 'paga' | 'a_prazo' | 'estornada';
}

/** Compras lançadas, da mais nova para a mais antiga; 'paga' = todas as parcelas com saldo 0. */
export function comprasDoLivro(eventos: Evento[]): CompraResumo[] {
  const contas = contasAPagar(eventos);
  const estornadas = new Set<string>();
  for (const e of eventos) if (e.tipo === 'compra_estornada') estornadas.add(e.compraId);
  const resumos: CompraResumo[] = [];
  for (const e of eventos) {
    if (e.tipo !== 'compra_lancada') continue;
    let situacao: CompraResumo['situacao'];
    if (estornadas.has(e.compraId)) situacao = 'estornada';
    else {
      const dela = contas.filter((c) => c.compraId === e.compraId);
      situacao = dela.every((c) => c.saldoCentavos === 0) ? 'paga' : 'a_prazo';
    }
    resumos.push({
      compraId: e.compraId, fornecedorId: e.fornecedorId, numeroPedido: e.numeroPedido, nota: e.nota,
      dataEntrada: e.dataEntrada, criadoEm: e.criadoEm, itens: e.itens, totalCentavos: e.totalCentavos, situacao,
    });
  }
  return resumos.reverse();
}
