// A central do dono do Origem (o Supabase dele): o endereço, a chave anon e a chave pública que confere as licenças.
// Os valores de fábrica ficam aqui; o `central.json` da pasta de dados do caixa troca o endereço e a anon (útil para a
// primeira instalação, antes de uma versão nova do programa trazer os valores certos). A chave pública só é trocada fora
// do programa instalado: no instalado, quem a trocasse poderia assinar a própria licença.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ConfigCentral {
  /** `https://<projeto>.supabase.co` */
  url: string;
  /** a chave anon (pública): o Supabase confere o JWT antes de chegar às Edge Functions */
  anon: string;
  /** a chave pública Ed25519 das licenças, 32 bytes em base64 (a privada só a central tem) */
  chavePublica: string;
}

export const ARQUIVO_CENTRAL = 'central.json';
/** Endereço de fábrica enquanto a central não existe: ativar recusa com `MSG_CENTRAL_NAO_CONFIGURADA`. */
export const URL_CENTRAL_PADRAO = 'https://central-nao-configurada.supabase.co';
export const ANON_CENTRAL_PADRAO = 'anon-nao-configurada';
/** Chave pública de teste, gerada com `pnpm central:chaves` (troque pela da central de verdade). */
export const CHAVE_PUBLICA_PADRAO = 'sUWTDqRUDGtaRzAOn5rYoReihu4WsdEiAeGV0zHrJNo=';
export const MSG_CENTRAL_NAO_CONFIGURADA = 'A central ainda não foi configurada';

export const CENTRAL_PADRAO: ConfigCentral = { url: URL_CENTRAL_PADRAO, anon: ANON_CENTRAL_PADRAO, chavePublica: CHAVE_PUBLICA_PADRAO };

const textoCheio = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/**
 * Os valores de fábrica com o que o `central.json` trouxer (campo ausente, vazio ou torto fica com o de fábrica). A
 * `chavePublica` do arquivo só vale com `aceitarChavePublica` (o main passa `!app.isPackaged`).
 */
export function lerConfigCentral(
  pasta: string, o: { aceitarChavePublica: boolean }, padrao: ConfigCentral = CENTRAL_PADRAO,
): ConfigCentral {
  const caminho = join(pasta, ARQUIVO_CENTRAL);
  if (!existsSync(caminho)) return { ...padrao };
  let a: unknown;
  try {
    a = JSON.parse(readFileSync(caminho, 'utf8'));
  } catch {
    return { ...padrao };
  }
  if (a === null || typeof a !== 'object' || Array.isArray(a)) return { ...padrao };
  const { url, anon, chavePublica } = a as Record<string, unknown>;
  return {
    url: textoCheio(url) && /^https:\/\/[^\s/]+$/i.test(url.trim().replace(/\/+$/, '')) ? url.trim().replace(/\/+$/, '') : padrao.url,
    anon: textoCheio(anon) ? anon.trim() : padrao.anon,
    chavePublica: o.aceitarChavePublica && textoCheio(chavePublica) ? chavePublica.trim() : padrao.chavePublica,
  };
}

/** A central tem endereço de verdade (não o de fábrica). */
export function centralConfigurada(c: Pick<ConfigCentral, 'url'>): boolean {
  return c.url !== URL_CENTRAL_PADRAO && /^https:\/\//i.test(c.url);
}
