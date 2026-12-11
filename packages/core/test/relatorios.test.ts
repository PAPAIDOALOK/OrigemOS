import { describe, expect, it } from 'vitest';
import {
  consumoInterno, definicoesDeTaxas, descontosDoPeriodo, operadoresDeCaixa, periodoRelatorio, porFormaDePagamento,
  resumoSessao, taxaDe, taxasDoPeriodo, taxasVigentes, vendasDoPeriodo, vendasPorProduto,
  type Evento, type FormaPagamento, type ItemLancado,
} from '../src';

// ---------------------------------------------------------------- período

describe('periodoRelatorio', () => {
  const AGORA = '2026-12-09T15:00:00.000Z'; // 09/12 12:00 em São Paulo

  it('Este mês, Mês passado e Últimos 7 dias pelos dias da loja', () => {
    expect(periodoRelatorio('este_mes', AGORA, null)).toMatchObject({
      de: '2026-12-01T03:00:00.000Z', ate: '2027-01-01T03:00:00.000Z', diaDe: '2026-12-01', diaAte: '2026-12-31' });
    expect(periodoRelatorio('mes_passado', AGORA, null)).toMatchObject({
      de: '2026-11-01T03:00:00.000Z', ate: '2026-12-01T03:00:00.000Z', diaDe: '2026-11-01', diaAte: '2026-11-30' });
    expect(periodoRelatorio('ultimos_7', AGORA, null)).toMatchObject({
      de: '2026-12-03T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z', diaDe: '2026-12-03', diaAte: '2026-12-09' });
  });

  it('Hoje, Ontem, Últimos 14 e 30 dias', () => {
    expect(periodoRelatorio('hoje', AGORA, null)).toMatchObject({ de: '2026-12-09T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z' });
    expect(periodoRelatorio('ontem', AGORA, null)).toMatchObject({ de: '2026-12-08T03:00:00.000Z', ate: '2026-12-09T03:00:00.000Z' });
    expect(periodoRelatorio('ultimos_14', AGORA, null)).toMatchObject({ de: '2026-11-26T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z' });
    expect(periodoRelatorio('ultimos_30', AGORA, null)).toMatchObject({ de: '2026-11-10T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z' });
  });

  it('o dia é o da loja: 01/12 às 02:00 UTC ainda é 30/11 em São Paulo', () => {
    const p = periodoRelatorio('este_mes', '2026-12-01T02:00:00.000Z', null);
    expect(p).toMatchObject({ de: '2026-11-01T03:00:00.000Z', ate: '2026-12-01T03:00:00.000Z' });
  });

  it('Máximo vai do dia (da loja) do primeiro evento até hoje', () => {
    // 15/03 01:00 UTC = 14/03 22:00 em São Paulo
    expect(periodoRelatorio('maximo', AGORA, '2026-03-15T01:00:00.000Z')).toMatchObject({
      de: '2026-03-14T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z', diaDe: '2026-03-14', diaAte: '2026-12-09' });
    // sem nenhum evento: só hoje
    expect(periodoRelatorio('maximo', AGORA, null)).toMatchObject({ de: '2026-12-09T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z' });
  });

  it('Personalizado: o fim é inclusivo e a ordem dos cliques não importa', () => {
    expect(periodoRelatorio({ de: '2026-11-10', ate: '2026-11-12' }, AGORA, null)).toEqual({
      chave: 'personalizado', de: '2026-11-10T03:00:00.000Z', ate: '2026-11-13T03:00:00.000Z', diaDe: '2026-11-10', diaAte: '2026-11-12' });
    expect(periodoRelatorio({ de: '2026-11-12', ate: '2026-11-10' }, AGORA, null)).toMatchObject({
      de: '2026-11-10T03:00:00.000Z', ate: '2026-11-13T03:00:00.000Z' });
    expect(periodoRelatorio({ de: '2026-11-10', ate: '2026-11-10' }, AGORA, null)).toMatchObject({
      de: '2026-11-10T03:00:00.000Z', ate: '2026-11-11T03:00:00.000Z' });
  });

  it('data inválida no personalizado é erro', () => {
    expect(() => periodoRelatorio({ de: '2026-02-30', ate: '2026-03-01' }, AGORA, null)).toThrow();
  });

  it('chave de período desconhecida é erro (não vira Mês passado)', () => {
    expect(() => periodoRelatorio('semana_que_vem' as never, AGORA, null)).toThrow('Período inválido');
  });
});

