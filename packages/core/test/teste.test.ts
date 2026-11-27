import { describe, expect, it } from 'vitest';
import { ehVendaDeTeste, referenciaVendaDeTeste } from '../src';

describe('ehVendaDeTeste', () => {
  it('reconhece a referência teste:<uuid>', () => {
    const ref = referenciaVendaDeTeste('3f1c');
    expect(ref).toBe('teste:3f1c');
    expect(ehVendaDeTeste(ref)).toBe(true);
    expect(ehVendaDeTeste('3f1c')).toBe(false);
    expect(ehVendaDeTeste('perda:teste:x')).toBe(false);
    expect(ehVendaDeTeste(null)).toBe(false);
    expect(ehVendaDeTeste(undefined)).toBe(false);
  });
});
