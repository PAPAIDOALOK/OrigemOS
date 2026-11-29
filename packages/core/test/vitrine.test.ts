import { describe, expect, it } from 'vitest';
import type { Produto, RegraLeveN } from '../src/tipos';
import {
  combosDuplicados, economiaCombo, estadoPromocao, nomeAutomaticoCombo, precoAvulsoCombo, rotuloLeveN, tabelaLeveN,
} from '../src/vitrine';

const produto = (extra: Partial<Produto> = {}): Produto => ({
  id: 'p', lojaId: 'L1', nome: 'P', categoria: 'Bebidas', precoCentavos: 1000, codigo: null,
  faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null,
  ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const mapa = (...ps: Produto[]) => new Map(ps.map((p) => [p.id, p]));
const regra = (extra: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r', lojaId: 'L1', nome: 'Leve 3', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2500,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});

describe('rotuloLeveN', () => {
  it('sem centavos quando o valor é redondo', () => expect(rotuloLeveN(regra())).toBe('Leve 3 por R$ 25'));
  it('com centavos quando não é', () => expect(rotuloLeveN(regra({ n: 6, precoGrupoCentavos: 8990 }))).toBe('Leve 6 por R$ 89,90'));
  it('milhar com ponto', () => expect(rotuloLeveN(regra({ n: 12, precoGrupoCentavos: 120050 }))).toBe('Leve 12 por R$ 1.200,50'));
});

describe('tabelaLeveN', () => {
  it('"3 por R$ 25" a R$ 10: 1000, 2000, 2500, 3500', () => {
    expect(tabelaLeveN(regra(), 1000, 4)).toEqual([
      { quantidade: 1, totalCentavos: 1000 }, { quantidade: 2, totalCentavos: 2000 },
      { quantidade: 3, totalCentavos: 2500 }, { quantidade: 4, totalCentavos: 3500 }]);
  });
  it('nunca acima do preço normal', () => {
    expect(tabelaLeveN(regra({ precoGrupoCentavos: 4000 }), 1000, 3)).toEqual([
      { quantidade: 1, totalCentavos: 1000 }, { quantidade: 2, totalCentavos: 2000 }, { quantidade: 3, totalCentavos: 3000 }]);
  });
});

describe('estadoPromocao', () => {
  const promo = (precoCentavos: number) => produto({ precoCentavos: 1000, promocao: { precoCentavos, inicio: '2026-11-28T10:00:00Z', fim: '2026-11-28T12:00:00Z' } });
  it('agendada, valendo, encerrada', () => {
    expect(estadoPromocao(promo(800), '2026-11-28T09:00:00Z')).toBe('agendada');
    expect(estadoPromocao(promo(800), '2026-11-28T10:00:00Z')).toBe('valendo');
    expect(estadoPromocao(promo(800), '2026-11-28T12:00:00Z')).toBe('encerrada');
  });
  it('inválida se o preço não é menor que o normal ou não é positivo', () => {
    expect(estadoPromocao(promo(1000), '2026-11-28T11:00:00Z')).toBe('invalida');
    expect(estadoPromocao(promo(1200), '2026-11-28T11:00:00Z')).toBe('invalida');
    expect(estadoPromocao(promo(0), '2026-11-28T11:00:00Z')).toBe('invalida');
  });
  it('sem promoção: null', () => expect(estadoPromocao(produto(), '2026-11-28T11:00:00Z')).toBeNull());
});

describe('combo: preço avulso e economia', () => {
  const heineken = produto({ id: 'h', nome: 'Heineken 600ml', precoCentavos: 1500 });
  const gelo = produto({ id: 'g', nome: 'Gelo', precoCentavos: 500 });
  const combo = produto({ id: 'cb', nome: 'Combo', precoCentavos: 2000,
    combo: { componentes: [{ produtoId: 'h', quantidade: 1 }, { produtoId: 'g', quantidade: 2 }], utensilios: [] } });
  it('soma dos preços atuais × quantidade', () => {
    expect(precoAvulsoCombo(combo, mapa(heineken, gelo))).toBe(2500);
    expect(economiaCombo(combo, mapa(heineken, gelo))).toBe(500);
  });
  it('null se algum componente não tem preço', () => {
    expect(precoAvulsoCombo(combo, mapa(heineken))).toBeNull();
    expect(precoAvulsoCombo(combo, mapa(heineken, produto({ id: 'g', precoCentavos: 0 })))).toBeNull();
    expect(economiaCombo(combo, mapa(heineken))).toBeNull();
  });
  it('produto que não é combo: null', () => expect(precoAvulsoCombo(heineken, mapa(heineken))).toBeNull());
});

describe('nomeAutomaticoCombo', () => {
  const heineken = produto({ id: 'h', nome: 'Heineken 600ml' });
  const heinekenLata = produto({ id: 'hl', nome: 'Heineken Lata 350ml' });
  const gelo = produto({ id: 'g', nome: 'Gelo de Coco' });
  const copao = produto({ id: 'c', nome: 'Copão de Gin com Tônica' });
  const produtos = mapa(heineken, heinekenLata, gelo, copao);
  it('"Combo Heineken + 2x Gelo": só a 1ª palavra, sem medidas nem de/da/do/com', () => {
    expect(nomeAutomaticoCombo([{ produtoId: 'h', quantidade: 1 }, { produtoId: 'g', quantidade: 2 }], produtos, []))
      .toBe('Combo Heineken + 2x Gelo');
  });
  it('colisão: acrescenta a 2ª palavra, depois o volume', () => {
    const existentes = ['combo heineken + 2x gelo'];
    expect(nomeAutomaticoCombo([{ produtoId: 'hl', quantidade: 1 }, { produtoId: 'g', quantidade: 2 }], produtos, existentes))
      .toBe('Combo Heineken Lata + 2x Gelo Coco');
    expect(nomeAutomaticoCombo([{ produtoId: 'h', quantidade: 1 }, { produtoId: 'c', quantidade: 1 }], produtos, ['Combo Heineken + Copão']))
      .toBe('Combo Heineken 600ml + Copão Gin');
  });
  it('colisão em todos os níveis: número no fim', () => {
    expect(nomeAutomaticoCombo([{ produtoId: 'h', quantidade: 2 }], produtos, ['Combo 2x Heineken', 'Combo 2x Heineken 600ml']))
      .toBe('Combo 2x Heineken 600ml 2');
  });
});

describe('combosDuplicados', () => {
  it('mesmo nome (sem maiúsculas) e mesmo preço', () => {
    const c = { componentes: [{ produtoId: 'x', quantidade: 2 }], utensilios: [] };
    const a = produto({ id: 'a', nome: 'Combo Heineken', precoCentavos: 2000, combo: c });
    const b = produto({ id: 'b', nome: 'combo heineken ', precoCentavos: 2000, combo: c });
    const d = produto({ id: 'd', nome: 'Combo Heineken', precoCentavos: 2100, combo: c });
    const naoCombo = produto({ id: 'e', nome: 'Combo Heineken', precoCentavos: 2000 });
    expect(combosDuplicados([a, b, d, naoCombo]).map((g) => g.map((p) => p.id))).toEqual([['a', 'b']]);
  });
});
