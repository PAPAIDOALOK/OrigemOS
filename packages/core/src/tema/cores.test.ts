import { describe, expect, it } from 'vitest';
import { clarearAte, contraste, escurecerAte, hslParaHex, hexParaHsl, textoSobre } from './cores';

describe('cores', () => {
  it('razão de contraste WCAG', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contraste('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    expect(contraste('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });

  it('hex e HSL andam nos dois sentidos', () => {
    for (const c of ['#ffc400', '#2f5fd0', '#808080', '#000000', '#ffffff']) {
      const { h, s, l } = hexParaHsl(c);
      expect(hslParaHex(h, s, l)).toBe(c);
    }
  });

  it('clarear e escurecer até o contraste', () => {
    const fundo = '#0a0a0a';
    const c = clarearAte('#1a1aff', fundo, 4.5);
    expect(contraste(c, fundo)).toBeGreaterThanOrEqual(4.5);
    expect(clarearAte('#ffffff', fundo, 4.5)).toBe('#ffffff');
    const e = escurecerAte('#ffff00', '#ffffff', 4.5);
    expect(contraste(e, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    // sem saída, vai ao preto ou ao branco
    expect(escurecerAte('#ffffff', '#000000', 22)).toBe('#000000');
    expect(clarearAte('#000000', '#ffffff', 22)).toBe('#ffffff');
  });

  it('texto sobre a cor: o que contrasta mais, sempre ≥ 4,5', () => {
    expect(textoSobre('#ffc400')).toBe('#0a0a0a');
    expect(textoSobre('#2f5fd0')).toBe('#ffffff');
    for (let i = 0; i <= 255; i += 5) for (const j of [0, 90, 180, 255]) {
      const cor = '#' + [i, j, 255 - i].map((n) => n.toString(16).padStart(2, '0')).join('');
      expect(contraste(textoSobre(cor), cor)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
