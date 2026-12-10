/** Comandos ESC/POS e utilidades de texto. Texto sai em ASCII puro (codepage segura em qualquer impressora). */

import { rasterGsV0, type Imagem1Bit } from './imagem';

export type Largura = 58 | 80;

const ESC = 0x1b;
const GS = 0x1d;

export const colunas = (largura: Largura): number => (largura === 58 ? 32 : 48);

export const INICIAR = [ESC, 0x40];
export const NORMAL = [ESC, 0x21, 0x00];
/** Letra dupla em largura e altura (metade das colunas). */
export const DUPLA = [ESC, 0x21, 0x30];
export const NEGRITO_LIGA = [ESC, 0x45, 0x01];
export const NEGRITO_DESLIGA = [ESC, 0x45, 0x00];
export const CENTRO = [ESC, 0x61, 0x01];
export const ESQUERDA = [ESC, 0x61, 0x00];
/** Avança o papel e corta (GS V 0). Sempre o último comando. */
export const CORTAR = [GS, 0x56, 0x00];
/** Pulso para abrir a gaveta de dinheiro ligada à impressora: ESC p 0 25 250 (pino 2, 50 ms ligado, 500 ms desligado). */
export const ABRIR_GAVETA: Readonly<Uint8Array> = Uint8Array.from([ESC, 0x70, 0x00, 0x19, 0xfa]);

/**
 * Código de barras CODE128 (conjunto B) só com dígitos ASCII: GS h (altura em pontos), GS w (largura do módulo),
 * GS H 0 (sem o texto embaixo: o papel já traz `Pedido N`) e GS k 73 n {B dados.
 */
export function codigoBarras128(dados: string, larguraModulo: 2 | 3 = 2, altura = 80): number[] {
  if (!/^[0-9]{1,30}$/.test(dados)) throw new Error('Código de barras só com dígitos');
  const bytes = [0x7b, 0x42, ...[...dados].map((c) => c.charCodeAt(0))];
  return [GS, 0x68, altura, GS, 0x77, larguraModulo, GS, 0x48, 0x00, GS, 0x6b, 0x49, bytes.length, ...bytes];
}

/** O conteúdo do código do papel da cozinha: o número do pedido com 6 dígitos (123 → "000123"). */
export const codigoDoPedido = (numero: number): string => String(numero).padStart(6, '0');

export function semAcentos(texto: string): string {
  return texto
    // as frações da combinação ("½ Batata + ½ Calabresa") não existem em ASCII
    .replace(/½/g, '1/2').replace(/⅓/g, '1/3').replace(/¼/g, '1/4')
    // o "×" do peso ("0,679 kg × R$ 59,90/kg")
    .replace(/×/g, 'x')
    // "1ª via — loja"
    .replace(/ª/g, 'a').replace(/º/g, 'o').replace(/[—–]/g, '-')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '?');
}

/** Quebra o texto em linhas de no máximo `max` colunas (por palavra; palavra maior que a linha é cortada). */
export function quebrar(texto: string, max: number, recuo = ''): string[] {
  const saida: string[] = [];
  let atual = recuo;
  const largura = max - recuo.length;
  for (let palavra of semAcentos(texto).split(/\s+/).filter(Boolean)) {
    while (palavra.length > largura) {
      if (atual.length > recuo.length) { saida.push(atual); atual = recuo; }
      saida.push(recuo + palavra.slice(0, largura));
      palavra = palavra.slice(largura);
    }
    const junta = atual.length > recuo.length ? `${atual} ${palavra}` : recuo + palavra;
    if (junta.length > max) { saida.push(atual); atual = recuo + palavra; } else atual = junta;
  }
  if (atual.length > recuo.length || saida.length === 0) saida.push(atual);
  return saida;
}

/** Texto à esquerda e valor à direita na mesma linha; o texto cede espaço ao valor. */
export function colunaDupla(esquerda: string, direita: string, max: number): string {
  const e = semAcentos(esquerda).slice(0, Math.max(0, max - direita.length - 1));
  return e + ' '.repeat(max - e.length - direita.length) + direita;
}

export class Montador {
  private partes: number[] = [...INICIAR];

  comando(c: number[]): this {
    this.partes.push(...c);
    return this;
  }

  /** Uma ou mais linhas já quebradas (cada uma termina em LF). */
  linhas(ls: string[]): this {
    for (const l of ls) this.partes.push(...Buffer.from(semAcentos(l), 'latin1'), 0x0a);
    return this;
  }

  /** Código de barras CODE128 numa linha própria (termina em LF). */
  codigoBarras(dados: string, larguraModulo: 2 | 3 = 2): this {
    this.partes.push(...codigoBarras128(dados, larguraModulo), 0x0a);
    return this;
  }

  /** Imagem em 1 bit (`GS v 0`), no alinhamento corrente. */
  imagem(img: Imagem1Bit): this {
    // um a um: `push(...dados)` com centenas de milhares de bytes estoura a pilha ("Maximum call stack size exceeded")
    for (const b of rasterGsV0(img)) this.partes.push(b);
    return this;
  }

  separador(max: number): this {
    return this.linhas(['-'.repeat(max)]);
  }

  finalizar(): Uint8Array {
    this.partes.push(0x0a, 0x0a, 0x0a, ...CORTAR);
    return Uint8Array.from(this.partes);
  }
}