// ---------------------------------------------------------------- eventos de teste

const T = '2026-12-05T20:00:00.000Z';
let n = 0;
const base = (comandaId: string | null, criadoEm = T, pessoaId = 'ana', sessaoId: string | null = 's1') =>
  ({ id: `e${++n}`, lojaId: 'L1', comandaId, sessaoId, pessoaId, aparelho: 'cx', criadoEm });
const item = (id: string, produtoId: string, quantidade: number, over: Partial<ItemLancado> = {}): ItemLancado => ({
  id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: 0, promocao: null, combo: null, acrescimoCentavos: 0 }, ...over,
});
const aberta = (c: string, extra: Record<string, unknown> = {}): Evento =>
  ({ ...base(c, '2026-12-05T19:00:00.000Z'), tipo: 'comanda_aberta', mesaId: 'm1', cartao: null, ...extra }) as Evento;
const lancados = (c: string, itens: ItemLancado[], pessoaId = 'ana'): Evento =>
  ({ ...base(c, '2026-12-05T19:10:00.000Z', pessoaId), tipo: 'itens_lancados', loteId: `l-${c}-${n}`, itens }) as Evento;
const fechada = (c: string, linhas: { itemId: string; unidades: { precoCentavos: number; reducaoCentavos?: number }[] }[], quando = T, pessoaId = 'ana'): Evento =>
  ({ ...base(c, quando, pessoaId), tipo: 'comanda_fechada',
    totalCentavos: linhas.reduce((t, l) => t + l.unidades.reduce((s, u) => s + u.precoCentavos - (u.reducaoCentavos ?? 0), 0), 0),
    linhasFinais: linhas.map((l) => ({ itemId: l.itemId, unidades: l.unidades.map((u) => ({ ...u, regra: 'Normal' })) })) }) as Evento;
const pago = (c: string, id: string, forma: FormaPagamento, valor: number,
  extra: Record<string, unknown> = {}, quando = T): Evento =>
  ({ ...base(c, quando), tipo: 'pagamento', pagamentoId: id, forma, valorCentavos: valor, recebidoCentavos: null, itens: [], ...extra }) as Evento;
const estorno = (c: string, id: string): Evento => ({ ...base(c), tipo: 'pagamento_estornado', pagamentoId: id, motivo: 'errado' }) as Evento;
const desconto = (c: string, id: string, itemId: string, centavos: number[], extra: Record<string, unknown> = {}): Evento =>
  ({ ...base(c, '2026-12-05T19:30:00.000Z', 'ana'), tipo: 'desconto_aplicado', descontoId: id, alvo: 'conta', itemId: null, motivo: 'Cliente fiel',
    gerenteId: 'gil', reducoes: [{ itemId, centavosPorUnidade: centavos }], ...extra }) as Evento;

