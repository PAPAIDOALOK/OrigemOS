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
export const MSG_CHAVES_TROCADAS = 'As chaves estão trocadas ou inválidas: confira o passo 2';
const URL_SUPABASE = /^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.supabase\.co$/i;

/**
 * O que fica no arquivo: as chaves só cifradas (base64); em claro, o endereço do site e a versão do site do último
 * "Preparar o site" (`sitePreparado`).
 */
interface Arquivo { cifrado?: string; site?: string | null; sitePreparado?: number }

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

/** O papel (`role`) de uma chave no formato antigo (JWT), ou null se não for um JWT legível. */
function papelDoJwt(chave: string): string | null {
  const partes = chave.split('.');
  if (partes.length !== 3 || partes.some((p) => p === '')) return null;
  try {
    const corpo = JSON.parse(Buffer.from(partes[1]!, 'base64url').toString('utf8')) as unknown;
    const role = typeof corpo === 'object' && corpo !== null ? (corpo as { role?: unknown }).role : undefined;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/** A chave é do tipo pedido: JWT com o `role` certo, ou o formato novo com o prefixo certo. */
function chaveDoTipo(chave: string, tipo: 'anon' | 'servico'): boolean {
  const prefixo = tipo === 'anon' ? 'sb_publishable_' : 'sb_secret_';
  if (chave.startsWith(prefixo)) return chave.length > prefixo.length;
  return papelDoJwt(chave) === (tipo === 'anon' ? 'anon' : 'service_role');
}

/**
 * A anon vai para o site público e a service_role nunca sai do caixa: as duas precisam ser do tipo certo e diferentes
 * (trocadas, a service_role iria parar no site).
 */
export function chavesNoLugarCerto(anon: string, servico: string): boolean {
  return anon !== servico && chaveDoTipo(anon, 'anon') && chaveDoTipo(servico, 'servico');
}

/** Confere (url `https://<projeto>.supabase.co` e cada chave no seu campo), cifra e grava. Mantém o endereço do site. */
export function salvarCredenciaisNuvem(pasta: string, c: CredenciaisNuvem, cripto: { cifrar(s: string): Buffer }): void {
  const url = typeof c?.url === 'string' ? c.url.trim().replace(/\/+$/, '') : '';
  if (!URL_SUPABASE.test(url)) throw new Error(MSG_URL_NUVEM);
  const anon = typeof c.anon === 'string' ? c.anon.trim() : '';
  const servico = typeof c.servico === 'string' ? c.servico.trim() : '';
  if (anon === '' || servico === '') throw new Error(MSG_CHAVES_NUVEM);
  if (!chavesNoLugarCerto(anon, servico)) throw new Error(MSG_CHAVES_TROCADAS);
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
  /** as chaves salvas estão cada uma no seu lugar (confere de novo antes de pôr a anon no site) */
  chavesNoLugar(): boolean;
  site(): string | null;
  definirSite(url: string): void;
  /** a versão do site do último "Preparar o site" (null: preparado antes de haver versão, ou nunca) */
  sitePreparado(): number | null;
  marcarSitePreparado(versao: number): void;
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
    chavesNoLugar: () => cred !== null && chavesNoLugarCerto(cred.anon, cred.servico),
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
    sitePreparado() {
      const v = lerArquivo(o.pasta).sitePreparado;
      return typeof v === 'number' && Number.isInteger(v) ? v : null;
    },
    marcarSitePreparado(versao) {
      gravarArquivo(o.pasta, { ...lerArquivo(o.pasta), sitePreparado: versao });
    },
  };
}
