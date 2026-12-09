import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import type { Autor, Produto } from '@origem/core';
import {
  configurarMinhaLoja, driverNodeSqlite, executarComandoCaixa, migrar, repo, salvarMesa, tokensDasMesas, trocarTokensMesas,
  type SqlDriver,
} from '@origem/db';
import { aprovarAparelho } from '../src/main/acesso';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { removerFoto, salvarFoto, temFoto } from '../src/main/fotos';
import { iniciarServidor, type ServidorLoja } from '../src/main/servidor';
import { pessoa, semearPessoas } from './fixtures/pessoas';

const T0 = Date.UTC(2026, 11, 9, 20, 0, 0); // quarta 17:00 em São Paulo
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'lata', lojaId: 'origem', nome: 'Lata', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null,
  promocao: null, ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
const gerente: Autor = { pessoa: pessoa('bia', true), gerente: pessoa('bia', true), origem: 'caixa', aparelho: 'caixa-1' };
const ctx = (): { lojaId: string; aparelho: string; agora: string; novoId: () => string } => {
  let n = 0;
  return { lojaId: 'origem', aparelho: 'caixa-1', agora: new Date(T0).toISOString(), novoId: () => `c${++n}-${Math.random()}` };
};

let db: SqlDriver;
let srv: ServidorLoja;
let base: string;
let agora: number;
let pasta: string;
let avisos: string[][];
let restaurando = false;

async function subir(extra: { pastaCardapio?: string } = {}): Promise<void> {
  srv = await iniciarServidor({
    db, lojaId: 'origem', porta: 0, pastaGarcom: join(tmpdir(), 'origem-garcom-inexistente'), host: '127.0.0.1', agora: () => agora,
    pastaFotos: join(pasta, 'fotos'), restaurando: () => restaurando, ...extra, aoMudar: (ids) => avisos.push(ids),
  });
  base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
}
const tokenDaMesa = (): string => [...tokensDasMesas(db, 'origem', ctx()).values()][0]!;
const abrirCaixa = () => executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, gerente, ctx());
const config = (parcial: object) => configurarMinhaLoja(db, { configId: `c-${Math.random()}`, parcial } as never, gerente, ctx());

async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<{ status: number; json: any; cab: Headers }> {
  const r = await fetch(base + caminho, {
    method: metodo, headers: { 'content-type': 'application/json' },
    body: corpo === undefined ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
  const txt = await r.text();
  let json: unknown = null;
  try { json = JSON.parse(txt); } catch { /* não é JSON */ }
  return { status: r.status, json, cab: r.headers };
}
let seq = 0;
const pedido = (extra: Record<string, unknown> = {}) => ({
  pedidoId: `pedido-${Date.now()}-${++seq}`, itens: [{ produtoId: 'lata', quantidade: 1 }], totalVistoCentavos: 800, nome: 'João', ...extra,
});

beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, {
    id: 'cerveja', lojaId: 'origem', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
    estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', custoCentavos: 777,
  } as never);
  repo.salvarProduto(db, produto());
  repo.salvarProduto(db, produto({ id: 'cerva', nome: 'Cerva', ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] } }));
  salvarMesa(db, { id: 'm1', lojaId: 'origem', numero: 7, nome: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  semearPessoas(db);
  agora = T0;
  avisos = [];
  restaurando = false;
  pasta = mkdtempSync(join(tmpdir(), 'origem-cliente-'));
  await subir();
});
afterEach(async () => {
  await srv.parar();
});