/** As quatro comandas do Review Focus 1. */
function cenarioVenda(): Evento[][] {
  // R$ 50 com desconto de R$ 5: fecha em R$ 45
  const c1 = [aberta('c1'), lancados('c1', [item('i1', 'picanha', 1)]), desconto('c1', 'd1', 'i1', [500]),
    pago('c1', 'p1', 'pix', 4500), fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 5000, reducaoCentavos: 500 }] }])];
  // cancelada
  const c2 = [aberta('c2'), lancados('c2', [item('i2', 'picanha', 1)]),
    { ...base('c2'), tipo: 'comanda_cancelada', motivo: 'x', gerenteId: 'gil' } as Evento];
  // reaberta e fechada de novo em R$ 30 (o crédito foi estornado; pago no débito)
  const c3 = [aberta('c3', { mesaId: null, balcao: true }), lancados('c3', [item('i3', 'cerveja', 3)]),
    pago('c3', 'p3a', 'credito', 2000, {}, '2026-12-05T19:40:00.000Z'),
    fechada('c3', [{ itemId: 'i3', unidades: [{ precoCentavos: 1000 }, { precoCentavos: 1000 }] }], '2026-12-05T19:45:00.000Z'),
    { ...base('c3'), tipo: 'comanda_reaberta', motivo: 'faltou', gerenteId: 'gil' } as Evento,
    estorno('c3', 'p3a'), pago('c3', 'p3b', 'debito', 3000),
    fechada('c3', [{ itemId: 'i3', unidades: [{ precoCentavos: 1000 }, { precoCentavos: 1000 }, { precoCentavos: 1000 }] }], '2026-12-05T21:00:00.000Z', 'bia')];
  // R$ 20, metade consumo da casa
  const c4 = [aberta('c4', { mesaId: null, nome: 'João', numero: 24 }), lancados('c4', [item('i4', 'cerveja', 2)]),
    pago('c4', 'p4a', 'fiado', 1000, { devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' }),
    pago('c4', 'p4b', 'fiado', 1000, { devedor: { tipo: 'cliente', id: 'k1' } }),
    fechada('c4', [{ itemId: 'i4', unidades: [{ precoCentavos: 1000 }, { precoCentavos: 1000 }] }], '2026-12-05T22:00:00.000Z')];
  return [c1, c2, c3, c4];
}

// ---------------------------------------------------------------- vendas

describe('vendasDoPeriodo', () => {
  it('Review Focus 1: Vendido 85, 3 vendas, ticket 28,33, consumo interno 10 e descontos 5', () => {
    const r = vendasDoPeriodo(cenarioVenda());
    expect(r.resumo).toMatchObject({
      vendidoCentavos: 8500, vendas: 3, ticketMedioCentavos: 2833, consumoInternoCentavos: 1000, descontosCentavos: 500,
      brutoCentavos: 9000,
    });
    expect(r.vendas.map((v) => [v.comandaId, v.vendidoCentavos])).toEqual([['c1', 4500], ['c3', 3000], ['c4', 1000]]);
    expect(r.vendas.map((v) => v.numero)).toEqual([1, 2, 3]);
    expect(r.porta).toEqual({ balcao: { valorCentavos: 8500, vendas: 3 }, lojaOnline: { valorCentavos: 0, pedidos: 0 } });
  });

  it('a porta Loja online soma as comandas de Entrega e Retirada; o Balcão fica com as da casa', () => {
    const online = [aberta('o1', { mesaId: null, nome: 'Ana', numero: 1, online: { tipo: 'entrega', pedidoNuvemId: 'n1', numero: 7, telefone: '11999990000',
        endereco: null, pagamento: { forma: 'pix', trocoParaCentavos: null }, taxaCentavos: 500, de: '' } }),
      lancados('o1', [item('io', 'picanha', 1)], 'cliente-online'), pago('o1', 'po', 'pix', 2500),
      fechada('o1', [{ itemId: 'io', unidades: [{ precoCentavos: 2500 }] }], '2026-12-05T23:00:00.000Z')];
    const r = vendasDoPeriodo([...cenarioVenda(), online]);
    expect(r.vendas.find((v) => v.comandaId === 'o1')?.tipo).toBe('entrega');
    expect(r.porta).toEqual({ balcao: { valorCentavos: 8500, vendas: 3 }, lojaOnline: { valorCentavos: 2500, pedidos: 1 } });
    expect(r.resumo.vendidoCentavos).toBe(11000);
  });

  it('cada venda traz o tipo, quem fechou, os itens com quem lançou e as formas', () => {
    const [v1, v3, v4] = vendasDoPeriodo(cenarioVenda()).vendas;
    expect(v1).toMatchObject({ tipo: 'mesa', mesaId: 'm1', fechadaPor: 'ana', brutoCentavos: 5000, descontoCentavos: 500,
      formas: [{ forma: 'pix', valorCentavos: 4500 }] });
    expect(v1!.itens).toEqual([expect.objectContaining({ itemId: 'i1', produtoId: 'picanha', lancadoPor: 'ana', quantidade: 1, unidades: 1,
      brutoCentavos: 5000, descontoCentavos: 500, vendidoCentavos: 4500 })]);
    // a reaberta conta só o último fechamento, e o pagamento estornado não entra nas formas
    expect(v3).toMatchObject({ tipo: 'balcao', fechadaPor: 'bia', fechadaEm: '2026-12-05T21:00:00.000Z', unidades: 3,
      formas: [{ forma: 'debito', valorCentavos: 3000 }] });
    // a parte da casa sai das formas (vai para Consumo interno); o fiado do cliente fica
    expect(v4).toMatchObject({ tipo: 'comanda', nome: 'João', numeroNome: 24, consumoInternoCentavos: 1000,
      formas: [{ forma: 'fiado', valorCentavos: 1000 }] });
  });

  it('consumo da equipe também sai do vendido', () => {
    const c = [aberta('c1'), lancados('c1', [item('i1', 'cerveja', 2)]),
      pago('c1', 'p1', 'fiado', 1000, { devedor: { tipo: 'equipe', id: 'bia' } }), pago('c1', 'p2', 'pix', 1000),
      fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 1000 }, { precoCentavos: 1000 }] }])];
    expect(vendasDoPeriodo([c]).resumo).toMatchObject({ vendidoCentavos: 1000, vendas: 1, consumoInternoCentavos: 1000 });
  });

  it('comanda toda em consumo da casa não é venda', () => {
    const c = [aberta('c1'), lancados('c1', [item('i1', 'cerveja', 1)]),
      pago('c1', 'p1', 'fiado', 1000, { devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' }),
      fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 1000 }] }])];
    expect(vendasDoPeriodo([c]).resumo).toMatchObject({ vendidoCentavos: 0, vendas: 0, ticketMedioCentavos: 0, consumoInternoCentavos: 1000 });
  });

  it('item cancelado fica de fora', () => {
    const c = [aberta('c1'), lancados('c1', [item('i1', 'cerveja', 1), item('i2', 'picanha', 1)]),
      { ...base('c1'), tipo: 'item_cancelado', itemId: 'i2', motivo: 'x', gerenteId: 'gil' } as Evento,
      fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 1000 }] }, { itemId: 'i2', unidades: [{ precoCentavos: 5000 }] }])];
    expect(vendasDoPeriodo([c]).resumo).toMatchObject({ vendidoCentavos: 1000, unidades: 1 });
  });

  it('Unidades vendidas: um combo de 3 itens conta 3 unidades', () => {
    const combo = item('i1', 'combo', 1, {
      retrato: { precoBaseCentavos: 3000, promocao: null, acrescimoCentavos: 0,
        combo: { componentes: [{ produtoId: 'cerveja', quantidade: 2 }, { produtoId: 'batata', quantidade: 1 }], utensilios: [] } },
      escolhasCombo: [{ produtoId: 'cerveja', escolhas: {} }, { produtoId: 'cerveja', escolhas: {} }, { produtoId: 'batata', escolhas: {} }],
    });
    const c = [aberta('c1'), lancados('c1', [combo, item('i2', 'picanha', 1)]),
      fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 3000 }] }, { itemId: 'i2', unidades: [{ precoCentavos: 5000 }] }])];
    const r = vendasDoPeriodo([c]);
    expect(r.resumo.unidades).toBe(4);
    expect(r.vendas[0]!.itens[0]).toMatchObject({ quantidade: 1, unidades: 3 });
  });
});

