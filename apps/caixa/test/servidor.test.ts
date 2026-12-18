import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, salvarMesa, salvarPessoa, type SqlDriver } from '@origem/db';
import { marcarVisto } from '@origem/impressao';
import { aprovarAparelho, pedirAcesso, revogarAparelho } from '../src/main/acesso';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { criarApi } from '../src/main/api';
import { pessoa, semearPessoas } from './fixtures/pessoas';
import { iniciarServidor, portaPadrao } from '../src/main/servidor';
import { arquivoDoLogo, salvarLogo } from '../src/main/marca';

const produto = (): Produto => ({
  id: 'lata', lojaId: 'origem', nome: 'Lata', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
const item = (id: string) => ({ id, produtoId: 'lata', quantidade: 1, escolhas: {}, observacao: '' });

let db: SqlDriver;
let srv: Awaited<ReturnType<typeof iniciarServidor>>;
let base: string;
let agora: number;
let mudou: string[][];
let impressoes: number;
let restaurando: boolean;
let pastaMarca: string;

async function subir(pastaGarcom = join(tmpdir(), 'origem-garcom-inexistente')): Promise<void> {
  srv = await iniciarServidor({
    db, lojaId: 'origem', porta: 0, pastaGarcom, host: '127.0.0.1', agora: () => agora,
    pastaMarca, aoMudar: (ids) => mudou.push(ids), aoImprimir: () => { impressoes++; }, restaurando: () => restaurando,
  });
  base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
}

beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarProduto(db, produto());
  repo.salvarProduto(db, { ...produto(), id: 'velha', nome: 'Velha', categoria: 'Antigos', ativo: false });
  salvarMesa(db, { id: 'm1', lojaId: 'origem', numero: 1, nome: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  semearPessoas(db);
  agora = 1_000_000;
  mudou = [];
  impressoes = 0;
  restaurando = false;
  pastaMarca = join(mkdtempSync(join(tmpdir(), 'marca-srv-')), 'marca');
  await subir();
});
afterEach(async () => {
  await srv.parar();
  rmSync(join(pastaMarca, '..'), { recursive: true, force: true });
});

type Resp = { status: number; json: any };
async function chamar(metodo: string, caminho: string, corpo?: unknown, cab: Record<string, string> = {}): Promise<Resp> {
  const r = await fetch(base + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...cab },
    body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
  const texto = await r.text();
  let json: unknown = null;
  try { json = JSON.parse(texto); } catch { json = texto; }
  return { status: r.status, json };
}

/** Pede acesso e aprova no caixa; devolve o cabeçalho X-Aparelho. */
async function celular(aprovar = true): Promise<Record<string, string>> {
  const r = await chamar('POST', '/api/aparelho', { nome: 'Celular' });
  expect(r.status).toBe(200);
  if (aprovar) aprovarAparelho(db, 'origem', r.json.aparelhoId, 'Celular');
  return { 'x-aparelho': `${r.json.aparelhoId}:${r.json.token}` };
}

async function logado(pin = '1234'): Promise<Record<string, string>> {
  const ap = await celular();
  const r = await chamar('POST', '/api/entrar', { pin }, ap);
  expect(r.status).toBe(200);
  return { ...ap, authorization: `Bearer ${r.json.sessaoToken}` };
}

const abrir = { tipo: 'abrir', comandaId: 'c1', mesaId: 'm1', cartao: null };

describe('acesso', () => {
  it('aparelho novo fica 403 até ser aprovado no caixa', async () => {
    const ap = await celular(false);
    const r = await chamar('POST', '/api/entrar', { pin: '1234' }, ap);
    expect(r).toEqual({ status: 403, json: { erro: 'Aparelho aguardando aprovação no caixa' } });
    aprovarAparelho(db, 'origem', ap['x-aparelho']!.split(':')[0]!, 'Celular da Ana');
    const ok = await chamar('POST', '/api/entrar', { pin: '1234' }, ap);
    expect(ok.status).toBe(200);
    expect(ok.json.pessoa).toMatchObject({ id: 'ana', nome: 'ana' });
    expect(ok.json.sessaoToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('sem X-Aparelho ou com token errado: 403', async () => {
    expect((await chamar('POST', '/api/entrar', { pin: '1234' })).status).toBe(403);
    const ap = await celular();
    const id = ap['x-aparelho']!.split(':')[0]!;
    expect((await chamar('POST', '/api/entrar', { pin: '1234' }, { 'x-aparelho': `${id}:errado` })).status).toBe(403);
  });

  it('PIN errado: 401; sem sessão: 401', async () => {
    const ap = await celular();
    expect(await chamar('POST', '/api/entrar', { pin: '0000' }, ap)).toEqual({ status: 401, json: { erro: 'PIN inválido' } });
    expect(await chamar('GET', '/api/comandas', undefined, ap)).toEqual({ status: 401, json: { erro: 'Entre com seu PIN' } });
    expect((await chamar('GET', '/api/comandas', undefined, { ...ap, authorization: 'Bearer inventado' })).status).toBe(401);
  });

  it('5 PINs errados do mesmo aparelho: 429 por 5 minutos', async () => {
    const ap = await celular();
    for (let i = 0; i < 5; i++) expect((await chamar('POST', '/api/entrar', { pin: '0000' }, ap)).status).toBe(401);
    expect(await chamar('POST', '/api/entrar', { pin: '1234' }, ap))
      .toEqual({ status: 429, json: { erro: 'Muitas tentativas. Aguarde 5 minutos.' } });
    agora += 5 * 60_000;
    expect((await chamar('POST', '/api/entrar', { pin: '1234' }, ap)).status).toBe(200);
  });

  it('sessão expira em 12 h', async () => {
    const cab = await logado();
    expect((await chamar('GET', '/api/comandas', undefined, cab)).status).toBe(200);
    agora += 12 * 3600_000;
    expect((await chamar('GET', '/api/comandas', undefined, cab)).status).toBe(401);
  });

  it('sessão de uma pessoa desativada deixa de valer', async () => {
    const cab = await logado();
    salvarPessoa(db, { ...pessoa('ana'), ativo: false }, null);
    expect((await chamar('GET', '/api/comandas', undefined, cab)).status).toBe(401);
  });
});

describe('comandas pelo celular', () => {
  it('dados: mesas, produtos ativos e categorias', async () => {
    const r = await chamar('GET', '/api/dados', undefined, await logado());
    expect(r.status).toBe(200);
    expect(r.json.mesas.map((m: { id: string }) => m.id)).toEqual(['m1']);
    expect(r.json.produtos.map((p: { id: string }) => p.id)).toEqual(['lata']);
    expect(r.json.categorias).toEqual(['Bar']);
    expect(r.json.pessoas.map((p: { id: string }) => p.id).sort()).toEqual(['ana', 'bia']);
    expect(JSON.stringify(r.json)).not.toMatch(/pin/i);
  });

  it('dados: inativo que vai dentro de um combo ativo segue junto (ativo: false), sem entrar nas categorias', async () => {
    repo.salvarProduto(db, { ...produto(), id: 'copao', nome: 'Copão', categoria: 'Drinks', ativo: false });
    repo.salvarProduto(db, { ...produto(), id: 'combo', nome: 'Combo', categoria: 'Combos',
      combo: { componentes: [{ produtoId: 'copao', quantidade: 2 }], utensilios: [] } });
    const r = await chamar('GET', '/api/dados', undefined, await logado());
    expect(r.json.produtos.map((p: { id: string; ativo: boolean }) => [p.id, p.ativo]).sort())
      .toEqual([['combo', true], ['copao', false], ['lata', true]]);
    expect(r.json.categorias.sort()).toEqual(['Bar', 'Combos']);
  });

  it('dados: as regras Leve N ativas vão junto (as inativas não)', async () => {
    const regra = { id: 'r1', lojaId: 'origem', nome: 'Latas', categorias: ['Bar'], produtos: [], n: 3, precoGrupoCentavos: 2500,
      acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z' };
    repo.salvarRegraLeveN(db, regra);
    repo.salvarRegraLeveN(db, { ...regra, id: 'r2', ativa: false });
    const r = await chamar('GET', '/api/dados', undefined, await logado());
    expect(r.json.regras).toEqual([expect.objectContaining({ id: 'r1', n: 3, precoGrupoCentavos: 2500 })]);
  });

  it('lançar com o mesmo loteId duas vezes dá um item só', async () => {
    const cab = await logado();
    expect((await chamar('POST', '/api/comando', { comando: abrir }, cab)).status).toBe(200);
    const lancar = { tipo: 'lancar', comandaId: 'c1', loteId: 'lote-1', itens: [item('i1')] };
    const r1 = await chamar('POST', '/api/comando', { comando: lancar }, cab);
    const r2 = await chamar('POST', '/api/comando', { comando: lancar }, cab);
    expect(r1.status).toBe(200);
    expect(r1.json.jaExecutado).toBe(false);
    expect(r2).toMatchObject({ status: 200, json: { jaExecutado: true } });
    const c = await chamar('GET', '/api/comandas/c1', undefined, cab);
    expect(c.status).toBe(200);
    expect(c.json.estado.itens).toHaveLength(1);
    expect(c.json.estado.itens[0].pessoaId).toBe('ana');
    expect(c.json.conta.totalCentavos).toBe(800);
    const lista = await chamar('GET', '/api/comandas', undefined, cab);
    expect(lista.json).toHaveLength(1);
    expect(lista.json[0]).toMatchObject({ estado: { id: 'c1' }, conta: { totalCentavos: 800 } });
    // avisou a janela do caixa só quando mudou algo
    expect(mudou).toEqual([['c1'], ['c1']]);
  });

  it('o celular nunca é caixa: pagar dá 422', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    const pagar = { tipo: 'pagar', comandaId: 'c1', pagamentoId: 'p1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] };
    expect(await chamar('POST', '/api/comando', { comando: pagar, origem: 'caixa' }, cab))
      .toEqual({ status: 422, json: { erro: 'Só o caixa pode fazer isso' } });
  });

  it('o celular não lança fiado nem vincula cliente: 422 com a mensagem do core, nada gravado', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] } }, cab);
    const fiado = (devedor: unknown) => ({
      tipo: 'pagar', comandaId: 'c1', pagamentoId: 'p1', forma: 'fiado', valorCentavos: 800, recebidoCentavos: null, itens: [], devedor,
    });
    const recusado = { status: 422, json: { erro: 'Só o caixa pode fazer isso' } };
    expect(await chamar('POST', '/api/comando', { comando: fiado({ tipo: 'cliente', id: 'k1' }) }, cab)).toEqual(recusado);
    expect(await chamar('POST', '/api/comando', { comando: fiado({ tipo: 'equipe', id: 'ana' }) }, cab)).toEqual(recusado);
    expect(await chamar('POST', '/api/comando', { comando: fiado({ tipo: 'loja', id: null }), gerentePin: '9999' }, cab)).toEqual(recusado);
    expect(await chamar('POST', '/api/comando', { comando: { tipo: 'vincular_cliente', comandaId: 'c1', clienteId: 'k1' } }, cab))
      .toEqual(recusado);
    const c = await chamar('GET', '/api/comandas/c1', undefined, cab);
    expect(c.json.estado).toMatchObject({ pagamentos: [], clienteId: null });
  });

  it('cancelar item impresso exige PIN de gerente', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] } }, cab);
    db.run(
      "INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES ('f1', 'origem', 'cozinha', x'7b7d', '[\"i1\"]', 'x')",
    );
    marcarVisto(db, 'f1');
    const cancelar = { tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' };
    expect(await chamar('POST', '/api/comando', { comando: cancelar }, cab))
      .toEqual({ status: 422, json: { erro: 'Precisa do PIN de um gerente' } });
    expect(await chamar('POST', '/api/comando', { comando: cancelar, gerentePin: '1234' }, cab))
      .toEqual({ status: 403, json: { erro: 'Precisa do PIN de um gerente' } });
    const ok = await chamar('POST', '/api/comando', { comando: cancelar, gerentePin: '9999' }, cab);
    expect(ok.status).toBe(200);
    const c = await chamar('GET', '/api/comandas/c1', undefined, cab);
    expect(c.json.estado.itens[0].cancelado).toBe(true);
  });

  it('comandoId deixa reenviar sem repetir', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    const trocar = { tipo: 'trocar_mesa', comandaId: 'c1', mesaId: 'm1' };
    expect((await chamar('POST', '/api/comando', { comando: trocar, comandoId: 'k1' }, cab)).json.jaExecutado).toBe(false);
    expect((await chamar('POST', '/api/comando', { comando: trocar, comandoId: 'k1' }, cab)).json.jaExecutado).toBe(true);
  });

  it('comanda inexistente: 404', async () => {
    const r = await chamar('GET', '/api/comandas/nada', undefined, await logado());
    expect(r).toEqual({ status: 404, json: { erro: 'Comanda não encontrada' } });
  });

  it('conferência vai para a fila do caixa', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1'), item('i2')] } }, cab);
    const r = await chamar('POST', '/api/conferencia/c1', {}, cab);
    expect(r.status).toBe(200);
    const linha = db.get<{ papel: string; conteudo: Uint8Array }>("SELECT papel, conteudo FROM fila_impressao WHERE papel = 'caixa'");
    expect(linha?.papel).toBe('caixa');
    expect(JSON.parse(new TextDecoder().decode(linha!.conteudo))).toEqual({
      tipo: 'conferencia', comanda: 'Mesa 1',
      linhas: [{ quantidade: 1, nome: 'Lata', totalCentavos: 800 }, { quantidade: 1, nome: 'Lata', totalCentavos: 800 }],
      totalCentavos: 1600, pagoCentavos: 0, restanteCentavos: 1600,
    });
    expect(impressoes).toBeGreaterThan(0);
  });

  it('lançar com removidos: o celular manda, a conferência mostra "sem X"; removidos que não é lista de texto: 400', async () => {
    repo.salvarInsumo(db, { id: 'gelo', lojaId: 'origem', nome: 'Gelo', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
    repo.salvarProduto(db, { ...produto(), ficha: { fixos: [{ insumoId: 'gelo', quantidade: 1 }], grupos: [], removiveis: ['gelo'] } });
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    for (const removidos of ['gelo', [1], null]) {
      const r = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'lx', itens: [{ ...item('ix'), removidos }] } }, cab);
      expect(r).toEqual({ status: 400, json: { erro: 'Comando inválido' } });
    }
    expect((await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l9', itens: [{ ...item('i9'), removidos: ['nada'] }] } }, cab)))
      .toEqual({ status: 422, json: { erro: 'Não dá para tirar esse ingrediente' } });
    const ok = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [{ ...item('i1'), removidos: ['gelo'] }, item('i2')] } }, cab);
    expect(ok.status).toBe(200);
    expect((await chamar('POST', '/api/conferencia/c1', {}, cab)).status).toBe(200);
    const linha = db.get<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'caixa'");
    expect(JSON.parse(new TextDecoder().decode(linha!.conteudo)).linhas).toEqual([
      { quantidade: 1, nome: 'Lata', totalCentavos: 800, removidos: ['Gelo'] }, { quantidade: 1, nome: 'Lata', totalCentavos: 800 },
    ]);
  });

  it('combinação: a conferência mostra os sabores de cada unidade', async () => {
    repo.salvarProduto(db, { ...produto(), id: 'batata', nome: 'Batata', categoria: 'Porções', precoCentavos: 3000 });
    repo.salvarProduto(db, { ...produto(), id: 'calabresa', nome: 'Calabresa', categoria: 'Porções', precoCentavos: 3500 });
    repo.salvarProduto(db, { ...produto(), id: 'meio', nome: 'Meio a meio', categoria: 'Combinações', precoCentavos: 0,
      ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] } } });
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    const ok = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1',
      itens: [{ ...item('i1'), produtoId: 'meio', sabores: ['batata', 'calabresa'] }] } }, cab);
    expect(ok.status).toBe(200);
    expect((await chamar('POST', '/api/conferencia/c1', {}, cab)).status).toBe(200);
    const linha = db.get<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'caixa'");
    expect(JSON.parse(new TextDecoder().decode(linha!.conteudo)).linhas).toEqual([
      { quantidade: 1, nome: 'Meio a meio', totalCentavos: 3500, sabores: ['½ Batata + ½ Calabresa'] },
    ]);
  });

  it('por quilo: peso ou valor da etiqueta que não é inteiro positivo: 400; com pesoGramas lança e cobra o peso', async () => {
    repo.salvarProduto(db, { ...produto(), id: 'picanha', nome: 'Picanha', categoria: 'Açougue', precoCentavos: 5990,
      ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } });
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    let k = 0;
    for (const extra of [{ pesoGramas: 0 }, { pesoGramas: -5 }, { pesoGramas: 1.5 }, { pesoGramas: '679' }, { pesoGramas: null },
      { valorEtiquetaCentavos: 0 }, { valorEtiquetaCentavos: 40.5 }, { valorEtiquetaCentavos: '4067' }]) {
      const r = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: `lp${k++}`,
        itens: [{ ...item(`ip${k}`), produtoId: 'picanha', ...extra }] } }, cab);
      expect(r).toEqual({ status: 400, json: { erro: 'Comando inválido' } });
    }
    expect(await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'lsem',
      itens: [{ ...item('isem'), produtoId: 'picanha' }] } }, cab)).toEqual({ status: 422, json: { erro: 'Informe quanto pesou' } });
    const ok = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'lok',
      itens: [{ ...item('iok'), produtoId: 'picanha', pesoGramas: 679 }] } }, cab);
    expect(ok.status).toBe(200);
    expect((await chamar('POST', '/api/conferencia/c1', {}, cab)).status).toBe(200);
    const linha = db.get<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'caixa'");
    expect(JSON.parse(new TextDecoder().decode(linha!.conteudo)).linhas).toEqual([
      { quantidade: 1, nome: 'Picanha', totalCentavos: 4067, peso: '0,679 kg × R$ 59,90/kg' },
    ]);
  });

  it('combinação: sabores que não é lista de texto: 400; celular antigo sem sabores recebe o erro dos sabores', async () => {
    repo.salvarProduto(db, { ...produto(), id: 'batata', nome: 'Batata', categoria: 'Porções', precoCentavos: 3000 });
    repo.salvarProduto(db, { ...produto(), id: 'calabresa', nome: 'Calabresa', categoria: 'Porções', precoCentavos: 3500 });
    repo.salvarProduto(db, { ...produto(), id: 'meio', nome: 'Meio a meio', categoria: 'Combinações', precoCentavos: 0,
      ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] } } });
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    for (const sabores of ['batata', [1, 2], null, ['batata', 2]]) {
      const r = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'lx',
        itens: [{ ...item('ix'), produtoId: 'meio', sabores }] } }, cab);
      expect(r).toEqual({ status: 400, json: { erro: 'Comando inválido' } });
    }
    expect(await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l9',
      itens: [{ ...item('i9'), produtoId: 'meio' }] } }, cab))
      .toEqual({ status: 422, json: { erro: 'Escolha um sabor diferente para cada parte' } });
  });

  it('dados: nomesRemoviveis traz o nome de cada insumo removível (só deles); celular antigo lança sem removidos', async () => {
    const insumo = (id: string, nome: string) => ({ id, lojaId: 'origem', nome, unidade: 'un' as const, tipo: 'simples' as const, volumeMl: null,
      embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
    repo.salvarInsumo(db, insumo('gelo', 'Gelo'));
    repo.salvarInsumo(db, insumo('limao', 'Limão'));
    repo.salvarProduto(db, { ...produto(), ficha: { fixos: [{ insumoId: 'gelo', quantidade: 1 }, { insumoId: 'limao', quantidade: 1 }], grupos: [], removiveis: ['gelo'] } });
    const cab = await logado();
    const r = await chamar('GET', '/api/dados', undefined, cab);
    expect(r.json.nomesRemoviveis).toEqual({ gelo: 'Gelo' });
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    const antigo = await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] } }, cab);
    expect(antigo.status).toBe(200);
  });

  it('conferência com desconto: linhas brutas e uma linha Desconto (linhas − desconto = total)', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1'), item('i2')] } }, cab);
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.entrarOperador('9999');
    await api.executarComando({
      tipo: 'aplicar_desconto', comandaId: 'c1', descontoId: 'd1', alvo: 'conta', itemId: null, modo: 'reais', valor: 300, motivo: 'cliente fiel',
    }, '9999');
    expect((await chamar('POST', '/api/conferencia/c1', {}, cab)).status).toBe(200);
    const linha = db.get<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'caixa'");
    const conferencia = JSON.parse(new TextDecoder().decode(linha!.conteudo));
    expect(conferencia).toEqual({
      tipo: 'conferencia', comanda: 'Mesa 1',
      linhas: [{ quantidade: 1, nome: 'Lata', totalCentavos: 800 }, { quantidade: 1, nome: 'Lata', totalCentavos: 800 }],
      descontoCentavos: 300, totalCentavos: 1300, pagoCentavos: 0, restanteCentavos: 1300,
    });
  });
});

