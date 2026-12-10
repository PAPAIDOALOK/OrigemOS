/** Imagem em 1 bit para o papel térmico (ESC/POS `GS v 0`). */
import type { Largura } from './escpos';

/** 1 = preto; linha a linha, `ceil(largura/8)` bytes por linha, bit mais significativo à esquerda. */
export interface Imagem1Bit { largura: number; altura: number; bits: Uint8Array }

/** Pontos imprimíveis por largura de papel. */
export const PONTOS_PAPEL: Record<Largura, number> = { 58: 384, 80: 576 };

const bytesPorLinha = (largura: number): number => Math.ceil(largura / 8);

/** Muda a largura para `larguraPontos`, mantendo a proporção (vizinho mais próximo). */
export function escalarImagem(img: Imagem1Bit, larguraPontos: number): Imagem1Bit {
  const largura = Math.max(1, Math.floor(larguraPontos));
  const altura = Math.max(1, Math.round((img.altura * largura) / img.largura));
  const origem = bytesPorLinha(img.largura);
  const bits = new Uint8Array(bytesPorLinha(largura) * altura);
  for (let y = 0; y < altura; y++) {
    const sy = Math.min(img.altura - 1, Math.floor((y * img.altura) / altura));
    for (let x = 0; x < largura; x++) {
      const sx = Math.min(img.largura - 1, Math.floor((x * img.largura) / largura));
      if ((img.bits[sy * origem + (sx >> 3)]! >> (7 - (sx & 7))) & 1) bits[y * bytesPorLinha(largura) + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  }
  return { largura, altura, bits };
}

/** `GS v 0` (m = 0, densidade normal): xL xH (bytes por linha), yL yH (linhas) e os dados. */
export function rasterGsV0(img: Imagem1Bit): number[] {
  const xb = bytesPorLinha(img.largura);
  const saida = [0x1d, 0x76, 0x30, 0x00, xb & 0xff, xb >> 8, img.altura & 0xff, img.altura >> 8];
  for (const b of img.bits) saida.push(b);
  return saida;
}

/** Largura do logo em pontos: `porcento` do papel, para baixo até múltiplo de 8, entre 8 e a largura do papel. */
export function larguraDoLogo(largura: Largura, porcento: number): number {
  const papel = PONTOS_PAPEL[largura];
  const pontos = Math.floor((papel * porcento) / 100 / 8) * 8;
  return Math.min(papel, Math.max(8, pontos));
}

/** Altura máxima do logo do cupom, em linhas de pontos (um logo mais alto que isso é reduzido para caber). */
export const ALTURA_MAX_LOGO = 1200;

/**
 * O logo do cupom pronto para o papel: `porcento` da largura e, se passar de `ALTURA_MAX_LOGO` linhas, reduzido
 * (mantendo a proporção, largura múltipla de 8, no mínimo 8) até caber.
 */
export function logoNoPapel(img: Imagem1Bit, largura: Largura, porcento: number): Imagem1Bit {
  let pontos = larguraDoLogo(largura, porcento);
  const altura = Math.round((img.altura * pontos) / img.largura);
  if (altura > ALTURA_MAX_LOGO) {
    pontos = Math.max(8, Math.floor((img.largura * ALTURA_MAX_LOGO) / img.altura / 8) * 8);
  }
  const e = escalarImagem(img, pontos);
  // largura mínima (8) com imagem finíssima e altíssima: corta o que sobra embaixo
  if (e.altura <= ALTURA_MAX_LOGO) return e;
  return { largura: e.largura, altura: ALTURA_MAX_LOGO, bits: e.bits.slice(0, bytesPorLinha(e.largura) * ALTURA_MAX_LOGO) };
}
