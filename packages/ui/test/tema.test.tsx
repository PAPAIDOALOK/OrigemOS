// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { aplicarVariaveis, guardarEscolhaLocal, modoAoChegarTema, modoEfetivo, modoInicial } from '../src/tema';
import { Logo } from '../src/Logo';

const CHAVE = 'origem.teste.tema';
beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.documentElement.removeAttribute('style'); });

describe('modoEfetivo', () => {
  it('sem modo salvo e sem escolha local, devolve o padrão do app', () => {
    expect(modoEfetivo({ modo: null, versaoModo: null }, CHAVE, 'escuro')).toBe('escuro');
    expect(modoEfetivo({ modo: null, versaoModo: null }, CHAVE, 'claro')).toBe('claro');
  });
  it('o modo salvo vale sobre o padrão', () => {
    expect(modoEfetivo({ modo: 'claro', versaoModo: 'v1' }, CHAVE, 'escuro')).toBe('claro');
  });
  it('a escolha local com o mesmo versaoModo vale sobre o modo salvo', () => {
    guardarEscolhaLocal(CHAVE, 'escuro', 'v1');
    expect(modoEfetivo({ modo: 'claro', versaoModo: 'v1' }, CHAVE, 'escuro')).toBe('escuro');
  });
  it('com outro versaoModo, devolve o modo salvo e apaga a escolha local', () => {
    guardarEscolhaLocal(CHAVE, 'escuro', 'v1');
    expect(modoEfetivo({ modo: 'claro', versaoModo: 'v2' }, CHAVE, 'escuro')).toBe('claro');
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });
  it("'sistema' segue o matchMedia", () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark') }));
    expect(modoEfetivo({ modo: 'sistema', versaoModo: 'v1' }, CHAVE, 'claro')).toBe('escuro');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(modoEfetivo({ modo: 'sistema', versaoModo: 'v1' }, CHAVE, 'escuro')).toBe('claro');
  });
  it('ignora uma escolha local estragada', () => {
    localStorage.setItem(CHAVE, 'lixo');
    expect(modoEfetivo({ modo: null, versaoModo: null }, CHAVE, 'escuro')).toBe('escuro');
  });
});

describe('aplicarVariaveis', () => {
  it('a segunda chamada, sem --x, tira o --x', () => {
    const raiz = document.documentElement;
    aplicarVariaveis({ '--x': '1', '--y': '2' }, raiz);
    expect(raiz.style.getPropertyValue('--x')).toBe('1');
    aplicarVariaveis({ '--y': '3' }, raiz);
    expect(raiz.style.getPropertyValue('--x')).toBe('');
    expect(raiz.style.getPropertyValue('--y')).toBe('3');
  });
});

describe('Logo', () => {
  it('com imagem, mostra um <img> e aplica a escala', () => {
    render(<Logo imagem="data:image/png;base64,AAAA" escala={120} />);
    const img = screen.getByAltText('Logo da loja') as HTMLImageElement;
    expect(img.tagName).toBe('IMG');
    expect(img.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(img.style.getPropertyValue('--logo-escala')).toBe('1.2');
  });
  it('sem imagem, mostra o SVG Origem', () => {
    render(<Logo imagem={null} />);
    expect(screen.getByRole('img', { name: 'Origem' }).tagName.toLowerCase()).toBe('svg');
    expect(screen.queryByAltText('Logo da loja')).toBeNull();
  });
});

describe('início do tema (primeiro desenho e chegada do tema da loja)', () => {
  it('o primeiro desenho usa a escolha local sem apagar nada', () => {
    guardarEscolhaLocal(CHAVE, 'claro', 'v1');
    expect(modoInicial(CHAVE, 'escuro')).toBe('claro');
    expect(localStorage.getItem(CHAVE)).not.toBeNull();
    localStorage.clear();
    expect(modoInicial(CHAVE, 'escuro')).toBe('escuro');
  });
  it('com o mesmo versaoModo, a escolha local sobrevive e vence', () => {
    guardarEscolhaLocal(CHAVE, 'claro', 'v1');
    modoInicial(CHAVE, 'escuro');
    expect(modoAoChegarTema({ modo: 'escuro', versaoModo: 'v1' }, CHAVE, 'escuro', null)).toBe('claro');
    expect(localStorage.getItem(CHAVE)).not.toBeNull();
  });
  it('com outro versaoModo, a escolha local é apagada e vale o modo salvo', () => {
    guardarEscolhaLocal(CHAVE, 'claro', 'v1');
    modoInicial(CHAVE, 'escuro');
    expect(modoAoChegarTema({ modo: 'escuro', versaoModo: 'v2' }, CHAVE, 'escuro', null)).toBe('escuro');
    expect(localStorage.getItem(CHAVE)).toBeNull();
  });
  it('a escolha feita antes de o tema chegar é gravada com o versaoModo de verdade e sobrevive', () => {
    expect(modoAoChegarTema({ modo: 'escuro', versaoModo: 'v7' }, CHAVE, 'escuro', 'claro')).toBe('claro');
    expect(JSON.parse(localStorage.getItem(CHAVE) ?? '{}')).toEqual({ escolha: 'claro', versaoModo: 'v7' });
  });
});