describe('vendasPorProduto', () => {
  it('agrupa por produto com unidades, vendido, custo e margem; ordena por vendido', () => {
    const { vendas } = vendasDoPeriodo(cenarioVenda());
    const custos = new Map([['i1', 2000], ['i3', 300], ['i4', 300]]);
    const r = vendasPorProduto(vendas, (i) => custos.get(i.itemId) ?? 0,
      new Map([['picanha', { nome: 'Picanha', categoria: 'Porções' }], ['cerveja', { nome: 'Cerveja', categoria: 'Bar' }]]));
    expect(r.produtos).toEqual([
      { produtoId: 'picanha', nome: 'Picanha', categoria: 'Porções', quantidade: 1, unidades: 1, vendidoCentavos: 4500,
        custoCentavos: 2000, margemCentavos: 2500, margemCentesimos: 5556 },
      // cerveja: 3 unidades (c3) + 2 (c4, metade da casa: o custo também vai pela metade)
      { produtoId: 'cerveja', nome: 'Cerveja', categoria: 'Bar', quantidade: 5, unidades: 5, vendidoCentavos: 4000,
        custoCentavos: 1200, margemCentavos: 2800, margemCentesimos: 7000 },
    ]);
    expect(r.resumo).toEqual({ produtos: 2, unidades: 6, vendidoCentavos: 8500, custoCentavos: 3200, margemCentavos: 5300 });
  });
});

