// Licença bloqueada no meio do expediente: nada novo entra (abrir caixa, venda, comanda nova, lançamento; garçom, QR e
// loja online), mas a comanda aberta recebe e fecha, e o caixa fecha.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Autor, Insumo, Produto } from '@origem/core';
import {
  configurarMinhaLoja, definirCategoriasCozinha, driverNodeSqlite, executarComandoCaixa, migrar, repo, salvarMesa, sessaoAberta,
  type SqlDriver,
} from '@origem/db';
import { aprovarAparelho } from '../src/main/acesso';
import { criarApi } from '../src/main/api';
import { iniciarLojaOnline, MSG_LOJA_NAO_ACEITA, type LojaOnline } from '../src/main/nuvem/lojaOnline';
import type { RemotoLoja } from '../src/main/nuvem/remoto';
import { iniciarServidor, type ServidorLoja } from '../src/main/servidor';
import { MSG_BLOQUEADO, type EstadoDaLicenca } from '../src/shared/api';
import { pessoa, semearPessoas } from './fixtures/pessoas';

const T0 = Date.UTC(2026, 11, 9, 20, 0, 0); // quarta 17:00 em São Paulo
const AGORA = new Date(T0).toISOString();
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'lata', lojaId: 'origem', nome: 'Lata', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null,
  promocao: null, ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
const item = (id: string) => ({ id, produtoId: 'lata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null });
const gerente: Autor = { pessoa: pessoa('bia', true), gerente: pessoa('bia', true), origem: 'caixa', aparelho: 'caixa-1' };
let n = 0;
const ctx = () => ({ lojaId: 'origem', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });

let db: SqlDriver;
let bloqueado: boolean;
const resumo: EstadoDaLicenca = { tipo: 'prazo-ativacao', ate: '2026-12-16', conferidaEm: null, relogioAtrasado: false, semLicenca: false, tokenIlegivel: false };
const licenca = {
  podeVender: () => !bloqueado,
  resumo: () => resumo,
  ativar: vi.fn(async () => resumo),
  conferir: vi.fn(async () => resumo),
};

beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarProduto(db, produto());
  salvarMesa(db, { id: 'm1', lojaId: 'origem', numero: 7, nome: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  semearPessoas(db);
  bloqueado = false;
  n = 0;
});

describe('api do caixa', () => {
  it('bloqueada no meio do expediente: recebe e fecha a comanda aberta e o caixa, mas não abre nem lança nada novo', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { licenca });
    await api.entrarOperador('9999');
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 });
    await api.executarComando({ tipo: 'abrir', comandaId: 'c1', mesaId: 'm1', cartao: null });
    await api.executarComando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] });

    bloqueado = true;
    await expect(api.executarComando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l2', itens: [item('i2')] })).rejects.toThrow(MSG_BLOQUEADO);
    await expect(api.executarComando({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: 12 })).rejects.toThrow(MSG_BLOQUEADO);
    // repetir o lançamento que já entrou passa sem lançar de novo
    expect((await api.executarComando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] })).jaExecutado).toBe(true);
    await expect(api.registrarVenda({ id: 'v1', produtoId: 'lata', quantidade: 1, escolhas: {} })).rejects.toThrow(MSG_BLOQUEADO);
    expect((await api.contaDe('c1')).totalCentavos).toBe(800);

    // receber e fechar a comanda aberta e fechar o caixa continuam
    await api.executarComando({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'p1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] });
    await api.executarComando({ tipo: 'fechar', comandaId: 'c1' });
    await api.executarComandoCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 });
    expect(sessaoAberta(db, 'origem')).toBeNull();

    await expect(api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's2', trocoCentavos: 0 })).rejects.toThrow(MSG_BLOQUEADO);
    expect(sessaoAberta(db, 'origem')).toBeNull();
  });

  it('licencaEstado, ativar e conferir passam pela licença do main', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { licenca });
    expect(await api.licencaEstado()).toEqual(resumo);
    await api.ativarLicenca('ORIG-7K3M-9QXA');
    expect(licenca.ativar).toHaveBeenCalledWith('ORIG-7K3M-9QXA');
    await api.conferirLicencaAgora();
    expect(licenca.conferir).toHaveBeenCalled();
  });

  it('sem a licença injetada (testes antigos), vender fica liberado', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.entrarOperador('9999');
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 });
    await expect(api.licencaEstado()).rejects.toThrow('A licença não está disponível');
  });
});

