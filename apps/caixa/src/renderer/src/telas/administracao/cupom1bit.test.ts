import { describe, expect, it } from 'vitest';
import { paraBmpUrl, paraUmBit } from './cupom1bit';

/** O bit (1 = preto) do pixel (x, y) da imagem de 1 bit. */
function bit(img: { largura: number; bits: Uint8Array }, x: number, y: number): number {
  const porLinha = Math.ceil(img.largura / 8);
  return (img.bits[y * porLinha + (x >> 3)]! >> (7 - (x & 7))) & 1;
}
function pretos(img: { largura: number; altura: number; bits: Uint8Array }): number {
  let n = 0;
  for (let y = 0; y < img.altura; y++) for (let x = 0; x < img.largura; x++) n += bit(img, x, y);
  return n;
}

describe('paraUmBit', () => {
  it('um pixel preto e um branco, levados a 16 de largura, dão metade preta e metade branca', () => {
    const rgba = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]);
    const img = paraUmBit(rgba, 2, 1, 16);
    expect(img.largura).toBe(16);
    expect(img.altura).toBe(8);
    for (let y = 0; y < img.altura; y++) {
      for (let x = 0; x < 16; x++) expect(bit(img, x, y)).toBe(x < 8 ? 1 : 0);
    }
  });

  it('um pixel totalmente transparente sai branco', () => {
    const img = paraUmBit(new Uint8ClampedArray([0, 0, 0, 0]), 1, 1, 8);
    expect(pretos(img)).toBe(0);
  });

  it('um cinza 50% uniforme sai pontilhado: de 40% a 60% de bits pretos', () => {
    const rgba = new Uint8ClampedArray(32 * 32 * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([128, 128, 128, 255], i);
    const img = paraUmBit(rgba, 32, 32, 32);
    const fracao = pretos(img) / (32 * 32);
    expect(fracao).toBeGreaterThanOrEqual(0.4);
    expect(fracao).toBeLessThanOrEqual(0.6);
  });

  it('a largura de saída é a pedida (576) e a altura é proporcional', () => {
    const img = paraUmBit(new Uint8ClampedArray(100 * 50 * 4).fill(255), 100, 50, 576);
    expect(img.largura).toBe(576);
    expect(img.altura).toBe(288);
    expect(img.bits.length).toBe(72 * 288);
  });
});

describe('paraBmpUrl', () => {
  it('monta um BMP de 1 bit com as linhas de baixo para cima', () => {
    // 2 linhas de 8 pontos: a de cima toda preta, a de baixo toda branca
    const url = paraBmpUrl({ largura: 8, altura: 2, bits: new Uint8Array([0xff, 0x00]) });
    expect(url.startsWith('data:image/bmp;base64,')).toBe(true);
    const bmp = Uint8Array.from(atob(url.split(',')[1]!), (c) => c.charCodeAt(0));
    expect(String.fromCharCode(bmp[0]!, bmp[1]!)).toBe('BM');
    expect(bmp.length).toBe(62 + 4 * 2);
    expect(bmp[62]).toBe(0x00); // primeira linha do arquivo = a de baixo (branca)
    expect(bmp[66]).toBe(0xff); // a de cima (preta)
  });
});
