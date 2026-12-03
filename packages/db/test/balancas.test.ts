import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Balanca, Comando, Contexto, Insumo, ItemLancadoEntrada, Pessoa, Produto } from '@origem/core';
import {
  arquivarBalanca, balancaAtualizadaEm, balancasAlteradasDesde, buscarBalanca, driverNodeSqlite, listarBalancas,
  marcarBalancasSincronizadas, migrar, MIGRACOES, receberBalanca, registrarEntrada, registrarVenda, repo, salvarBalanca,
  simularVenda, VERSAO_SCHEMA, type SqlDriver,
} from '../src';
import { executarComando } from '../src/comandas';
import { definirCategoriasCozinha } from '../src/pessoas';

const AGORA = '2026-12-02T20:00:00Z';
const balanca = (over: Partial<Balanca> = {}): Balanca => ({
  id: 'b1', lojaId: 'L1', nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'peso', prefixo: '2', digitos: 6,
  ativo: true, atualizadoEm: AGORA, ...over,
});
const insumo = (id: string): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
});
const picanha: Produto = {
  id: 'p-picanha', lojaId: 'L1', nome: 'Picanha', categoria: 'Açougue', precoCentavos: 5990, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'g-picanha', quantidade: 1000 }], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: 'b1' } },
  combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
};
const pessoa: Pessoa = { id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA };
const garcom: Autor = { pessoa, gerente: null, origem: 'celular', aparelho: 'cel-1' };

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const versao = (d: SqlDriver) => d.get<{ user_version: number }>('PRAGMA user_version')!.user_version;
beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:');
  migrar(db);
});

describe('Review Focus 5: migração v8', () => {
  it('banco na v7 migra para a v8, mantém os dados e ganha a tabela de balanças', () => {
    const v7 = driverNodeSqlite(':memory:');
    for (const m of MIGRACOES.slice(0, 7)) v7.exec(m);
    v7.exec('PRAGMA user_version = 7');
    repo.salvarProduto(v7, picanha);
    migrar(v7);
    expect(VERSAO_SCHEMA).toBe(8);
    expect(versao(v7)).toBe(8);
    expect(repo.buscarProduto(v7, 'L1', 'p-picanha')).toEqual(picanha);
    expect(listarBalancas(v7, 'L1')).toEqual([]);
  });
});

describe('balanças no banco', () => {
  it('salvar, buscar e listar (por nome; só as ativas, ou só as arquivadas)', () => {
    salvarBalanca(db, balanca({ id: 'b2', nome: 'Hortifrúti', tipo: 'visor' }));
    salvarBalanca(db, balanca({ nome: '  Açougue  ' }));
    salvarBalanca(db, balanca({ id: 'b3', lojaId: 'L2' }));
    expect(buscarBalanca(db, 'L1', 'b1')).toEqual(balanca());
    expect(listarBalancas(db, 'L1').map((b) => b.id)).toEqual(['b1', 'b2']);
    arquivarBalanca(db, 'L1', 'b2', '2026-12-02T21:00:00Z');
    expect(listarBalancas(db, 'L1').map((b) => b.id)).toEqual(['b1']);
    expect(listarBalancas(db, 'L1', { arquivadas: true })).toEqual([balanca({ id: 'b2', nome: 'Hortifrúti', tipo: 'visor', ativo: false, atualizadoEm: '2026-12-02T21:00:00Z' })]);
  });
  it('valida pelo core', () => {
    expect(() => salvarBalanca(db, balanca({ nome: '' }))).toThrow('Informe o nome da balança');
    expect(() => salvarBalanca(db, balanca({ prefixo: '31' }))).toThrow();
    expect(listarBalancas(db, 'L1')).toEqual([]);
    expect(() => arquivarBalanca(db, 'L1', 'nao', AGORA)).toThrow('Balança não encontrada');
  });
  it('sync: alteradas desde, data local, marcar sincronizadas e receber da nuvem', () => {
    salvarBalanca(db, balanca());
    expect(balancasAlteradasDesde(db, '2026-01-01T00:00:00Z')).toEqual([balanca()]);
    expect(balancasAlteradasDesde(db, AGORA)).toEqual([]);
    expect(balancaAtualizadaEm(db, 'L1', 'b1')).toBe(AGORA);
    expect(balancaAtualizadaEm(db, 'L1', 'xx')).toBeUndefined();
    const sinc = () => db.get<{ s: number }>('SELECT sincronizado AS s FROM balancas WHERE id = ?', ['b1'])!.s;
    expect(sinc()).toBe(0);
    marcarBalancasSincronizadas(db, [{ id: 'b1', atualizadoEm: 'outra-data' }]);
    expect(sinc()).toBe(0);
    marcarBalancasSincronizadas(db, [{ id: 'b1', atualizadoEm: AGORA }]);
    expect(sinc()).toBe(1);
    // da nuvem: grava como veio, sem validar; sem id/loja/data não grava
    expect(receberBalanca(db, balanca({ id: 'b9', nome: '', atualizadoEm: '2026-12-03T00:00:00Z' }))).toBe(true);
    expect(buscarBalanca(db, 'L1', 'b9')?.nome).toBe('');
    expect(receberBalanca(db, { ...balanca(), id: undefined } as unknown as Balanca)).toBe(false);
    expect(db.get<{ s: number }>('SELECT sincronizado AS s FROM balancas WHERE id = ?', ['b9'])!.s).toBe(1);
  });
});

