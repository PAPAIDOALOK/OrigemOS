import { describe, expect, it } from 'vitest';
import { parseNumeroBR } from '../src';

describe('parseNumeroBR', () => {
  it('formatos brasileiros', () => {
    expect(parseNumeroBR('1.000')).toBe(1000);
    expect(parseNumeroBR('1.000.000')).toBe(1000000);
    expect(parseNumeroBR('1,5')).toBe(1.5);
    expect(parseNumeroBR('1.234,5')).toBe(1234.5);
    expect(parseNumeroBR(' 42 ')).toBe(42);
    expect(parseNumeroBR('-2,25')).toBe(-2.25);
  });
  it('ponto único com casas diferentes de 3 é decimal', () => {
    expect(parseNumeroBR('12.5')).toBe(12.5);
    expect(parseNumeroBR('0.25')).toBe(0.25);
    expect(parseNumeroBR('1.2345')).toBe(1.2345);
  });
  it('inválido vira NaN', () => {
    for (const t of ['', '  ', 'abc', '1,2,3', '1.23,4', ',5', '1.', '1e3', '12.5.1']) {
      expect(parseNumeroBR(t)).toBeNaN();
    }
  });
});