describe('validação', () => {
  it('rota desconhecida: 404', async () => {
    const cab = await logado();
    expect((await chamar('GET', '/api/nada', undefined, cab)).status).toBe(404);
    expect((await chamar('DELETE', '/api/comandas', undefined, cab)).status).toBe(404);
  });

  it('comando malformado: 400', async () => {
    const cab = await logado();
    for (const comando of [null, { tipo: 'apagar_tudo', comandaId: 'c1' }, { tipo: 'abrir', comandaId: 5 },
      { tipo: 'lancar', comandaId: 'c1', loteId: 'l', itens: [{ id: 1 }] }, { tipo: 'cancelar_item', comandaId: 'c1' }]) {
      expect(await chamar('POST', '/api/comando', { comando }, cab)).toEqual({ status: 400, json: { erro: 'Comando inválido' } });
    }
  });

  it('JSON inválido: 400; sem JSON: 415', async () => {
    const ap = await celular();
    expect((await chamar('POST', '/api/entrar', '{nao', ap)).status).toBe(400);
    const r = await fetch(`${base}/api/entrar`, { method: 'POST', headers: { ...ap, 'content-type': 'text/plain' }, body: 'pin=1234' });
    expect(r.status).toBe(415);
  });

  it('corpo acima de 256 KB: 413', async () => {
    const cab = await logado();
    const r = await chamar('POST', '/api/comando', { comando: abrir, lixo: 'x'.repeat(256 * 1024) }, cab);
    expect(r).toEqual({ status: 413, json: { erro: 'Pedido grande demais' } });
  });
});

