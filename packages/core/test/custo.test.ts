import { describe, expect, it } from 'vitest';
import { custoMedio, custoPorUnidadeBase, custoTeorico } from '../src/custo';
import type { Insumo, Movimento, Produto } from '../src/tipos';

const ins = (id: string, extra: Partial<Insumo> = {}): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
// custo: unitário; sem total (como entradas antigas) — o médio usa unitário × quantidade
const entrada = (insumoId: string, quantidade: number, custo: number | null, parte: 'principal' | 'aberta' = 'principal', tipo: Movimento['tipo'] = 'entrada'): Movimento => ({
  id: `${insumoId}-${quantidade}-${custo}`, lojaId: 'L1', insumoId, parte, quantidade, tipo,
  custoUnitarioCentavos: custo, custoTotalCentavos: null, referencia: null, aparelho: 'a', criadoEm: '2026-01-01T00:00:00Z',
});
const entradaTotal = (insumoId: string, quantidade: number, total: number): Movimento => ({
  ...entrada(insumoId, quantidade, total / quantidade), id: `${insumoId}-${quantidade}-t${total}`, custoTotalCentavos: total,
});

describe('custoMedio', () => {
  it('média ponderada de 2 entradas', () => {
    expect(custoMedio([entrada('x', 10, 300), entrada('x', 10, 500)], 'x')).toBe(400);
  });
  it('pondera pela quantidade sem arredondar', () => {
    expect(custoMedio([entrada('x', 1, 100), entrada('x', 2, 101)], 'x')).toBeCloseTo(302 / 3, 12);
  });
  it('usa o custo total exato: gelo 5 kg por R$ 20,00 = 0,4 c/g', () => {
    expect(custoMedio([entradaTotal('gelo', 5000, 2000)], 'gelo')).toBeCloseTo(0.4, 12);
    // total tem prioridade sobre o unitário; mistura com entrada antiga sem total
    const m = { ...entradaTotal('gelo', 5000, 2000), custoUnitarioCentavos: 0 };
    expect(custoMedio([m, entrada('gelo', 5000, 0.6)], 'gelo')).toBeCloseTo(0.5, 12);
  });
  it('0 sem entradas; ignora outros insumos, tipos, partes e custo nulo', () => {
    expect(custoMedio([], 'x')).toBe(0);
    expect(custoMedio([
      entrada('y', 10, 999), entrada('x', -1, null, 'principal', 'venda'),
      entrada('x', 5, 999, 'aberta'), entrada('x', 5, null), entrada('x', 4, 200),
    ], 'x')).toBe(200);
  });
});

describe('custoPorUnidadeBase', () => {
  it('garrafa divide pelo volume', () => {
    expect(custoPorUnidadeBase(ins('v', { tipo: 'garrafa', volumeMl: 1000 }), 3000)).toBe(3);
    expect(custoPorUnidadeBase(ins('v', { tipo: 'garrafa', volumeMl: 965 }), 965)).toBe(1);
    expect(custoPorUnidadeBase(ins('v', { tipo: 'garrafa', volumeMl: 2000 }), 1000)).toBe(0.5);
  });
  it('simples é o próprio custo', () => {
    expect(custoPorUnidadeBase(ins('c'), 50)).toBe(50);
  });
  it('garrafa sem volume válido é 0', () => {
    expect(custoPorUnidadeBase(ins('v', { tipo: 'garrafa', volumeMl: null }), 3000)).toBe(0);
    expect(custoPorUnidadeBase(ins('v', { tipo: 'garrafa', volumeMl: 0 }), 3000)).toBe(0);
  });
});

const copao: Produto = {
  id: 'p1', lojaId: 'L1', nome: 'Copão', categoria: 'Copões', precoCentavos: 3000, codigo: null,
  faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
  ficha: {
    fixos: [{ insumoId: 'copo', quantidade: 1 }],
    grupos: [
      { id: 'Álcool', nome: 'Álcool', min: 1, max: 1, opcoes: [
        { id: 'vodka', nome: 'Vodka', componentes: [{ insumoId: 'vodka', quantidade: 50 }], acrescimoCentavos: 500 },
      ] },
      { id: 'Energético', nome: 'Energético', min: 1, max: 1, opcoes: [
        { id: 'lata', nome: 'Lata', componentes: [{ insumoId: 'lata', quantidade: 1 }], acrescimoCentavos: 0 },
      ] },
      { id: 'Gelo', nome: 'Gelo', min: 1, max: 1, opcoes: [
        { id: 'gelo', nome: 'Gelo de coco', componentes: [{ insumoId: 'gelo', quantidade: 1 }], acrescimoCentavos: 0 },
      ] },
    ],
  },
};
const insumos = new Map([ins('copo'), ins('vodka', { tipo: 'garrafa', volumeMl: 1000 }), ins('lata'), ins('gelo')].map((i) => [i.id, i]));
const custos = new Map([['copo', 50], ['vodka', 3], ['lata', 600], ['gelo', 150]]);

describe('custoTeorico', () => {
  it('copão com 200 g de gelo a 0,4 c/g: o gelo soma 80 centavos', () => {
    const gelo = ins('gelo', { unidade: 'g' });
    const p: Produto = { ...copao, ficha: { fixos: [{ insumoId: 'gelo', quantidade: 200 }], grupos: [] } };
    const base = custoPorUnidadeBase(gelo, custoMedio([entradaTotal('gelo', 5000, 2000)], 'gelo'));
    expect(base).toBeCloseTo(0.4, 12);
    expect(custoTeorico(p, {}, new Map([['gelo', gelo]]), new Map([['gelo', base]]))).toBe(80);
  });
  it('copão com lata = 950', () => {
    expect(custoTeorico(copao, { Álcool: ['vodka'], Energético: ['lata'], Gelo: ['gelo'] }, insumos, custos)).toBe(950);
  });
  it('sem escolhas só conta fixos; ignora ids desconhecidos', () => {
    expect(custoTeorico(copao, {}, insumos, custos)).toBe(50);
    expect(custoTeorico(copao, { Fantasma: ['x'], Álcool: ['nada'] }, insumos, custos)).toBe(50);
  });
  it('insumo ou custo ausente vale 0; arredonda só no fim', () => {
    const c = new Map([['copo', 50], ['vodka', 0.333]]);
    expect(custoTeorico(copao, { Álcool: ['vodka'], Energético: ['lata'] }, insumos, c)).toBe(67);
    expect(custoTeorico(copao, { Álcool: ['vodka'] }, new Map(), c)).toBe(0);
  });
});
