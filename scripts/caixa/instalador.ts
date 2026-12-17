// Gera o instalador do Windows do caixa (Origem-Setup-<versão>.exe) e, com --publicar, publica a versão no
// GitHub Releases de PAPAIDOALOK/origem, de onde os caixas instalados se atualizam.
// Uso: pnpm caixa:instalador   |   GH_TOKEN=... pnpm caixa:publicar
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** A chave pública de teste que vem no código (`CHAVE_PUBLICA_PADRAO`); nunca pode ir para uma loja. */
export const CHAVE_PUBLICA_DE_TESTE = 'sUWTDqRUDGtaRzAOn5rYoReihu4WsdEiAeGV0zHrJNo=';

const MSG_TESTE_PUBLICAR = 'A chave pública da licença ainda é a de teste. Rode pnpm central:chaves e troque no central.ts antes de publicar.';
const MSG_TESTE_INSTALADOR = 'ATENÇÃO: este instalador usa a chave de TESTE da licença. Só para experimentar, nunca para uma loja.';
const MSG_TOKEN = 'Falta o GH_TOKEN: crie um token do GitHub e rode com GH_TOKEN=... pnpm caixa:publicar';

export type Modo = 'instalador' | 'publicar';

/** O valor de `CHAVE_PUBLICA_PADRAO` no texto do `central.ts` ('' se não achar). */
export function chaveDoCentral(conteudoCentralTs: string): string {
  return /CHAVE_PUBLICA_PADRAO\s*=\s*['"]([^'"]*)['"]/.exec(conteudoCentralTs)?.[1] ?? '';
}

export async function conferirAntes(
  modo: Modo,
  deps: { centralTs: string; versao: string; token: string | undefined; versaoJaPublicada(v: string): Promise<boolean> },
): Promise<{ ok: true; avisos: string[] } | { ok: false; erro: string }> {
  const deTeste = chaveDoCentral(deps.centralTs) === CHAVE_PUBLICA_DE_TESTE;
  if (modo === 'instalador') return { ok: true, avisos: deTeste ? [MSG_TESTE_INSTALADOR] : [] };
  if (deTeste) return { ok: false, erro: MSG_TESTE_PUBLICAR };
  if (!deps.token) return { ok: false, erro: MSG_TOKEN };
  if (await deps.versaoJaPublicada(deps.versao)) {
    return { ok: false, erro: `A versão ${deps.versao} já foi publicada. Aumente a versão em apps/caixa/package.json.` };
  }
  return { ok: true, avisos: [] };
}

/** Se a tag `v<versão>` já existe nas Releases. Sem resposta clara do GitHub (limite, erro), recusa em vez de publicar às cegas. */
export async function versaoJaPublicadaNoGithub(versao: string, fetchFn: (url: string, init?: RequestInit) => Promise<Response> = fetch): Promise<boolean> {
  const r = await fetchFn(`https://api.github.com/repos/PAPAIDOALOK/origem/releases/tags/v${versao}`, {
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
  const centralTs = readFileSync(resolve(pastaCaixa, 'src/main/central.ts'), 'utf8');
  const r = await conferirAntes(modo, { centralTs, versao, token: process.env['GH_TOKEN'], versaoJaPublicada: (v) => versaoJaPublicadaNoGithub(v) });
  if (!r.ok) {
    console.error(`\n${r.erro}\n`);
    process.exit(1);
  }
  for (const aviso of r.avisos) console.warn(`\n${'='.repeat(aviso.length)}\n${aviso}\n${'='.repeat(aviso.length)}\n`);
  const shell = process.platform === 'win32';
  execFileSync('pnpm', ['--filter', 'caixa', 'build'], { cwd: raiz, stdio: 'inherit', shell });
  execFileSync('pnpm', ['exec', 'electron-builder', '--win', '--x64', '--publish', modo === 'publicar' ? 'always' : 'never'], {
    cwd: pastaCaixa, stdio: 'inherit', shell,
  });
  console.log(`\nPronto: apps/caixa/dist-instalador/Origem-Setup-${versao}.exe${modo === 'publicar' ? ' (publicado)' : ''}\n`);
}

// só roda quando chamado direto (e não quando importado por um teste)
if (process.argv[1] && /instalador\.[cm]?[jt]s$/.test(process.argv[1])) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
