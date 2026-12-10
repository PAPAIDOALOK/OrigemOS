// Ler um logo num canvas para o cupom: devolve os pontos RGBA (fundo transparente), até 1152 de largura (o dobro do papel).
// Só roda no navegador (canvas); a conversão para 1 bit é a `paraUmBit`, que é pura.
const LARGURA_MAXIMA = 1152;

export interface PontosRgba { rgba: Uint8ClampedArray; largura: number; altura: number }

function desenhar(largura: number, altura: number, pintar: (ctx: CanvasRenderingContext2D, l: number, a: number) => void): PontosRgba {
  const f = largura > LARGURA_MAXIMA ? LARGURA_MAXIMA / largura : 1;
  const l = Math.max(1, Math.round(largura * f));
  const a = Math.max(1, Math.round(altura * f));
  const canvas = document.createElement('canvas');
  canvas.width = l;
  canvas.height = a;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível ler o logo');
  pintar(ctx, l, a);
  return { rgba: ctx.getImageData(0, 0, l, a).data, largura: l, altura: a };
}

/** Os pontos de uma imagem (arquivo ou URL). */
export async function pontosDe(origem: Blob | string): Promise<PontosRgba> {
  if (typeof origem === 'string') {
    const img = new Image();
    img.src = origem;
    await img.decode();
    return desenhar(img.naturalWidth, img.naturalHeight, (ctx, l, a) => ctx.drawImage(img, 0, 0, l, a));
  }
  const img = await createImageBitmap(origem);
  try {
    return desenhar(img.width, img.height, (ctx, l, a) => ctx.drawImage(img, 0, 0, l, a));
  } finally {
    img.close();
  }
}

/** A marca Origem desenhada em preto, para quando a loja ainda não tem logo (o anel do meio fica branco). */
export function pontosDaOrigem(): PontosRgba {
  return desenhar(440, 128, (ctx) => {
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(64, 64, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.font = '800 68px sans-serif';
    ctx.fillText('origem', 136, 88);
  });
}
