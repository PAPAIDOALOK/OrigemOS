import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-12-09T15:00:00.000Z';
const T = '2026-01-01T00:00:00Z';
const produto = (id: string, nome: string, categoria: string, over: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome, categoria, precoCentavos: 1000, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: T, ...over,
});
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe('Minha loja › Categorias e Galeria pela ponte', () => {
  let db: SqlDriver;
  let api: ApiCaixa;
  let pasta: string;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(AGORA));
    db = driverNodeSqlite(':memory:');
    migrar(db);
    semearPessoas(db);
    pasta = join(mkdtempSync(join(tmpdir(), 'fotos-')), 'fotos');
    repo.salvarProduto(db, produto('p1', 'Batata Frita', 'PORÇÕES'));
    repo.salvarProduto(db, produto('p2', 'Chopp', 'BEBIDAS'));
    repo.salvarProduto(db, produto('p3', 'Velho', 'BEBIDAS', { ativo: false }));
    api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaFotos: pasta });
    await api.entrarOperador('1234');
  });
  afterEach(() => { vi.useRealTimers(); rmSync(join(pasta, '..'), { recursive: true, force: true }); });

  it('sem operador, nada abre', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaFotos: pasta });
    for (const c of [sem.categoriasDaLoja(), sem.galeria(), sem.fotoDoProduto('p1'), sem.enviarFoto({ fotoId: 'f', produtoId: 'p1', bytes: JPG }),
      sem.organizarCategorias({ orgId: 'o', departamentos: [], vazias: [] }), sem.renomearCategoria({ de: 'BEBIDAS', para: 'X', comandoId: 'r' })]) {
      await expect(c).rejects.toThrow(/PIN|entre/i);
    }
  });

  it('categorias: lista, organiza, renomeia e apaga só vazia com gerente', async () => {
    let c = await api.categoriasDaLoja();
    expect(c.departamentos.map((d) => d.nome)).toEqual(['Outros departamentos']);
    expect(c.produtos).toHaveLength(3);
    await api.organizarCategorias({ orgId: 'o1', departamentos: [{ nome: 'Cozinha', categorias: ['PORÇÕES'] }, { nome: 'Bar', categorias: ['BEBIDAS', 'DRINKS'] }], vazias: ['DRINKS'] });
    c = await api.categoriasDaLoja();
    expect(c.departamentos.map((d) => d.nome)).toEqual(['Cozinha', 'Bar']);
    expect(c.vazias).toBe(1);
    expect(await api.renomearCategoria({ de: 'BEBIDAS', para: 'DRINKS E BEBIDAS', comandoId: 'r1' })).toBe(2);
    await expect(api.apagarCategorias({ categorias: ['DRINKS'], comandoId: 'a0' }, '1234')).rejects.toThrow(/gerente/i);
    await expect(api.apagarCategorias({ categorias: ['PORÇÕES'], comandoId: 'a1' }, '9999')).rejects.toThrow(/vazia/i);
    await api.apagarCategorias({ categorias: ['DRINKS'], comandoId: 'a2' }, '9999');
    expect((await api.categoriasDaLoja()).vazias).toBe(0);
  });

  it('foto: envia, mostra como data URL, registra o evento e remove; recusa o que não é JPG', async () => {
    expect((await api.galeria()).map((i) => [i.produtoId, i.temFoto])).toEqual([['p1', false], ['p2', false]]);
    expect(await api.fotoDoProduto('p1')).toBeNull();
    await expect(api.enviarFoto({ fotoId: 'f0', produtoId: 'p1', bytes: new Uint8Array([1, 2, 3, 4]) })).rejects.toThrow('A foto precisa ser um JPG');
    await expect(api.enviarFoto({ fotoId: 'f0', produtoId: 'nao', bytes: JPG })).rejects.toThrow(/Produto/);
    await api.enviarFoto({ fotoId: 'f1', produtoId: 'p1', bytes: JPG });
    expect((await api.catalogoBalcao()).map((i) => [i.produtoId, i.temFoto])).toEqual([['p2', false], ['p1', true]]);
    expect(existsSync(join(pasta, 'p1.jpg'))).toBe(true);
    expect((await api.galeria()).find((i) => i.produtoId === 'p1')?.temFoto).toBe(true);
    expect(await api.fotoDoProduto('p1')).toMatch(/^data:image\/jpeg;base64,/);
    const eventos = db.all("SELECT 1 FROM eventos WHERE tipo = 'foto_produto_trocada'");
    expect(eventos).toHaveLength(1);
    await api.removerFoto({ fotoId: 'f2', produtoId: 'p1' });
    expect(existsSync(join(pasta, 'p1.jpg'))).toBe(false);
    expect(await api.fotoDoProduto('p1')).toBeNull();
    expect(db.all("SELECT 1 FROM eventos WHERE tipo = 'foto_produto_trocada'")).toHaveLength(2);
  });
});
