// Gera o instalador do caixa para o sistema em que roda: Windows (Origem-Setup-<versão>.exe), Mac (.dmg) ou Linux
// (.AppImage e .deb). Com --publicar, publica no GitHub Releases de PAPAIDOALOK/OrigemOS só o deste sistema; os três
// juntos quem publica é o GitHub Actions (.github/workflows/instalador.yml), a cada versão nova na main.
// Uso: pnpm caixa:instalador   |   GH_TOKEN=... pnpm caixa:publicar
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MSG_TOKEN = 'Falta o GH_TOKEN: crie um token do GitHub e rode com GH_TOKEN=... pnpm caixa:publicar';

export type Modo = 'instalador' | 'publicar';

/** Os argumentos do electron-builder para montar o instalador do sistema em que o script roda. */
export function alvoDoSistema(plataforma: NodeJS.Platform): { args: string[]; arquivos: string } {
  if (plataforma === 'win32') return { args: ['--win', '--x64'], arquivos: 'Origem-Setup-<versão>.exe' };
  if (plataforma === 'darwin') return { args: ['--mac', '--x64', '--arm64'], arquivos: 'Origem-<versão>-mac-x64.dmg e -arm64.dmg' };
  if (plataforma === 'linux') return { args: ['--linux', '--x64'], arquivos: 'Origem-<versão>-linux-x86_64.AppImage e -amd64.deb' };
  throw new Error(`O instalador do Origem é montado no Windows, no Mac ou no Linux (este sistema: ${plataforma}).`);
}

export async function conferirAntes(
  modo: Modo,
  deps: { versao: string; token: string | undefined; versaoJaPublicada(v: string): Promise<boolean> },
): Promise<{ ok: true } | { ok: false; erro: string }> {
  if (modo === 'instalador') return { ok: true };
  if (!deps.token) return { ok: false, erro: MSG_TOKEN };
  if (await deps.versaoJaPublicada(deps.versao)) {
    return { ok: false, erro: `A versão ${deps.versao} já foi publicada. Aumente a versão em apps/caixa/package.json.` };
  }
  return { ok: true };
}

/** Se a tag `v<versão>` já existe nas Releases. Sem resposta clara do GitHub (limite, erro), recusa em vez de publicar às cegas. */
export async function versaoJaPublicadaNoGithub(versao: string, fetchFn: (url: string, init?: RequestInit) => Promise<Response> = fetch): Promise<boolean> {
  const r = await fetchFn(`https://api.github.com/repos/PAPAIDOALOK/OrigemOS/releases/tags/v${versao}`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'origem-instalador' },
  });
  if (r.status === 404) return false;
  if (r.ok) return true;
  throw new Error(`Não deu para conferir no GitHub se a versão ${versao} já existe (resposta ${r.status}). Tente de novo em alguns minutos.`);
}

async function main(): Promise<void> {
  const raiz = resolve(import.meta.dirname, '../..');
  const pastaCaixa = resolve(raiz, 'apps/caixa');
  const modo: Modo = process.argv.includes('--publicar') ? 'publicar' : 'instalador';
  const versao = (JSON.parse(readFileSync(resolve(pastaCaixa, 'package.json'), 'utf8')) as { version: string }).version;
  const r = await conferirAntes(modo, { versao, token: process.env['GH_TOKEN'], versaoJaPublicada: (v) => versaoJaPublicadaNoGithub(v) });
  if (!r.ok) {
    console.error(`\n${r.erro}\n`);
    process.exit(1);
  }
  const alvo = alvoDoSistema(process.platform);
  const shell = process.platform === 'win32';
  execFileSync('pnpm', ['--filter', 'caixa', 'build'], { cwd: raiz, stdio: 'inherit', shell });
  execFileSync('pnpm', ['exec', 'electron-builder', ...alvo.args, '--publish', modo === 'publicar' ? 'always' : 'never'], {
    cwd: pastaCaixa, stdio: 'inherit', shell,
  });
  const arquivos = alvo.arquivos.replaceAll('<versão>', versao);
  console.log(`\nPronto: apps/caixa/dist-instalador/${arquivos}${modo === 'publicar' ? ' (publicado)' : ''}\n`);
}

// só roda quando chamado direto (e não quando importado por um teste)
if (process.argv[1] && /instalador\.[cm]?[jt]s$/.test(process.argv[1])) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
