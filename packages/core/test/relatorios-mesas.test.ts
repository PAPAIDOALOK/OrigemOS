import { describe, expect, it } from 'vitest';
import {
  ajustesDeEstoque, centralDeCustos, CATEGORIA_COMPRAS, dre, despesasDoDre, estoqueParado, fluxoDeCaixa, garcons, salao,
  vendasDoPeriodo,
  type Evento, type Insumo, type ItemLancado, type MovimentoFinanceiro, type Movimento,
} from '../src';

// ---------------------------------------------------------------- eventos de teste

let n = 0;
const base = (comandaId: string | null, criadoEm: string, pessoaId = 'ana') =>
  ({ id: `e${++n}`, lojaId: 'L1', comandaId, sessaoId: 's1', pessoaId, aparelho: 'cx', criadoEm });
const item = (id: string, produtoId: string, quantidade: number, preco = 1000): ItemLancado => ({
  id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: preco, promocao: null, combo: null, acrescimoCentavos: 0 },
});
const aberta = (c: string, em: string, mesaId: string | null = 'm1'): Evento =>
  ({ ...base(c, em), tipo: 'comanda_aberta', mesaId, cartao: null, ...(mesaId === null ? { balcao: true } : {}) }) as Evento;
const lote = (c: string, loteId: string, em: string, itens: ItemLancado[], cozinha: number | null = 1, pessoaId = 'ana'): Evento =>
  ({ ...base(c, em, pessoaId), tipo: 'itens_lancados', loteId, itens,
    ...(cozinha === null ? {} : { numeroCozinha: cozinha, itensPedido: itens.map((i) => i.id) }) }) as Evento;
const status = (c: string, loteId: string, s: string, em: string, pessoaId = 'ana'): Evento =>
  ({ ...base(c, em, pessoaId), tipo: 'pedido_status', loteId, status: s }) as Evento;
const cancelado = (c: string, itemId: string, em: string): Evento =>
  ({ ...base(c, em), tipo: 'item_cancelado', itemId, motivo: 'Caiu no chão', gerenteId: 'gil' }) as Evento;
const fechada = (c: string, em: string, linhas: { itemId: string; precos: number[] }[], pessoaId = 'ana'): Evento =>
  ({ ...base(c, em, pessoaId), tipo: 'comanda_fechada',
    totalCentavos: linhas.reduce((t, l) => t + l.precos.reduce((s, p) => s + p, 0), 0),
    linhasFinais: linhas.map((l) => ({ itemId: l.itemId, unidades: l.precos.map((p) => ({ precoCentavos: p, reducaoCentavos: 0, regra: 'Normal' })) })) }) as Evento;

/** Review Focus 3: lançado 20:00, em_preparo 20:02, em_entrega 20:12, finalizado 20:25 (horário de Brasília = UTC−3). */
function comandaDoFoco3(cancelarDepois = false): Evento[] {
  return [
    aberta('c1', '2026-12-05T22:50:00.000Z'),
    lote('c1', 'l1', '2026-12-05T23:00:00.000Z', [item('i1', 'picanha', 1, 5000), item('i2', 'batata', 1, 2000)], 7),
    status('c1', 'l1', 'em_preparo', '2026-12-05T23:02:00.000Z'),
    status('c1', 'l1', 'em_entrega', '2026-12-05T23:12:00.000Z', 'bia'),
    ...(cancelarDepois ? [cancelado('c1', 'i2', '2026-12-05T23:15:00.000Z')] : []),
    status('c1', 'l1', 'finalizado', '2026-12-05T23:25:00.000Z', 'bia'),
    // lote sem número da cozinha: não conta para os tempos
    lote('c1', 'l2', '2026-12-05T23:10:00.000Z', [item('i3', 'cerveja', 2, 1000)], null),
    fechada('c1', '2026-12-05T23:50:00.000Z', cancelarDepois
      ? [{ itemId: 'i1', precos: [5000] }, { itemId: 'i3', precos: [1000, 1000] }]
      : [{ itemId: 'i1', precos: [5000] }, { itemId: 'i2', precos: [2000] }, { itemId: 'i3', precos: [1000, 1000] }], 'caio'),
  ];
}

