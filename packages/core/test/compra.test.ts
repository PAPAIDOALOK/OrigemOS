import { describe, expect, it } from 'vitest';
import {
  comprasDoLivro, contasAPagar, contaVencida, parcelasDe, totalDaCompra, validarCompra,
  type Evento, type ItemCompra, type NovaCompra,
} from '../src';

const item = (custo: number, extra: Partial<ItemCompra> = {}): ItemCompra => ({
  insumoId: 'i1', embalagem: null, quantidade: 1, custoTotalCentavos: custo, descricao: 'Cerveja', codigoNota: null, ean: null, ...extra,
});

const base = (p: Partial<NovaCompra> = {}): NovaCompra => ({
  compraId: 'c1', fornecedorId: 'f1', numeroPedido: null, nota: null, dataEntrada: '2026-12-01',
  itens: [item(10000), item(20000), item(35000)],
  pagamento: { tipo: 'pago', forma: 'pix', pagoEm: '2026-12-01' }, ...p,
});

let seq = 0;
const ev = (e: object, criadoEm = '2026-12-01T10:00:00Z'): Evento =>
  ({ id: `e${++seq}`, lojaId: 'l1', comandaId: null, sessaoId: null, pessoaId: 'p1', aparelho: 'a1', criadoEm, ...e }) as Evento;

const lancada = (compraId: string, parcelas: { numero: number; vencimento: string; valorCentavos: number }[], criadoEm?: string) =>
  ev({ tipo: 'compra_lancada', compraId, fornecedorId: 'f1', numeroPedido: null, nota: null, dataEntrada: '2026-12-01',
    itens: [item(parcelas.reduce((s, p) => s + p.valorCentavos, 0))], totalCentavos: parcelas.reduce((s, p) => s + p.valorCentavos, 0), parcelas }, criadoEm);
const paga = (pagamentoId: string, compraId: string, parcela: number, valorCentavos: number) =>
  ev({ tipo: 'conta_paga', pagamentoId, compraId, parcela, valorCentavos, forma: 'pix', pagoEm: '2026-12-05' }, '2026-12-05T09:00:00Z');

describe('validarCompra / parcelasDe', () => {
  it('compra paga de 3 itens vira uma parcela com o total', () => {
    const c = base();
    expect(totalDaCompra(c.itens)).toBe(65000);
    expect(parcelasDe(c)).toEqual([{ numero: 1, vencimento: '2026-12-01', valorCentavos: 65000 }]);
    expect(() => validarCompra(c)).not.toThrow();
  });
  it('parcelas que não batem com o total', () => {
    const c = base({ pagamento: { tipo: 'a_prazo', parcelas: [
      { numero: 1, vencimento: '2026-12-10', valorCentavos: 30000 }, { numero: 2, vencimento: '2027-01-10', valorCentavos: 30000 }] } });
    expect(() => validarCompra(c)).toThrow('As parcelas somam R$ 600,00; a compra é R$ 650,00.');
  });
  it('erros de validação', () => {
    expect(() => validarCompra(base({ itens: [] }))).toThrow('Bipe ou pesquise os produtos da compra.');
    expect(() => validarCompra(base({ itens: [item(100, { quantidade: 0 })] }))).toThrow('Quantidade inválida');
    expect(() => validarCompra(base({ itens: [item(10.5)] }))).toThrow('Custo inválido');
    expect(() => validarCompra(base({ itens: [item(-1)] }))).toThrow('Custo inválido');
    expect(() => validarCompra(base({ dataEntrada: '2026-02-30' }))).toThrow('Data inválida');
    expect(() => validarCompra(base({ pagamento: { tipo: 'pago', forma: 'pix', pagoEm: '01/12/2026' } }))).toThrow('Data inválida');
    expect(() => validarCompra(base({ pagamento: { tipo: 'a_prazo', parcelas: [{ numero: 1, vencimento: '2026-13-01', valorCentavos: 65000 }] } })))
      .toThrow('Vencimento inválido');
  });
  it('parcelas inválidas: sem parcelas, valor não inteiro ou ≤ 0, números fora de 1..n ou repetidos', () => {
    const aPrazo = (parcelas: { numero: number; vencimento: string; valorCentavos: number }[]) =>
      base({ pagamento: { tipo: 'a_prazo', parcelas } });
    const p = (numero: number, valorCentavos: number) => ({ numero, vencimento: '2026-12-10', valorCentavos });
    expect(() => validarCompra(aPrazo([]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(1, 65000), p(2, 0)]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(1, 75000), p(2, -10000)]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(1, 32500.5), p(2, 32499.5)]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(1, 30000), p(1, 35000)]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(1, 30000), p(3, 35000)]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(0, 30000), p(1, 35000)]))).toThrow('Parcelas inválidas');
    expect(() => validarCompra(aPrazo([p(2, 30000), p(1, 35000)]))).not.toThrow();
  });
});

