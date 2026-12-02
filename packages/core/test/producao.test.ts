import { describe, expect, it } from 'vitest';
import {
  custoDaReceita, daParaProduzir, lerReferenciaProducao, movimentosDaProducao, referenciaProducao,
} from '../src/producao';
import type { Contexto, Insumo, ReceitaInsumo, Saldo } from '../src/tipos';

const ins = (id: string, extra: Partial<Insumo> = {}): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade: 'g', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
// molho: 1 kg de tomate + 0,2 kg de cebola rende 1,5 kg (tudo em g)
const receitaMolho: ReceitaInsumo = { componentes: [{ insumoId: 'tomate', quantidade: 1000 }, { insumoId: 'cebola', quantidade: 200 }], rendimento: 1500 };
const molho = ins('molho', { receita: receitaMolho });
const vodka = ins('vodka', { unidade: 'un', tipo: 'garrafa', volumeMl: 1000 });
const insumos = new Map([ins('tomate'), ins('cebola'), molho, vodka].map((i) => [i.id, i]));
// R$ 5/kg = 0,5 c/g; R$ 4/kg = 0,4 c/g
const custoBase = new Map([['tomate', 0.5], ['cebola', 0.4]]);
const saldo = (insumoId: string, principal: number, abertaMl = 0): [string, Saldo] => [insumoId, { insumoId, principal, abertaMl }];

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: '2026-12-02T10:00:00Z', novoId: () => `id${++n}` });

describe('custoDaReceita', () => {
  it('soma o custo base × quantidade; por unidade sem arredondar', () => {
    const c = custoDaReceita(receitaMolho, custoBase, insumos);
    expect(c.totalCentavos).toBe(580);
    expect(c.porUnidadeCentavos).toBeCloseTo(580 / 1500, 12);
    expect(c.semCusto).toEqual([]);
  });

  it('ingrediente sem custo (ou que não existe) aparece em semCusto e não soma', () => {
    const r: ReceitaInsumo = {
      componentes: [{ insumoId: 'tomate', quantidade: 1000 }, { insumoId: 'sal', quantidade: 10 }, { insumoId: 'sumiu', quantidade: 1 }],
      rendimento: 1000,
    };
    const c = custoDaReceita(r, custoBase, new Map([...insumos, ['sal', ins('sal')]]));
    expect(c.totalCentavos).toBe(500);
    expect(c.semCusto).toEqual(['sal', 'sumiu']);
  });

  it('garrafa como ingrediente: custo por ml', () => {
    const r: ReceitaInsumo = { componentes: [{ insumoId: 'vodka', quantidade: 300 }], rendimento: 1 };
    // garrafa de 1000 ml a R$ 40 → 4 c/ml
    expect(custoDaReceita(r, new Map([['vodka', 4]]), insumos)).toEqual({ totalCentavos: 1200, porUnidadeCentavos: 1200, semCusto: [] });
  });
});

describe('daParaProduzir', () => {
  it('lotes inteiros pelo ingrediente que acaba primeiro', () => {
    expect(daParaProduzir(receitaMolho, new Map([saldo('tomate', 3500), saldo('cebola', 1000)]), insumos)).toBe(3);
    expect(daParaProduzir(receitaMolho, new Map([saldo('tomate', 3500), saldo('cebola', 399)]), insumos)).toBe(1);
    expect(daParaProduzir(receitaMolho, new Map([saldo('tomate', -10), saldo('cebola', 1000)]), insumos)).toBe(0);
    expect(daParaProduzir(receitaMolho, new Map(), insumos)).toBe(0);
  });

  it('garrafa conta as fechadas em ml mais a parte aberta', () => {
    const r: ReceitaInsumo = { componentes: [{ insumoId: 'vodka', quantidade: 300 }], rendimento: 1 };
    expect(daParaProduzir(r, new Map([saldo('vodka', 1, 250)]), insumos)).toBe(4); // 1250 ml
  });

  it('ingrediente inexistente ou receita vazia: 0', () => {
    expect(daParaProduzir({ componentes: [{ insumoId: 'sumiu', quantidade: 1 }], rendimento: 1 }, new Map(), insumos)).toBe(0);
    expect(daParaProduzir({ componentes: [], rendimento: 1 }, new Map(), insumos)).toBe(0);
  });
});

describe('referência da produção', () => {
  it('leva o id e a data de fabricação, e volta', () => {
    const ref = referenciaProducao('p1', '2026-12-01');
    expect(ref).toBe('producao:p1:2026-12-01');
    expect(lerReferenciaProducao(ref)).toEqual({ producaoId: 'p1', fabricadoEm: '2026-12-01' });
    expect(lerReferenciaProducao('perda:quebrou')).toBeNull();
    expect(lerReferenciaProducao(null)).toBeNull();
    expect(() => referenciaProducao('p1', '01/12/2026')).toThrow('Data de fabricação inválida');
    expect(() => referenciaProducao('a:b', '2026-12-01')).toThrow('Produção inválida');
  });
});