describe('tempo real', () => {
  async function conectar(cab?: Record<string, string>): Promise<{ ws: WebSocket; msgs: unknown[] }> {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const msgs: unknown[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
    if (cab) {
      ws.send(JSON.stringify({ tipo: 'entrar', aparelho: cab['x-aparelho'], sessao: cab['authorization']!.slice(7) }));
      await esperar(() => msgs.some((m) => (m as { tipo: string }).tipo === 'pronto'));
    }
    return { ws, msgs };
  }

  async function esperar(cond: () => boolean): Promise<void> {
    for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(cond()).toBe(true);
  }

  it('comando vindo do IPC avisa o celular conectado', async () => {
    const cab = await logado();
    const { ws, msgs } = await conectar(cab);
    const anonimo = await conectar();
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoMudar: (ids) => srv.avisar(ids) });
    await api.entrarOperador('9999');
    await api.executarComando(abrir as never);
    await esperar(() => msgs.some((m) => (m as { tipo: string }).tipo === 'mudou'));
    expect(msgs).toContainEqual({ tipo: 'mudou', comandaIds: ['c1'] });
    expect(anonimo.msgs).toEqual([]);
    ws.close();
    anonimo.ws.close();
  });

  it('comando vindo do celular também avisa os outros', async () => {
    const cab = await logado();
    const { ws, msgs } = await conectar(cab);
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    await esperar(() => msgs.some((m) => (m as { tipo: string }).tipo === 'mudou'));
    expect(msgs).toContainEqual({ tipo: 'mudou', comandaIds: ['c1'] });
    ws.close();
  });

  it('aparelho revogado no caixa: 403 na próxima chamada e o WebSocket dele é fechado', async () => {
    const cab = await logado();
    const outro = await logado();
    const revogado = await conectar(cab);
    const fica = await conectar(outro);
    const fechou = new Promise<number>((resolve) => revogado.ws.once('close', (codigo) => resolve(codigo)));
    const id = cab['x-aparelho']!.split(':')[0]!;
    revogarAparelho(db, 'origem', id);
    srv.desconectar(id);
    expect(await fechou).toBe(4403);
    expect(await chamar('GET', '/api/comandas', undefined, cab))
      .toEqual({ status: 403, json: { erro: 'Aparelho não cadastrado: peça acesso de novo' } });
    expect((await chamar('POST', '/api/comando', { comando: abrir }, cab)).status).toBe(403);
    // os outros aparelhos seguem recebendo
    await chamar('POST', '/api/comando', { comando: abrir }, outro);
    await esperar(() => fica.msgs.some((m) => (m as { tipo: string }).tipo === 'mudou'));
    expect(revogado.msgs.filter((m) => (m as { tipo: string }).tipo === 'mudou')).toEqual([]);
    fica.ws.close();
  });

  it('revogado sem desconectar: o próximo aviso fecha o WebSocket em vez de entregar', async () => {
    const cab = await logado();
    const outro = await logado();
    const revogado = await conectar(cab);
    const fechou = new Promise<void>((resolve) => revogado.ws.once('close', () => resolve()));
    revogarAparelho(db, 'origem', cab['x-aparelho']!.split(':')[0]!);
    await chamar('POST', '/api/comando', { comando: abrir }, outro);
    await fechou;
    expect(revogado.msgs.filter((m) => (m as { tipo: string }).tipo === 'mudou')).toEqual([]);
  });

  it('credencial errada fecha o WebSocket', async () => {
    const { ws } = await conectar();
    const fechou = new Promise<void>((resolve) => ws.once('close', () => resolve()));
    ws.send(JSON.stringify({ tipo: 'entrar', aparelho: 'x:y', sessao: 'z' }));
    await fechou;
  });
});