describe('salao: os três tempos (Review Focus 3)', () => {
  it('Cozinha 12 min, Balcão 13 min, Mesa 60 min e o lote em "Prato esperando"', () => {
    const comandas = [comandaDoFoco3()];
    const s = salao(comandas, vendasDoPeriodo(comandas).vendas);
    expect(s.tempos).toEqual({ cozinhaMinutos: 12, balcaoMinutos: 13, mesaMinutos: 60 });
    expect(s.pratosEsperando).toEqual([expect.objectContaining({
      comandaId: 'c1', mesaId: 'm1', loteId: 'l1', numeroCozinha: 7, esperaMinutos: 13,
      prontoEm: '2026-12-05T23:12:00.000Z', finalizadoEm: '2026-12-05T23:25:00.000Z',
      itens: [{ itemId: 'i1', produtoId: 'picanha', quantidade: 1 }, { itemId: 'i2', produtoId: 'batata', quantidade: 1 }],
    })]);
    expect(s.canceladosDepoisDePronto).toEqual([]);
  });

  it('cancelar um item do lote depois das 20:12 entra em "Cancelado depois de pronto"', () => {
    const comandas = [comandaDoFoco3(true)];
    const s = salao(comandas, vendasDoPeriodo(comandas).vendas);
    expect(s.canceladosDepoisDePronto).toEqual([{
      comandaId: 'c1', mesaId: 'm1', loteId: 'l1', itemId: 'i2', produtoId: 'batata', quantidade: 1, motivo: 'Caiu no chão',
      gerenteId: 'gil', canceladoEm: '2026-12-05T23:15:00.000Z', valorCentavos: 2000,
    }]);
  });

  it('cancelar antes de ficar pronto não entra; espera de exatamente 10 min não é "Prato esperando"', () => {
    const comandas = [[
      aberta('c1', '2026-12-05T22:50:00.000Z'),
      lote('c1', 'l1', '2026-12-05T23:00:00.000Z', [item('i1', 'picanha', 1), item('i2', 'batata', 1)]),
      cancelado('c1', 'i2', '2026-12-05T23:01:00.000Z'),
      status('c1', 'l1', 'em_preparo', '2026-12-05T23:02:00.000Z'),
      status('c1', 'l1', 'em_entrega', '2026-12-05T23:12:00.000Z'),
      status('c1', 'l1', 'finalizado', '2026-12-05T23:22:00.000Z'),
      fechada('c1', '2026-12-05T23:50:00.000Z', [{ itemId: 'i1', precos: [1000] }]),
    ]];
    const s = salao(comandas, vendasDoPeriodo(comandas).vendas);
    expect(s.canceladosDepoisDePronto).toEqual([]);
    expect(s.pratosEsperando).toEqual([]);
    expect(s.tempos.balcaoMinutos).toBe(10);
  });

  it('sem nenhum lote da cozinha, os tempos da cozinha e do balcão ficam null', () => {
    const comandas = [[
      aberta('c1', '2026-12-05T22:50:00.000Z'),
      lote('c1', 'l1', '2026-12-05T23:00:00.000Z', [item('i1', 'cerveja', 1)], null),
      status('c1', 'l1', 'finalizado', '2026-12-05T23:22:00.000Z'),
      fechada('c1', '2026-12-05T23:50:00.000Z', [{ itemId: 'i1', precos: [1000] }]),
    ]];
    const s = salao(comandas, vendasDoPeriodo(comandas).vendas);
    expect(s.tempos).toEqual({ cozinhaMinutos: null, balcaoMinutos: null, mesaMinutos: 60 });
    expect(s.ritmoMinutos).toBeNull();
  });
});

