// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { buscarTema, temaValido, type TemaPublico } from '../src/tema';
import { useTemaDaLoja } from '../src/useTemaDaLoja';

const CHAVE = 'origem.teste.tema';
const tema = (cor: string, extra: Partial<TemaPublico> = {}): TemaPublico => ({
  versao: 'v1', versaoModo: 'm1', modo: 'claro', variaveis: { claro: { '--cor': cor }, escuro: { '--cor': cor } },
  logos: { claro: null, escuro: null }, logoMenu: { claro: 100, escuro: 100 }, login: { mostrarLogo: true, mensagem: '' }, ...extra,
});
const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const cor = () => document.documentElement.style.getPropertyValue('--cor');
/** um matchMedia falso que avisa quem escuta 'change' */
function criarMatchMedia(inicial: boolean) {
  let escuro = inicial;
  const ouvintes = new Set<() => void>();
  return {
    matchMedia: (_q: string) => ({
      get matches() { return escuro; },
      addEventListener: (_t: string, f: () => void) => { ouvintes.add(f); },
      removeEventListener: (_t: string, f: () => void) => { ouvintes.delete(f); },
    }),
    mudar(v: boolean) { escuro = v; for (const f of ouvintes) f(); },
  };
}

beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('style'); });
afterEach(() => { cleanup(); });

describe('temaValido e buscarTema', () => {
  it('aceita só o formato de TemaPublico', () => {
    expect(temaValido(tema('#111111'))).toBe(true);
    expect(temaValido(null)).toBe(false);
    expect(temaValido({ variaveis: {} })).toBe(false);
    expect(temaValido({ ...tema('#111111'), logoMenu: null })).toBe(false);
    expect(temaValido(tema('#111111', { modo: null, versaoModo: null }))).toBe(true);
    expect(temaValido(tema('#111111', { modo: 'sistema' }))).toBe(true);
    expect(temaValido({ ...tema('#111111'), login: undefined })).toBe(false);
    expect(temaValido({ ...tema('#111111'), login: { mostrarLogo: 'sim', mensagem: '' } })).toBe(false);
    expect(temaValido({ ...tema('#111111'), login: { mostrarLogo: true, mensagem: 3 } })).toBe(false);
    expect(temaValido({ ...tema('#111111'), modo: 'azul' })).toBe(false);
    expect(temaValido({ ...tema('#111111'), modo: undefined })).toBe(false);
    expect(temaValido({ ...tema('#111111'), versaoModo: 7 })).toBe(false);
    expect(temaValido({ ...tema('#111111'), versaoModo: undefined })).toBe(false);
  });

  it('lê a URL dada, sem cache, e devolve o tema', async () => {
    const f = vi.fn(async () => resp(tema('#2f5fd0')));
    await expect(buscarTema(f, 'http://loja/api/tema')).resolves.toEqual(tema('#2f5fd0'));
    expect(f).toHaveBeenCalledWith('http://loja/api/tema', { cache: 'no-store' });
  });

  it('nunca lança: falha de rede, erro HTTP, resposta estranha e JSON ruim viram null', async () => {
    await expect(buscarTema(async () => { throw new TypeError('Failed to fetch'); })).resolves.toBeNull();
    await expect(buscarTema(async () => resp({}, 500))).resolves.toBeNull();
    await expect(buscarTema(async () => resp({ qualquer: 1 }))).resolves.toBeNull();
    await expect(buscarTema(async () => new Response('não é json'))).resolves.toBeNull();
  });
});

