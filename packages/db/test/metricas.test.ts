import { beforeEach, describe, expect, it } from 'vitest';
import type { Evento, ItemLancado, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '../src';
import { gravarEventos } from '../src/comandas';
import { metricasEstoque } from '../src/metricas';

const T = '2026-11-10T15:00:00.000Z';
const DE = '2026-11-01T00:00:00.000Z';
const ATE = '2026-12-01T00:00:00.000Z';
const produto = (id: string, nome: string, categoria: string): Produto => ({
  id, lojaId: 'L1', nome, categoria, precoCentavos: 100, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: T,
});
let db: SqlDriver;
let n = 0;
const base = (comandaId: string, criadoEm = T) => ({ id: `e${++n}`, lojaId: 'L1', comandaId, sessaoId: 's1', pessoaId: 'ana', aparelho: 'cx', criadoEm });
const item = (id: string, produtoId: string, quantidade: number): ItemLancado =>
  ({ id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null }) as ItemLancado;

/** comanda aberta com um item de `produtoId` e fechada com as unidades de `precos` (e reduções opcionais) */
function fechada(comandaId: string, produtoId: string, precos: number[], quando = T, reducoes: number[] = []): Evento[] {
  return [
    { ...base(comandaId), tipo: 'comanda_aberta', mesaId: null, cartao: 1 },
    { ...base(comandaId), tipo: 'itens_lancados', loteId: `l-${comandaId}`, itens: [item(`i-${comandaId}`, produtoId, precos.length)] },
    { ...base(comandaId, quando), tipo: 'comanda_fechada', totalCentavos: 0,
      linhasFinais: [{ itemId: `i-${comandaId}`, unidades: precos.map((p, k) => ({ precoCentavos: p, reducaoCentavos: reducoes[k] ?? 0, regra: 'Normal' })) }] },
  ] as Evento[];
}

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarProduto(db, produto('a', 'Picanha', 'Porções'));
  repo.salvarProduto(db, produto('b', 'Cerveja', 'Bar'));
  repo.salvarProduto(db, produto('c', 'Balinha', 'Bar'));
});

