import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Contexto, Evento, Insumo, ItemLancado, Pessoa, Produto } from '@origem/core';
import {
  definirTaxasMaquininha, driverNodeSqlite, gravarEventos, metricasEstoque, migrar, periodoDoRelatorio, primeiroEventoDaLoja,
  relatorioConsumoInterno, relatorioDescontos, relatorioFormas, relatorioOperadores, relatorioPorProduto, relatorioTaxas,
  relatorioVendas, repo, salvarMesa, salvarPessoa, taxasMaquininha, type SqlDriver,
} from '../src';

const AGORA = '2026-12-09T15:00:00.000Z';
// Este mês de 09/12/2026
const DE = '2026-12-01T03:00:00.000Z';
const ATE = '2027-01-01T03:00:00.000Z';
const T = '2026-12-05T20:00:00.000Z';

const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({ id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA, ...over });
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const comGerente: Autor = { ...caixa, gerente: pessoa({ id: 'gil', nome: 'Gil', gerente: true }) };
const produto = (id: string, nome: string, categoria: string, ficha: Produto['ficha'] = { fixos: [], grupos: [] }): Produto => ({
  id, lojaId: 'L1', nome, categoria, precoCentavos: 100, codigo: null, faixasPreco: [], ficha, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
});
const insumo = (id: string): Insumo => ({ id, lojaId: 'L1', nome: id, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
  estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA });

let db: SqlDriver;
let n = 0;
let agora = AGORA;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const base = (comandaId: string | null, criadoEm = T, pessoaId = 'ana', sessaoId: string | null = 's1') =>
  ({ id: `e${++n}`, lojaId: 'L1', comandaId, sessaoId, pessoaId, aparelho: 'cx', criadoEm });
const item = (id: string, produtoId: string, quantidade: number): ItemLancado => ({
  id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: 0, promocao: null, combo: null, acrescimoCentavos: 0 },
});
const fechada = (c: string, itemId: string, precos: number[], reducoes: number[] = [], quando = T, sessaoId = 's1'): Evento =>
  ({ ...base(c, quando, 'ana', sessaoId), tipo: 'comanda_fechada',
    totalCentavos: precos.reduce((t, p, k) => t + p - (reducoes[k] ?? 0), 0),
    linhasFinais: [{ itemId, unidades: precos.map((p, k) => ({ precoCentavos: p, reducaoCentavos: reducoes[k] ?? 0, regra: 'Normal' })) }] }) as Evento;
const pago = (c: string, id: string, forma: string, valor: number, extra: Record<string, unknown> = {}): Evento =>
  ({ ...base(c), tipo: 'pagamento', pagamentoId: id, forma, valorCentavos: valor, recebidoCentavos: null, itens: [], ...extra }) as Evento;