describe('salao: o movimento, o ritmo e o pico (Review Focus 4)', () => {
  /** `k` comandas de mesa (2 mesas), abertas às 20h (Brasília) e a última às 21h. */
  function comandas(k: number): Evento[][] {
    return Array.from({ length: k }, (_, j) => {
      const c = `c${j}`;
      const abre = j === k - 1 ? '2026-12-06T00:05:00.000Z' : '2026-12-05T23:05:00.000Z';
      return [
        aberta(c, abre, j % 2 === 0 ? 'm1' : 'm2'),
        lote(c, `l${j}`, abre, [item(`i${j}`, 'cerveja', 1)], null),
        fechada(c, '2026-12-06T01:00:00.000Z', [{ itemId: `i${j}`, precos: [1000] }]),
      ];
    });
  }

  it('com 19 comandas não mostra pico', () => {
    const cs = comandas(19);
    const s = salao(cs, vendasDoPeriodo(cs).vendas);
    expect(s.pico).toBeNull();
    expect(s.movimento).toEqual({ mesas: 2, clientes: 19, giro: 9.5, giradoCentavos: 19000 });
  });

  it('com 20 comandas, a hora certa (no fuso da loja) e a lista por hora', () => {
    const cs = comandas(20);
    const s = salao(cs, vendasDoPeriodo(cs).vendas);
    expect(s.pico).toEqual({ deHora: 20, ateHora: 21, porHora: [{ hora: 20, comandas: 19 }, { hora: 21, comandas: 1 }] });
    expect(s.movimento).toEqual({ mesas: 2, clientes: 20, giro: 10, giradoCentavos: 20000 });
  });

  it('balcão não entra no movimento; o ritmo é a média entre lançamentos da mesma comanda', () => {
    const cs = [
      [
        aberta('c1', '2026-12-05T23:00:00.000Z'),
        lote('c1', 'a', '2026-12-05T23:00:00.000Z', [item('i1', 'cerveja', 1)], null),
        lote('c1', 'b', '2026-12-05T23:10:00.000Z', [item('i2', 'cerveja', 1)], null),
        lote('c1', 'c', '2026-12-05T23:30:00.000Z', [item('i3', 'cerveja', 1)], null),
        fechada('c1', '2026-12-05T23:40:00.000Z', [{ itemId: 'i1', precos: [1000] }, { itemId: 'i2', precos: [1000] }, { itemId: 'i3', precos: [1000] }]),
      ],
      [
        aberta('c2', '2026-12-05T23:00:00.000Z', null),
        lote('c2', 'd', '2026-12-05T23:00:00.000Z', [item('i4', 'cerveja', 1)], null),
        fechada('c2', '2026-12-05T23:05:00.000Z', [{ itemId: 'i4', precos: [3000] }]),
      ],
    ];
    const s = salao(cs, vendasDoPeriodo(cs).vendas);
    expect(s.movimento).toEqual({ mesas: 1, clientes: 1, giro: 1, giradoCentavos: 3000 });
    expect(s.ritmoMinutos).toBe(15);
    expect(s.tempos.mesaMinutos).toBe(40);
  });

  it('sem mesas: giro null', () => {
    const s = salao([], []);
    expect(s.movimento).toEqual({ mesas: 0, clientes: 0, giro: null, giradoCentavos: 0 });
    expect(s.tempos).toEqual({ cozinhaMinutos: null, balcaoMinutos: null, mesaMinutos: null });
  });
});

describe('garcons', () => {
  it('quem lançou (unidades e R$ do lançamento), levou (cada lote uma vez) e fechou', () => {
    const comandas = [comandaDoFoco3()];
    const vendas = vendasDoPeriodo(comandas).vendas;
    const g = garcons(comandas, vendas);
    expect(g).toEqual([
      { pessoaId: 'ana', itensUnidades: 4, itensCentavos: 9000, pedidosLevados: 0, comandasFechadas: 0, fechadoCentavos: 0 },
      { pessoaId: 'caio', itensUnidades: 0, itensCentavos: 0, pedidosLevados: 0, comandasFechadas: 1, fechadoCentavos: 9000 },
      // em_entrega e finalizado do mesmo lote contam um pedido
      { pessoaId: 'bia', itensUnidades: 0, itensCentavos: 0, pedidosLevados: 1, comandasFechadas: 0, fechadoCentavos: 0 },
    ]);
  });

  it('o item cancelado não conta como lançado', () => {
    const comandas = [comandaDoFoco3(true)];
    const g = garcons(comandas, vendasDoPeriodo(comandas).vendas);
    expect(g.find((x) => x.pessoaId === 'ana')).toMatchObject({ itensUnidades: 3, itensCentavos: 7000 });
  });
});

