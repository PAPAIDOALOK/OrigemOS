import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArquivoCatalogo, Insumo, Produto, ProdutoDoCatalogo } from '@origem/core';
import { driverNodeSqlite, listarCodigosEan, migrar, repo, salvarCodigo, type SqlDriver } from '@origem/db';
import type { CadastroDoCatalogo } from '../src/main/cadastroDoCatalogo';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { fotoDoCatalogo, lerCatalogo, pastaDoCatalogo } from '../src/main/catalogo';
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

describe('catálogo: onde fica a pasta', () => {
  it('no dev, resources/catalogo do app; instalado, a pasta catalogo dos recursos do executável', () => {
    expect(pastaDoCatalogo({ isPackaged: false, appPath: join('x', 'caixa'), resourcesPath: join('y', 'resources') }))
      .toBe(join('x', 'caixa', 'resources', 'catalogo'));
    expect(pastaDoCatalogo({ isPackaged: true, appPath: join('y', 'resources', 'app.asar'), resourcesPath: join('y', 'resources') }))
      .toBe(join('y', 'resources', 'catalogo'));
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
    await api.entrarOperador('9999');
  });
  afterEach(() => rmSync(pasta, { recursive: true, force: true }));

  const insumo = (id: string, nome = id): Insumo => ({
    id, lojaId: 'origem', nome, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'Pacote de 12', fator: 12 }],
    estoqueMinimo: 0, ativo: true, atualizadoEm: T,
  });
  const comInsumo = (p: Produto, insumoId: string): Produto => ({ ...p, ficha: { fixos: [{ insumoId, quantidade: 1 }], grupos: [] } });
  const cadastro = (over: Partial<CadastroDoCatalogo> = {}): CadastroDoCatalogo => ({
    produto: produto('novo', '7894900011517'), insumo: insumo('i-novo', 'Amstel'),
    codigos: [{ codigo: '7894900011517', embalagem: null }, { codigo: '7891991010030', embalagem: 'Pacote de 12' }],
    entrada: { embalagem: null, quantidade: 24, custoTotalCentavos: 4800 }, ...over,
  });
  const contagens = () => ({
    produtos: repo.listarProdutos(db, 'origem').length, insumos: repo.listarInsumos(db, 'origem').length,
    codigos: listarCodigosEan(db, 'origem').length, movimentos: repo.listarMovimentos(db, { lojaId: 'origem' }).length,
  });

  it('naLoja traz o código de produto ativo e o de embalagem de insumo usado por produto ativo', async () => {
    repo.salvarProduto(db, produto('ativo', '7894900011517'));
    repo.salvarProduto(db, produto('velho', '7891991010023', { ativo: false }));
    repo.salvarInsumo(db, insumo('i1'));
    repo.salvarProduto(db, comInsumo(produto('com-pacote', null), 'i1'));
    salvarCodigo(db, { id: 'c1', lojaId: 'origem', tipo: 'ean', codigo: '7891991010030', insumoId: 'i1', embalagem: 'Pacote de 12', atualizadoEm: T });
    const c = await api.catalogo();
    expect(c?.produtos).toHaveLength(4);
    expect([...c!.naLoja].sort()).toEqual(['7891991010030', '7894900011517']);
  });

  it('um produto cadastrado pelo catálogo e depois desativado sai de naLoja (o código da unidade e o do pacote)', async () => {
    await api.cadastrarDoCatalogo(cadastro(), null);
    expect([...(await api.catalogo())!.naLoja].sort()).toEqual(['7891991010030', '7894900011517']);
    repo.salvarProduto(db, { ...repo.buscarProduto(db, 'origem', 'novo')!, ativo: false });
    expect((await api.catalogo())!.naLoja).toEqual([]);
  });

  it('sem pasta, ou com o arquivo quebrado, devolve null; sem operador, recusa', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaFotos: fotos });
    await sem.entrarOperador('9999');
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

  it('cadastrarDoCatalogo grava insumo, produto ligado, códigos e entrada, e copia a foto por último', async () => {
    const r = await api.cadastrarDoCatalogo(cadastro(), '7894900011517');
    expect(r).toEqual({ aviso: null });
    expect(repo.buscarProduto(db, 'origem', 'novo')?.ficha.fixos).toEqual([{ insumoId: 'i-novo', quantidade: 1 }]);
    expect(await api.acharCodigoBarras('7891991010030')).toMatchObject({ insumoId: 'i-novo', embalagem: 'Pacote de 12' });
    expect(await api.acharCodigoBarras('7894900011517')).toMatchObject({ insumoId: 'i-novo', embalagem: null });
    expect(contagens().movimentos).toBe(1);
    expect(readFileSync(join(fotos, 'novo.jpg'))).toEqual(JPG);
  });

  it('código que já é de outro produto: recusa e não grava nada', async () => {
    repo.salvarProduto(db, produto('outro', '7891991010023', { nome: 'Skol' }));
    const antes = contagens();
    await expect(api.cadastrarDoCatalogo(cadastro({ codigos: [{ codigo: '7891991010023', embalagem: null }] }), '7894900011517'))
      .rejects.toThrow('Esse código já é de Skol');
    expect(contagens()).toEqual(antes);
    expect(existsSync(join(fotos, 'novo.jpg'))).toBe(false);
  });

  it('código de embalagem já ligado a outro insumo: recusa e não grava nada', async () => {
    repo.salvarInsumo(db, insumo('i-outro', 'Brahma'));
    salvarCodigo(db, { id: 'c9', lojaId: 'origem', tipo: 'ean', codigo: '7891991010030', insumoId: 'i-outro', embalagem: 'Pacote de 12', atualizadoEm: T });
    const antes = contagens();
    await expect(api.cadastrarDoCatalogo(cadastro(), null)).rejects.toThrow('Esse código já é de Brahma');
    expect(contagens()).toEqual(antes);
  });

  it('dígito verificador errado ou código repetido: bloqueia e não grava nada', async () => {
    const antes = contagens();
    await expect(api.cadastrarDoCatalogo(cadastro({ codigos: [{ codigo: '7894900011518', embalagem: null }] }), null))
      .rejects.toThrow('Código de barras inválido (confira os números)');
    await expect(api.cadastrarDoCatalogo(cadastro({ codigos: [{ codigo: '7894900011517', embalagem: null }, { codigo: '7894900011517', embalagem: 'Pacote de 12' }] }), null))
      .rejects.toThrow(/inválido/);
    expect(contagens()).toEqual(antes);
  });

  it('UPC-A de 12 dígitos e o mesmo com 0 na frente são o mesmo código: recusa o que já é de outro produto', async () => {
    repo.salvarProduto(db, produto('monster', '0070847022305', { nome: 'Monster antigo' }));
    const antes = contagens();
    const monster = cadastro({ produto: produto('novo', '070847022305'), codigos: [{ codigo: '070847022305', embalagem: null }], entrada: null });
    await expect(api.cadastrarDoCatalogo(monster, null)).rejects.toThrow('Esse código já é de Monster antigo');
    expect(contagens()).toEqual(antes);
  });

  it('código de embalagem gravado com 13 dígitos (0 na frente) e ligado a outro insumo: recusa o de 12', async () => {
    repo.salvarInsumo(db, insumo('i-outro', 'Red Bull'));
    salvarCodigo(db, { id: 'c9', lojaId: 'origem', tipo: 'ean', codigo: '0611269991000', insumoId: 'i-outro', embalagem: null, atualizadoEm: T });
    const antes = contagens();
    const c = cadastro({ codigos: [{ codigo: '7894900011517', embalagem: null }, { codigo: '611269991000', embalagem: 'Pacote de 12' }] });
    await expect(api.cadastrarDoCatalogo(c, null)).rejects.toThrow('Esse código já é de Red Bull');
    expect(contagens()).toEqual(antes);
  });

  it('código interno que não é código de barras válido não conta como o mesmo GTIN ("00" e "00000000"; 7 dígitos e EAN-8 com 0)', async () => {
    repo.salvarProduto(db, produto('interno-2', '00', { nome: 'Interno 2' }));
    repo.salvarProduto(db, produto('interno-7', '1234565', { nome: 'Interno 7' }));
    repo.salvarInsumo(db, insumo('i-int', 'Insumo interno'));
    salvarCodigo(db, { id: 'c-int', lojaId: 'origem', tipo: 'ean', codigo: '1234565', insumoId: 'i-int', embalagem: null, atualizadoEm: T });
    await api.cadastrarDoCatalogo(cadastro({ produto: produto('novo', '00000000'), codigos: [{ codigo: '00000000', embalagem: null }], entrada: null }), null);
    await api.cadastrarDoCatalogo(cadastro({
      produto: produto('novo7', '01234565'), insumo: insumo('i-novo7', 'Novo 7'), codigos: [{ codigo: '01234565', embalagem: null }], entrada: null,
    }), null);
    expect(repo.buscarProduto(db, 'origem', 'novo')?.codigo).toBe('00000000');
    expect(repo.buscarProduto(db, 'origem', 'novo7')?.codigo).toBe('01234565');
  });

  it('o mesmo UPC-A com 12 e com 13 dígitos, na unidade e no pacote, conta como repetido', async () => {
    const antes = contagens();
    const c = cadastro({
      produto: produto('novo', '070847022305'),
      codigos: [{ codigo: '070847022305', embalagem: null }, { codigo: '0070847022305', embalagem: 'Pacote de 12' }],
    });
    await expect(api.cadastrarDoCatalogo(c, null)).rejects.toThrow(/inválido/);
    expect(contagens()).toEqual(antes);
  });

  it('UPC-A de 12 dígitos é cadastrado como está e entra em naLoja', async () => {
    await api.cadastrarDoCatalogo(cadastro({ produto: produto('novo', '070847022305'), codigos: [{ codigo: '070847022305', embalagem: null }], entrada: null }), null);
    expect(repo.buscarProduto(db, 'origem', 'novo')?.codigo).toBe('070847022305');
    expect((await api.catalogo())!.naLoja).toEqual(['070847022305']);
  });

  it('operador sem gerente (havendo gerente na loja): nada é gravado', async () => {
    // a loja tem gerente (Bia); Ana entra como operadora
    await api.entrarOperador('1234');
    const antes = contagens();
    await expect(api.cadastrarDoCatalogo(cadastro(), '7894900011517')).rejects.toThrow(/gerente/i);
    expect(contagens()).toEqual(antes);
    expect(existsSync(join(fotos, 'novo.jpg'))).toBe(false);
    await api.entrarOperador('9999');
    await expect(api.cadastrarDoCatalogo(cadastro(), null)).resolves.toEqual({ aviso: null });
  });

  it('falha na entrada de estoque desfaz tudo', async () => {
    const antes = contagens();
    await expect(api.cadastrarDoCatalogo(cadastro({ entrada: { embalagem: 'Caixa inexistente', quantidade: 1, custoTotalCentavos: 100 } }), '7894900011517'))
      .rejects.toThrow(/Embalagem não encontrada/);
    expect(contagens()).toEqual(antes);
    expect(existsSync(join(fotos, 'novo.jpg'))).toBe(false);
  });

  it('repetir com os mesmos ids é idempotente: não duplica nada nem dá a entrada de novo', async () => {
    await api.cadastrarDoCatalogo(cadastro(), null);
    const depois = contagens();
    await api.cadastrarDoCatalogo(cadastro(), null);
    expect(contagens()).toEqual(depois);
  });

  it('a foto falha depois do commit: o cadastro fica e volta o aviso', async () => {
    // um arquivo no lugar da pasta de fotos: gravar a foto falha
    writeFileSync(fotos, 'não é pasta');
    const r = await api.cadastrarDoCatalogo(cadastro(), '7894900011517');
    expect(r.aviso).toBe('Produto cadastrado, mas a foto não foi copiada');
    expect(repo.buscarProduto(db, 'origem', 'novo')).toBeDefined();
  });
});
