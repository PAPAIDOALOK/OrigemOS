// Fotos dos produtos do cardápio: só o caixa tem os arquivos (`<pasta>/<produtoId>.jpg`), servidos em /cardapio/fotos/.
// O renderer já entrega o JPG reduzido (até 800 px); aqui só se confere o tamanho e a assinatura antes de gravar.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const LIMITE_FOTO = 5 * 1024 * 1024;
export const MSG_FOTO_INVALIDA = 'A foto precisa ser um JPG';
export const MSG_FOTO_GRANDE = 'A foto passa de 5 MB';
const ID_SEGURO = /^[A-Za-z0-9_-]{1,80}$/;

/** O id do produto serve de nome de arquivo? (sem barra, ponto nem `..`: nunca sai da pasta) */
export const idDeFotoSeguro = (id: string): boolean => typeof id === 'string' && ID_SEGURO.test(id);

const caminhoDaFoto = (pasta: string, produtoId: string): string => {
  if (!idDeFotoSeguro(produtoId)) throw new Error('Produto inválido');
  return join(pasta, `${produtoId}.jpg`);
};

export function salvarFoto(pasta: string, produtoId: string, bytes: Buffer): void {
  const arquivo = caminhoDaFoto(pasta, produtoId);
  if (bytes.length > LIMITE_FOTO) throw new Error(MSG_FOTO_GRANDE);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error(MSG_FOTO_INVALIDA);
  mkdirSync(pasta, { recursive: true });
  writeFileSync(arquivo, bytes);
}

export function removerFoto(pasta: string, produtoId: string): void {
  rmSync(caminhoDaFoto(pasta, produtoId), { force: true });
}

export function temFoto(pasta: string, produtoId: string): boolean {
  return idDeFotoSeguro(produtoId) && existsSync(join(pasta, `${produtoId}.jpg`));
}

/** O arquivo da foto, ou null (id fora do padrão ou sem foto). */
export function arquivoDaFoto(pasta: string, produtoId: string): string | null {
  return temFoto(pasta, produtoId) ? join(pasta, `${produtoId}.jpg`) : null;
}

/** A foto como `data:image/jpeg;base64,...` para o renderer (a tela não lê arquivos), ou null se não tem. */
export function fotoComoDataUrl(pasta: string, produtoId: string): string | null {
  const arquivo = arquivoDaFoto(pasta, produtoId);
  return arquivo === null ? null : `data:image/jpeg;base64,${readFileSync(arquivo).toString('base64')}`;
}
