import { beforeEach, describe, expect, it } from 'vitest';
import { FLUXO_PADRAO, type Autor, type Comando, type Contexto, type Insumo, type Pessoa, type Produto } from '@origem/core';
import { driverNodeSqlite, migrar, MIGRACOES, repo, VERSAO_SCHEMA, type SqlDriver } from '../src';
import { avancarPedido, executarComando, gravarEventos, pedidoPorNumero, pedidos } from '../src/comandas';
import {
  configsLojaAlteradasDesde, definirCategoriasCozinha, lerConfigLoja, receberConfigLoja, salvarConfigLoja, salvarFluxoPedidos, salvarMesa,
} from '../src/pessoas';

const AGORA = '2026-12-03T20:00:00Z';
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});
const garcom: Autor = { pessoa: pessoa(), gerente: null, origem: 'celular', aparelho: 'cel-1' };
const caixa: Autor = { pessoa: pessoa({ id: 'bia', nome: 'Bia' }), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };

let db: SqlDriver;
let n = 0;
let agora = AGORA;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const exec = (cmd: Comando, autor: Autor = garcom, comandoId?: string) => executarComando(db, cmd, autor, ctx(), comandoId);
const abrir = (comandaId: string, extra: Partial<Extract<Comando, { tipo: 'abrir' }>> = {}, autor: Autor = garcom) =>
  exec({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, ...extra }, autor);
const lancar = (comandaId: string, loteId: string, itens: { id: string; produtoId?: string }[]) =>
  exec({ tipo: 'lancar', comandaId, loteId,
    itens: itens.map((i) => ({ produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...i })) });
const avancar = (alvo: number | string, comandoId: string) => avancarPedido(db, 'L1', alvo, caixa, ctx(), comandoId);
const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};
const statusEventos = () => db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'pedido_status'")!.n;

beforeEach(() => {
  n = 0;
  agora = AGORA;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarInsumo(db, insumo({ id: 'batata', nome: 'Batata', unidade: 'g' }));
  repo.salvarProduto(db, produto({}));
  repo.salvarProduto(db, produto({
    id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
  }));
  salvarMesa(db, { id: 'm4', lojaId: 'L1', numero: 4, nome: null, ativo: true, atualizadoEm: AGORA });
  definirCategoriasCozinha(db, 'L1', ['Porções']);
});