describe('Review Focus 3: venda por peso no banco', () => {
  const exec = (cmd: Comando) => executarComando(db, cmd, garcom, ctx());
  const saldo = () => repo.saldos(db, 'L1').get('g-picanha')?.principal;
  const item = (over: Partial<ItemLancadoEntrada> & { id: string }): ItemLancadoEntrada => ({
    produtoId: 'p-picanha', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...over,
  });
  const fila = () => db.all<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'cozinha' ORDER BY rowid")
    .map((l) => JSON.parse(new TextDecoder().decode(l.conteudo)));
  beforeEach(() => {
    repo.salvarInsumo(db, insumo('g-picanha'));
    registrarEntrada(db, { insumoId: 'g-picanha', embalagem: null, quantidade: 5000, custoTotalCentavos: 25000 }, ctx());
    repo.salvarProduto(db, picanha);
    definirCategoriasCozinha(db, 'L1', ['Açougue']);
    exec({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 1 });
    exec({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: 2 });
  });

  it('vender 679 g baixa 679 g; cancelar devolve 679 g', () => {
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item({ id: 'i1', pesoGramas: 679 })] });
    expect(saldo()).toBe(5000 - 679);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(saldo()).toBe(5000);
  });
  it('etiqueta de preço R$ 40,67 baixa 679 g', () => {
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item({ id: 'i1', valorEtiquetaCentavos: 4067 })] });
    expect(saldo()).toBe(5000 - 679);
  });
  it('transferir o item inteiro e cancelar no destino devolve 679 g', () => {
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item({ id: 'i1', pesoGramas: 679 })] });
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'errado' });
    expect(saldo()).toBe(5000);
  });
  it('a cozinha recebe o texto do peso', () => {
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item({ id: 'i1', pesoGramas: 679 })] });
    expect(fila()[0].itens).toEqual([{ produto: 'Picanha', quantidade: 1, escolhas: [], observacao: '', peso: '0,679 kg × R$ 59,90/kg' }]);
  });
  it('I1a: registrarVenda/simularVenda exigem o peso no por quilo e recusam no comum', () => {
    expect(() => registrarVenda(db, { id: 'v0', produtoId: 'p-picanha', quantidade: 1, escolhas: {} }, ctx())).toThrow('Informe quanto pesou');
    expect(() => simularVenda(db, { produtoId: 'p-picanha', quantidade: 2, escolhas: {}, pesoGramas: 500 }, ctx())).toThrow('Informe quanto pesou');
    expect(() => simularVenda(db, { produtoId: 'p-picanha', quantidade: 1, escolhas: {}, pesoGramas: 0 }, ctx())).toThrow('Informe quanto pesou');
    expect(() => simularVenda(db, { produtoId: 'p-picanha', quantidade: 1, escolhas: {}, pesoGramas: 1.5 }, ctx())).toThrow('Informe quanto pesou');
    repo.salvarProduto(db, { ...picanha, id: 'p-comum', ficha: { fixos: [{ insumoId: 'g-picanha', quantidade: 100 }], grupos: [] } });
    expect(() => registrarVenda(db, { id: 'v0', produtoId: 'p-comum', quantidade: 1, escolhas: {}, pesoGramas: 100 }, ctx()))
      .toThrow('Este produto não é vendido por peso');
    expect(saldo()).toBe(5000);
  });
  it('registrarVenda e simularVenda pelo peso', () => {
    registrarVenda(db, { id: 'v1', produtoId: 'p-picanha', quantidade: 1, escolhas: {}, pesoGramas: 250 }, ctx());
    expect(saldo()).toBe(4750);
    const sim = simularVenda(db, { produtoId: 'p-picanha', quantidade: 1, escolhas: {}, pesoGramas: 500 }, ctx());
    expect(sim.movimentos.map((m) => m.quantidade)).toEqual([-500]);
    expect(sim.custoTeoricoCentavos).toBeCloseTo(2500); // R$ 50,00/kg × 0,5 kg
  });
});