describe('porFormaDePagamento', () => {
  it('estorno não soma (mas aparece), fiado fica separado e o consumo da casa não entra', () => {
    const r = porFormaDePagamento(vendasDoPeriodo(cenarioVenda()).vendas);
    expect(r.formas).toEqual({
      dinheiro: { valorCentavos: 0, quantidade: 0 }, pix: { valorCentavos: 4500, quantidade: 1 },
      debito: { valorCentavos: 3000, quantidade: 1 }, credito: { valorCentavos: 0, quantidade: 0 },
      fiado: { valorCentavos: 1000, quantidade: 1 },
    });
    expect(r.pagamentos.map((p) => [p.pagamentoId, p.forma, p.estornado])).toEqual([
      ['p3a', 'credito', true], ['p1', 'pix', false], ['p3b', 'debito', false], ['p4b', 'fiado', false],
    ]);
  });

  it('o troco é o recebido menos o valor', () => {
    const c = [aberta('c1'), lancados('c1', [item('i1', 'cerveja', 1)]), pago('c1', 'p1', 'dinheiro', 1000, { recebidoCentavos: 5000 }),
      fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 1000 }] }])];
    expect(porFormaDePagamento(vendasDoPeriodo([c]).vendas).pagamentos[0]).toMatchObject({
      comandaId: 'c1', numero: 1, valorCentavos: 1000, recebidoCentavos: 5000, trocoCentavos: 4000, recebidoPor: 'ana' });
  });
});

