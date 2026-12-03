import { describe, expect, it } from 'vitest';
import { kgDigitadoParaGramas, pesoDigitadoEmGramas } from '../src/numero';

describe('peso digitado (um único ponto é sempre a vírgula decimal)', () => {
  it.each([
    ['0.679', 679], ['1.500', 1500], ['1,5', 1500], ['1,250', 1250], ['0,679', 679], ['2', 2000], [' 1.5 ', 1500], ['1.234,5', 1234500],
  ])('kg "%s" → %i g', (texto, g) => {
    expect(kgDigitadoParaGramas(texto)).toBe(g);
  });

  it('em gramas: "679" → 679', () => {
    expect(pesoDigitadoEmGramas('679', 'g')).toBe(679);
    expect(pesoDigitadoEmGramas('0,679', 'kg')).toBe(679);
  });

  it.each(['', 'abc', '1.2.3', '-1', '1,2,3', '1..5'])('"%s" → NaN', (texto) => {
    expect(kgDigitadoParaGramas(texto)).toBeNaN();
  });
});