describe('Review Focus 1: pedido e status', () => {
  it('2 itens (1 da cozinha, 1 do bar) criam o pedido 1 só com o da cozinha; só bebida não cria pedido nem número', () => {
    abrir('c1', { mesaId: 'm4' });
    const r = lancar('c1', 'lote1', [{ id: 'i1' }, { id: 'i2', produtoId: 'p-batata' }]);
    expect(r.eventos[0]).toMatchObject({ tipo: 'itens_lancados', numeroCozinha: 1, itensPedido: ['i2'] });
    const so = lancar('c1', 'lote2', [{ id: 'i3' }]);
    expect(so.eventos[0]).not.toHaveProperty('numeroCozinha');
    const p = pedidoPorNumero(db, 'L1', 1)!;
    expect(p).toMatchObject({ numero: 1, loteId: 'lote1', comandaId: 'c1', tipo: 'mesa', label: 'Mesa 4', status: 'novo', statusEm: AGORA });
    expect(p.itens).toEqual([{ itemId: 'i2', produto: 'Batata frita', quantidade: 1, escolhas: [], observacao: '' }]);
    expect(pedidos(db, 'L1', { desde: '2026-12-03T03:00:00Z', abertosDesde: '2026-12-02T20:00:00Z' }).map((x) => x.numero)).toEqual([1]);
  });

  it('avançar segue o caminho do tipo; no último, "Este pedido já está finalizado"', () => {
    abrir('c1', { mesaId: 'm4' });
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }]);
    expect([avancar(1, 'a1'), avancar(1, 'a2'), avancar(1, 'a3')].map((a) => [a.de, a.para])).toEqual([
      ['novo', 'em_preparo'], ['em_preparo', 'em_entrega'], ['em_entrega', 'finalizado'],
    ]);
    expect(pedidoPorNumero(db, 'L1', 1)!.status).toBe('finalizado');
    expect(erro(() => avancar(1, 'a4'))).toBe('Este pedido já está finalizado');
  });

  it('Balcão pula Em entrega; Comanda por nome passa por ela', () => {
    abrir('b1', { balcao: true }, caixa);
    lancar('b1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }]);
    abrir('c2', { nome: 'Walter' });
    lancar('c2', 'lote2', [{ id: 'i2', produtoId: 'p-batata' }]);
    expect(pedidoPorNumero(db, 'L1', 1)).toMatchObject({ tipo: 'balcao', label: 'Balcão' });
    expect(pedidoPorNumero(db, 'L1', 2)).toMatchObject({ tipo: 'comanda', label: 'C: 1 Walter' });
    expect([avancar(1, 'b1'), avancar(1, 'b2')].map((a) => a.para)).toEqual(['em_preparo', 'finalizado']);
    expect([avancar('lote2', 'c1'), avancar('lote2', 'c2')].map((a) => a.para)).toEqual(['em_preparo', 'em_entrega']);
  });

  it('o caminho configurado vale: Balcão com Em entrega ligada passa por ela', () => {
    salvarFluxoPedidos(db, 'L1', { ...FLUXO_PADRAO, balcao: { preparo: false, entrega: true } }, AGORA);
    abrir('b1', { balcao: true }, caixa);
    lancar('b1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }]);
    expect([avancar(1, 'x1'), avancar(1, 'x2')].map((a) => a.para)).toEqual(['em_entrega', 'finalizado']);
  });

  it('cancelar todos os itens da cozinha → Cancelado, e avançar avisa', () => {
    abrir('c1', { cartao: 12 });
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }, { id: 'i2', produtoId: 'p-batata' }, { id: 'i3' }]);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(pedidoPorNumero(db, 'L1', 1)).toMatchObject({ status: 'novo', label: 'Cartão 12' });
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i2', motivo: 'errado' });
    expect(pedidoPorNumero(db, 'L1', 1)!.status).toBe('cancelado');
    expect(erro(() => avancar(1, 'z1'))).toBe('Este pedido foi cancelado');
    expect(erro(() => exec({ tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'lote1', status: 'novo' }, caixa, 'z2')))
      .toBe('Este pedido foi cancelado');
  });

  it('pedido que não existe; lote sem número; o celular não muda status', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    expect(erro(() => avancar(99, 'n1'))).toBe('Pedido 99 não encontrado');
    expect(erro(() => avancar('lote1', 'n2'))).toBe('Pedido não encontrado');
    expect(pedidoPorNumero(db, 'L1', 99)).toBeUndefined();
    lancar('c1', 'lote2', [{ id: 'i2', produtoId: 'p-batata' }]);
    expect(erro(() => exec({ tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'lote2', status: 'em_preparo' }, garcom, 'n3')))
      .toBe('Só o caixa pode fazer isso');
  });

  it('arrastar de volta grava o status de destino', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }]);
    avancar(1, 'v1');
    exec({ tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'lote1', status: 'novo' }, caixa, 'v2');
    expect(pedidoPorNumero(db, 'L1', 1)!.status).toBe('novo');
  });

  it('evento antigo sem numeroCozinha nunca vira pedido', () => {
    abrir('c1', { cartao: 1 });
    gravarEventos(db, [{
      id: 'velho', lojaId: 'L1', comandaId: 'c1', sessaoId: null, pessoaId: 'ana', aparelho: 'x', criadoEm: AGORA,
      tipo: 'itens_lancados', loteId: 'antigo', itens: [{ id: 'iv', produtoId: 'p-batata', quantidade: 1, escolhas: {}, observacao: '',
        escolhasCombo: null, retrato: { precoBaseCentavos: 3000, promocao: null, combo: null, acrescimoCentavos: 0 } }],
    }]);
    expect(pedidos(db, 'L1', { desde: '2000-01-01T00:00:00Z', abertosDesde: '2000-01-01T00:00:00Z' })).toEqual([]);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }]);
    expect(pedidos(db, 'L1', { desde: '2000-01-01T00:00:00Z', abertosDesde: '2000-01-01T00:00:00Z' }).map((p) => p.numero)).toEqual([1]);
  });

  it('pedidos(desde): abertos das últimas 24 h; finalizados e cancelados só a partir de `desde`', () => {
    agora = '2026-12-02T20:00:00Z';
    abrir('c1', { cartao: 1 });
    lancar('c1', 'ontem-aberto', [{ id: 'i1', produtoId: 'p-batata' }]);
    lancar('c1', 'ontem-fim', [{ id: 'i2', produtoId: 'p-batata' }]);
    for (const k of ['f1', 'f2', 'f3']) avancar(2, k);
    lancar('c1', 'hoje-fim', [{ id: 'i3', produtoId: 'p-batata' }]);
    agora = AGORA;
    for (const k of ['g1', 'g2', 'g3']) avancar(3, k); // lançado ontem, finalizado hoje
    const desde = '2026-12-03T03:00:00Z';
    expect(pedidos(db, 'L1', { desde, abertosDesde: '2026-12-02T19:00:00Z' }).map((p) => [p.numero, p.status]))
      .toEqual([[1, 'novo'], [3, 'finalizado']]);
    // Ruling: aberto há mais de 24 h sai do quadro
    expect(pedidos(db, 'L1', { desde, abertosDesde: '2026-12-02T20:00:01Z' }).map((p) => p.numero)).toEqual([3]);
  });

  it('finalizado e depois voltado para um status aberto aparece de novo', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }]);
    for (const k of ['f1', 'f2', 'f3']) avancar(1, k);
    agora = '2026-12-03T20:05:00Z';
    exec({ tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'l1', status: 'em_preparo' }, caixa, 'volta');
    const ps = pedidos(db, 'L1', { desde: '2026-12-03T20:01:00Z', abertosDesde: '2026-12-02T20:00:00Z' });
    expect(ps.map((p) => [p.numero, p.status])).toEqual([[1, 'em_preparo']]);
  });

  it('status fora do caminho do tipo é recusado no caixa', () => {
    abrir('b1', { balcao: true }, caixa);
    lancar('b1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }]);
    expect(erro(() => exec({ tipo: 'mudar_status_pedido', comandaId: 'b1', loteId: 'l1', status: 'em_entrega' }, caixa, 'm1')))
      .toBe('Este pedido não passa por Em entrega');
    salvarFluxoPedidos(db, 'L1', { ...FLUXO_PADRAO, balcao: { preparo: false, entrega: true } }, AGORA);
    expect(erro(() => exec({ tipo: 'mudar_status_pedido', comandaId: 'b1', loteId: 'l1', status: 'em_preparo' }, caixa, 'm2')))
      .toBe('Este pedido não passa por Em preparo');
    exec({ tipo: 'mudar_status_pedido', comandaId: 'b1', loteId: 'l1', status: 'em_entrega' }, caixa, 'm3');
    exec({ tipo: 'mudar_status_pedido', comandaId: 'b1', loteId: 'l1', status: 'finalizado' }, caixa, 'm4');
    exec({ tipo: 'mudar_status_pedido', comandaId: 'b1', loteId: 'l1', status: 'novo' }, caixa, 'm5');
    expect(pedidoPorNumero(db, 'L1', 1)!.status).toBe('novo');
  });

  it('I-1: mudar as categorias da cozinha depois não muda os itens nem o cancelado do pedido', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }, { id: 'i2' }]);
    expect(pedidoPorNumero(db, 'L1', 1)!.itens.map((i) => i.itemId)).toEqual(['i1']);
    // a cerveja (Bar) passa a ser da cozinha: o pedido continua só com a batata
    definirCategoriasCozinha(db, 'L1', ['Porções', 'Bar']);
    expect(pedidoPorNumero(db, 'L1', 1)!.itens.map((i) => i.itemId)).toEqual(['i1']);
    // tirar a categoria da batata não faz o pedido cair para todos os itens
    definirCategoriasCozinha(db, 'L1', ['Bar']);
    expect(pedidoPorNumero(db, 'L1', 1)!.itens.map((i) => i.itemId)).toEqual(['i1']);
    // cancelar a batata cancela o pedido, mesmo com a cerveja (agora "da cozinha") ativa
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(pedidoPorNumero(db, 'L1', 1)!.status).toBe('cancelado');
    definirCategoriasCozinha(db, 'L1', []);
    expect(pedidoPorNumero(db, 'L1', 1)!.status).toBe('cancelado');
  });

  it('M-6: o número lido do código pode ter qualquer quantidade de dígitos', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }]);
    expect(pedidoPorNumero(db, 'L1', '000001')!.numero).toBe(1);
    expect(pedidoPorNumero(db, 'L1', '1')!.numero).toBe(1);
    gravarEventos(db, [{
      id: 'grande', lojaId: 'L1', comandaId: 'c1', sessaoId: null, pessoaId: 'ana', aparelho: 'x', criadoEm: AGORA,
      tipo: 'itens_lancados', loteId: 'l7', numeroCozinha: 1234567, itensPedido: ['i7'],
      itens: [{ id: 'i7', produtoId: 'p-batata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null,
        retrato: { precoBaseCentavos: 3000, promocao: null, combo: null, acrescimoCentavos: 0 } }],
    }]);
    expect(pedidoPorNumero(db, 'L1', '1234567')).toMatchObject({ numero: 1234567, loteId: 'l7' });
    expect(pedidoPorNumero(db, 'L1', '01234567')).toMatchObject({ numero: 1234567 });
    expect(pedidoPorNumero(db, 'L1', '12x')).toBeUndefined();
  });
});

