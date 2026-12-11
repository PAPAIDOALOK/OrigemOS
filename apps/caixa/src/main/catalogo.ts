// O catálogo Origem embutido no instalador: `catalogo.json` e `fotos/<código>.jpg`, lidos da pasta de recursos.
// Nada aqui lança: arquivo ausente, quebrado ou de outra versão vale "sem catálogo" (a página mostra "indisponível").
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ArquivoCatalogo, ProdutoDoCatalogo } from '@origem/core';
import { fotoComoDataUrl } from './fotos';

const VERSAO = 1;

/**
 * Onde fica a pasta do catálogo: no dev, `resources/catalogo` dentro de apps/caixa; instalado, a pasta `catalogo` dos
 * recursos do executável (o instalador, quando existir, leva `resources/catalogo` como extraResource para `catalogo`).
 */
export function pastaDoCatalogo(app: { isPackaged: boolean; appPath: string; resourcesPath: string }): string {
  return app.isPackaged ? join(app.resourcesPath, 'catalogo') : join(app.appPath, 'resources', 'catalogo');
}
/** O código serve de nome de arquivo: só dígitos (EAN-8 a 14), nunca sai da pasta. */
const CODIGO = /^\d{8,14}$/;

const texto = (x: unknown): x is string => typeof x === 'string';

/** O item tem todos os campos do tipo `ProdutoDoCatalogo`? (o arquivo é dado de fora: confere cada campo) */
function itemValido(x: unknown): x is ProdutoDoCatalogo {
  if (typeof x !== 'object' || x === null) return false;
  const i = x as Record<string, unknown>;
  if (!texto(i['codigo']) || !CODIGO.test(i['codigo'])) return false;
  if (!texto(i['nome']) || i['nome'].trim() === '') return false;
  if (!texto(i['marca']) || !texto(i['volume']) || !texto(i['setor']) || !texto(i['categoria'])) return false;
  if (i['teorAlcoolico'] !== null && typeof i['teorAlcoolico'] !== 'number') return false;
  if (typeof i['foto'] !== 'boolean') return false;
  if (i['fonte'] !== 'prints' && i['fonte'] !== 'off') return false;
  const p = i['pacote'];
  if (p === null) return true;
  if (typeof p !== 'object' || p === undefined) return false;
  const { quantidade, codigo } = p as Record<string, unknown>;
  return Number.isInteger(quantidade) && (quantidade as number) >= 2 && (codigo === null || (texto(codigo) && CODIGO.test(codigo)));
}

/** O catálogo da pasta, ou null se falta, está corrompido, tem outra `versao` ou algum item inválido. */
export function lerCatalogo(pasta: string): ArquivoCatalogo | null {
  try {
    const arquivo = join(pasta, 'catalogo.json');
    if (!existsSync(arquivo)) return null;
    const dado: unknown = JSON.parse(readFileSync(arquivo, 'utf-8'));
    if (typeof dado !== 'object' || dado === null) return null;
    const c = dado as Record<string, unknown>;
    if (c['versao'] !== VERSAO || !texto(c['geradoEm']) || !Array.isArray(c['produtos'])) return null;
    if (!c['produtos'].every(itemValido)) return null;
    return { versao: VERSAO, geradoEm: c['geradoEm'], produtos: c['produtos'] as ProdutoDoCatalogo[] };
  } catch {
    return null;
  }
}

/** A foto do catálogo como data URL, ou null (código fora do padrão, sem foto ou ilegível). */
export function fotoDoCatalogo(pasta: string, codigo: string): string | null {
  if (typeof codigo !== 'string' || !CODIGO.test(codigo)) return null;
  try {
    return fotoComoDataUrl(join(pasta, 'fotos'), codigo);
  } catch {
    return null;
  }
}

/** Os bytes da foto do catálogo (para copiar para a foto do produto), ou null. */
export function bytesDaFotoDoCatalogo(pasta: string, codigo: string): Buffer | null {
  if (typeof codigo !== 'string' || !CODIGO.test(codigo)) return null;
  try {
    const arquivo = join(pasta, 'fotos', `${codigo}.jpg`);
    return existsSync(arquivo) ? readFileSync(arquivo) : null;
  } catch {
    return null;
  }
}