describe('movimentosDaProducao', () => {
  const ref = 'producao:p1:2026-12-01';

  it('Produzi agora, 2 lotes: baixa 2 kg de tomate e 0,4 kg de cebola e entra 3 kg a R$ 11,60', () => {
    n = 0;
    const saldos = new Map([saldo('tomate', 5000), saldo('cebola', 5000)]);
    const r = movimentosDaProducao({ insumo: molho, quantidade: 3000, modo: 'agora', referencia: ref }, insumos, saldos, custoBase, ctx());
    expect(r.avisos).toEqual([]);
    expect(r.semCusto).toEqual([]);
    expect(r.movimentos.map((m) => [m.insumoId, m.parte, m.quantidade, m.tipo, m.custoTotalCentavos, m.referencia])).toEqual([
      ['tomate', 'principal', -2000, 'producao', null, ref],
      ['cebola', 'principal', -400, 'producao', null, ref],
      ['molho', 'principal', 3000, 'entrada', 1160, ref],
    ]);
    expect(r.movimentos[2]!.custoUnitarioCentavos).toBeCloseTo(1160 / 3000, 12);
  });

  it('Já tinha pronto: só a entrada, com o custo da receita', () => {
    const r = movimentosDaProducao({ insumo: molho, quantidade: 3000, modo: 'ja_tinha', referencia: ref }, insumos, new Map(), custoBase, ctx());
    expect(r.avisos).toEqual([]);
    expect(r.movimentos.map((m) => [m.insumoId, m.quantidade, m.tipo, m.custoTotalCentavos])).toEqual([['molho', 3000, 'entrada', 1160]]);
  });

  it('ingrediente sem custo volta em semCusto', () => {
    const r = movimentosDaProducao({ insumo: molho, quantidade: 1500, modo: 'agora', referencia: ref }, insumos,
      new Map([saldo('tomate', 5000), saldo('cebola', 5000)]), new Map([['tomate', 0.5]]), ctx());
    expect(r.semCusto).toEqual(['cebola']);
    expect(r.movimentos.at(-1)!.custoTotalCentavos).toBe(500);
  });

  it('nenhum ingrediente com custo: a entrada vai sem custo (null), não com R$ 0', () => {
    const r = movimentosDaProducao({ insumo: molho, quantidade: 1500, modo: 'ja_tinha', referencia: ref }, insumos, new Map(), new Map(), ctx());
    expect(r.semCusto).toEqual(['tomate', 'cebola']);
    expect(r.movimentos).toHaveLength(1);
    expect(r.movimentos[0]).toMatchObject({ tipo: 'entrada', quantidade: 1500, custoTotalCentavos: null, custoUnitarioCentavos: null });
  });

  it('ingrediente que fica negativo gera aviso, não erro', () => {
    const r = movimentosDaProducao({ insumo: molho, quantidade: 1500, modo: 'agora', referencia: ref }, insumos,
      new Map([saldo('tomate', 500), saldo('cebola', 1000)]), custoBase, ctx());
    expect(r.avisos).toEqual([{ tipo: 'estoque_negativo', insumoId: 'tomate' }]);
    expect(r.movimentos).toHaveLength(3);
  });

  it('garrafa como ingrediente: baixa em ml da parte aberta, abrindo garrafa como na venda', () => {
    n = 0;
    const batida = ins('batida', { unidade: 'ml', receita: { componentes: [{ insumoId: 'vodka', quantidade: 300 }], rendimento: 1000 } });
    const r = movimentosDaProducao({ insumo: batida, quantidade: 1000, modo: 'agora', referencia: ref }, insumos,
      new Map([saldo('vodka', 2, 100)]), new Map([['vodka', 4]]), ctx());
    expect(r.avisos).toEqual([]);
    expect(r.movimentos.map((m) => [m.insumoId, m.parte, m.quantidade, m.tipo, m.custoTotalCentavos])).toEqual([
      ['vodka', 'principal', -1, 'abertura_garrafa', null],
      ['vodka', 'aberta', 1000, 'abertura_garrafa', null],
      ['vodka', 'aberta', -300, 'producao', null],
      ['batida', 'principal', 1000, 'entrada', 1200],
    ]);
  });

  it('recusa insumo sem receita e quantidade inválida', () => {
    const p = { quantidade: 1, modo: 'agora' as const, referencia: ref };
    expect(() => movimentosDaProducao({ ...p, insumo: ins('tomate') }, insumos, new Map(), custoBase, ctx())).toThrow('Insumo sem receita');
    expect(() => movimentosDaProducao({ ...p, insumo: molho, quantidade: 0 }, insumos, new Map(), custoBase, ctx())).toThrow('Quantidade inválida');
    expect(() => movimentosDaProducao({ ...p, insumo: ins('x', { receita: { componentes: [], rendimento: 0 } }) }, insumos, new Map(), custoBase, ctx()))
      .toThrow('Rendimento inválido');
  });
});
