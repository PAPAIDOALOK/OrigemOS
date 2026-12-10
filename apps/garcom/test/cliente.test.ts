import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarCliente, ErroHttp } from '../src/cliente';

function memoria(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

class WsFalso {
  static abertos: WsFalso[] = [];
  enviados: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) { WsFalso.abertos.push(this); }
  send(t: string) { this.enviados.push(t); }
  close() { this.onclose?.(); }
}

const logado = () => {
  const s = memoria();
  s.setItem('origem.aparelho', JSON.stringify({ aparelhoId: 'ap1', token: 'tk' }));
  s.setItem('origem.sessao', JSON.stringify('sess'));
  return s;
};

afterEach(() => {
  WsFalso.abertos = [];
  vi.useRealTimers();
});

describe('cliente do servidor da loja', () => {
  it('manda X-Aparelho e Bearer, e o comando no formato {comando, gerentePin, comandoId}', async () => {
    const fetch = vi.fn(async (_u: string, _i?: RequestInit) => new Response('{}', { status: 200 }));
    const c = criarCliente('http://loja:5000/', logado(), { fetch: fetch as unknown as typeof globalThis.fetch });
    await c.enviar({ tipo: 'fechar', comandaId: 'c1' }, '9999', 'k1');
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://loja:5000/api/comando');
    expect(init!.headers).toMatchObject({ 'x-aparelho': 'ap1:tk', authorization: 'Bearer sess' });
    expect(JSON.parse(String(init!.body))).toEqual({ comando: { tipo: 'fechar', comandaId: 'c1' }, gerentePin: '9999', comandoId: 'k1' });
  });

  it('401 numa rota logada esquece a sessão e avisa; rede caída vira status 0', async () => {
    const s = logado();
    let resposta: () => Promise<Response> = async () => new Response(JSON.stringify({ erro: 'Entre com seu PIN' }), { status: 401 });
    const c = criarCliente('http://loja:5000', s, { fetch: (() => resposta()) as unknown as typeof fetch });
    const saiu = vi.fn();
    c.aoSair(saiu);
    await expect(c.comandas()).rejects.toMatchObject({ status: 401, message: 'Entre com seu PIN' });
    expect(saiu).toHaveBeenCalledTimes(1);
    expect(s.getItem('origem.sessao')).toBeNull();
    expect(s.getItem('origem.aparelho')).not.toBeNull();

    resposta = () => Promise.reject(new TypeError('Failed to fetch'));
    const e = await c.pedirAcesso('x').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroHttp);
    expect((e as ErroHttp).status).toBe(0);
  });

  it('WebSocket: entra com aparelho e sessão, repassa os avisos e reconecta com espera crescente', async () => {
    vi.useFakeTimers();
    const c = criarCliente('http://loja:5000', logado(), { WebSocket: WsFalso as unknown as typeof WebSocket });
    const avisos: string[][] = [];
    const parar = c.aoMudar((ids) => avisos.push(ids));
    const ws = WsFalso.abertos[0]!;
    expect(ws.url).toBe('ws://loja:5000/ws');
    ws.onopen!();
    expect(JSON.parse(ws.enviados[0]!)).toEqual({ tipo: 'entrar', aparelho: 'ap1:tk', sessao: 'sess' });
    ws.onmessage!({ data: JSON.stringify({ tipo: 'pronto' }) });
    ws.onmessage!({ data: JSON.stringify({ tipo: 'mudou', comandaIds: ['c1'] }) });
    expect(avisos).toEqual([[], ['c1']]);

    ws.close();
    await vi.advanceTimersByTimeAsync(999);
    expect(WsFalso.abertos).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(WsFalso.abertos).toHaveLength(2);
    WsFalso.abertos[1]!.close(); // caiu de novo sem ficar pronto: espera 2 s
    await vi.advanceTimersByTimeAsync(1999);
    expect(WsFalso.abertos).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(WsFalso.abertos).toHaveLength(3);

    parar();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(WsFalso.abertos).toHaveLength(3);
  });

  it('tema(): com o caixa fora do ar devolve null, sem lançar', async () => {
    const falha = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const c = criarCliente('http://loja:5000', memoria(), { fetch: falha as unknown as typeof fetch });
    await expect(c.tema()).resolves.toBeNull();
    const erro = vi.fn(async () => new Response('{}', { status: 500 }));
    await expect(criarCliente('http://loja:5000', memoria(), { fetch: erro as unknown as typeof fetch }).tema()).resolves.toBeNull();
  });

  it('tema(): lê GET /api/tema sem credenciais', async () => {
    const t = { versao: 'v1', versaoModo: null, modo: null, variaveis: { claro: {}, escuro: {} }, logos: { claro: null, escuro: null }, logoMenu: { claro: 100, escuro: 100 }, login: { mostrarLogo: true, mensagem: '' } };
    const buscar = vi.fn(async () => new Response(JSON.stringify(t), { status: 200 }));
    const c = criarCliente('http://loja:5000/', memoria(), { fetch: buscar as unknown as typeof fetch });
    await expect(c.tema()).resolves.toEqual(t);
    expect((buscar.mock.calls as unknown as [string][])[0]![0]).toBe('http://loja:5000/api/tema');
  });

  it('WebSocket: o aviso `tema` chama o aoTema', () => {
    const c = criarCliente('http://loja:5000', logado(), { WebSocket: WsFalso as unknown as typeof WebSocket });
    const aoTema = vi.fn();
    const parar = c.aoMudar(() => {}, undefined, aoTema);
    const ws = WsFalso.abertos[0]!;
    ws.onmessage!({ data: JSON.stringify({ tipo: 'tema' }) });
    expect(aoTema).toHaveBeenCalledTimes(1);
    // reconectou: um aviso perdido enquanto estava fora também é recuperado
    ws.onmessage!({ data: JSON.stringify({ tipo: 'pronto' }) });
    expect(aoTema).toHaveBeenCalledTimes(2);
    parar();
  });
});