describe('consumoInterno', () => {
  it('casa e equipe, com quem consumiu, quem liberou, valor ao preço e ao custo', () => {
    const c = [aberta('c9'), lancados('c9', [item('i9', 'cerveja', 2)]),
      pago('c9', 'p9', 'fiado', 1000, { devedor: { tipo: 'equipe', id: 'bia' } }), pago('c9', 'p9b', 'pix', 1000),
      fechada('c9', [{ itemId: 'i9', unidades: [{ precoCentavos: 1000 }, { precoCentavos: 1000 }] }])];
    const r = consumoInterno([...cenarioVenda(), c], () => 300);
    expect(r.casaCentavos).toBe(1000);
    expect(r.equipeCentavos).toBe(1000);
    expect(r.linhas).toEqual([
      expect.objectContaining({ pagamentoId: 'p4a', comandaId: 'c4', tipo: 'casa', pessoaId: null, gerenteId: 'gil', registradoPor: 'ana',
        valorCentavos: 1000, custoCentavos: 300 }),
      expect.objectContaining({ pagamentoId: 'p9', comandaId: 'c9', tipo: 'equipe', pessoaId: 'bia', gerenteId: null,
        valorCentavos: 1000, custoCentavos: 300 }),
    ]);
  });

  it('consumo estornado ou de comanda cancelada não conta', () => {
    const c = [aberta('c1'), lancados('c1', [item('i1', 'cerveja', 1)]),
      pago('c1', 'p1', 'fiado', 1000, { devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' }), estorno('c1', 'p1'),
      pago('c1', 'p2', 'pix', 1000), fechada('c1', [{ itemId: 'i1', unidades: [{ precoCentavos: 1000 }] }])];
    const cancelada = [aberta('c2'), lancados('c2', [item('i2', 'cerveja', 1)]),
      pago('c2', 'p3', 'fiado', 1000, { devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' }),
      { ...base('c2'), tipo: 'comanda_cancelada', motivo: 'x', gerenteId: 'gil' } as Evento];
    expect(consumoInterno([c, cancelada]).linhas).toEqual([]);
  });
});

describe('descontosDoPeriodo', () => {
  it('lista os descontos dados; o removido não conta', () => {
    const c = [aberta('c5'), lancados('c5', [item('i5', 'picanha', 2)], 'bia'),
      desconto('c5', 'd5', 'i5', [500, 500], { pessoaId: 'bia', motivo: 'Aniversário' }),
      desconto('c5', 'd6', 'i5', [100, 100], { motivo: 'Erro' }),
      { ...base('c5'), tipo: 'desconto_removido', descontoId: 'd6', motivo: 'não era' } as Evento,
      fechada('c5', [{ itemId: 'i5', unidades: [{ precoCentavos: 5000, reducaoCentavos: 500 }, { precoCentavos: 5000, reducaoCentavos: 500 }] }])];
    const r = descontosDoPeriodo([...cenarioVenda(), c]);
    expect(r.linhas.map((l) => [l.descontoId, l.comandaId, l.motivo, l.pedidoPor, l.gerenteId, l.valorCentavos])).toEqual([
      ['d1', 'c1', 'Cliente fiel', 'ana', 'gil', 500], ['d5', 'c5', 'Aniversário', 'bia', 'gil', 1000],
    ]);
    expect(r.totalCentavos).toBe(1500);
    expect(r.vendasComDesconto).toBe(2);
    expect(r.porMotivo).toEqual([{ motivo: 'Aniversário', valorCentavos: 1000, quantidade: 1 }, { motivo: 'Cliente fiel', valorCentavos: 500, quantidade: 1 }]);
    expect(r.porGerente).toEqual([{ gerenteId: 'gil', valorCentavos: 1500, quantidade: 2 }]);
  });

  it('comanda paga toda como consumo interno não é venda: o desconto dela não aparece', () => {
    const c = [aberta('c7'), lancados('c7', [item('i7', 'picanha', 1)]),
      desconto('c7', 'd7', 'i7', [500], { motivo: 'Casa' }),
      pago('c7', 'p7', 'fiado', 4500, { devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' }),
      fechada('c7', [{ itemId: 'i7', unidades: [{ precoCentavos: 5000, reducaoCentavos: 500 }] }])];
    const r = descontosDoPeriodo([c]);
    expect(r).toMatchObject({ linhas: [], totalCentavos: 0, vendasComDesconto: 0, porMotivo: [], porGerente: [] });
  });
});

// ---------------------------------------------------------------- caixa

describe('operadoresDeCaixa', () => {
  const sessao = (s: string, pessoa: string, troco: number, dinheiro: number, sangria: number, contado: number | null): Evento[] => [
    { ...base(null, '2026-12-05T12:00:00.000Z', pessoa, s), tipo: 'caixa_aberto', trocoCentavos: troco } as Evento,
    { ...base('cx', T, pessoa, s), tipo: 'pagamento', pagamentoId: `p-${s}`, forma: 'dinheiro', valorCentavos: dinheiro, recebidoCentavos: null, itens: [] } as Evento,
    { ...base(null, T, pessoa, s), tipo: 'sangria', valorCentavos: sangria, motivo: 'banco' } as Evento,
    ...(contado === null ? [] : [{ ...base(null, '2026-12-05T23:00:00.000Z', pessoa, s), tipo: 'caixa_fechado', contadoDinheiroCentavos: contado } as Evento]),
  ];

  it('uma linha por abertura de caixa, com a diferença; cards somam', () => {
    const v = vendasDoPeriodo(cenarioVenda()).vendas;
    const r = operadoresDeCaixa([
      { resumo: resumoSessao(sessao('s1', 'ana', 10000, 2000, 500, 11000)), fechadaEm: '2026-12-05T23:00:00.000Z', vendas: v },
      { resumo: resumoSessao(sessao('s2', 'bia', 5000, 1000, 0, null)), fechadaEm: null, vendas: [] },
    ]);
    expect(r.linhas).toEqual([
      expect.objectContaining({ sessaoId: 's1', operadorId: 'ana', abertaEm: '2026-12-05T12:00:00.000Z', fechadaEm: '2026-12-05T23:00:00.000Z',
        vendas: 3, vendidoCentavos: 8500, sangriasCentavos: 500, suprimentosCentavos: 0, esperadoDinheiroCentavos: 11500,
        contadoDinheiroCentavos: 11000, diferencaCentavos: -500 }),
      expect.objectContaining({ sessaoId: 's2', operadorId: 'bia', fechadaEm: null, vendas: 0, diferencaCentavos: null }),
    ]);
    expect(r.linhas[0]!.porForma.dinheiro).toBe(2000);
    expect(r).toMatchObject({ caixasAbertos: 2, vendidoCentavos: 8500, diferencaTotalCentavos: -500 });
  });
});

describe('taxas da maquininha', () => {
  const definida = (id: string, debito: number, desde: string, criadoEm = T): Evento =>
    ({ ...base(null, criadoEm, 'gil', null), tipo: 'taxas_maquininha_definidas', definicaoId: id, gerenteId: 'gil',
      percentuais: { debito, credito: 300, pix: 0 }, desde }) as Evento;

  it('Review Focus 6: débito 1,99% sobre R$ 100 é R$ 1,99', () => {
    expect(taxaDe(10000, 199)).toBe(199);
    expect(taxaDe(1250, 199)).toBe(25); // 24,875 → 25
    expect(taxaDe(1000, 0)).toBe(0);
  });

  it('a definição nova vale a partir do desde', () => {
    const defs = definicoesDeTaxas([definida('t1', 199, '2026-12-01'), definida('t2', 250, '2026-12-10')]);
    expect(defs[0]).toMatchObject({ definicaoId: 't1', gerenteId: 'gil', desde: '2026-12-01' });
    expect(taxasVigentes(defs, '2026-11-30')).toEqual({ debito: 0, credito: 0, pix: 0 });
    expect(taxasVigentes(defs, '2026-12-09').debito).toBe(199);
    expect(taxasVigentes(defs, '2026-12-10').debito).toBe(250);
    const r = taxasDoPeriodo([
      { forma: 'debito', valorCentavos: 10000, criadoEm: '2026-12-09T15:00:00.000Z', estornado: false },
      { forma: 'debito', valorCentavos: 10000, criadoEm: '2026-12-10T15:00:00.000Z', estornado: false },
      { forma: 'debito', valorCentavos: 10000, criadoEm: '2026-12-10T15:00:00.000Z', estornado: true },
      { forma: 'credito', valorCentavos: 10000, criadoEm: '2026-12-10T15:00:00.000Z', estornado: false },
      { forma: 'dinheiro', valorCentavos: 10000, criadoEm: '2026-12-10T15:00:00.000Z', estornado: false },
      { forma: 'fiado', valorCentavos: 10000, criadoEm: '2026-12-10T15:00:00.000Z', estornado: false },
    ], defs);
    expect(r.porForma).toEqual({
      debito: { recebidoCentavos: 20000, taxaCentavos: 449 }, credito: { recebidoCentavos: 10000, taxaCentavos: 300 },
      pix: { recebidoCentavos: 0, taxaCentavos: 0 },
    });
    expect(r.totalCentavos).toBe(749);
  });

  it('o dia do pagamento é o da loja; com o mesmo desde vale a última gravada', () => {
    const defs = definicoesDeTaxas([definida('t1', 199, '2026-12-10', '2026-12-08T10:00:00.000Z'), definida('t2', 150, '2026-12-10', '2026-12-09T10:00:00.000Z')]);
    expect(taxasVigentes(defs, '2026-12-10').debito).toBe(150);
    // 10/12 01:00 UTC ainda é 09/12 na loja: sem taxa
    expect(taxasDoPeriodo([{ forma: 'debito', valorCentavos: 10000, criadoEm: '2026-12-10T01:00:00.000Z', estornado: false }], defs).totalCentavos).toBe(0);
  });
});