describe('cardápio do cliente', () => {
  it('o balcão devolve o cardápio sem custo, sem pessoas e com o status do caixa', async () => {
    const r = await chamar('GET', '/api/cliente/cardapio');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ alvo: { tipo: 'balcao' }, aberto: false, textoStatus: 'O caixa está fechado agora', aceitaPedidos: true });
    abrirCaixa();
    const aberto = await chamar('GET', '/api/cliente/cardapio');
    expect(aberto.json.aberto).toBe(true);
    expect(aberto.json.cardapio.departamentos.length).toBeGreaterThan(0);
    const texto = JSON.stringify(aberto.json);
    expect(texto).not.toMatch(/custo/i);
    expect(texto).not.toContain('777'); // o custo do insumo do fixture
    expect(texto).not.toContain('ana');
    expect(texto).not.toContain('pin');
  });

  it('a mesa mostra o número; token errado é 403 e os textos são os da spec', async () => {
    const ok = await chamar('GET', `/api/cliente/cardapio?m=${tokenDaMesa()}`);
    expect(ok.json.alvo).toEqual({ tipo: 'mesa', numero: 7 });
    const ruim = await chamar('GET', '/api/cliente/cardapio?m=nada-valido');
    expect(ruim.status).toBe(403);
    expect(ruim.json).toEqual({ erro: 'Este QR não vale mais. Chame o garçom' });
  });

  it('com o interruptor desligado o GET segue mostrando o cardápio e a resposta diz aceitaPedidos: false', async () => {
    config({ balcao: { aceitarPedidos: false } });
    const r = await chamar('GET', '/api/cliente/cardapio');
    expect(r.status).toBe(200);
    expect(r.json.aceitaPedidos).toBe(false);
    expect(r.json.cardapio.departamentos.length).toBeGreaterThan(0);
  });

  it('o 61º GET no minuto do mesmo IP é 429, e passado o minuto volta', async () => {
    for (let i = 0; i < 60; i++) expect((await chamar('GET', '/api/cliente/cardapio')).status).toBe(200);
    expect((await chamar('GET', '/api/cliente/cardapio')).status).toBe(429);
    agora += 61_000;
    expect((await chamar('GET', '/api/cliente/cardapio')).status).toBe(200);
  });
});