describe('servidor da loja (garçom e QR)', () => {
  let srv: ServidorLoja;
  let base: string;
  beforeEach(async () => {
    srv = await iniciarServidor({
      db, lojaId: 'origem', porta: 0, pastaGarcom: join(tmpdir(), 'origem-garcom-inexistente'), host: '127.0.0.1', agora: () => T0,
      aoMudar: () => {}, podeVender: () => !bloqueado,
    });
    base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, gerente, ctx());
  });
  afterEach(async () => { await srv.parar(); });

  async function chamar(metodo: string, caminho: string, corpo?: unknown, cab: Record<string, string> = {}) {
    const r = await fetch(base + caminho, { method: metodo, headers: { 'content-type': 'application/json', ...cab }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    return { status: r.status, json: (await r.json()) as any };
  }
  async function garcom(): Promise<Record<string, string>> {
    const a = await chamar('POST', '/api/aparelho', { nome: 'Celular' });
    aprovarAparelho(db, 'origem', a.json.aparelhoId, 'Celular');
    const ap = { 'x-aparelho': `${a.json.aparelhoId}:${a.json.token}` };
    const e = await chamar('POST', '/api/entrar', { pin: '1234' }, ap);
    return { ...ap, authorization: `Bearer ${e.json.sessaoToken}` };
  }

  it('o garçom não abre nem lança com a licença bloqueada (422), mas pede a conta (receber fica com o caixa)', async () => {
    const cel = await garcom();
    const comando = (c: unknown) => chamar('POST', '/api/comando', { comando: c }, cel);
    expect((await comando({ tipo: 'abrir', comandaId: 'c1', mesaId: 'm1', cartao: null })).status).toBe(200);
    expect((await comando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] })).status).toBe(200);
    bloqueado = true;
    expect(await comando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l2', itens: [item('i2')] })).toEqual({ status: 422, json: { erro: MSG_BLOQUEADO } });
    expect(await comando({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: 3 })).toEqual({ status: 422, json: { erro: MSG_BLOQUEADO } });
    // a repetição de um comando que já entrou antes do bloqueio (a resposta se perdeu no Wi-Fi) passa sem lançar de novo
    const repetido = await comando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [item('i1')] });
    expect(repetido.status).toBe(200);
    expect(repetido.json.jaExecutado).toBe(true);
    expect((await comando({ tipo: 'abrir', comandaId: 'c1', mesaId: 'm1', cartao: null })).status).toBe(200);
    expect((await chamar('POST', '/api/conferencia/c1', {}, cel)).status).toBe(200);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'itens_lancados'")!.n).toBe(1);
  });

  it('o pedido do QR do cardápio é recusado com 422', async () => {
    const pedido = { pedidoId: 'pedido-qr-12345678', itens: [{ produtoId: 'lata', quantidade: 1 }], totalVistoCentavos: 800, nome: 'João' };
    bloqueado = true;
    expect(await chamar('POST', '/api/cliente/pedido', pedido)).toEqual({ status: 422, json: { erro: MSG_BLOQUEADO } });
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'itens_lancados'")!.n).toBe(0);
    bloqueado = false;
    expect((await chamar('POST', '/api/cliente/pedido', pedido)).status).toBe(200);
    // o mesmo pedido de novo, já com o bloqueio: passa (já tinha entrado) e não lança outra vez
    bloqueado = true;
    expect((await chamar('POST', '/api/cliente/pedido', pedido)).status).toBe(200);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'itens_lancados'")!.n).toBe(1);
  });
});

describe('loja online', () => {
  const insumo: Insumo = {
    id: 'batata', lojaId: 'origem', nome: 'Batata', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0,
    ativo: true, atualizadoEm: AGORA,
  };
  let loja: LojaOnline;
  let fila: Record<string, unknown>[];
  let remoto: RemotoLoja;
  const linha = (id: string): Record<string, unknown> => ({
    id, numero: 11, criado_em: AGORA, tipo: 'retirada', nome: 'Ana', telefone: '11987654321', endereco: null,
    pagamento: { forma: 'pix', trocoParaCentavos: null }, taxa_centavos: 0, de: 'whatsapp',
    itens: [{ produtoId: 'lata', quantidade: 1, precoVistoCentavos: 800 }], total_visto_centavos: 800,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(T0));
    repo.salvarInsumo(db, insumo);
    definirCategoriasCozinha(db, 'origem', ['Bar']);
    configurarMinhaLoja(db, { configId: 'c1', parcial: { lojaOnlineLigada: true } }, gerente, ctx());
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, gerente, ctx());
    fila = [];
    remoto = {
      publicar: vi.fn(async () => {}), enviarFoto: vi.fn(async (id: string) => `https://cdn/${id}.jpg`), batimento: vi.fn(async () => {}),
      pedidosNovos: vi.fn(async () => [...fila]),
      marcar: vi.fn(async (id: string) => { fila = fila.filter((l) => l['id'] !== id); }),
      limparPessoais: vi.fn(async () => 0), visitas: vi.fn(async () => ({ total: 0, porOrigem: [] })), conferir: vi.fn(async () => 'ok' as const),
    } as unknown as RemotoLoja;
  });
  afterEach(() => {
    loja?.parar();
    vi.useRealTimers();
  });
  const iniciar = () => {
    loja = iniciarLojaOnline({
      db, lojaId: 'origem', remoto: () => remoto, avisarPedido: () => {}, imprimirVia: () => {}, podeVender: () => !bloqueado,
    });
  };

  it('bloqueada: o batimento manda null e o pedido puxado vira recusado', async () => {
    bloqueado = true;
    fila.push(linha('nuvem-1'));
    iniciar();
    await vi.advanceTimersByTimeAsync(0);
    expect(remoto.batimento).toHaveBeenLastCalledWith('origem', null);
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recusado', MSG_LOJA_NAO_ACEITA);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'comanda_aberta'")!.n).toBe(0);
  });

  it('liberada de novo: o batimento volta a abrir a loja e o pedido entra', async () => {
    iniciar();
    await vi.advanceTimersByTimeAsync(0);
    const ate = vi.mocked(remoto.batimento).mock.calls.at(-1)![1];
    expect(ate).not.toBeNull();
    fila.push(linha('nuvem-2'));
    await loja.puxarJa();
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-2', 'recebido');
  });

  it('pedido que já tinha virado comanda antes do bloqueio (puxado de novo) não é recusado', async () => {
    iniciar();
    await vi.advanceTimersByTimeAsync(0);
    // a rede caiu antes do "recebido": o pedido continua na nuvem
    vi.mocked(remoto.marcar).mockImplementationOnce(async () => { throw new TypeError('fetch failed'); });
    fila.push(linha('nuvem-3'));
    await loja.puxarJa();
    bloqueado = true;
    await loja.puxarJa();
    expect(remoto.marcar).toHaveBeenLastCalledWith('nuvem-3', 'recebido');
    expect(remoto.marcar).not.toHaveBeenCalledWith('nuvem-3', 'recusado', MSG_LOJA_NAO_ACEITA);
  });
});