describe('arquivos do garçom', () => {
  it('sem o app instalado mostra um aviso', async () => {
    const r = await fetch(`${base}/`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('App do garçom ainda não instalado');
  });

  it('serve a pasta do garçom e não sai dela', async () => {
    await srv.parar();
    const pasta = mkdtempSync(join(tmpdir(), 'garcom-'));
    writeFileSync(join(pasta, 'index.html'), '<h1>Garçom</h1>');
    writeFileSync(join(pasta, 'app.js'), 'console.log(1)');
    await subir(pasta);
    const r = await fetch(`${base}/`);
    expect(r.headers.get('content-type')).toContain('text/html');
    expect(await r.text()).toBe('<h1>Garçom</h1>');
    const js = await fetch(`${base}/app.js`);
    expect(js.headers.get('content-type')).toContain('javascript');
    expect((await fetch(`${base}/nada.png`)).status).toBe(404);
    expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(404);
  });
});

describe('revisão: limites e restauração', () => {
  const cancelarComanda = { tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'x' };

  it('PIN certo no meio não zera as tentativas de gerente', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: abrir }, cab);
    for (let i = 0; i < 4; i++) {
      expect((await chamar('POST', '/api/comando', { comando: cancelarComanda, gerentePin: '0000' }, cab)).status).toBe(403);
    }
    const ap = { 'x-aparelho': cab['x-aparelho']! };
    expect((await chamar('POST', '/api/entrar', { pin: '1234' }, ap)).status).toBe(200);
    expect((await chamar('POST', '/api/comando', { comando: cancelarComanda, gerentePin: '0000' }, cab)).status).toBe(403);
    expect(await chamar('POST', '/api/comando', { comando: cancelarComanda, gerentePin: '9999' }, cab))
      .toEqual({ status: 429, json: { erro: 'Muitas tentativas. Aguarde 5 minutos.' } });
    // entrar conta à parte: continua liberado
    expect((await chamar('POST', '/api/entrar', { pin: '1234' }, ap)).status).toBe(200);
    agora += 5 * 60_000;
    expect((await chamar('POST', '/api/comando', { comando: cancelarComanda, gerentePin: '9999' }, cab)).status).toBe(422);
  });

  it('pedidos de acesso: no máximo 5 por IP em 5 minutos', async () => {
    for (let i = 0; i < 5; i++) expect((await chamar('POST', '/api/aparelho', { nome: `C${i}` })).status).toBe(200);
    expect((await chamar('POST', '/api/aparelho', { nome: 'C6' })).status).toBe(429);
    agora += 5 * 60_000;
    expect((await chamar('POST', '/api/aparelho', { nome: 'C7' })).status).toBe(200);
  });

  it('no máximo 20 pedidos pendentes por loja', async () => {
    for (let i = 0; i < 20; i++) pedirAcesso(db, 'origem', `C${i}`, 'x');
    expect(await chamar('POST', '/api/aparelho', { nome: 'mais um' }))
      .toEqual({ status: 429, json: { erro: 'Muitos pedidos de acesso pendentes' } });
  });

  it('restaurando dados da nuvem: comandos recusados com 503', async () => {
    const cab = await logado();
    restaurando = true;
    expect(await chamar('POST', '/api/comando', { comando: abrir }, cab)).toEqual({ status: 503, json: { erro: MSG_RESTAURANDO } });
    expect((await chamar('GET', '/api/comandas', undefined, cab)).status).toBe(200);
    restaurando = false;
    expect((await chamar('POST', '/api/comando', { comando: abrir }, cab)).status).toBe(200);
  });

  it('conferência de comanda inexistente: 404', async () => {
    const r = await chamar('POST', '/api/conferencia/nada', {}, await logado());
    expect(r).toEqual({ status: 404, json: { erro: 'Comanda não encontrada' } });
  });
});