// ---------------------------------------------------------------- estoque

const insumo = (id: string, over: Partial<Insumo> = {}): Insumo => ({ id, lojaId: 'L1', nome: id.toUpperCase(), unidade: 'un', tipo: 'simples',
  volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-12-01T00:00:00.000Z', ...over });
const mov = (insumoId: string, tipo: Movimento['tipo'], quantidade: number, criadoEm: string, over: Partial<Movimento> = {}): Movimento => ({
  id: `m${++n}`, lojaId: 'L1', insumoId, parte: 'principal', quantidade, tipo, custoUnitarioCentavos: null, custoTotalCentavos: null,
  referencia: null, aparelho: 'cx', criadoEm, ...over,
});

describe('estoqueParado (Review Focus 7)', () => {
  const AGORA = '2026-12-09T15:00:00.000Z';
  const periodo = { de: '2026-11-10T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z' };

  it('com saldo e sem venda em 30 dias entra (saldo × custo médio); o que vendeu ontem não', () => {
    const insumos = [insumo('arroz'), insumo('carne'), insumo('vazio'), insumo('vinho', { tipo: 'garrafa', volumeMl: 750 })];
    const saldos = new Map([
      ['arroz', { insumoId: 'arroz', principal: 4, abertaMl: 0 }],
      ['carne', { insumoId: 'carne', principal: 10, abertaMl: 0 }],
      ['vazio', { insumoId: 'vazio', principal: 0, abertaMl: 0 }],
      ['vinho', { insumoId: 'vinho', principal: 2, abertaMl: 375 }],
    ]);
    const custos = new Map([['arroz', 250], ['carne', 3000], ['vazio', 100], ['vinho', 6000]]);
    const vendas = [
      mov('arroz', 'venda', -1, '2026-10-01T15:00:00.000Z'),
      mov('carne', 'venda', -1, '2026-12-08T15:00:00.000Z'),
      // devolução de cancelamento (venda com sinal contrário) e venda de teste não são saída por venda
      mov('vinho', 'venda', 1, '2026-12-01T15:00:00.000Z'),
      mov('vinho', 'venda', -1, '2026-12-02T15:00:00.000Z', { referencia: 'teste:x' }),
    ];
    const r = estoqueParado(insumos, saldos, (id) => custos.get(id) ?? 0, vendas, periodo, AGORA);
    expect(r.linhas).toEqual([
      { insumoId: 'vinho', nome: 'VINHO', unidade: 'un', saldo: { insumoId: 'vinho', principal: 2, abertaMl: 375 }, valorCentavos: 15000,
        ultimaVendaEm: null, diasSemVender: null },
      { insumoId: 'arroz', nome: 'ARROZ', unidade: 'un', saldo: { insumoId: 'arroz', principal: 4, abertaMl: 0 }, valorCentavos: 1000,
        ultimaVendaEm: '2026-10-01T15:00:00.000Z', diasSemVender: 69 },
    ]);
    expect(r.paradoCentavos).toBe(16000);
  });
});

describe('ajustesDeEstoque', () => {
  it('perda com motivo, ajuste de contagem (+/−) e abertura de garrafa, ao custo médio', () => {
    const insumos = new Map([['carne', insumo('carne')], ['vinho', insumo('vinho', { tipo: 'garrafa', volumeMl: 750 })]]);
    const custos = new Map([['carne', 3000], ['vinho', 6000]]);
    const movimentos = [
      mov('carne', 'entrada', 10, '2026-12-01T15:00:00.000Z'),
      mov('carne', 'perda', -1, '2026-12-02T15:00:00.000Z', { referencia: 'perda:Estragou' }),
      mov('carne', 'ajuste_contagem', -0.5, '2026-12-03T15:00:00.000Z', { referencia: 'cont1' }),
      mov('carne', 'ajuste_contagem', 2, '2026-12-03T15:00:00.000Z', { referencia: 'cont1' }),
      mov('vinho', 'abertura_garrafa', -1, '2026-12-04T15:00:00.000Z'),
      mov('vinho', 'abertura_garrafa', 750, '2026-12-04T15:00:00.000Z', { parte: 'aberta' }),
      mov('vinho', 'perda', -150, '2026-12-04T16:00:00.000Z', { parte: 'aberta', referencia: 'perda:Quebrou' }),
    ];
    const r = ajustesDeEstoque(movimentos, insumos, (id) => custos.get(id) ?? 0);
    expect(r.linhas.map((l) => [l.tipo, l.insumoId, l.quantidade, l.valorCentavos, l.motivo])).toEqual([
      ['perda', 'carne', -1, -3000, 'Estragou'],
      ['ajuste_contagem', 'carne', -0.5, -1500, null],
      ['ajuste_contagem', 'carne', 2, 6000, null],
      ['abertura_garrafa', 'vinho', -1, -6000, null],
      ['abertura_garrafa', 'vinho', 750, 6000, null],
      ['perda', 'vinho', -150, -1200, 'Quebrou'],
    ]);
    expect(r.linhas[0]).toMatchObject({ nome: 'CARNE', aparelho: 'cx', em: '2026-12-02T15:00:00.000Z', parte: 'principal' });
    expect(r).toMatchObject({ perdasCentavos: 4200, ajustesContagemCentavos: 4500 });
  });
});

// ---------------------------------------------------------------- dinheiro

const movFin = (valor: number, categoria: string, origem: MovimentoFinanceiro['origem'], em: string, descricao = categoria): MovimentoFinanceiro => ({
  em, descricao, categoria, origem, valorCentavos: valor, vendaCentavos: valor > 0 ? valor : 0, forma: 'pix', ref: {},
});

describe('centralDeCustos', () => {
  it('saídas por categoria, com %; as compras de fornecedor entram como "Mercadoria (compras)"', () => {
    const r = centralDeCustos([
      movFin(10000, 'Vendas', 'caixa', '2026-12-05T20:00:00.000Z'),
      movFin(-2000, 'Energia', 'financeiro', '2026-12-05T20:00:00.000Z'),
      movFin(-5000, 'Mercadoria', 'fornecedores', '2026-12-06T20:00:00.000Z', 'Compra – Atacadão'),
      movFin(-1000, 'Energia', 'financeiro', '2026-12-07T20:00:00.000Z'),
      movFin(-2000, 'Aluguel', 'financeiro', '2026-12-07T20:00:00.000Z'),
    ]);
    expect(CATEGORIA_COMPRAS).toBe('Mercadoria (compras)');
    expect(r.totalCentavos).toBe(10000);
    expect(r.categorias.map((c) => [c.categoria, c.valorCentavos, c.centesimos, c.lancamentos.length])).toEqual([
      ['Mercadoria (compras)', 5000, 5000, 1], ['Energia', 3000, 3000, 2], ['Aluguel', 2000, 2000, 1],
    ]);
    expect(r.categorias[0]!.lancamentos[0]).toMatchObject({ descricao: 'Compra – Atacadão', valorCentavos: 5000 });
  });
});

describe('dre (Review Focus 5)', () => {
  it('bruto 100, descontos 10, CMV 30, taxas 2, Energia 20, compra de mercadoria 50 → Resultado 38', () => {
    const movimentos = [
      movFin(-2000, 'Energia', 'financeiro', '2026-12-05T20:00:00.000Z'),
      movFin(-5000, 'Mercadoria', 'fornecedores', '2026-12-06T20:00:00.000Z'),
    ];
    const despesas = despesasDoDre(movimentos);
    expect(despesas).toEqual([{ categoria: 'Energia', valorCentavos: 2000 }]);
    const r = dre({ brutoCentavos: 10000, descontosCentavos: 1000, cmvCentavos: 3000, taxasCentavos: 200, despesas, consumoInternoCustoCentavos: 0 });
    expect(r).toEqual({
      receitaBrutaCentavos: 10000, descontosCentavos: 1000, receitaLiquidaCentavos: 9000, cmvCentavos: 3000,
      lucroBrutoCentavos: 6000, margemBrutaCentesimos: 6667, taxasCentavos: 200,
      despesas: [{ categoria: 'Energia', valorCentavos: 2000 }], despesasCentavos: 2000,
      resultadoCentavos: 3800, resultadoCentesimos: 4222, consumoInternoCustoCentavos: 0,
    });
  });

  it('o consumo interno a custo entra no resultado, depois das taxas', () => {
    const r = dre({ brutoCentavos: 10000, descontosCentavos: 1000, cmvCentavos: 3000, taxasCentavos: 200,
      despesas: [{ categoria: 'Energia', valorCentavos: 2000 }], consumoInternoCustoCentavos: 400 });
    expect(r).toMatchObject({ lucroBrutoCentavos: 6000, consumoInternoCustoCentavos: 400, resultadoCentavos: 3400, resultadoCentesimos: 3778 });
  });

  it('a categoria Mercadoria do Financeiro também fica fora das despesas; sem receita, % null', () => {
    expect(despesasDoDre([movFin(-700, 'Mercadoria', 'financeiro', '2026-12-05T20:00:00.000Z'), movFin(500, 'Vendas', 'caixa', '2026-12-05T20:00:00.000Z')]))
      .toEqual([]);
    const r = dre({ brutoCentavos: 0, descontosCentavos: 0, cmvCentavos: 0, taxasCentavos: 0, despesas: [{ categoria: 'Aluguel', valorCentavos: 100 }], consumoInternoCustoCentavos: 0 });
    expect(r).toMatchObject({ resultadoCentavos: -100, resultadoCentesimos: null, margemBrutaCentesimos: null });
  });
});

describe('fluxoDeCaixa', () => {
  it('cards, por dia com saldo acumulado e o Previsto do período', () => {
    const r = fluxoDeCaixa([
      // movimentosDoPeriodo vem do mais novo para o mais antigo
      movFin(-3000, 'Energia', 'financeiro', '2026-12-06T20:00:00.000Z'),
      movFin(1000, 'Vendas', 'caixa', '2026-12-06T02:00:00.000Z'), // 05/12 23:00 em Brasília
      movFin(-500, 'Gás', 'financeiro', '2026-12-05T20:00:00.000Z'),
      movFin(4000, 'Vendas', 'caixa', '2026-12-05T15:00:00.000Z'),
    ], {
      aReceber: [
        { vencimento: '2026-12-20', saldoCentavos: 1500, descricao: 'Evento', categoria: 'Vendas', origem: 'financeiro' },
        { vencimento: '2027-01-02', saldoCentavos: 9999, descricao: 'Fora', categoria: 'Vendas', origem: 'financeiro' },
      ],
      aPagar: [
        { vencimento: '2026-12-01', saldoCentavos: 800, descricao: 'Aluguel', categoria: 'Aluguel', origem: 'recorrente' },
        { vencimento: '2026-11-30', saldoCentavos: 9999, descricao: 'Antes', categoria: 'Outros', origem: 'financeiro' },
      ],
    }, '2026-12-01', '2026-12-31');
    expect(r.resumo).toEqual({ entradasCentavos: 5000, saidasCentavos: 3500, saldoCentavos: 1500 });
    expect(r.dias).toEqual([
      { dia: '2026-12-05', entradasCentavos: 5000, saidasCentavos: 500, saldoCentavos: 4500, acumuladoCentavos: 4500 },
      { dia: '2026-12-06', entradasCentavos: 0, saidasCentavos: 3000, saldoCentavos: -3000, acumuladoCentavos: 1500 },
    ]);
    expect(r.previsto.aReceber.map((p) => p.descricao)).toEqual(['Evento']);
    expect(r.previsto.aPagar.map((p) => p.descricao)).toEqual(['Aluguel']);
    expect(r.previsto).toMatchObject({ aReceberCentavos: 1500, aPagarCentavos: 800, saldoCentavos: 700 });
  });
});
