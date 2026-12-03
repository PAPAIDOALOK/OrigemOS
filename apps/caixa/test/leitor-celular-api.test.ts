// Leitor no celular de ponta a ponta: banco real, a ponte do caixa (criarApi) e o servidor HTTPS do leitor de verdade.
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comando, Produto } from '@origem/core';
import { definirCategoriasCozinha, driverNodeSqlite, migrar, repo, salvarMesa, type SqlDriver } from '@origem/db';
import { criarApi, type ApiDoCaixa, type SituacaoLeitor } from '../src/main/api';
import {
  ARQUIVO_TOKEN_LEITOR, certificadoLeitor, criarChaveLeitor, iniciarServidorLeitor, type ServidorLeitor, type Tls,
} from '../src/main/leitorCelular';
import { semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-12-03T20:00:00Z';
const produto = (id: string, categoria: string): Produto => ({
  id, lojaId: 'origem', nome: id, categoria, precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
});

let pasta: string;
let tls: Tls;
let db: SqlDriver;
let api: ApiDoCaixa;
let situacao: SituacaoLeitor;
let srv: ServidorLeitor;
let aoMudar: ReturnType<typeof vi.fn<(ids: string[]) => void>>;
const ID = () => crypto.randomUUID();

function ler(token: string, codigo: string): Promise<{ status: number; corpo: Record<string, unknown> }> {
  return new Promise((resolver, rejeitar) => {
    const req = request({
      host: '127.0.0.1', port: srv.porta, method: 'POST', path: '/api/leitor/avancar', ca: tls.cert,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    }, (res) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => resolver({ status: res.statusCode ?? 0, corpo: JSON.parse(Buffer.concat(partes).toString('utf8')) }));
    });
    req.on('error', rejeitar);
    req.end(JSON.stringify({ codigo, comandoId: ID() }));
  });
}
const tokenDa = (url: string) => /#t=([A-Za-z0-9_-]+)$/.exec(url)![1]!;

beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'leitor-api-'));
  tls = await certificadoLeitor(pasta, '127.0.0.1');
});
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

beforeEach(async () => {
  rmSync(join(pasta, ARQUIVO_TOKEN_LEITOR), { force: true });
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  repo.salvarProduto(db, produto('Batata', 'Porções'));
  definirCategoriasCozinha(db, 'origem', ['Porções']);
  salvarMesa(db, { id: 'm4', lojaId: 'origem', numero: 4, nome: null, ativo: true, atualizadoEm: AGORA });
  aoMudar = vi.fn<(ids: string[]) => void>();
  situacao = { chave: criarChaveLeitor(pasta), ip: '192.168.0.10', porta: null, erro: null };
  api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoMudar, leitor: () => situacao });
  srv = await iniciarServidorLeitor({
    porta: 0, host: '127.0.0.1', chave: situacao.chave, tls, avancar: (c, id) => api.avancarPeloLeitor(c, id),
  });
  situacao.porta = srv.porta;
  await api.entrarOperador('9999');
  const exec = (cmd: Comando) => api.executarComando(cmd);
  await exec({ tipo: 'abrir', comandaId: 'c1', mesaId: 'm4', cartao: null });
  await exec({
    tipo: 'lancar', comandaId: 'c1', loteId: 'lote1',
    itens: [{ id: 'i1', produtoId: 'Batata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }],
  });
});
afterEach(async () => { await srv.parar(); });

describe('aba LEITOR NO CELULAR pela ponte', () => {
  it('na primeira vez gera o QR: endereço do leitor na rede com o token no fragmento; abrir de novo mostra o mesmo', async () => {
    const e = await api.leitorCelular();
    if (e.estado !== 'pronto') throw new Error(e.estado);
    expect(e.url).toMatch(new RegExp(`^https://192\\.168\\.0\\.10:${srv.porta}/leitor#t=[A-Za-z0-9_-]{43}$`));
    expect(e.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(situacao.chave.confere(tokenDa(e.url))).toBe(true);
    expect(await api.leitorCelular()).toEqual(e);
  });

  it('recarregar troca o token: o QR antigo para de valer (401) e o novo avança', async () => {
    const antes = await api.leitorCelular();
    const depois = await api.recarregarLeitorCelular();
    if (antes.estado !== 'pronto' || depois.estado !== 'pronto') throw new Error('sem QR');
    expect(tokenDa(depois.url)).not.toBe(tokenDa(antes.url));
    const velho = await ler(tokenDa(antes.url), '000001');
    expect(velho).toEqual({ status: 401, corpo: { erro: 'QR code inválido — leia de novo no caixa' } });
    expect((await api.listarPedidos())[0]!.status).toBe('novo');
    expect((await ler(tokenDa(depois.url), '000001')).status).toBe(200);
  });

  it('caixa reaberto com um QR em uso: não troca sozinho (sem_qr); recarregar gera um novo', async () => {
    const antes = await api.leitorCelular();
    if (antes.estado !== 'pronto') throw new Error(antes.estado);
    situacao.chave = criarChaveLeitor(pasta); // nova execução: só o hash ficou no disco
    expect(await api.leitorCelular()).toEqual({ estado: 'sem_qr' });
    expect(situacao.chave.confere(tokenDa(antes.url))).toBe(true);
    expect((await api.recarregarLeitorCelular()).estado).toBe('pronto');
    expect(situacao.chave.confere(tokenDa(antes.url))).toBe(false);
  });

  it('servidor subindo ou fora do ar (porta ocupada) e sem operador', async () => {
    const porta = situacao.porta;
    situacao.porta = null;
    expect(await api.leitorCelular()).toEqual({ estado: 'abrindo' });
    // sem rede: nada de QR com 127.0.0.1 (o celular não alcança), e nenhum token gerado
    situacao.porta = porta;
    situacao.ip = '127.0.0.1';
    expect(await api.leitorCelular()).toEqual({ estado: 'fora', erro: 'Sem rede: conecte o caixa ao Wi-Fi para usar o leitor no celular' });
    expect(await api.recarregarLeitorCelular()).toEqual({ estado: 'fora', erro: 'Sem rede: conecte o caixa ao Wi-Fi para usar o leitor no celular' });
    expect(situacao.chave.temChave()).toBe(false);
    situacao.ip = '192.168.0.10';
    situacao.erro = 'Não foi possível abrir o leitor no celular (porta 5001 ocupada)';
    expect(await api.leitorCelular()).toEqual({ estado: 'fora', erro: 'Não foi possível abrir o leitor no celular (porta 5001 ocupada)' });
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { leitor: () => situacao });
    await expect(sem.leitorCelular()).rejects.toThrow('Entre com seu PIN');
    await expect(sem.recarregarLeitorCelular()).rejects.toThrow('Entre com seu PIN');
  });
});

