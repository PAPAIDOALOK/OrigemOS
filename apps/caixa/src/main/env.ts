import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Interpreta um .env simples (CHAVE=valor, aspas opcionais). Nada dele vai para o log. */
export function interpretarEnv(texto: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const linha of texto.split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(linha);
    if (m?.[1]) env[m[1]] = (m[2] ?? '').replace(/^(["'])(.*)\1$/, '$2');
  }
  return env;
}

/**
 * Lê o primeiro `.env` que existir, na ordem dada: no app instalado, a pasta de dados do usuário (userData);
 * em desenvolvimento, a pasta do app (apps/caixa). Sem arquivo, devolve {} (sincronização desligada).
 */
export function lerEnv(pastas: string[]): Record<string, string> {
  for (const pasta of pastas) {
    const caminho = join(pasta, '.env');
    if (existsSync(caminho)) return interpretarEnv(readFileSync(caminho, 'utf8'));
  }
  return {};
}