describe('pedido do cliente', () => {
  it('o pedido do balcão entra, vai para a cozinha (aoMudar) e o status volta pelo id', async () => {
    abrirCaixa();
    const p = pedido();
    const r = await chamar('POST', '/api/cliente/pedido', p);
    expect(r.status).toBe(200);
    expect(r.json.pedidoId).toBe(p.pedidoId);
    expect(avisos).toHaveLength(1);
    const s = await chamar('GET', `/api/cliente/pedido/${p.pedidoId}`);
    expect(s.status).toBe(200);
    expect(s.json).toMatchObject({ status: 'recebido', itens: [{ nome: 'Lata', quantidade: 1 }] });
    expect(JSON.stringify(s.json)).not.toMatch(/custo|777/i);
    // repetir o mesmo pedido não duplica nem avisa de novo
    const outra = await chamar('POST', '/api/cliente/pedido', p);
    expect(outra.status).toBe(200);
    expect(avisos).toHaveLength(1);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'itens_lancados'")!.n).toBe(1);
  });

  it('o autor é o Cliente (QR), com o aparelho cardapio:<ip>', async () => {
    abrirCaixa();
    await chamar('POST', '/api/cliente/pedido', pedido());
    const e = db.get<{ pessoa_id: string; aparelho: string }>("SELECT pessoa_id, aparelho FROM eventos WHERE tipo = 'itens_lancados'")!;
    expect(e).toEqual({ pessoa_id: 'cliente-qr', aparelho: 'cardapio:127.0.0.1' });
  });

  it('o pedido da mesa cai na comanda da mesa e avisa o garçom ("pedido_qr", mesa N) pelo WebSocket', async () => {
    abrirCaixa();
    const ap = await (await fetch(`${base}/api/aparelho`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"nome":"Cel"}' })).json() as { aparelhoId: string; token: string };
    aprovarAparelho(db, 'origem', ap.aparelhoId, 'Cel');
    const x = { 'x-aparelho': `${ap.aparelhoId}:${ap.token}`, 'content-type': 'application/json' };
    const { sessaoToken } = await (await fetch(`${base}/api/entrar`, { method: 'POST', headers: x, body: '{"pin":"1234"}' })).json() as { sessaoToken: string };
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const msgs: unknown[] = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    await new Promise((r) => ws.once('open', r));
    ws.send(JSON.stringify({ tipo: 'entrar', aparelho: x['x-aparelho'], sessao: sessaoToken }));
    await vi.waitFor(() => expect(msgs).toContainEqual({ tipo: 'pronto' }));

    const r = await chamar('POST', `/api/cliente/pedido?m=${tokenDaMesa()}`, pedido({ nome: undefined }));
    expect(r.status).toBe(200);
    await vi.waitFor(() => expect(msgs).toContainEqual({ tipo: 'pedido_qr', mesa: 7 }));
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'comanda_aberta' AND json_extract(dados, '$.qr') = 'mesa'")!.n).toBe(1);
    ws.close();
  });

  it('recusas: desligado 403, corpo grande 413, 31 unidades 422, caixa fechado 422', async () => {
    expect((await chamar('POST', '/api/cliente/pedido', pedido())).json).toEqual({ erro: 'O caixa está fechado agora' });
    abrirCaixa();
    const grande = await chamar('POST', '/api/cliente/pedido', JSON.stringify(pedido({ lixo: 'x'.repeat(33 * 1024) })));
    expect(grande.status).toBe(413);
    const muitas = await chamar('POST', '/api/cliente/pedido', pedido({ itens: [{ produtoId: 'lata', quantidade: 31 }], totalVistoCentavos: 24800 }));
    expect(muitas.status).toBe(422);
    expect(muitas.json.erro).toBe('No máximo 30 unidades por pedido');
    expect((await chamar('POST', '/api/cliente/pedido', { nada: 1 })).status).toBe(400);
    config({ balcao: { aceitarPedidos: false } });
    const off = await chamar('POST', '/api/cliente/pedido', pedido());
    expect(off.status).toBe(403);
    expect(off.json).toEqual({ erro: 'Pedidos pelo QR estão desligados' });
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'itens_lancados'")!.n).toBe(0);
  });

  it('mesas desligadas recusam só a mesa; o balcão segue', async () => {
    abrirCaixa();
    config({ mesas: { aceitarPedidos: false } });
    expect((await chamar('POST', `/api/cliente/pedido?m=${tokenDaMesa()}`, pedido())).status).toBe(403);
    expect((await chamar('POST', '/api/cliente/pedido', pedido())).status).toBe(200);
  });

  it('token trocado deixa de valer (403) e o preço do celular nunca vale', async () => {
    abrirCaixa();
    const velho = tokenDaMesa();
    trocarTokensMesas(db, { trocaId: 't1' }, gerente, ctx());
    expect((await chamar('POST', `/api/cliente/pedido?m=${velho}`, pedido())).status).toBe(403);
    const caro = await chamar('POST', '/api/cliente/pedido', pedido({ totalVistoCentavos: 100, itens: [{ produtoId: 'lata', quantidade: 1, precoVistoCentavos: 100 }] }));
    expect(caro.status).toBe(422);
    expect(caro.json.erro).toBe('O preço de Lata mudou: confira a sacola');
  });

  it('o 6º pedido no minuto do mesmo IP é 429', async () => {
    abrirCaixa();
    for (let i = 0; i < 5; i++) expect((await chamar('POST', '/api/cliente/pedido', pedido())).status).toBe(200);
    expect((await chamar('POST', '/api/cliente/pedido', pedido())).status).toBe(429);
    agora += 61_000;
    expect((await chamar('POST', '/api/cliente/pedido', pedido())).status).toBe(200);
  });

  it('status de um id que não é de pedido do QR é 404 (inclusive id torto)', async () => {
    abrirCaixa();
    expect((await chamar('GET', '/api/cliente/pedido/naoexiste123')).status).toBe(404);
    expect((await chamar('GET', '/api/cliente/pedido/..%2F..%2Fx')).status).toBe(404);
    expect((await chamar('GET', '/api/cliente/outra')).status).toBe(404);
  });
});

describe('reinstalação em andamento (restaurando)', () => {
  it('o POST é 503 e não grava nenhum evento', async () => {
    abrirCaixa();
    const antes = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos')!.n;
    restaurando = true;
    const r = await chamar('POST', '/api/cliente/pedido', pedido());
    expect(r).toMatchObject({ status: 503, json: { erro: MSG_RESTAURANDO } });
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos')!.n).toBe(antes);
    expect(avisos).toHaveLength(0);
  });

  it('o GET com ?m= é 503 e não cria token de mesa; o cardápio e o status também', async () => {
    restaurando = true;
    const r = await chamar('GET', '/api/cliente/cardapio?m=qualquer');
    expect(r).toMatchObject({ status: 503, json: { erro: MSG_RESTAURANDO } });
    expect((await chamar('GET', '/api/cliente/cardapio')).status).toBe(503);
    expect((await chamar('GET', '/api/cliente/pedido/abcdefgh12')).status).toBe(503);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'tokens_mesas_definidos'")!.n).toBe(0);
    restaurando = false;
    expect((await chamar('GET', '/api/cliente/cardapio')).status).toBe(200);
  });
});

describe('isolamento do cliente', () => {
  it('as rotas da equipe seguem exigindo o garçom (401/403) e o cliente não entra por elas', async () => {
    const ap = await (await fetch(`${base}/api/aparelho`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"nome":"Cel"}' })).json() as { aparelhoId: string; token: string };
    aprovarAparelho(db, 'origem', ap.aparelhoId, 'Cel');
    const semLogin = await fetch(`${base}/api/comandas`, { headers: { 'x-aparelho': `${ap.aparelhoId}:${ap.token}` } });
    expect(semLogin.status).toBe(401);
    expect((await chamar('GET', '/api/comandas')).status).toBe(403);
    for (const rota of ['/api/dados', '/api/painel']) {
      const r = await chamar('GET', rota);
      expect([401, 403]).toContain(r.status);
    }
    const c = await chamar('POST', '/api/comando', { comando: { tipo: 'fechar', comandaId: 'x' } });
    expect([401, 403]).toContain(c.status);
    expect((await chamar('POST', '/api/entrar', { pin: '1234' })).status).toBe(403);
    // e o cliente-qr não vira pessoa por nenhum caminho
    expect(db.get("SELECT 1 FROM pessoas WHERE id = 'cliente-qr'")).toBeUndefined();
  });
});

describe('/cardapio/ e fotos', () => {
  it('sem o app, /cardapio/ mostra a página provisória com a CSP; com o app, serve os arquivos', async () => {
    const r = await fetch(`${base}/cardapio/`);
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('Cardápio ainda não instalado');
    expect(r.headers.get('content-security-policy')).toBe("default-src 'self'; img-src 'self' data:");
    expect((await fetch(`${base}/cardapio`, { redirect: 'manual' })).status).toBe(301);

    await srv.parar();
    const app = join(pasta, 'cardapio');
    mkdirSync(app);
    writeFileSync(join(app, 'index.html'), '<p>app</p>');
    writeFileSync(join(app, 'a.js'), 'x');
    await subir({ pastaCardapio: app });
    const home = await fetch(`${base}/cardapio/`);
    expect(await home.text()).toBe('<p>app</p>');
    expect(home.headers.get('content-security-policy')).toBe("default-src 'self'; img-src 'self' data:");
    expect((await fetch(`${base}/cardapio/a.js`)).status).toBe(200);
    expect((await fetch(`${base}/cardapio/nada.js`)).status).toBe(404);
    expect((await fetch(`${base}/cardapio/..%2F..%2Fsegredo`)).status).toBe(404);
  });

  it('a foto sai de /cardapio/fotos/<id>.jpg; id com ../ ou sem foto é 404', async () => {
    const fotos = join(pasta, 'fotos');
    salvarFoto(fotos, 'lata', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
    writeFileSync(join(pasta, 'segredo.jpg'), 'segredo');
    const r = await fetch(`${base}/cardapio/fotos/lata.jpg`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('image/jpeg');
    expect((await fetch(`${base}/cardapio/fotos/outra.jpg`)).status).toBe(404);
    expect((await fetch(`${base}/cardapio/fotos/..%2Fsegredo.jpg`)).status).toBe(404);
    expect((await fetch(`${base}/cardapio/fotos/..%5Csegredo.jpg`)).status).toBe(404);
    expect((await fetch(`${base}/cardapio/fotos/%2e%2e%2fsegredo.jpg`)).status).toBe(404);
    expect(temFoto(fotos, '../segredo')).toBe(false);
    removerFoto(fotos, 'lata');
    expect((await fetch(`${base}/cardapio/fotos/lata.jpg`)).status).toBe(404);
  });

  it('salvarFoto recusa o que não é JPG, passa de 5 MB ou tem id fora do padrão', () => {
    const fotos = join(pasta, 'fotos');
    expect(() => salvarFoto(fotos, 'lata', Buffer.from('GIF89a....'))).toThrow('JPG');
    expect(() => salvarFoto(fotos, 'lata', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024)]))).toThrow('5 MB');
    expect(() => salvarFoto(fotos, '../x', Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toThrow();
    expect(temFoto(fotos, 'lata')).toBe(false);
  });
});
