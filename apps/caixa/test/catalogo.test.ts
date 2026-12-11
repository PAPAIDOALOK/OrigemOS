import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArquivoCatalogo, Produto, ProdutoDoCatalogo } from '@origem/core';
import { driverNodeSqlite, migrar, repo, salvarCodigo, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { fotoDoCatalogo, lerCatalogo } from '../src/main/catalogo';
import { semearPessoas } from './fixtures/pessoas';

const T = '2026-01-01T00:00:00Z';
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const item = (codigo: string, over: Partial<ProdutoDoCatalogo> = {}): ProdutoDoCatalogo => ({
  codigo, nome: `Produto ${codigo}`, marca: 'Marca', volume: '350ml', teorAlcoolico: null, setor: 'Bebidas', categoria: 'Cervejas',
  pacote: null, foto: false, fonte: 'prints', ...over,
});
const arquivo = (produtos: unknown[], versao = 1): string => JSON.stringify({ versao, geradoEm: T, produtos });
const produto = (id: string, codigo: string | null, over: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome: id, categoria: 'Cervejas', precoCentavos: 500, codigo, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: T, ...over,
});

describe('catálogo: leitura da pasta', () => {
  let pasta: string;
  beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'catalogo-')); mkdirSync(join(pasta, 'fotos')); });
  afterEach(() => rmSync(pasta, { recursive: true, force: true }));

  it('lê o arquivo de exemplo', () => {
    const itens = [item('7894900011517'), item('7891991010023', { pacote: { quantidade: 12, codigo: null }, fonte: 'off' })];
    writeFileSync(join(pasta, 'catalogo.json'), arquivo(itens));
    const c: ArquivoCatalogo | null = lerCatalogo(pasta);
    expect(c?.produtos).toEqual(itens);
  });

  it('devolve null, sem lançar: sem arquivo, JSON quebrado, versão desconhecida ou item sem código', () => {
    expect(lerCatalogo(pasta)).toBeNull();
    writeFileSync(join(pasta, 'catalogo.json'), '{ quebrado');
    expect(lerCatalogo(pasta)).toBeNull();
    writeFileSync(join(pasta, 'catalogo.json'), arquivo([item('7894900011517')], 2));
    expect(lerCatalogo(pasta)).toBeNull();
    const { codigo: _c, ...semCodigo } = item('7894900011517');
    writeFileSync(join(pasta, 'catalogo.json'), arquivo([item('7891991010023'), semCodigo]));
    expect(lerCatalogo(pasta)).toBeNull();
    writeFileSync(join(pasta, 'catalogo.json'), arquivo([item('7894900011517', { pacote: { quantidade: 1.5, codigo: null } })]));
    expect(lerCatalogo(pasta)).toBeNull();
    writeFileSync(join(pasta, 'catalogo.json'), 'null');
    expect(lerCatalogo(pasta)).toBeNull();
  });

  it('o catálogo que vai no instalador passa na própria conferência', () => {
    const real = join(__dirname, '../resources/catalogo');
    const c = lerCatalogo(real);
    expect(c).not.toBeNull();
    expect(c!.produtos.length).toBeGreaterThan(1000);
  });

  it('foto: devolve data URL; código fora do padrão, com "../" ou sem foto devolve null', () => {
    writeFileSync(join(pasta, 'fotos', '7894900011517.jpg'), JPG);
    expect(fotoDoCatalogo(pasta, '7894900011517')).toBe(`data:image/jpeg;base64,${JPG.toString('base64')}`);
    expect(fotoDoCatalogo(pasta, '../x')).toBeNull();
    expect(fotoDoCatalogo(pasta, '..\\..\\catalogo')).toBeNull();
    expect(fotoDoCatalogo(pasta, '1234567')).toBeNull();
    expect(fotoDoCatalogo(pasta, '7891991010023')).toBeNull();
  });
});

