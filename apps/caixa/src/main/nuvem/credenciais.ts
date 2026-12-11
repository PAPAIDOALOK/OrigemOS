// A ligação com a nuvem da loja online: a Project URL e as chaves, criptografadas em `<userData>/nuvem.json` (o main
// injeta o `safeStorage` do Electron), e o endereço do site, que é público. Nada daqui vai para o renderer.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RemotoLoja } from './remoto';

export interface CredenciaisNuvem { url: string; anon: string; servico: string }
export interface Cripto { cifrar(s: string): Buffer; decifrar(b: Buffer): string }

export const ARQUIVO_NUVEM = 'nuvem.json';
export const MSG_URL_NUVEM = 'A Project URL precisa ser https://<projeto>.supabase.co';
export const MSG_CHAVES_NUVEM = 'Cole a anon key e a service_role key';
export const MSG_SITE_HTTPS = 'O endereço do site precisa começar com https://';
const URL_SUPABASE = /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.supabase\.co$/i;

/** O que fica no arquivo: as chaves só cifradas (base64) e o endereço do site em claro. */
interface Arquivo { cifrado?: string; site?: string | null }

function lerArquivo(pasta: string): Arquivo {
  const caminho = join(pasta, ARQUIVO_NUVEM);
  if (!existsSync(caminho)) return {};
  try {
    const a = JSON.parse(readFileSync(caminho, 'utf8')) as unknown;
    return typeof a === 'object' && a !== null ? (a as Arquivo) : {};
  } catch {
    return {};
  }
}

/** grava num temporário e troca: o arquivo nunca fica pela metade */
function gravarArquivo(pasta: string, a: Arquivo): void {
  mkdirSync(pasta, { recursive: true });
  const caminho = join(pasta, ARQUIVO_NUVEM);
  writeFileSync(`${caminho}.tmp`, JSON.stringify(a), 'utf8');
  renameSync(`${caminho}.tmp`, caminho);
}

/** As credenciais salvas, ou null (nunca conectou, arquivo estragado ou cifrado por outro usuário do Windows). */
export function lerCredenciaisNuvem(pasta: string, cripto: { decifrar(b: Buffer): string }): CredenciaisNuvem | null {
  const { cifrado } = lerArquivo(pasta);
  if (typeof cifrado !== 'string') return null;
  try {
    const c = JSON.parse(cripto.decifrar(Buffer.from(cifrado, 'base64'))) as Partial<CredenciaisNuvem>;
    return typeof c.url === 'string' && typeof c.anon === 'string' && typeof c.servico === 'string'
      ? { url: c.url, anon: c.anon, servico: c.servico } : null;
  } catch {
    return null;
  }
}

/** Confere (url `https://<projeto>.supabase.co` e chaves não vazias), cifra e grava. Mantém o endereço do site. */
export function salvarCredenciaisNuvem(pasta: string, c: CredenciaisNuvem, cripto: { cifrar(s: string): Buffer }): void {
  const url = typeof c?.url === 'string' ? c.url.trim().replace(/\/+$/, '') : '';
  if (!URL_SUPABASE.test(url)) throw new Error(MSG_URL_NUVEM);
  const anon = typeof c.anon === 'string' ? c.anon.trim() : '';
  const servico = typeof c.servico === 'string' ? c.servico.trim() : '';
  if (anon === '' || servico === '') throw new Error(MSG_CHAVES_NUVEM);
  const cifrado = cripto.cifrar(JSON.stringify({ url, anon, servico })).toString('base64');
  gravarArquivo(pasta, { ...lerArquivo(pasta), cifrado });
}

/** A conexão do caixa com a nuvem: as credenciais e o `RemotoLoja` delas (um só, trocado ao conectar de novo). */
export interface ConexaoNuvem {
  remoto(): RemotoLoja | null;
  /** confere, grava e troca o remoto */
  conectar(c: CredenciaisNuvem): void;
  /** só o que é público (para o config.json do site): nunca a service_role */
  credenciais(): { url: string; anon: string } | null;
  site(): string | null;
  definirSite(url: string): void;
}

export function criarConexaoNuvem(o: { pasta: string; cripto: Cripto; criarRemoto: (c: CredenciaisNuvem) => RemotoLoja }): ConexaoNuvem {
  let cred = lerCredenciaisNuvem(o.pasta, o.cripto);
  let remoto: RemotoLoja | null = null;
  return {
    remoto() {
      if (!cred) return null;
      remoto ??= o.criarRemoto(cred);
      return remoto;
    },
    conectar(c) {
      salvarCredenciaisNuvem(o.pasta, c, o.cripto);
      cred = lerCredenciaisNuvem(o.pasta, o.cripto);
      remoto = null;
    },
    credenciais: () => (cred ? { url: cred.url, anon: cred.anon } : null),
    site() {
      const s = lerArquivo(o.pasta).site;
      return typeof s === 'string' ? s : null;
    },
    definirSite(url) {
      const s = typeof url === 'string' ? url.trim().replace(/\/+$/, '') : '';
      let ok = false;
      try { ok = /^https:\/\/[^\s]+$/i.test(s) && new URL(s).protocol === 'https:'; } catch { ok = false; }
      if (!ok || s.length > 200) throw new Error(MSG_SITE_HTTPS);
      gravarArquivo(o.pasta, { ...lerArquivo(o.pasta), site: s });
    },
  };
}
