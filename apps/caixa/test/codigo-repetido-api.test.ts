import { beforeEach, describe, expect, it } from 'vitest';
import { eanValido, type Insumo, type Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, salvarCodigo, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-12-12T20:00:00Z';
const UPC12 = '036000291452';
const EAN13 = `0${UPC12}`;
const OUTRO = '7891000100103';

const produto = (id: string, codigo: string | null, over: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome: id, categoria: 'Bebidas', precoCentavos: 1000, codigo, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const insumo = (id: string): Insumo => ({
  id, lojaId: 'origem', nome: id, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
});
const comInsumo = (id: string, codigo: string | null, insumoId: string): Produto =>
  produto(id, codigo, { ficha: { fixos: [{ insumoId, quantidade: 1 }], grupos: [] } });
const ligar = (db: SqlDriver, codigo: string, insumoId: string) =>
  salvarCodigo(db, { id: `c-${codigo}`, lojaId: 'origem', tipo: 'ean', codigo, insumoId, embalagem: null, atualizadoEm: AGORA });

let db: SqlDriver;
let api: ApiCaixa;
beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
  await api.entrarOperador('9999');
});

describe('salvarProduto: código repetido', () => {
  it('os códigos do teste são de barras válidos', () => {
    expect([UPC12, EAN13, OUTRO].every(eanValido)).toBe(true);
  });
  it('produto novo com o código de outro ativo é recusado e nada é gravado', async () => {
    await api.salvarProduto(produto('monster', OUTRO));
    await expect(api.salvarProduto(produto('red', OUTRO))).rejects.toThrow('Esse código já é de monster');
    expect((await api.listarProdutos()).map((p) => p.id)).toEqual(['monster']);
  });
  it('o mesmo código num produto inativo passa', async () => {
    await api.salvarProduto(produto('velho', OUTRO, { ativo: false }));
    await api.salvarProduto(produto('novo', OUTRO));
    await api.salvarProduto(produto('inativo2', OUTRO, { ativo: false }));
    expect((await api.listarProdutos()).length).toBe(3);
  });
  it('12 e 13 dígitos do mesmo GTIN são o mesmo código', async () => {
    await api.salvarProduto(produto('monster', UPC12));
    await expect(api.salvarProduto(produto('red', EAN13))).rejects.toThrow('Esse código já é de monster');
  });
  it('código interno compara só por igualdade exata: "101" e "0101" passam, "101" repetido não', async () => {
    await api.salvarProduto(produto('a', '101'));
    await api.salvarProduto(produto('b', '0101'));
    await expect(api.salvarProduto(produto('c', '101'))).rejects.toThrow('Esse código já é de a');
  });
  it('código ligado a insumo de outro produto ativo é recusado; ao insumo do próprio produto passa', async () => {
    repo.salvarInsumo(db, insumo('i1'));
    repo.salvarInsumo(db, insumo('i2'));
    ligar(db, OUTRO, 'i1');
    await api.salvarProduto(comInsumo('dono', null, 'i1'));
    await expect(api.salvarProduto(produto('intruso', OUTRO))).rejects.toThrow('Esse código já é de dono');
    await expect(api.salvarProduto(comInsumo('outro', OUTRO, 'i2'))).rejects.toThrow('Esse código já é de dono');
    await api.salvarProduto(comInsumo('dono', OUTRO, 'i1'));
    expect((await api.buscarProduto('dono'))?.codigo).toBe(OUTRO);
  });
  it('editar outro campo de um produto com código já repetido (da nuvem) ainda salva', async () => {
    repo.salvarProduto(db, produto('a', OUTRO));
    repo.salvarProduto(db, produto('b', OUTRO));
    await api.salvarProduto(produto('b', OUTRO, { nome: 'B novo', precoCentavos: 1500 }));
    expect((await api.buscarProduto('b'))?.nome).toBe('B novo');
  });
  it('reativar um produto cujo código agora é de outro ativo é recusado', async () => {
    repo.salvarProduto(db, produto('velho', OUTRO, { ativo: false }));
    repo.salvarProduto(db, produto('novo', OUTRO));
    await expect(api.salvarProduto(produto('velho', OUTRO))).rejects.toThrow('Esse código já é de novo');
    expect((await api.buscarProduto('velho'))?.ativo).toBe(false);
  });
  it('código vazio ou nulo nunca é conferido', async () => {
    await api.salvarProduto(produto('a', null));
    await api.salvarProduto(produto('b', null));
    await api.salvarProduto(produto('c', ''));
    await api.salvarProduto(produto('d', ''));
    expect((await api.listarProdutos()).length).toBe(4);
  });
  it('trocar o código de um produto ativo para o de outro é recusado', async () => {
    await api.salvarProduto(produto('a', OUTRO));
    await api.salvarProduto(produto('b', '202'));
    await expect(api.salvarProduto(produto('b', OUTRO))).rejects.toThrow('Esse código já é de a');
    expect((await api.buscarProduto('b'))?.codigo).toBe('202');
  });
  it('12 e 13 dígitos do mesmo GTIN ligados a um insumo de outro produto são recusados', async () => {
    repo.salvarInsumo(db, insumo('i1'));
    ligar(db, UPC12, 'i1');
    await api.salvarProduto(comInsumo('dono', null, 'i1'));
    await expect(api.salvarProduto(produto('intruso', EAN13))).rejects.toThrow('Esse código já é de dono');
  });
  it('insumo usado só na ficha de produto inativo não bloqueia', async () => {
    repo.salvarInsumo(db, insumo('i1'));
    ligar(db, OUTRO, 'i1');
    repo.salvarProduto(db, { ...comInsumo('velho', null, 'i1'), ativo: false });
    await api.salvarProduto(produto('novo', OUTRO));
    expect((await api.buscarProduto('novo'))?.codigo).toBe(OUTRO);
  });
  it('espaços nas pontas são cortados: " 101" é o "101"; em branco vira sem código', async () => {
    await api.salvarProduto(produto('a', '101'));
    await expect(api.salvarProduto(produto('b', ' 101 '))).rejects.toThrow('Esse código já é de a');
    await api.salvarProduto(produto('c', ' 303 '));
    expect((await api.buscarProduto('c'))?.codigo).toBe('303');
    await api.salvarProduto(produto('d', '   '));
    await api.salvarProduto(produto('e', '   '));
    expect((await api.buscarProduto('d'))?.codigo).toBeNull();
  });
});