describe('contasAPagar', () => {
  const parcelas = [{ numero: 1, vencimento: '2026-12-30', valorCentavos: 30000 }, { numero: 2, vencimento: '2026-12-10', valorCentavos: 20000 }];
  it('ordena por vencimento e calcula pagamento parcial', () => {
    const contas = contasAPagar([lancada('c1', parcelas), paga('p1', 'c1', 1, 12000)]);
    expect(contas.map((c) => c.parcela)).toEqual([2, 1]);
    expect(contas[1]!).toMatchObject({ pagoCentavos: 12000, saldoCentavos: 18000 });
    expect(contas[1]!.pagamentos[0]).toMatchObject({ pagamentoId: 'p1', estornado: false, criadoEm: '2026-12-05T09:00:00Z' });
  });
  it('pagamento estornado devolve o saldo', () => {
    const contas = contasAPagar([lancada('c1', parcelas), paga('p1', 'c1', 1, 12000),
      ev({ tipo: 'conta_pagamento_estornado', pagamentoId: 'p1', motivo: 'erro', gerenteId: 'g1' })]);
    expect(contas[1]!).toMatchObject({ pagoCentavos: 0, saldoCentavos: 30000 });
    expect(contas[1]!.pagamentos[0]!.estornado).toBe(true);
  });
  it('compra estornada some', () => {
    const contas = contasAPagar([lancada('c1', parcelas), ev({ tipo: 'compra_estornada', compraId: 'c1', motivo: 'x', gerenteId: 'g1' })]);
    expect(contas).toEqual([]);
  });
  it('contaVencida', () => {
    const c = contasAPagar([lancada('c1', [{ numero: 1, vencimento: '2026-12-30', valorCentavos: 100 }])])[0]!;
    expect(contaVencida(c, '2026-12-31')).toBe(true);
    expect(contaVencida(c, '2026-12-30')).toBe(false);
    const quitada = contasAPagar([lancada('c1', [{ numero: 1, vencimento: '2026-12-30', valorCentavos: 100 }]), paga('p1', 'c1', 1, 100)])[0]!;
    expect(contaVencida(quitada, '2026-12-31')).toBe(false);
  });
});

describe('comprasDoLivro', () => {
  it('situações e ordem (mais nova primeiro)', () => {
    const um = [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 1000 }];
    const eventos = [
      lancada('a', um, '2026-12-01T10:00:00Z'), paga('p1', 'a', 1, 1000),
      lancada('b', um, '2026-12-02T10:00:00Z'),
      lancada('c', um, '2026-12-03T10:00:00Z'), ev({ tipo: 'compra_estornada', compraId: 'c', motivo: 'x', gerenteId: 'g1' }),
    ];
    const livro = comprasDoLivro(eventos);
    expect(livro.map((r) => [r.compraId, r.situacao])).toEqual([['c', 'estornada'], ['b', 'a_prazo'], ['a', 'paga']]);
    expect(livro[2]!).toMatchObject({ criadoEm: '2026-12-01T10:00:00Z', totalCentavos: 1000 });
  });
});
