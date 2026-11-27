import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { interpretarEnv, lerEnv } from '../src/main/env';

const pastas: string[] = [];
const pasta = (env?: string) => {
  const d = mkdtempSync(join(tmpdir(), 'origem-env-'));
  pastas.push(d);
  if (env !== undefined) writeFileSync(join(d, '.env'), env);
  return d;
};
afterEach(() => { for (const d of pastas.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe('lerEnv', () => {
  it('usa o .env da pasta de dados do usuário antes do da pasta do app', () => {
    const userData = pasta('SUPABASE_URL=https://instalado\n');
    const app = pasta('SUPABASE_URL=https://dev\n');
    expect(lerEnv([userData, app])).toEqual({ SUPABASE_URL: 'https://instalado' });
  });
  it('sem .env no userData, cai no da pasta do app (dev); sem nenhum, {}', () => {
    expect(lerEnv([pasta(), pasta('SUPABASE_EMAIL="a@b.c"\r\n')])).toEqual({ SUPABASE_EMAIL: 'a@b.c' });
    expect(lerEnv([pasta(), pasta()])).toEqual({});
  });
  it('interpreta CHAVE=valor com aspas e ignora o resto', () => {
    expect(interpretarEnv("# comentário\nA = 1\nB='dois'\nminuscula=x\n")).toEqual({ A: '1', B: 'dois' });
  });
});
