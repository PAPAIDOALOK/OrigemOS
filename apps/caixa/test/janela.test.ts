import { describe, expect, it, vi } from 'vitest';
import { prepararJanela, protegerNavegacao, type ConteudoJanela } from '../src/main/janela';

function falso() {
  const ouvintes = new Map<string, ((e: { preventDefault(): void }) => void)[]>();
  let abrir: (() => { action: string }) | null = null;
  const wc = {
    on: (ev: string, f: (e: { preventDefault(): void }) => void) => { ouvintes.set(ev, [...(ouvintes.get(ev) ?? []), f]); },
    setWindowOpenHandler: (f: () => { action: string }) => { abrir = f; },
  } as unknown as ConteudoJanela;
  const disparar = (ev: string) => {
    const e = { preventDefault: vi.fn() };
    for (const f of ouvintes.get(ev) ?? []) f(e);
    return e.preventDefault;
  };
  return { wc, disparar, abrir: () => abrir?.() };
}

describe('protegerNavegacao', () => {
  it('bloqueia toda navegação (mesma origem, arquivo solto, redirecionamento, iframe) e nega janelas novas', () => {
    const f = falso();
    protegerNavegacao(f.wc);
    for (const ev of ['will-navigate', 'will-frame-navigate', 'will-redirect']) {
      expect(f.disparar(ev)).toHaveBeenCalledTimes(1);
    }
    expect(f.abrir()).toEqual({ action: 'deny' });
  });
});

describe('prepararJanela', () => {
  it('tira a barra de menu (o F11 fica só com o PDV) e protege a navegação', () => {
    const f = falso();
    const removeMenu = vi.fn();
    prepararJanela({ removeMenu, webContents: f.wc });
    expect(removeMenu).toHaveBeenCalledTimes(1);
    expect(f.disparar('will-navigate')).toHaveBeenCalledTimes(1);
    expect(f.abrir()).toEqual({ action: 'deny' });
  });
});
