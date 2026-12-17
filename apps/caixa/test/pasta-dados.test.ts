import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fixarPastaDeDados } from '../src/main/pastaDados';

describe('fixarPastaDeDados', () => {
  it('fixa userData em <appData>/caixa, mesmo que o instalador chame o programa de Origem', () => {
    const chamadas: Array<[string, string]> = [];
    const appData = 'C:\\Users\\x\\AppData\\Roaming';
    const pasta = fixarPastaDeDados({ getPath: () => appData, setPath: (n, p) => { chamadas.push([n, p]); } });
    expect(pasta).toBe(join(appData, 'caixa'));
    expect(chamadas).toEqual([['userData', join(appData, 'caixa')]]);
  });
});
