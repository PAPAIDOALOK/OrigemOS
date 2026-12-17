import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CHAVE_PUBLICA_DE_TESTE, chaveDoCentral, conferirAntes } from './instalador';

const centralReal = readFileSync(resolve(__dirname, '../../apps/caixa/src/main/central.ts'), 'utf8');
const centralPropria = centralReal.replace(CHAVE_PUBLICA_DE_TESTE, 'Q2hhdmVQcm9wcmlhRG9Eb25vRG9PcmlnZW0xMjM0NTY=');

const MSG_TESTE_PUBLICAR = 'A chave pública da licença ainda é a de teste. Rode pnpm central:chaves e troque no central.ts antes de publicar.';
const MSG_TESTE_INSTALADOR = 'ATENÇÃO: este instalador usa a chave de TESTE da licença. Só para experimentar, nunca para uma loja.';
const MSG_TOKEN = 'Falta o GH_TOKEN: crie um token do GitHub e rode com GH_TOKEN=... pnpm caixa:publicar';

describe('chaveDoCentral', () => {
  it('lê a chave pública de teste do central.ts real', () => {
    expect(CHAVE_PUBLICA_DE_TESTE).toBe('sUWTDqRUDGtaRzAOn5rYoReihu4WsdEiAeGV0zHrJNo=');
    expect(chaveDoCentral(centralReal)).toBe(CHAVE_PUBLICA_DE_TESTE);
  });
});

describe('conferirAntes', () => {
  it('publicar com a chave de teste recusa sem consultar o GitHub', async () => {
    const versaoJaPublicada = vi.fn(async () => false);
    const r = await conferirAntes('publicar', { centralTs: centralReal, versao: '0.4.0', token: 'tok', versaoJaPublicada });
    expect(r).toEqual({ ok: false, erro: MSG_TESTE_PUBLICAR });
    expect(versaoJaPublicada).not.toHaveBeenCalled();
  });

  it('publicar sem GH_TOKEN recusa', async () => {
    const r = await conferirAntes('publicar', { centralTs: centralPropria, versao: '0.4.0', token: undefined, versaoJaPublicada: async () => false });
    expect(r).toEqual({ ok: false, erro: MSG_TOKEN });
  });

  it('publicar uma versão que já existe recusa', async () => {
    const versaoJaPublicada = vi.fn(async () => true);
    const r = await conferirAntes('publicar', { centralTs: centralPropria, versao: '0.4.0', token: 'tok', versaoJaPublicada });
    expect(r).toEqual({ ok: false, erro: 'A versão 0.4.0 já foi publicada. Aumente a versão em apps/caixa/package.json.' });
    expect(versaoJaPublicada).toHaveBeenCalledWith('0.4.0');
  });

  it('publicar com tudo certo passa sem avisos', async () => {
    const r = await conferirAntes('publicar', { centralTs: centralPropria, versao: '0.4.0', token: 'tok', versaoJaPublicada: async () => false });
    expect(r).toEqual({ ok: true, avisos: [] });
  });

  it('instalador com a chave de teste passa, mas avisa', async () => {
    const r = await conferirAntes('instalador', { centralTs: centralReal, versao: '0.4.0', token: undefined, versaoJaPublicada: async () => true });
    expect(r).toEqual({ ok: true, avisos: [MSG_TESTE_INSTALADOR] });
  });

  it('instalador com chave própria passa sem avisos e sem token', async () => {
    const versaoJaPublicada = vi.fn(async () => true);
    const r = await conferirAntes('instalador', { centralTs: centralPropria, versao: '0.4.0', token: undefined, versaoJaPublicada });
    expect(r).toEqual({ ok: true, avisos: [] });
    expect(versaoJaPublicada).not.toHaveBeenCalled();
  });
});
