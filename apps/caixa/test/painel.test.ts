import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Contexto, Insumo, Produto } from '@origem/core';
import {
  driverNodeSqlite, executarComando, executarComandoCaixa, migrar, registrarEntrada, repo, salvarMesa, type SqlDriver,
} from '@origem/db';
import { aprovarAparelho } from '../src/main/acesso';
import { resumoPainel } from '../src/main/painel';
import { iniciarServidor } from '../src/main/servidor';
import { pessoa, semearPessoas } from './fixtures/pessoas';

const produto = (): Produto => ({
  id: 'lata', lojaId: 'origem', nome: 'Lata', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
const insumo = (id: string, minimo: number): Insumo => ({
  id, lojaId: 'origem', nome: id, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: minimo,
  ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
let n = 0;
const ctx = (): Contexto => {
  return { lojaId: 'origem', aparelho: 'caixa-1', agora: '2026-11-29T12:00:00.000Z', novoId: () => `id-${++n}` };
};
const autor: Autor = { pessoa: pessoa('bia', true), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };

let db: SqlDriver;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarProduto(db, produto());
  salvarMesa(db, { id: 'm1', lojaId: 'origem', numero: 1, nome: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  salvarMesa(db, { id: 'm2', lojaId: 'origem', numero: 2, nome: 'Varanda', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  semearPessoas(db);
});

describe('resumoPainel', () => {
  it('loja parada: caixa fechado, nenhuma comanda', () => {
    const r = resumoPainel(db, 'origem', 'agora');
    expect(r).toMatchObject({
      geradoEm: 'agora', caixa: { aberto: false }, comandas: [], abertoCentavos: 0,
      mesas: { total: 2, ocupadas: 0 }, estoqueBaixo: [], produtosAtivos: 1,
    });
  });

  it('mostra o caixa aberto, as comandas e as mesas ocupadas', () => {
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 5000 }, autor, ctx());
    executarComando(db, { tipo: 'abrir', comandaId: 'c1', mesaId: 'm2', cartao: null }, autor, ctx());
    executarComando(db, {
      tipo: 'lancar', comandaId: 'c1', loteId: 'l1',
      itens: [{ id: 'i1', produtoId: 'lata', quantidade: 3, escolhas: {}, escolhasCombo: null, observacao: '' }],
    }, autor, ctx());
    const r = resumoPainel(db, 'origem', 'agora');
    expect(r.caixa).toMatchObject({ aberto: true, operador: 'bia', trocoCentavos: 5000, recebidoCentavos: 0 });
    expect(r.comandas).toEqual([
      { id: 'c1', nome: 'Mesa 2 (Varanda)', abertaEm: '2026-11-29T12:00:00.000Z', itens: 3, totalCentavos: 2400, restanteCentavos: 2400 },
    ]);
    expect(r.abertoCentavos).toBe(2400);
    expect(r.mesas).toEqual({ total: 2, ocupadas: 1 });
  });

  it('lista só o estoque abaixo do mínimo, o mais crítico primeiro', () => {
    repo.salvarInsumo(db, insumo('gelo', 10));
    repo.salvarInsumo(db, insumo('copo', 100));
    repo.salvarInsumo(db, insumo('limao', 5));
    repo.salvarInsumo(db, insumo('sem-minimo', 0));
    registrarEntrada(db, { insumoId: 'gelo', embalagem: null, quantidade: 8, custoTotalCentavos: 0 }, ctx());
    registrarEntrada(db, { insumoId: 'copo', embalagem: null, quantidade: 10, custoTotalCentavos: 0 }, ctx());
    registrarEntrada(db, { insumoId: 'limao', embalagem: null, quantidade: 6, custoTotalCentavos: 0 }, ctx());
    expect(resumoPainel(db, 'origem', 'agora').estoqueBaixo).toEqual([
      { id: 'copo', nome: 'copo', unidade: 'un', saldo: 10, minimo: 100 },
      { id: 'gelo', nome: 'gelo', unidade: 'un', saldo: 8, minimo: 10 },
    ]);
  });
});

describe('servidor: painel do dono', () => {
  let srv: Awaited<ReturnType<typeof iniciarServidor>>;
  let base: string;

  async function subir(pastaPainel?: string): Promise<void> {
    srv = await iniciarServidor({
      db, lojaId: 'origem', porta: 0, pastaGarcom: join(tmpdir(), 'origem-garcom-inexistente'), pastaPainel,
      host: '127.0.0.1', aoMudar: () => {},
    });
    base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
  }
  beforeEach(() => subir());
  afterEach(() => srv.parar());

  async function entrar(pin: string): Promise<Record<string, string>> {
    const json = { 'content-type': 'application/json' };
    const a = await (await fetch(`${base}/api/aparelho`, { method: 'POST', headers: json, body: JSON.stringify({ nome: 'PC do dono' }) })).json();
    aprovarAparelho(db, 'origem', a.aparelhoId, 'PC do dono');
    const ap = { 'x-aparelho': `${a.aparelhoId}:${a.token}` };
    const s = await (await fetch(`${base}/api/entrar`, { method: 'POST', headers: { ...json, ...ap }, body: JSON.stringify({ pin }) })).json();
    return { ...ap, authorization: `Bearer ${s.sessaoToken}` };
  }

  it('gerente vê o resumo; garçom não', async () => {
    const dono = await fetch(`${base}/api/painel`, { headers: await entrar('9999') });
    expect(dono.status).toBe(200);
    expect(await dono.json()).toMatchObject({ caixa: { aberto: false }, produtosAtivos: 1 });

    const garcom = await fetch(`${base}/api/painel`, { headers: await entrar('1234') });
    expect(garcom.status).toBe(403);
    expect(await garcom.json()).toEqual({ erro: 'Precisa do PIN de um gerente' });

    expect((await fetch(`${base}/api/painel`)).status).toBe(403);
  });

  it('sem o painel instalado mostra um aviso; /painel vai para /painel/', async () => {
    const r = await fetch(`${base}/painel/`);
    expect(await r.text()).toContain('Painel do dono ainda não instalado');
    const sem = await fetch(`${base}/painel`, { redirect: 'manual' });
    expect(sem.status).toBe(301);
    expect(sem.headers.get('location')).toBe('/painel/');
  });

  it('serve a pasta do painel e não sai dela', async () => {
    await srv.parar();
    const pasta = mkdtempSync(join(tmpdir(), 'painel-'));
    writeFileSync(join(pasta, 'index.html'), '<h1>Painel</h1>');
    await subir(pasta);
    expect(await (await fetch(`${base}/painel/`)).text()).toBe('<h1>Painel</h1>');
    expect((await fetch(`${base}/painel/..%2f..%2fetc%2fpasswd`)).status).toBe(404);
    expect(await (await fetch(`${base}/`)).text()).toContain('App do garçom ainda não instalado');
  });
});