/** O cenário do Review Focus 1, gravado no banco. */
function gravarCenario(): void {
  gravarEventos(db, [
    { ...base(null, '2026-12-05T12:00:00.000Z'), tipo: 'caixa_aberto', trocoCentavos: 10000 } as Evento,
    // R$ 50 com desconto de R$ 5
    { ...base('c1'), tipo: 'comanda_aberta', mesaId: 'm1', cartao: null } as Evento,
    { ...base('c1'), tipo: 'itens_lancados', loteId: 'l1', itens: [item('i1', 'picanha', 1)] } as Evento,
    { ...base('c1'), tipo: 'desconto_aplicado', descontoId: 'd1', alvo: 'conta', itemId: null, motivo: 'Cliente fiel', gerenteId: 'gil',
      reducoes: [{ itemId: 'i1', centavosPorUnidade: [500] }] } as Evento,
    pago('c1', 'p1', 'debito', 4500),
    fechada('c1', 'i1', [5000], [500]),
    // cancelada
    { ...base('c2'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
    { ...base('c2'), tipo: 'itens_lancados', loteId: 'l2', itens: [item('i2', 'picanha', 1)] } as Evento,
    { ...base('c2'), tipo: 'comanda_cancelada', motivo: 'x', gerenteId: 'gil' } as Evento,
    // fechada em novembro, reaberta e fechada de novo em dezembro por R$ 30
    { ...base('c3', '2026-11-30T20:00:00.000Z'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
    { ...base('c3', '2026-11-30T20:00:00.000Z'), tipo: 'itens_lancados', loteId: 'l3', itens: [item('i3', 'cerveja', 3)] } as Evento,
    fechada('c3', 'i3', [1000, 1000], [], '2026-11-30T21:00:00.000Z'),
    { ...base('c3'), tipo: 'comanda_reaberta', motivo: 'faltou', gerenteId: 'gil' } as Evento,
    pago('c3', 'p3', 'credito', 3000),
    fechada('c3', 'i3', [1000, 1000, 1000]),
    // R$ 20, metade consumo da casa
    { ...base('c4'), tipo: 'comanda_aberta', mesaId: null, cartao: null, nome: 'João', numero: 24 } as Evento,
    { ...base('c4'), tipo: 'itens_lancados', loteId: 'l4', itens: [item('i4', 'cerveja', 2)] } as Evento,
    pago('c4', 'p4a', 'fiado', 1000, { devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' }),
    pago('c4', 'p4b', 'dinheiro', 1000, { recebidoCentavos: 2000 }),
    fechada('c4', 'i4', [1000, 1000]),
    { ...base(null, '2026-12-05T23:00:00.000Z'), tipo: 'caixa_fechado', contadoDinheiroCentavos: 10500 } as Evento,
  ]);
}

beforeEach(() => {
  n = 0;
  agora = AGORA;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarProduto(db, produto('picanha', 'Picanha', 'Porções'));
  repo.salvarProduto(db, produto('cerveja', 'Cerveja', 'Bar'));
  salvarPessoa(db, pessoa(), null);
  salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: true }), null);
  salvarMesa(db, { id: 'm1', lojaId: 'L1', numero: 7, nome: null, ativo: true, atualizadoEm: AGORA });
});

describe('período', () => {
  it('Máximo vai desde o primeiro evento da loja', () => {
    expect(primeiroEventoDaLoja(db, 'L1')).toBeNull();
    gravarCenario();
    expect(primeiroEventoDaLoja(db, 'L1')).toBe('2026-11-30T20:00:00.000Z');
    expect(periodoDoRelatorio(db, 'L1', 'maximo', AGORA)).toMatchObject({ de: '2026-11-30T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z' });
    expect(periodoDoRelatorio(db, 'L1', 'este_mes', AGORA)).toMatchObject({ de: DE, ate: ATE });
  });
});

describe('relatorioVendas', () => {
  it('Review Focus 1 pelo banco: Vendido 85, 3 vendas, ticket 28,33, consumo 10, descontos 5', () => {
    gravarCenario();
    const r = relatorioVendas(db, 'L1', DE, ATE);
    expect(r.resumo).toMatchObject({ vendidoCentavos: 8500, vendas: 3, ticketMedioCentavos: 2833, consumoInternoCentavos: 1000, descontosCentavos: 500 });
    expect(r.vendas.map((v) => v.comandaId)).toEqual(['c1', 'c3', 'c4']);
    expect(r.nomes).toMatchObject({ pessoas: { ana: 'Ana', gil: 'Gil' }, mesas: { m1: 7 }, produtos: { picanha: 'Picanha', cerveja: 'Cerveja' } });
    // a reaberta não conta em novembro (o último fechamento é de dezembro)
    expect(relatorioVendas(db, 'L1', '2026-11-01T03:00:00.000Z', DE).resumo.vendas).toBe(0);
  });

  it('o Nº da venda é a ordem dela na história da loja (não a posição no período); as formas usam o mesmo número', () => {
    // uma venda em novembro, antes de tudo: é a 1ª da loja
    gravarEventos(db, [
      { ...base('c0', '2026-11-20T20:00:00.000Z'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
      { ...base('c0', '2026-11-20T20:00:00.000Z'), tipo: 'itens_lancados', loteId: 'l0', itens: [item('i0', 'cerveja', 1)] } as Evento,
      fechada('c0', 'i0', [1000], [], '2026-11-20T21:00:00.000Z'),
    ]);
    gravarCenario();
    expect(relatorioVendas(db, 'L1', '2026-11-01T03:00:00.000Z', DE).vendas.map((v) => [v.comandaId, v.numero])).toEqual([['c0', 1]]);
    // a cancelada (c2) não conta; a reaberta (c3) conta pelo último fechamento
    expect(relatorioVendas(db, 'L1', DE, ATE).vendas.map((v) => [v.comandaId, v.numero])).toEqual([['c1', 2], ['c3', 3], ['c4', 4]]);
    expect(relatorioFormas(db, 'L1', DE, ATE).pagamentos.map((p) => [p.pagamentoId, p.numero])).toEqual([['p1', 2], ['p3', 3], ['p4b', 4]]);
  });

  it('metricasEstoque continua igual (só a casa sai do faturamento)', () => {
    gravarCenario();
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toMatchObject([
      { produtoId: 'picanha', quantidade: 1, faturamentoCentavos: 4500 }, { produtoId: 'cerveja', quantidade: 5, faturamentoCentavos: 4000 },
    ]);
  });
});

describe('relatorioPorProduto', () => {
  it('custo pelos movimentos da baixa de cada item, ao custo médio', () => {
    repo.salvarInsumo(db, insumo('carne'));
    const mov = (over: Record<string, unknown>) => ({ id: `m${++n}`, lojaId: 'L1', insumoId: 'carne', parte: 'principal' as const, quantidade: 1,
      tipo: 'entrada' as const, custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: null, aparelho: 'cx', criadoEm: T, ...over });
    repo.inserirMovimentos(db, [
      mov({ quantidade: 10, custoUnitarioCentavos: 200, custoTotalCentavos: 2000 }),
      mov({ quantidade: -1, tipo: 'venda', referencia: 'i1' }),
    ]);
    gravarCenario();
    const r = relatorioPorProduto(db, 'L1', DE, ATE);
    expect(r.produtos[0]).toMatchObject({ produtoId: 'picanha', nome: 'Picanha', categoria: 'Porções', unidades: 1, vendidoCentavos: 4500,
      custoCentavos: 200, margemCentavos: 4300 });
    expect(r.produtos[1]).toMatchObject({ produtoId: 'cerveja', unidades: 5, vendidoCentavos: 4000, custoCentavos: 0 });
  });
});

describe('relatorioFormas, relatorioDescontos e relatorioConsumoInterno', () => {
  it('formas sem o consumo da casa; descontos e consumo do período', () => {
    gravarCenario();
    const f = relatorioFormas(db, 'L1', DE, ATE);
    expect(f.formas).toMatchObject({ debito: { valorCentavos: 4500, quantidade: 1 }, credito: { valorCentavos: 3000, quantidade: 1 },
      dinheiro: { valorCentavos: 1000, quantidade: 1 }, fiado: { valorCentavos: 0, quantidade: 0 } });
    expect(f.pagamentos.find((p) => p.pagamentoId === 'p4b')).toMatchObject({ trocoCentavos: 1000 });
    const d = relatorioDescontos(db, 'L1', DE, ATE);
    expect(d).toMatchObject({ totalCentavos: 500, vendasComDesconto: 1 });
    const c = relatorioConsumoInterno(db, 'L1', DE, ATE);
    expect(c).toMatchObject({ casaCentavos: 1000, equipeCentavos: 0 });
    expect(c.linhas).toEqual([expect.objectContaining({ pagamentoId: 'p4a', comandaId: 'c4', gerenteId: 'gil', valorCentavos: 1000 })]);
  });
});

describe('relatorioOperadores', () => {
  it('uma linha por abertura de caixa no período, com a diferença', () => {
    gravarCenario();
    const r = relatorioOperadores(db, 'L1', DE, ATE);
    expect(r.linhas).toEqual([expect.objectContaining({ sessaoId: 's1', operadorId: 'ana', fechadaEm: '2026-12-05T23:00:00.000Z',
      vendas: 3, vendidoCentavos: 8500, esperadoDinheiroCentavos: 11000, contadoDinheiroCentavos: 10500, diferencaCentavos: -500 })]);
    expect(r).toMatchObject({ caixasAbertos: 1, vendidoCentavos: 8500, diferencaTotalCentavos: -500 });
    expect(relatorioOperadores(db, 'L1', '2026-11-01T03:00:00.000Z', DE).linhas).toEqual([]);
  });
});

describe('taxas da maquininha', () => {
  const definir = (definicaoId: string, debito: number, desde: string, autor = comGerente) =>
    definirTaxasMaquininha(db, { definicaoId, percentuais: { debito, credito: 300, pix: 0 }, desde }, autor, ctx());

  it('Review Focus 6: débito 1,99% sobre R$ 100 é R$ 1,99', () => {
    definir('t1', 199, '2026-12-01');
    gravarEventos(db, [
      { ...base('c1'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
      { ...base('c1'), tipo: 'itens_lancados', loteId: 'l1', itens: [item('i1', 'picanha', 1)] } as Evento,
      pago('c1', 'p1', 'debito', 10000), fechada('c1', 'i1', [10000]),
    ]);
    const r = relatorioTaxas(db, 'L1', DE, ATE);
    expect(r.porForma.debito).toEqual({ recebidoCentavos: 10000, taxaCentavos: 199 });
    expect(r.totalCentavos).toBe(199);
    expect(r.atual).toMatchObject({ definicaoId: 't1', gerenteId: 'gil', pessoaId: 'ana', percentuais: { debito: 199, credito: 300, pix: 0 }, desde: '2026-12-01' });
  });

  it('a definição nova vale a partir do desde; repetir o comando não duplica', () => {
    definir('t1', 199, '2026-12-01');
    agora = '2026-12-09T16:00:00.000Z';
    const a = definir('t2', 250, '2026-12-10');
    const b = definir('t2', 250, '2026-12-10');
    expect(a.jaExecutado).toBe(false);
    expect(b.jaExecutado).toBe(true);
    expect(taxasMaquininha(db, 'L1').definicoes.map((d) => d.definicaoId)).toEqual(['t1', 't2']);
    gravarEventos(db, [
      { ...base('c1', '2026-12-09T20:00:00.000Z'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
      { ...base('c1', '2026-12-09T20:00:00.000Z'), tipo: 'itens_lancados', loteId: 'l1', itens: [item('i1', 'picanha', 2)] } as Evento,
      { ...pago('c1', 'p1', 'debito', 10000), criadoEm: '2026-12-09T20:00:00.000Z' } as Evento,
      { ...pago('c1', 'p2', 'debito', 10000), criadoEm: '2026-12-10T20:00:00.000Z' } as Evento,
      fechada('c1', 'i1', [10000, 10000], [], '2026-12-10T20:00:00.000Z'),
    ]);
    expect(relatorioTaxas(db, 'L1', DE, ATE).porForma.debito).toEqual({ recebidoCentavos: 20000, taxaCentavos: 449 });
  });

  it('exige gerente e valida os percentuais', () => {
    expect(() => definir('t1', 199, '2026-12-01', caixa)).toThrow();
    expect(() => definir('t2', 1.5, '2026-12-01')).toThrow('Taxa inválida');
    expect(() => definir('t3', 199, '2026-13-01')).toThrow('Data inválida');
    expect(taxasMaquininha(db, 'L1')).toEqual({ atual: null, definicoes: [] });
  });
});