describe('Review Focus 2: numeração', () => {
  it('sequencial por loja, sem buraco por lançamento sem cozinha, e repetir o lançamento não gasta número', () => {
    abrir('c1', { cartao: 1 });
    abrir('c2', { cartao: 2 });
    lancar('c1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }]);
    lancar('c1', 'l2', [{ id: 'i2' }]);
    expect(lancar('c1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }]).jaExecutado).toBe(true);
    lancar('c2', 'l3', [{ id: 'i3', produtoId: 'p-batata' }]);
    const numeros = db.all<{ n: number | null }>(
      "SELECT json_extract(dados, '$.numeroCozinha') AS n FROM eventos WHERE tipo = 'itens_lancados' ORDER BY seq",
    ).map((r) => r.n);
    expect(numeros).toEqual([1, null, 2]);
  });

  it('repetir o avançar com o mesmo comandoId não grava outro status', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'l1', [{ id: 'i1', produtoId: 'p-batata' }]);
    const a = avancar(1, 'mesmo');
    const b = avancar(1, 'mesmo');
    expect(a).toMatchObject({ de: 'novo', para: 'em_preparo', jaExecutado: false });
    expect(b).toMatchObject({ de: 'em_preparo', para: 'em_preparo', jaExecutado: true });
    expect(statusEventos()).toBe(1);
    exec({ tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'l1', status: 'novo' }, caixa, 'drag');
    exec({ tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'l1', status: 'novo' }, caixa, 'drag');
    expect(statusEventos()).toBe(2);
  });
});

describe('papel da cozinha leva o número', () => {
  it('a linha da fila traz numeroCozinha; lote sem cozinha não enfileira', () => {
    abrir('c1', { cartao: 1 });
    lancar('c1', 'l1', [{ id: 'i1' }]);
    lancar('c1', 'l2', [{ id: 'i2', produtoId: 'p-batata' }]);
    const f = db.all<{ id: string; conteudo: Uint8Array }>('SELECT id, conteudo FROM fila_impressao');
    expect(f.map((l) => [l.id, JSON.parse(new TextDecoder().decode(l.conteudo)).numeroCozinha])).toEqual([['l2', 1]]);
  });
});

describe('Review Focus 4: migração v9 e config fluxo_pedidos', () => {
  it('v8 → v9 mantém a config e o fluxo nunca salvo vale o padrão', () => {
    const v8 = driverNodeSqlite(':memory:');
    for (const m of MIGRACOES.slice(0, 8)) v8.exec(m);
    v8.exec('PRAGMA user_version = 8');
    v8.run(`INSERT INTO config_loja (loja_id, desconto_maximo_percentual, atualizado_em) VALUES ('L1', 15, ?)`, [AGORA]);
    migrar(v8);
    expect(v8.get<{ user_version: number }>('PRAGMA user_version')!.user_version).toBe(VERSAO_SCHEMA);
    expect(VERSAO_SCHEMA).toBe(9);
    expect(lerConfigLoja(v8, 'L1')).toMatchObject({ descontoMaximoPercentual: 15, fluxoPedidos: FLUXO_PADRAO, atualizadoEm: AGORA });
    expect(configsLojaAlteradasDesde(v8, '2000-01-01')[0]).not.toHaveProperty('fluxoPedidos');
  });

  it('salvar o fluxo grava só ele; salvar a config sem fluxo mantém o gravado; inválido recusa', () => {
    const fluxo = { ...FLUXO_PADRAO, mesa: { preparo: true, entrega: false } };
    salvarFluxoPedidos(db, 'L1', fluxo, '2026-12-03T21:00:00Z');
    expect(lerConfigLoja(db, 'L1')).toMatchObject({ fluxoPedidos: fluxo, descontoMaximoPercentual: 0, atualizadoEm: '2026-12-03T21:00:00Z' });
    salvarConfigLoja(db, { ...lerConfigLoja(db, 'L1'), fluxoPedidos: undefined, descontoMaximoPercentual: 7, atualizadoEm: '2026-12-03T22:00:00Z' });
    expect(lerConfigLoja(db, 'L1')).toMatchObject({ fluxoPedidos: fluxo, descontoMaximoPercentual: 7 });
    expect(configsLojaAlteradasDesde(db, '2000-01-01')[0]!.fluxoPedidos).toEqual(fluxo);
    expect(() => salvarFluxoPedidos(db, 'L1', { mesa: { preparo: true } } as never, AGORA)).toThrow('Caminho dos pedidos inválido');
  });

  it('receber da nuvem: com fluxo grava; sem fluxo mantém o local', () => {
    const base = { lojaId: 'L1', descontoMaximoPercentual: 0, atacado: lerConfigLoja(db, 'L1').atacado };
    const fluxo = { ...FLUXO_PADRAO, comanda: { preparo: false, entrega: false } };
    receberConfigLoja(db, { ...base, fluxoPedidos: fluxo, atualizadoEm: '2026-12-03T21:00:00Z' });
    expect(lerConfigLoja(db, 'L1').fluxoPedidos).toEqual(fluxo);
    receberConfigLoja(db, { ...base, atualizadoEm: '2026-12-03T22:00:00Z' });
    expect(lerConfigLoja(db, 'L1').fluxoPedidos).toEqual(fluxo);
  });
});
