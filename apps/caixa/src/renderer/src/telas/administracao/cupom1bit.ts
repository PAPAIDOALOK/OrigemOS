import type { Imagem1Bit } from '@origem/impressao';

/** Largura da imagem do cupom guardada (a máxima da impressora de 80 mm); o tamanho final se aplica na hora de imprimir. */
export const LARGURA_CUPOM = 576;

/**
 * Leva uma imagem RGBA a 1 bit (1 = preto) com `larguraSaida` pontos de largura e altura proporcional.
 * O fundo transparente vira branco; os cinzas viram pontilhado (Floyd–Steinberg). Puro: não usa canvas.
 */
export function paraUmBit(rgba: Uint8ClampedArray, largura: number, altura: number, larguraSaida: number): Imagem1Bit {
  const alturaSaida = Math.max(1, Math.round((altura * larguraSaida) / largura));
  // cinza de cada ponto da saída: a média da área da origem que ele cobre, com o alfa sobre o branco
  const cinza = new Float32Array(larguraSaida * alturaSaida);
  for (let y = 0; y < alturaSaida; y++) {
    const y0 = Math.floor((y * altura) / alturaSaida);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * altura) / alturaSaida));
    for (let x = 0; x < larguraSaida; x++) {
      const x0 = Math.floor((x * largura) / larguraSaida);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * largura) / larguraSaida));
      let soma = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const i = (sy * largura + sx) * 4;
          const a = rgba[i + 3]! / 255;
          const lum = 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
          soma += lum * a + 255 * (1 - a);
          n++;
        }
      }
      cinza[y * larguraSaida + x] = soma / n;
    }
  }
  // Floyd–Steinberg: o erro de cada ponto vai para os vizinhos que ainda não foram vistos
  const porLinha = Math.ceil(larguraSaida / 8);
  const bits = new Uint8Array(porLinha * alturaSaida);
  for (let y = 0; y < alturaSaida; y++) {
    for (let x = 0; x < larguraSaida; x++) {
      const i = y * larguraSaida + x;
      const antigo = cinza[i]!;
      const novo = antigo < 128 ? 0 : 255;
      if (novo === 0) bits[y * porLinha + (x >> 3)]! |= 0x80 >> (x & 7);
      const erro = antigo - novo;
      if (x + 1 < larguraSaida) cinza[i + 1]! += (erro * 7) / 16;
      if (y + 1 < alturaSaida) {
        if (x > 0) cinza[i + larguraSaida - 1]! += (erro * 3) / 16;
        cinza[i + larguraSaida]! += (erro * 5) / 16;
        if (x + 1 < larguraSaida) cinza[i + larguraSaida + 1]! += erro / 16;
      }
    }
  }
  return { largura: larguraSaida, altura: alturaSaida, bits };
}

/**
 * A imagem de 1 bit como um BMP (data URL), para mostrar na prévia sem canvas: 1 = preto, 0 = branco.
 * As linhas do BMP vão de baixo para cima e cada uma é completada até múltiplo de 4 bytes.
 */
export function paraBmpUrl(img: Imagem1Bit): string {
  const porLinhaOrigem = Math.ceil(img.largura / 8);
  const porLinha = Math.ceil(porLinhaOrigem / 4) * 4;
  const deslocamento = 14 + 40 + 8;
  const tamanho = deslocamento + porLinha * img.altura;
  const bmp = new Uint8Array(tamanho);
  const v = new DataView(bmp.buffer);
  bmp[0] = 0x42; bmp[1] = 0x4d; // 'BM'
  v.setUint32(2, tamanho, true);
  v.setUint32(10, deslocamento, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, img.largura, true);
  v.setInt32(22, img.altura, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 1, true); // 1 bit por ponto
  v.setUint32(34, porLinha * img.altura, true);
  v.setUint32(46, 2, true);
  bmp.set([0xff, 0xff, 0xff, 0], 54); // índice 0: branco
  bmp.set([0, 0, 0, 0], 58); // índice 1: preto
  for (let y = 0; y < img.altura; y++) {
    bmp.set(img.bits.subarray(y * porLinhaOrigem, (y + 1) * porLinhaOrigem), deslocamento + (img.altura - 1 - y) * porLinha);
  }
  let binario = '';
  for (let i = 0; i < bmp.length; i += 0x8000) binario += String.fromCharCode(...bmp.subarray(i, i + 0x8000));
  return `data:image/bmp;base64,${btoa(binario)}`;
}

/** Os bytes como data URL (PNG), para mostrar um logo recém-enviado antes de salvar. */
export function bytesParaUrl(bytes: Uint8Array, tipo = 'image/png'): string {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${tipo};base64,${btoa(binario)}`;
}