describe('useTemaDaLoja', () => {
  it('aplica as variáveis e o data-theme quando o tema chega, e reaplica no recarregarTema', async () => {
    let atual = tema('#2f5fd0');
    const { result } = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'sistema', buscar: async () => atual }));
    await waitFor(() => expect(cor()).toBe('#2f5fd0'));
    expect(document.documentElement.dataset['theme']).toBe('light');
    atual = tema('#aa3300');
    act(() => result.current.recarregarTema());
    await waitFor(() => expect(cor()).toBe('#aa3300'));
  });

  it('loja sem tema salvo (versao null): não põe variáveis por cima do estilo.css', async () => {
    const buscar = vi.fn(async () => tema('#2f5fd0', { versao: null, modo: null, versaoModo: null }));
    renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'sistema', buscar }));
    await waitFor(() => expect(buscar).toHaveBeenCalled());
    await act(async () => {});
    expect(cor()).toBe('');
  });

  it('caixa fora do ar: nada aplicado, sem erro; o sol/lua ainda troca na hora e grava a escolha', async () => {
    const { result } = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'claro', buscar: async () => null }));
    await act(async () => {});
    expect(cor()).toBe('');
    expect(result.current.escuro).toBe(false);
    act(() => result.current.trocarTema());
    expect(result.current.escuro).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(JSON.parse(localStorage.getItem(CHAVE)!)).toEqual({ escolha: 'escuro', versaoModo: null });
  });

  it('sem tema, a troca guarda o versaoModo que já estava guardado', async () => {
    localStorage.setItem(CHAVE, JSON.stringify({ escolha: 'claro', versaoModo: 'm0' }));
    const { result } = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'sistema', buscar: async () => null }));
    act(() => result.current.trocarTema());
    expect(JSON.parse(localStorage.getItem(CHAVE)!)).toEqual({ escolha: 'escuro', versaoModo: 'm0' });
  });

  it('a troca feita antes do tema chegar vale com o versaoModo da loja quando ele vem', async () => {
    let entregar: (t: TemaPublico) => void = () => {};
    const buscar = () => new Promise<TemaPublico>((r) => { entregar = r; });
    const { result } = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'claro', buscar }));
    act(() => result.current.trocarTema());
    await act(async () => entregar(tema('#2f5fd0')));
    expect(result.current.escuro).toBe(true);
    expect(JSON.parse(localStorage.getItem(CHAVE)!)).toEqual({ escolha: 'escuro', versaoModo: 'm1' });
  });

  it("modo 'sistema': segue o aparelho trocando claro/escuro no meio do uso", async () => {
    const mq = criarMatchMedia(false);
    vi.stubGlobal('matchMedia', mq.matchMedia);
    const { result } = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'claro', buscar: async () => tema('#2f5fd0', { modo: 'sistema' }) }));
    await waitFor(() => expect(cor()).toBe('#2f5fd0'));
    expect(result.current.escuro).toBe(false);
    act(() => mq.mudar(true));
    expect(result.current.escuro).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');
    act(() => mq.mudar(false));
    expect(result.current.escuro).toBe(false);
    // depois do sol/lua, a escolha local vale: o aparelho não manda mais
    act(() => result.current.trocarTema());
    expect(result.current.escuro).toBe(true);
    act(() => mq.mudar(false));
    expect(result.current.escuro).toBe(true);
    vi.unstubAllGlobals();
  });

  it("sem tema e padrão 'sistema', também segue o aparelho; modo salvo 'claro' não segue", async () => {
    const mq = criarMatchMedia(false);
    vi.stubGlobal('matchMedia', mq.matchMedia);
    const sem = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'sistema', buscar: async () => null }));
    await act(async () => {});
    act(() => mq.mudar(true));
    expect(sem.result.current.escuro).toBe(true);
    sem.unmount();
    const claro = renderHook(() => useTemaDaLoja({ chave: 'origem.outro.tema', padrao: 'sistema', buscar: async () => tema('#2f5fd0', { modo: 'claro' }) }));
    await waitFor(() => expect(claro.result.current.tema).not.toBeNull());
    act(() => mq.mudar(true));
    expect(claro.result.current.escuro).toBe(false);
    vi.unstubAllGlobals();
  });

  it('aceita outro formato de tema com `ler` (o caixa traz a escolha e os logos em data URL)', async () => {
    const proprio = { escolha: { versao: 'v1', versaoModo: 'm1', modo: 'escuro' as const }, variaveis: { claro: { '--cor': '#111111' }, escuro: { '--cor': '#eeeeee' } }, extra: 1 };
    const { result } = renderHook(() => useTemaDaLoja({
      chave: CHAVE, padrao: 'claro', buscar: async () => proprio,
      ler: (t) => ({ versao: t.escolha.versao, versaoModo: t.escolha.versaoModo, modo: t.escolha.modo, variaveis: t.variaveis }),
    }));
    await waitFor(() => expect(cor()).toBe('#eeeeee'));
    expect(result.current.escuro).toBe(true);
    expect(result.current.tema?.extra).toBe(1);
  });

  it('com o tema carregado, a troca grava com o versaoModo dele', async () => {
    const { result } = renderHook(() => useTemaDaLoja({ chave: CHAVE, padrao: 'sistema', buscar: async () => tema('#2f5fd0') }));
    await waitFor(() => expect(cor()).toBe('#2f5fd0'));
    act(() => result.current.trocarTema());
    expect(result.current.escuro).toBe(true);
    expect(JSON.parse(localStorage.getItem(CHAVE)!)).toEqual({ escolha: 'escuro', versaoModo: 'm1' });
  });
});
