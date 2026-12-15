// As duas portas do caixa na central, como funções Request → Response (o index.ts de cada Edge Function só as liga ao
// Deno.serve). Regras: a entrada é conferida antes de tocar no banco; o código e o token nunca vão para o log; o
// banco recebe só o sha256 deles.
import { assinarLicenca, importarChavePrivada, montarLicenca, type DadosDaLicenca } from './assinar.ts';

/** Chama uma função SQL da central com a service role e devolve o JSON da resposta. */
export type Rpc = (nome: string, params: Record<string, unknown>) => Promise<unknown>;

export interface Dependencias {
  rpc: Rpc;
  /** O segredo `LICENCA_CHAVE_PRIVADA` (JWK ou base64 cru). */
  chavePrivada: string;
  agora?: () => Date;
}

const MSG_CODIGO = 'Código inválido';
const MSG_LICENCA = 'Licença não encontrada';
const MSG_ERRO = 'Erro na central';

// o caixa chama do main com fetch, mas o Supabase manda estes cabeçalhos em qualquer cliente
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
};

const TAMANHO_MAX_CORPO = 2000;
const RE_CODIGO = /^ORIG-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;
// 32 bytes em base64url sem "=" dão 43 letras
const RE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } });

/** O corpo JSON (objeto) da requisição, ou `null` se não for um objeto pequeno. */
async function lerCorpo(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const texto = await req.text();
    if (texto.length > TAMANHO_MAX_CORPO) return null;
    const v: unknown = JSON.parse(texto);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function sha256Hex(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** 32 bytes fortes em base64url (sem "="). */
function novoToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** O que fazer antes do método: CORS e só POST. `null` = segue. */
function preliminar(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { erro: 'Use POST' });
  return null;
}

/** Erros inesperados: 500 com mensagem fixa; o log leva só o tipo do erro (nunca o corpo da requisição). */
function falha(funcao: string, e: unknown): Response {
  console.error(`${funcao}: ${e instanceof Error ? e.message : 'erro'}`);
  return json(500, { erro: MSG_ERRO });
}

/** `ativar`: `{ codigo, aparelho }` → `{ token, licencaAssinada }`. */
export async function ativar(req: Request, deps: Dependencias): Promise<Response> {
  const antes = preliminar(req);
  if (antes) return antes;
  const corpo = await lerCorpo(req);
  const codigo = typeof corpo?.codigo === 'string' && corpo.codigo.length <= 40 ? corpo.codigo.trim().toUpperCase() : null;
  const aparelho = corpo?.aparelho === undefined ? '' : corpo.aparelho;
  if (codigo === null || !RE_CODIGO.test(codigo) || typeof aparelho !== 'string' || aparelho.length > 200) {
    return json(400, { erro: MSG_CODIGO });
  }
  try {
    // a chave antes de gravar: sem ela não adianta ligar o aparelho
    const chave = await importarChavePrivada(deps.chavePrivada);
    const token = novoToken();
    const tokenHash = await sha256Hex(token);
    const loja = await deps.rpc('_ativar', {
      p_codigo_hash: await sha256Hex(codigo),
      p_aparelho: aparelho.trim().slice(0, 80) || 'Caixa',
      p_token_hash: tokenHash,
    });
    if (typeof loja !== 'string') return json(401, { erro: MSG_CODIGO });
    const dados = await deps.rpc('_licenca_da_loja', { p_token_hash: tokenHash, p_versao: null });
    if (dados === null || typeof dados !== 'object') return falha('ativar', new Error('licença ausente logo após ativar'));
    const licencaAssinada = await assinarLicenca(montarLicenca(dados as DadosDaLicenca, (deps.agora ?? (() => new Date()))()), chave);
    return json(200, { token, licencaAssinada });
  } catch (e) {
    return falha('ativar', e);
  }
}

/** `conferir`: `{ token, versao }` → `{ licencaAssinada }`. */
export async function conferir(req: Request, deps: Dependencias): Promise<Response> {
  const antes = preliminar(req);
  if (antes) return antes;
  const corpo = await lerCorpo(req);
  const token = typeof corpo?.token === 'string' && RE_TOKEN.test(corpo.token) ? corpo.token : null;
  const versao = corpo?.versao === undefined || corpo.versao === null ? null : corpo.versao;
  if (token === null || (versao !== null && typeof versao !== 'string')) return json(400, { erro: MSG_LICENCA });
  try {
    const chave = await importarChavePrivada(deps.chavePrivada);
    const dados = await deps.rpc('_licenca_da_loja', { p_token_hash: await sha256Hex(token), p_versao: versao?.slice(0, 40) ?? null });
    if (dados === null || typeof dados !== 'object') return json(401, { erro: MSG_LICENCA });
    const licencaAssinada = await assinarLicenca(montarLicenca(dados as DadosDaLicenca, (deps.agora ?? (() => new Date()))()), chave);
    return json(200, { licencaAssinada });
  } catch (e) {
    return falha('conferir', e);
  }
}

/** O `Rpc` de verdade: o PostgREST da central com a service role (`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`). */
export function rpcDaCentral(url: string, chaveServico: string, buscar: typeof fetch = fetch): Rpc {
  const base = url.replace(/\/+$/, '');
  return async (nome, params) => {
    const r = await buscar(`${base}/rest/v1/rpc/${nome}`, {
      method: 'POST',
      headers: { apikey: chaveServico, authorization: `Bearer ${chaveServico}`, 'content-type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!r.ok) throw new Error(`rpc ${nome}: ${r.status}`);
    return r.json();
  };
}
