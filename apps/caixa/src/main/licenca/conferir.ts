// As duas chamadas do caixa à central (`ativar` e `conferir`, Edge Functions) e a conferência da assinatura Ed25519.
// Nada daqui lança por causa da rede: cada chamada devolve o que aconteceu, e quem chama decide.
import { createPublicKey, verify, type KeyObject } from 'node:crypto';

export const MSG_CODIGO_INVALIDO = 'Código inválido';
export const MSG_SEM_INTERNET_LICENCA = 'Sem internet: confira a conexão';
export const MSG_ERRO_CENTRAL = 'Erro na central';
/** 400/401/403 sem o corpo da própria função: o Supabase recusou antes dela (em geral, a chave anon no formato errado). */
export const MSG_ERRO_CHAVE_ANON = 'Erro na central (confira a chave anon)';
export const MSG_LIMITE_ATIVAR = 'Muitas tentativas. Tente de novo em uma hora';
/** A central respondeu, mas a licença não tem assinatura válida da chave pública do programa. */
export const MSG_LICENCA_NAO_CONFERE = 'A licença recebida não confere';
/** A resposta do `conferir` quando o token foi apagado na central ("Gerar novo código" ou loja apagada). */
const MSG_LICENCA_NAO_ENCONTRADA = 'Licença não encontrada';
/** Sem resposta em 20 s conta como sem internet. */
const ESPERA_MS = 20_000;

export type Resposta =
  | { tipo: 'ok'; corpo: Record<string, unknown> }
  | { tipo: 'rede' }
  | { tipo: 'recusado'; status: number; erro: string | null };

export interface Central { buscar: typeof fetch; url: string; anon: string }

/** POST JSON numa Edge Function da central, com a anon nos dois cabeçalhos (o Supabase confere o JWT). */
async function chamar(c: Central, funcao: 'ativar' | 'conferir', corpo: unknown): Promise<Resposta> {
  let r: Response;
  try {
    r = await c.buscar(`${c.url.replace(/\/+$/, '')}/functions/v1/${funcao}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${c.anon}`, apikey: c.anon, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch {
    return { tipo: 'rede' };
  }
  let json: unknown = null;
  try { json = await r.json(); } catch { json = null; }
  const obj = json !== null && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : null;
  if (r.ok && obj) return { tipo: 'ok', corpo: obj };
  return { tipo: 'recusado', status: r.status, erro: typeof obj?.['erro'] === 'string' ? obj['erro'] : null };
}

/** A mensagem de uma recusa sem o `{ erro }` das funções da central. */
const msgSemCorpo = (status: number): string =>
  status === 400 || status === 401 || status === 403 ? MSG_ERRO_CHAVE_ANON : MSG_ERRO_CENTRAL;

export type ResultadoAtivar =
  | { tipo: 'ok'; token: string; licencaAssinada: unknown }
  | { tipo: 'erro'; mensagem: string };

/** `ativar`: `{ codigo, aparelho }` → o token e a licença assinada, ou a mensagem para a tela. */
export async function chamarAtivar(c: Central, codigo: string, aparelho: string): Promise<ResultadoAtivar> {
  const r = await chamar(c, 'ativar', { codigo, aparelho });
  if (r.tipo === 'rede') return { tipo: 'erro', mensagem: MSG_SEM_INTERNET_LICENCA };
  if (r.tipo === 'recusado') {
    // "Código inválido" só quando é a própria função que diz; o mesmo status sem esse corpo vem do Supabase
    if ((r.status === 400 || r.status === 401) && r.erro === MSG_CODIGO_INVALIDO) return { tipo: 'erro', mensagem: MSG_CODIGO_INVALIDO };
    if (r.status === 429) return { tipo: 'erro', mensagem: r.erro ?? MSG_LIMITE_ATIVAR };
    return { tipo: 'erro', mensagem: r.erro ?? msgSemCorpo(r.status) };
  }
  const token = r.corpo['token'];
  if (typeof token !== 'string' || token === '') return { tipo: 'erro', mensagem: MSG_ERRO_CENTRAL };
  return { tipo: 'ok', token, licencaAssinada: r.corpo['licencaAssinada'] };
}

export type ResultadoConferir =
  | { tipo: 'ok'; licencaAssinada: unknown }
  | { tipo: 'rede' }
  /** o token não vale mais na central (novo código gerado): o caixa precisa ser ativado de novo */
  | { tipo: 'revogado' }
  | { tipo: 'erro'; mensagem: string };

/** `conferir`: `{ token, versao }` → a licença assinada de agora. */
export async function chamarConferir(c: Central, token: string, versao: string): Promise<ResultadoConferir> {
  const r = await chamar(c, 'conferir', { token, versao });
  if (r.tipo === 'rede') return r;
  if (r.tipo === 'recusado') {
    if (r.status === 401 && r.erro === MSG_LICENCA_NAO_ENCONTRADA) return { tipo: 'revogado' };
    return { tipo: 'erro', mensagem: r.erro ?? msgSemCorpo(r.status) };
  }
  return { tipo: 'ok', licencaAssinada: r.corpo['licencaAssinada'] };
}

/**
 * O `verificarBytes` do core com a chave pública (32 bytes em base64) e o `crypto.verify` do Node. Chave pública que não
 * dá para ler confere nada: toda licença vale como inexistente.
 */
export function verificadorEd25519(chavePublica: string): (dados: Uint8Array, assinatura: Uint8Array) => boolean {
  let chave: KeyObject | null = null;
  try {
    const bruta = Buffer.from(chavePublica, 'base64');
    if (bruta.length === 32) {
      chave = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: bruta.toString('base64url') }, format: 'jwk' });
    }
  } catch {
    chave = null;
  }
  return (dados, assinatura) => {
    if (!chave) return false;
    try {
      return verify(null, dados, chave, assinatura);
    } catch {
      return false;
    }
  };
}
