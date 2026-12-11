// Um produto lido dos prints do catálogo e a conferência de cada item.
import { eanValido } from './ean';

export interface ItemDoPrint {
  codigo: string;
  nome: string;
  marca: string;
  volume: string;
  categoria: string;
  pacote: number | null;
  /** Código de barras do pacote, quando o print mostra. */
  codigoPacote?: string;
}

function texto(obj: Record<string, unknown>, campo: string, podeVazio: boolean): string {
  const valor = obj[campo];
  if (typeof valor !== 'string') throw new Error(`Campo "${campo}" ausente ou não é texto`);
  const limpo = valor.trim();
  if (!podeVazio && limpo === '') throw new Error(`Campo "${campo}" vazio`);
  return limpo;
}

// Lança se faltar campo, se o código for inválido ou se o pacote não for inteiro ≥ 2.
export function conferirItem(x: unknown): ItemDoPrint {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) {
    throw new Error('Item não é um objeto');
  }
  const obj = x as Record<string, unknown>;
  const codigo = texto(obj, 'codigo', false);
  if (!eanValido(codigo)) throw new Error(`Código inválido: ${codigo}`);
  const nome = texto(obj, 'nome', false);
  const marca = texto(obj, 'marca', true);
  const volume = texto(obj, 'volume', true);
  const categoria = texto(obj, 'categoria', false);

  if (!('pacote' in obj)) throw new Error('Campo "pacote" ausente');
  const pacote = obj.pacote;
  if (pacote !== null && !(typeof pacote === 'number' && Number.isInteger(pacote) && pacote >= 2)) {
    throw new Error(`Pacote inválido: ${String(pacote)}`);
  }

  const item: ItemDoPrint = { codigo, nome, marca, volume, categoria, pacote };
  if (obj.codigoPacote !== undefined) {
    const codigoPacote = texto(obj, 'codigoPacote', false);
    if (!eanValido(codigoPacote)) throw new Error(`Código do pacote inválido: ${codigoPacote}`);
    item.codigoPacote = codigoPacote;
  }
  return item;
}
