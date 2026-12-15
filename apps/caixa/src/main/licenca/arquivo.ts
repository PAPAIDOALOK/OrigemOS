// O `licenca.json` da pasta de dados do caixa: o token do aparelho (só cifrado, pelo `safeStorage`), a última licença
// assinada e as datas do relógio. A licença fica como veio da central: quem lê confere a assinatura toda vez, então um
// campo mexido no disco faz a licença valer como inexistente.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ARQUIVO_LICENCA = 'licenca.json';

export interface ArquivoLicenca {
  /** o token do aparelho cifrado (base64); nunca em claro */
  tokenCifrado: string | null;
  /** a licença assinada como a central mandou (`{ licenca, assinatura }`), conferida a cada leitura */
  licencaAssinada: unknown;
  conferidaEm: string | null;
  ultimoVisto: string;
  /** a primeira vez que esta versão abriu: gravada uma vez, quando o arquivo nasce, e nunca mais trocada */
  primeiraVez: string;
}

const texto = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * O arquivo lido, ou `'nao-existe'` (primeira vez desta versão). Arquivo estragado ou com campo faltando: o que faltar
 * vale como vazio, o que bloqueia até ativar de novo, em vez de dar um prazo de ativação novo.
 */
export function lerArquivoLicenca(pasta: string): ArquivoLicenca | 'nao-existe' {
  const caminho = join(pasta, ARQUIVO_LICENCA);
  if (!existsSync(caminho)) return 'nao-existe';
  let a: Record<string, unknown> = {};
  try {
    const v = JSON.parse(readFileSync(caminho, 'utf8')) as unknown;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) a = v as Record<string, unknown>;
  } catch {
    a = {};
  }
  return {
    tokenCifrado: texto(a['tokenCifrado']),
    licencaAssinada: a['licencaAssinada'] ?? null,
    conferidaEm: texto(a['conferidaEm']),
    ultimoVisto: texto(a['ultimoVisto']) ?? '',
    primeiraVez: texto(a['primeiraVez']) ?? '',
  };
}

/** Grava num temporário e troca: o arquivo nunca fica pela metade. */
export function gravarArquivoLicenca(pasta: string, a: ArquivoLicenca): void {
  mkdirSync(pasta, { recursive: true });
  const caminho = join(pasta, ARQUIVO_LICENCA);
  writeFileSync(`${caminho}.tmp`, JSON.stringify(a), 'utf8');
  renameSync(`${caminho}.tmp`, caminho);
}