describe('comanda por nome pelo celular', () => {
  const porNome = (comandaId: string, nome: string) => ({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, nome });

  it('abre por nome, renomeia e a conferência sai com o nome e marca que pediu a conta', async () => {
    const cab = await logado();
    expect((await chamar('POST', '/api/comando', { comando: porNome('n1', 'walter') }, cab)).status).toBe(200);
    const r = await chamar('POST', '/api/comando', { comando: { tipo: 'renomear', comandaId: 'n1', nome: 'walter cavalo' }, comandoId: 'ren1' }, cab);
    expect(r.status).toBe(200);
    expect(r.json.comandasAlteradas).toEqual(['n1']);
    const lida = await chamar('GET', '/api/comandas/n1', undefined, cab);
    expect(lida.json.estado).toMatchObject({ nome: 'walter cavalo', numeroNome: 1, mesaId: null, contaPedidaEm: null });
    await chamar('POST', '/api/comando', { comando: { tipo: 'lancar', comandaId: 'n1', loteId: 'l1', itens: [item('i1')] } }, cab);
    const antes = mudou.length;
    expect((await chamar('POST', '/api/conferencia/n1', {}, cab)).status).toBe(200);
    const linha = db.get<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'caixa'");
    expect(JSON.parse(new TextDecoder().decode(linha!.conteudo))).toMatchObject({ tipo: 'conferencia', comanda: 'walter cavalo' });
    const depois = await chamar('GET', '/api/comandas/n1', undefined, cab);
    expect(depois.json.estado.contaPedidaEm).toBe(new Date(agora).toISOString());
    // o caixa fica sabendo na hora (mapa mostra "Pediu a conta")
    expect(mudou.slice(antes)).toEqual([['n1']]);
  });

  it('nome repetido: 422 com a mensagem; nome que não é texto: 400', async () => {
    const cab = await logado();
    await chamar('POST', '/api/comando', { comando: porNome('n1', 'Ana') }, cab);
    expect(await chamar('POST', '/api/comando', { comando: porNome('n2', 'aná') }, cab))
      .toEqual({ status: 422, json: { erro: 'Já existe uma comanda aberta com esse nome' } });
    expect((await chamar('POST', '/api/comando', { comando: { ...porNome('n3', 'x'), nome: 12 } }, cab)).status).toBe(400);
    expect((await chamar('POST', '/api/comando', { comando: { tipo: 'renomear', comandaId: 'n1' } }, cab)).status).toBe(400);
  });
});

