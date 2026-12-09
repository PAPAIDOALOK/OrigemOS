import { describe, expect, it, vi } from 'vitest';
import { instalarRandomUUID } from '../src/uuid';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('crypto.randomUUID no http:// da loja', () => {
  it('sem randomUUID, instala um UUID v4 feito com getRandomValues', () => {
    const real = globalThis.crypto;
    const getRandomValues = vi.fn((a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a));
    const c = { getRandomValues, randomUUID: real.randomUUID.bind(real) } as unknown as Crypto;
    delete (c as { randomUUID?: unknown }).randomUUID;
    expect(c.randomUUID).toBeUndefined();
    instalarRandomUUID(c);
    const ids = Array.from({ length: 200 }, () => c.randomUUID());
    for (const id of ids) expect(id).toMatch(V4);
    expect(new Set(ids).size).toBe(200);
    expect(getRandomValues).toHaveBeenCalledTimes(200);
  });

  it('bits de versão e variante certos mesmo com bytes todos 0xff ou 0x00', () => {
    for (const byte of [0xff, 0x00]) {
      const c = { getRandomValues: (a: Uint8Array) => a.fill(byte) } as unknown as Crypto;
      instalarRandomUUID(c);
      const id = c.randomUUID();
      expect(id).toMatch(V4);
      expect(id[14]).toBe('4');
      expect(id[19]).toBe(byte ? 'b' : '8');
    }
  });

  it('não troca o randomUUID que o navegador já tem', () => {
    const proprio = vi.fn(() => '00000000-0000-4000-8000-000000000000' as const);
    const c = { getRandomValues: vi.fn(), randomUUID: proprio } as unknown as Crypto;
    instalarRandomUUID(c);
    expect(c.randomUUID).toBe(proprio);
  });
});