describe('leitura pelo celular', () => {
  it('avança o pedido em nome do operador do caixa (origem caixa) e avisa as comandas', async () => {
    const e = await api.leitorCelular();
    if (e.estado !== 'pronto') throw new Error(e.estado);
    aoMudar.mockClear();
    const r = await ler(tokenDa(e.url), '000001');
    expect(r).toEqual({ status: 200, corpo: { numero: 1, de: 'novo', para: 'em_preparo', texto: 'Pedido 1 → Em preparo' } });
    expect((await api.listarPedidos())[0]!.status).toBe('em_preparo');
    expect(aoMudar).toHaveBeenCalledWith(['c1']);
    // o evento é do operador logado e do aparelho do caixa
    const ev = db.get<{ pessoa_id: string; aparelho: string }>(
      "SELECT pessoa_id, aparelho FROM eventos WHERE tipo = 'pedido_status' ORDER BY seq DESC LIMIT 1");
    expect(ev).toEqual({ pessoa_id: (await api.operadorAtual())!.id, aparelho: 'caixa-1' });
    expect((await ler(tokenDa(e.url), '99')).corpo).toEqual({ erro: 'Pedido 99 não encontrado' });
  });

  it('o mesmo pedido lido de novo em 3 s por qualquer leitor (celular ou Kanban) é ignorado; depois de 3 s vale', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const e = await api.leitorCelular();
      if (e.estado !== 'pronto') throw new Error(e.estado);
      expect((await ler(tokenDa(e.url), '000001')).status).toBe(200);
      // outro celular (mesmo QR) lê o mesmo papel logo depois
      expect(await ler(tokenDa(e.url), '1')).toEqual({ status: 422, corpo: { erro: 'Pedido 1 já foi lido agora' } });
      // o leitor Kanban (ponte, leitura: true) também
      await expect(api.avancarPedido({ numero: '000001', comandoId: ID(), leitura: true })).rejects.toThrow('Pedido 1 já foi lido agora');
      // o clique no quadro (sem leitura) não é leitura: avança
      expect((await api.avancarPedido({ loteId: 'lote1', comandoId: ID() })).para).toBe('em_entrega');
      vi.advanceTimersByTime(3000);
      expect((await api.avancarPedido({ numero: '000001', comandoId: ID(), leitura: true })).para).toBe('finalizado');
      // e a leitura do Kanban também bloqueia o celular
      expect((await ler(tokenDa(e.url), '1')).corpo).toEqual({ erro: 'Pedido 1 já foi lido agora' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('uma leitura que falhou não bloqueia a próxima', async () => {
    await api.mudarStatusPedido({ comandaId: 'c1', loteId: 'lote1', status: 'finalizado', comandoId: ID() });
    await expect(api.avancarPeloLeitor('000001', ID())).rejects.toThrow('Este pedido já está finalizado');
    await api.mudarStatusPedido({ comandaId: 'c1', loteId: 'lote1', status: 'novo', comandoId: ID() });
    expect((await api.avancarPeloLeitor('000001', ID())).para).toBe('em_preparo');
  });

  it('sem operador no caixa: recusa com o aviso, sem inventar uma pessoa', async () => {
    const e = await api.leitorCelular();
    if (e.estado !== 'pronto') throw new Error(e.estado);
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await expect(sem.avancarPeloLeitor('000001', ID())).rejects.toThrow('Abra o caixa com um operador para usar o leitor');
    expect((await api.listarPedidos())[0]!.status).toBe('novo');
  });
});