describe('metricasEstoque', () => {
  it('3 produtos de 8000/1500/500 caem em A, B e C, um em cada', () => {
    gravarEventos(db, [...fechada('c1', 'a', [8000]), ...fechada('c2', 'b', [1500]), ...fechada('c3', 'c', [500])]);
    const m = metricasEstoque(db, 'L1', DE, ATE);
    expect(m.produtos.map((p) => p.nome)).toEqual(['Picanha', 'Cerveja', 'Balinha']);
    expect(m.classes).toEqual([
      { classe: 'A', produtos: 1, faturamentoCentavos: 8000 },
      { classe: 'B', produtos: 1, faturamentoCentavos: 1500 },
      { classe: 'C', produtos: 1, faturamentoCentavos: 500 },
    ]);
    expect(m.porCategoria).toEqual([{ categoria: 'Porções', faturamentoCentavos: 8000 }, { categoria: 'Bar', faturamentoCentavos: 2000 }]);
  });

  it('empate de faturamento: ordem pelo nome, mesma resposta a cada consulta e os dois empatados ficam em A', () => {
    gravarEventos(db, [...fechada('c1', 'b', [500]), ...fechada('c2', 'c', [500])]);
    const m = metricasEstoque(db, 'L1', DE, ATE);
    expect(m.produtos.map((p) => p.nome)).toEqual(['Balinha', 'Cerveja']);
    expect(metricasEstoque(db, 'L1', DE, ATE)).toEqual(m);
    // o acumulado antes do segundo é 50% (< 80%): os dois ficam em A
    expect(m.classes.map((c) => c.produtos)).toEqual([2, 0, 0]);
    expect(m.classes.reduce((t, c) => t + c.faturamentoCentavos, 0)).toBe(1000);
  });

  it('sem vendas: listas vazias e classes zeradas', () => {
    const m = metricasEstoque(db, 'L1', DE, ATE);
    expect(m.produtos).toEqual([]);
    expect(m.porCategoria).toEqual([]);
    expect(m.classes.map((c) => c.produtos)).toEqual([0, 0, 0]);
  });

  it('um item único fica na classe A', () => {
    gravarEventos(db, fechada('c1', 'a', [1000]));
    expect(metricasEstoque(db, 'L1', DE, ATE).classes.map((c) => c.produtos)).toEqual([1, 0, 0]);
  });

  it('soma unidades e desconta a redução de cada unidade', () => {
    gravarEventos(db, fechada('c1', 'a', [1000, 1000, 1000], T, [0, 200, 0]));
    const [p] = metricasEstoque(db, 'L1', DE, ATE).produtos;
    expect(p).toMatchObject({ produtoId: 'a', quantidade: 3, faturamentoCentavos: 2800 });
  });

  it('comanda cancelada depois de fechar não conta', () => {
    gravarEventos(db, [...fechada('c1', 'a', [1000]),
      { ...base('c1'), tipo: 'comanda_reaberta', motivo: 'x', gerenteId: 'g' },
      { ...base('c1'), tipo: 'comanda_cancelada', motivo: 'x', gerenteId: 'g' }] as Evento[]);
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toEqual([]);
  });

  it('reaberta e fechada de novo conta uma vez, pelo último fechamento', () => {
    gravarEventos(db, [...fechada('c1', 'a', [1000], '2026-10-20T10:00:00.000Z'),
      { ...base('c1', '2026-11-05T10:00:00.000Z'), tipo: 'comanda_reaberta', motivo: 'x', gerenteId: 'g' },
      { ...base('c1', '2026-11-05T11:00:00.000Z'), tipo: 'comanda_fechada', totalCentavos: 0,
        linhasFinais: [{ itemId: 'i-c1', unidades: [{ precoCentavos: 1000, regra: 'Normal' }] }] }] as Evento[]);
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toMatchObject([{ quantidade: 1, faturamentoCentavos: 1000 }]);
    expect(metricasEstoque(db, 'L1', '2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z').produtos).toEqual([]);
  });

  it('o período é [de, ate): o fechamento em `ate` fica de fora', () => {
    gravarEventos(db, [...fechada('c1', 'a', [1000], ATE), ...fechada('c2', 'b', [500], DE)]);
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos.map((p) => p.produtoId)).toEqual(['b']);
  });

  const pagamentoLoja = (comandaId: string, id: string, valor: number): Evento =>
    ({ ...base(comandaId), tipo: 'pagamento', pagamentoId: id, forma: 'fiado', valorCentavos: valor, recebidoCentavos: null, itens: [],
      devedor: { tipo: 'loja', id: null }, gerenteId: 'g' }) as Evento;
  /** comanda fechada com total gravado (as linhas e o total entram no mesmo fechamento) */
  const comTotal = (evs: Evento[], total: number): Evento[] =>
    evs.map((e) => (e.tipo === 'comanda_fechada' ? { ...e, totalCentavos: total } : e));

  it('comanda toda em consumo da loja não é venda', () => {
    const [ab, it, fe] = comTotal(fechada('c1', 'a', [1000, 1000]), 2000);
    gravarEventos(db, [ab!, it!, pagamentoLoja('c1', 'p1', 2000), fe!]);
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toEqual([]);
  });

  it('metade em consumo da loja: metade do faturamento, mesma quantidade', () => {
    const [ab, it, fe] = comTotal(fechada('c1', 'a', [1001, 1000]), 2001);
    gravarEventos(db, [ab!, it!, pagamentoLoja('c1', 'p1', 1000), fe!]);
    const [p] = metricasEstoque(db, 'L1', DE, ATE).produtos;
    // 2001 x (2001 - 1000) / 2001 = 1001; o resto arredondado fica na última unidade
    expect(p).toMatchObject({ quantidade: 2, faturamentoCentavos: 1001 });
  });

  it('consumo da loja estornado conta normalmente', () => {
    const [ab, it, fe] = comTotal(fechada('c1', 'a', [1000, 1000]), 2000);
    gravarEventos(db, [ab!, it!, pagamentoLoja('c1', 'p1', 2000),
      { ...base('c1'), tipo: 'pagamento_estornado', pagamentoId: 'p1', motivo: 'x' } as Evento, fe!]);
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toMatchObject([{ quantidade: 2, faturamentoCentavos: 2000 }]);
  });

  it('Leve N: a unidade grátis conta na quantidade, com valor zero', () => {
    gravarEventos(db, fechada('c1', 'a', [1000, 1000, 0]));
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toMatchObject([{ quantidade: 3, faturamentoCentavos: 2000 }]);
  });

  it('item transferido em parte: cada comanda conta as unidades que fechou', () => {
    const transf = (comandaId: string): Evento => ({ ...base(comandaId), tipo: 'itens_transferidos', paraComandaId: 'c2', itens: [{
      itemId: 'i-c1', quantidade: 1, novoItemId: 'n1',
      item: { ...item('i-c1', 'a', 1), pessoaId: 'ana', lancadoEm: T, origemIds: [], reducoes: [[]] } }] }) as Evento;
    const fecha = (comandaId: string, itemId: string): Evento => ({ ...base(comandaId), tipo: 'comanda_fechada', totalCentavos: 0,
      linhasFinais: [{ itemId, unidades: [{ precoCentavos: 1000, regra: 'Normal' }] }] }) as Evento;
    gravarEventos(db, [
      { ...base('c1'), tipo: 'comanda_aberta', mesaId: null, cartao: 1 }, { ...base('c2'), tipo: 'comanda_aberta', mesaId: null, cartao: 2 },
      { ...base('c1'), tipo: 'itens_lancados', loteId: 'l1', itens: [item('i-c1', 'a', 2)] },
      transf('c1'), transf('c2'), fecha('c1', 'i-c1'), fecha('c2', 'n1'),
    ] as Evento[]);
    expect(metricasEstoque(db, 'L1', DE, ATE).produtos).toMatchObject([{ quantidade: 2, faturamentoCentavos: 2000 }]);
  });
});