describe('catálogo pela ponte', () => {
  let db: SqlDriver;
  let api: ApiCaixa;
  let pasta: string;
  let fotos: string;
  beforeEach(async () => {
    db = driverNodeSqlite(':memory:');
    migrar(db);
    semearPessoas(db);
    pasta = mkdtempSync(join(tmpdir(), 'catalogo-'));
    mkdirSync(join(pasta, 'catalogo', 'fotos'), { recursive: true });
    fotos = join(pasta, 'fotos');
    writeFileSync(join(pasta, 'catalogo', 'catalogo.json'), arquivo([item('7894900011517'), item('7891991010023'), item('7896045505311'), item('7891000100103')]));
    writeFileSync(join(pasta, 'catalogo', 'fotos', '7894900011517.jpg'), JPG);
    api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaFotos: fotos, pastaCatalogo: join(pasta, 'catalogo') });
    await api.entrarOperador('1234');
  });
  afterEach(() => rmSync(pasta, { recursive: true, force: true }));

  it('naLoja traz o código de produto ativo e o de embalagem cadastrada, e não o de produto desativado', async () => {
    repo.salvarProduto(db, produto('ativo', '7894900011517'));
    repo.salvarProduto(db, produto('velho', '7891991010023', { ativo: false }));
    salvarCodigo(db, { id: 'c1', lojaId: 'origem', tipo: 'ean', codigo: '7896045505311', insumoId: 'i1', embalagem: 'Pacote de 12', atualizadoEm: T });
    const c = await api.catalogo();
    expect(c?.produtos).toHaveLength(4);
    expect([...c!.naLoja].sort()).toEqual(['7894900011517', '7896045505311']);
  });

  it('sem pasta, ou com o arquivo quebrado, devolve null; sem operador, recusa', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaFotos: fotos });
    await sem.entrarOperador('1234');
    expect(await sem.catalogo()).toBeNull();
    expect(await sem.fotoDoCatalogo('7894900011517')).toBeNull();
    writeFileSync(join(pasta, 'catalogo', 'catalogo.json'), '{ quebrado');
    expect(await api.catalogo()).toBeNull();
    const deslogado = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaCatalogo: join(pasta, 'catalogo') });
    await expect(deslogado.catalogo()).rejects.toThrow(/PIN|entre/i);
  });

  it('fotoDoCatalogo devolve a foto e recusa caminho fora da pasta', async () => {
    expect(await api.fotoDoCatalogo('7894900011517')).toBe(`data:image/jpeg;base64,${JPG.toString('base64')}`);
    expect(await api.fotoDoCatalogo('../x')).toBeNull();
    expect(await api.fotoDoCatalogo('7891991010023')).toBeNull();
  });

  it('copiarFotoDoCatalogo grava fotos/<produtoId>.jpg pelo salvarFoto', async () => {
    repo.salvarProduto(db, produto('novo', '7894900011517'));
    await api.copiarFotoDoCatalogo('7894900011517', 'novo');
    expect(readFileSync(join(fotos, 'novo.jpg'))).toEqual(JPG);
    // sem foto no catálogo: nada acontece
    repo.salvarProduto(db, produto('sem', '7891991010023'));
    await api.copiarFotoDoCatalogo('7891991010023', 'sem');
    expect(existsSync(join(fotos, 'sem.jpg'))).toBe(false);
    // id fora do padrão ou produto que não existe
    await expect(api.copiarFotoDoCatalogo('7894900011517', '../fora')).rejects.toThrow(/não encontrado|inválido/i);
    await expect(api.copiarFotoDoCatalogo('7894900011517', 'nao-existe')).rejects.toThrow(/não encontrado/i);
  });

  it('salvarCodigoBarras liga o código ao insumo e à embalagem', async () => {
    await api.salvarCodigoBarras({ codigo: '7896045505311', insumoId: 'i1', embalagem: 'Pacote de 12' });
    expect((await api.acharCodigoBarras('7896045505311'))).toMatchObject({ insumoId: 'i1', embalagem: 'Pacote de 12' });
    await expect(api.salvarCodigoBarras({ codigo: 'abc', insumoId: 'i1', embalagem: null })).rejects.toThrow(/inválido/i);
  });
});
