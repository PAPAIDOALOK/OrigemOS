import { describe, expect, it, vi } from 'vitest';
import { alvoDoSistema, conferirAntes, versaoJaPublicadaNoGithub } from './instalador';

const MSG_TOKEN = 'Falta o GH_TOKEN: crie um token do GitHub e rode com GH_TOKEN=... pnpm caixa:publicar';

describe('conferirAntes', () => {
  it('publicar sem GH_TOKEN recusa', async () => {
    const r = await conferirAntes('publicar', { versao: '0.4.0', token: undefined, versaoJaPublicada: async () => false });
    expect(r).toEqual({ ok: false, erro: MSG_TOKEN });
  });

  it('publicar uma versão que já existe recusa', async () => {
    const versaoJaPublicada = vi.fn(async () => true);
    const r = await conferirAntes('publicar', { versao: '0.4.0', token: 'tok', versaoJaPublicada });
    expect(r).toEqual({ ok: false, erro: 'A versão 0.4.0 já foi publicada. Aumente a versão em apps/caixa/package.json.' });
    expect(versaoJaPublicada).toHaveBeenCalledWith('0.4.0');
  });

  it('publicar com tudo certo passa', async () => {
    expect(await conferirAntes('publicar', { versao: '0.4.0', token: 'tok', versaoJaPublicada: async () => false })).toEqual({ ok: true });
  });

  it('instalador não exige token nem consulta o GitHub', async () => {
    const versaoJaPublicada = vi.fn(async () => true);
    expect(await conferirAntes('instalador', { versao: '0.4.0', token: undefined, versaoJaPublicada })).toEqual({ ok: true });
    expect(versaoJaPublicada).not.toHaveBeenCalled();
  });
});

describe('versaoJaPublicadaNoGithub', () => {
  const resposta = (status: number) => vi.fn(async (_url: string) => new Response(null, { status }));
  it('200 é publicada e consulta a tag v<versão> do PAPAIDOALOK/OrigemOS', async () => {
    const f = resposta(200);
    expect(await versaoJaPublicadaNoGithub('0.4.0', f)).toBe(true);
    expect(f.mock.calls[0]![0]).toBe('https://api.github.com/repos/PAPAIDOALOK/OrigemOS/releases/tags/v0.4.0');
  });
  it('404 não é publicada', async () => {
    expect(await versaoJaPublicadaNoGithub('0.4.0', resposta(404))).toBe(false);
  });
  it('403 (limite do GitHub) ou erro do servidor não deixa publicar às cegas', async () => {
    await expect(versaoJaPublicadaNoGithub('0.4.0', resposta(403))).rejects.toThrow('Não deu para conferir no GitHub se a versão 0.4.0 já existe (resposta 403). Tente de novo em alguns minutos.');
    await expect(versaoJaPublicadaNoGithub('0.4.0', resposta(502))).rejects.toThrow('(resposta 502)');
  });
});

describe('alvoDoSistema', () => {
  it('Windows monta o .exe; Mac, os .dmg de Intel e Apple Silicon; Linux, o AppImage e o .deb', () => {
    expect(alvoDoSistema('win32').args).toEqual(['--win', '--x64']);
    expect(alvoDoSistema('darwin').args).toEqual(['--mac', '--x64', '--arm64']);
    expect(alvoDoSistema('linux').args).toEqual(['--linux', '--x64']);
  });
  it('outro sistema recusa com uma explicação', () => {
    expect(() => alvoDoSistema('freebsd')).toThrow('O instalador do Origem é montado no Windows, no Mac ou no Linux (este sistema: freebsd).');
  });
});