/** Manda bytes crus (linha de requisição torta) e devolve o que voltar até o servidor fechar ou 1 s passar. */
function cru(texto: string): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const s = connect(Number(new URL(srv.endereco).port), '127.0.0.1', () => s.write(texto));
    const partes: Buffer[] = [];
    const fim = () => { clearTimeout(t); resolver(Buffer.concat(partes).toString('latin1')); };
    const t = setTimeout(() => { s.destroy(); fim(); }, 1000);
    s.on('data', (d: Buffer) => partes.push(d));
    s.on('close', fim);
    s.on('error', rejeitar);
  });
}

describe('requisição torta (F1)', () => {
  it('`GET //` (URL que não dá para ler) responde 404, sem rejeição solta, e o servidor segue no ar', async () => {
    const r = await cru('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
    expect(r).toMatch(/^HTTP\/1\.1 404/);
    expect((await chamar('GET', '/api/dados')).status).toBe(403);
  });

  it('upgrade de WebSocket com URL torta: a conexão cai, sem exceção, e o servidor segue no ar', async () => {
    const r = await cru('GET // HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\n'
      + 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n');
    expect(r).toBe('');
    expect((await chamar('GET', '/api/dados')).status).toBe(403);
  });
});

describe('tema da loja (público)', () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const gerenteApi = async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaMarca, aoTemaMudou: () => srv.avisar({ tipo: 'tema' }) });
    await api.entrarOperador('9999');
    return api;
  };

  it('/api/tema responde sem sessão, com os campos públicos e sem pin nem gerente', async () => {
    const r = await chamar('GET', '/api/tema');
    expect(r.status).toBe(200);
    expect(Object.keys(r.json).sort()).toEqual(['login', 'logoMenu', 'logos', 'modo', 'variaveis', 'versao', 'versaoModo']);
    expect(r.json.versao).toBeNull();
    expect(r.json.logos).toEqual({ claro: null, escuro: null });
    expect(r.json.variaveis.claro['--fundo']).toBeTypeOf('string');
    expect(r.json.variaveis.escuro['--fundo']).toBeTypeOf('string');
    expect(JSON.stringify(r.json)).not.toMatch(/pin|gerente/i);
  });

  it('com logo salvo, a resposta pública continua sem pin nem gerente', async () => {
    const api = await gerenteApi();
    const claro = salvarLogo(pastaMarca, PNG);
    await api.salvarTema({ configId: 't9', parcial: { logos: { claro } } }, '9999');
    const r = await chamar('GET', '/api/tema');
    expect(r.json.logos.claro).toBe(`/tema/logo-claro?v=${claro}`);
    expect(JSON.stringify(r.json)).not.toMatch(/pin|gerente/i);
  });

  it('depois de salvar, /api/tema traz a versão, o modo e a url do logo; o arquivo é servido com o tipo certo', async () => {
    const api = await gerenteApi();
    const claro = salvarLogo(pastaMarca, PNG);
    const escuro = salvarLogo(pastaMarca, JPG);
    await api.salvarTema({ configId: 't1', parcial: { paleta: 'bandana', modo: 'escuro', logos: { claro, escuro } } }, '9999');
    const r = await chamar('GET', '/api/tema');
    expect(r.json.versao).toBe('t1');
    expect(r.json.versaoModo).toBe('t1');
    expect(r.json.modo).toBe('escuro');
    expect(r.json.logos).toEqual({ claro: `/tema/logo-claro?v=${claro}`, escuro: `/tema/logo-escuro?v=${escuro}` });
    const a = await fetch(`${base}/tema/logo-claro?v=${claro}`);
    expect(a.status).toBe(200);
    expect(a.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await a.arrayBuffer())).toEqual(PNG);
    const b = await fetch(`${base}/tema/logo-escuro`);
    expect(b.headers.get('content-type')).toBe('image/jpeg');
  });

  it('logo apagado da pasta: 404 e /api/tema não aponta mais para ele', async () => {
    const api = await gerenteApi();
    const claro = salvarLogo(pastaMarca, PNG);
    await api.salvarTema({ configId: 't1', parcial: { logos: { claro } } }, '9999');
    rmSync(arquivoDoLogo(pastaMarca, claro)!);
    expect((await fetch(`${base}/tema/logo-claro`)).status).toBe(404);
    expect((await chamar('GET', '/api/tema')).json.logos.claro).toBeNull();
  });

  it('sem logo salvo, /tema/logo-claro dá 404', async () => {
    expect((await fetch(`${base}/tema/logo-claro`)).status).toBe(404);
    expect((await fetch(`${base}/tema/logo-escuro`)).status).toBe(404);
    mkdirSync(pastaMarca, { recursive: true });
    expect((await fetch(`${base}/tema/outro`)).status).toBe(404);
  });

  it('servidor sem pastaMarca: logos dão 404 e /api/tema não traz url', async () => {
    const api = await gerenteApi();
    const claro = salvarLogo(pastaMarca, PNG);
    await api.salvarTema({ configId: 't1', parcial: { logos: { claro } } }, '9999');
    await srv.parar();
    srv = await iniciarServidor({ db, lojaId: 'origem', porta: 0, pastaGarcom: join(tmpdir(), 'x-inexistente'), host: '127.0.0.1', aoMudar: () => {} });
    base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
    expect((await fetch(`${base}/tema/logo-claro`)).status).toBe(404);
    expect((await chamar('GET', '/api/tema')).json.logos).toEqual({ claro: null, escuro: null });
  });

  it('salvarTema avisa quem entrou no WebSocket e não quem ficou de fora', async () => {
    const cab = await logado();
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const msgs: unknown[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
    ws.send(JSON.stringify({ tipo: 'entrar', aparelho: cab['x-aparelho'], sessao: cab['authorization']!.slice(7) }));
    const anonimo = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const msgsAnonimo: unknown[] = [];
    anonimo.on('message', (d) => msgsAnonimo.push(JSON.parse(String(d))));
    await new Promise<void>((resolve, reject) => { anonimo.once('open', () => resolve()); anonimo.once('error', reject); });
    for (let i = 0; i < 200 && !msgs.some((m) => (m as { tipo: string }).tipo === 'pronto'); i++) await new Promise((r) => setTimeout(r, 10));

    const api = await gerenteApi();
    await api.salvarTema({ configId: 't1', parcial: { paleta: 'bandana' } }, '9999');
    for (let i = 0; i < 200 && !msgs.some((m) => (m as { tipo: string }).tipo === 'tema'); i++) await new Promise((r) => setTimeout(r, 10));
    expect(msgs).toContainEqual({ tipo: 'tema' });
    expect(msgsAnonimo).toEqual([]);
    ws.close();
    anonimo.close();
  });
});

describe('portaPadrao', () => {
  it('5000 no Windows e no Linux; 5050 no Mac, onde a 5000 é do AirPlay', () => {
    expect(portaPadrao('win32')).toBe(5000);
    expect(portaPadrao('linux')).toBe(5000);
    expect(portaPadrao('darwin')).toBe(5050);
  });
});
