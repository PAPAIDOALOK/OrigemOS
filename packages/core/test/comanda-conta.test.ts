import { describe, expect, it } from 'vitest';
import { aplicarPagamento, calcularConta, dividirIgual, precoFaixa } from '../src/comanda';
import type { EstadoComanda, ItemComanda } from '../src/comanda';
import { retratoDe } from '../src/promocao';
import type { Produto } from '../src/tipos';

const produto = (extra: Partial<Produto> = {}): Produto => ({
  id: 'lata', lojaId: 'L1', nome: 'Lata', categoria: 'Bebidas', precoCentavos: 500, codigo: null,
  faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const copao = produto({
  id: 'copao', nome: 'Copão', precoCentavos: 2000, faixasPreco: [],
  ficha: { fixos: [], grupos: [{ id: 'g1', nome: 'Base', min: 1, max: 1, opcoes: [
    { id: 'lata', nome: 'Lata', componentes: [], acrescimoCentavos: 300 },
    { id: 'long', nome: 'Long neck', componentes: [], acrescimoCentavos: 0 }] }] },
});
const produtos = new Map([['lata', produto()], ['copao', copao]]);

/** Item com o retrato tirado do produto (de `prods`) na hora do lançamento. */
const it_ = (id: string, quantidade: number, extra: Partial<ItemComanda> = {}, produtoId = 'lata', prods = produtos): ItemComanda => {
  const p = prods.get(produtoId);
  const escolhas = extra.escolhas ?? {};
  return {
    id, produtoId, quantidade, escolhas, observacao: '', pessoaId: 'u1', lancadoEm: '2026-01-01T00:00:00Z',
    escolhasCombo: null,
    retrato: p ? retratoDe(p, escolhas, null, prods, '2026-01-01T00:00:00Z') : { precoBaseCentavos: 0, promocao: null, combo: null, acrescimoCentavos: 0 },
    cancelado: false, pagas: [], origemIds: [], reducoes: Array.from({ length: quantidade }, () => []), ...extra,
  };
};
const comanda = (itens: ItemComanda[], pagamentos: EstadoComanda['pagamentos'] = []): EstadoComanda => ({
  id: 'C1', mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1',
  fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos, final: null, descontos: [],
});
const pg = (id: string, valorCentavos: number, estornado = false) =>
  ({ id, forma: 'pix' as const, valorCentavos, recebidoCentavos: null, estornado, sessaoId: 'S1' });

describe('precoFaixa', () => {
  it('usa a faixa mais alta alcançada', () => {
    const p = produto();
    expect(precoFaixa(p, 5)).toBe(500);
    expect(precoFaixa(p, 6)).toBe(450);
    expect(precoFaixa(p, 12)).toBe(450);
  });
  it('sem faixas, preço base', () => {
    expect(precoFaixa(produto({ faixasPreco: [] }), 50)).toBe(500);
  });
  it('escolhe a maior aPartirDe ≤ quantidade', () => {
    const p = produto({ faixasPreco: [{ aPartirDe: 24, precoUnitarioCentavos: 400 }, { aPartirDe: 6, precoUnitarioCentavos: 450 }] });
    expect(precoFaixa(p, 30)).toBe(400);
    expect(precoFaixa(p, 10)).toBe(450);
  });
});

describe('calcularConta', () => {
  it('soma lançamentos diferentes na faixa (2 + 4 = 6 a 450)', () => {
    const c = calcularConta(comanda([it_('a', 2), it_('b', 4)]), produtos, []);
    expect(c.totalCentavos).toBe(2700);
    expect(c.linhas.map((l) => l.precoUnitarioCentavos)).toEqual([450, 450]);
  });
  it('cancelar 1 tira da faixa: 5 a 500', () => {
    const c = calcularConta(comanda([it_('a', 2), it_('b', 4, { cancelado: true }), it_('c', 3)]), produtos, []);
    expect(c.totalCentavos).toBe(2500);
    expect(c.linhas.map((l) => l.itemId)).toEqual(['a', 'c']);
  });
  it('acréscimo da opção por cima da faixa', () => {
    const c = calcularConta(comanda([it_('a', 1, { escolhas: { g1: ['lata'] } }, 'copao')]), produtos, []);
    expect(c.linhas[0]!.precoUnitarioCentavos).toBe(2300);
    expect(c.totalCentavos).toBe(2300);
  });
  it('acréscimo soma com a faixa', () => {
    const p = produto({ ficha: copao.ficha });
    const m = new Map([['lata', p]]);
    const c = calcularConta(comanda([it_('a', 6, { escolhas: { g1: ['lata'] } }, 'lata', m)]), m, []);
    expect(c.linhas[0]!.precoUnitarioCentavos).toBe(750);
  });
  it('congela o preço das pagas e recalcula só as abertas', () => {
    const itens = [it_('a', 2, { pagas: [{ quantidade: 2, precoUnitarioCentavos: 500, pagamentoId: 'P1' }] }), it_('b', 4)];
    const c = calcularConta(comanda(itens, [pg('P1', 1000)]), produtos, []);
    expect(c.totalCentavos).toBe(2800);
    expect(c.pagoCentavos).toBe(1000);
    expect(c.restanteCentavos).toBe(1800);
    expect(c.linhas[0]).toMatchObject({ quantidadeAberta: 0, totalAbertoCentavos: 0, totalPagoPorItemCentavos: 1000 });
    expect(c.linhas[1]).toMatchObject({ quantidadeAberta: 4, precoUnitarioCentavos: 450, totalAbertoCentavos: 1800 });
  });
  it('pagamento genérico maior que o total vira crédito', () => {
    const c = calcularConta(comanda([it_('a', 8)], [pg('P1', 5000)]), produtos, []); // 8 x 450 = 3600
    expect(c.totalCentavos).toBe(3600);
    const m = new Map([['lata', produto({ precoCentavos: 800, faixasPreco: [] })]]);
    const c2 = calcularConta(comanda([it_('a', 5, {}, 'lata', m)], [pg('P1', 5000)]), m, []);
    expect(c2.totalCentavos).toBe(4000);
    expect(c2.restanteCentavos).toBe(0);
    expect(c2.creditoCentavos).toBe(1000);
  });
  it('pagamento estornado não conta', () => {
    const c = calcularConta(comanda([it_('a', 2)], [pg('P1', 1000, true)]), produtos, []);
    expect(c.pagoCentavos).toBe(0);
    expect(c.restanteCentavos).toBe(1000);
  });
  it('produto desconhecido lança erro', () => {
    expect(() => calcularConta(comanda([it_('a', 1, {}, 'x')]), produtos, [])).toThrow('Produto não encontrado: x');
  });
});

describe('dividirIgual', () => {
  it('divide e o resto vai para o último', () => {
    expect(dividirIgual(10000, 3)).toEqual([3333, 3333, 3334]);
  });
  it('pessoas inválidas lançam erro', () => {
    expect(() => dividirIgual(5, 0)).toThrow();
  });
});

describe('aplicarPagamento', () => {
  it('dinheiro acima do restante dá troco', () => {
    expect(aplicarPagamento(4500, 'dinheiro', 5000, 5000)).toEqual({ valorCentavos: 4500, trocoCentavos: 500 });
  });
  it('dinheiro exato, sem recebido informado', () => {
    expect(aplicarPagamento(4500, 'dinheiro', 4500, null)).toEqual({ valorCentavos: 4500, trocoCentavos: 0 });
  });
  it('pix acima do restante lança erro', () => {
    expect(() => aplicarPagamento(4500, 'pix', 5000, null)).toThrow('Valor maior que o restante');
  });
  it('valor ≤ 0 lança erro', () => {
    expect(() => aplicarPagamento(4500, 'pix', 0, null)).toThrow();
    expect(() => aplicarPagamento(4500, 'dinheiro', -1, null)).toThrow();
  });
  it('dinheiro recebido menor que o valor lança erro', () => {
    expect(() => aplicarPagamento(4500, 'dinheiro', 4000, 3000)).toThrow('Valor recebido menor que o valor');
  });
});
