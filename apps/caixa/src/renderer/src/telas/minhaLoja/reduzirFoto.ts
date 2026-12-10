// A foto do produto antes de ir ao caixa: só JPG, PNG ou WEBP de até 5 MB; reduzida a no máximo 800 px no lado maior e
// salva em JPG (qualidade 0,85). O main confere o tamanho e a assinatura de novo ao gravar.
export const LIMITE_FOTO = 5 * 1024 * 1024;
export const LADO_MAXIMO = 800;
export const QUALIDADE_JPG = 0.85;
export const MSG_FORMATO_FOTO = 'A foto precisa ser JPG, PNG ou WEBP';
export const MSG_FOTO_GRANDE = 'A foto passa de 5 MB';
export const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** A mensagem de recusa do arquivo (formato errado ou acima de 5 MB), ou null se pode seguir. */
export function recusaDaFoto(arquivo: { type: string; size: number }): string | null {
  if (!(TIPOS_FOTO as readonly string[]).includes(arquivo.type)) return MSG_FORMATO_FOTO;
  if (arquivo.size > LIMITE_FOTO) return MSG_FOTO_GRANDE;
  return null;
}

/** O tamanho depois de reduzir: o lado maior vai a `max` (nunca aumenta), mantendo a proporção. */
export function tamanhoReduzido(largura: number, altura: number, max = LADO_MAXIMO): { largura: number; altura: number } {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { largura, altura };
  const f = max / maior;
  return { largura: Math.max(1, Math.round(largura * f)), altura: Math.max(1, Math.round(altura * f)) };
}

export interface OpcoesReducao {
  formato: 'jpeg' | 'png';
  /** o limite em pontos: do lado maior (foto) ou da largura (logo) */
  max: number;
  medida: 'maior-lado' | 'largura';
}

const OPCOES_FOTO: OpcoesReducao = { formato: 'jpeg', max: LADO_MAXIMO, medida: 'maior-lado' };

/** O tamanho depois de reduzir só pela largura (nunca aumenta), mantendo a proporção. */
export function tamanhoPorLargura(largura: number, altura: number, max: number): { largura: number; altura: number } {
  if (largura <= max) return { largura, altura };
  return { largura: max, altura: Math.max(1, Math.round((altura * max) / largura)) };
}

/**
 * Reduz a imagem num canvas e devolve os bytes. JPG fica sobre o branco (qualidade 0,85); PNG mantém a transparência.
 * Sem opções, é a foto do produto: JPG de no máximo 800 px no lado maior.
 */
export async function reduzirImagem(arquivo: File, opcoes: OpcoesReducao): Promise<Uint8Array> {
  const imagem = await createImageBitmap(arquivo);
  try {
    const { largura, altura } = opcoes.medida === 'largura'
      ? tamanhoPorLargura(imagem.width, imagem.height, opcoes.max)
      : tamanhoReduzido(imagem.width, imagem.height, opcoes.max);
    const canvas = document.createElement('canvas');
    canvas.width = largura;
    canvas.height = altura;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Não foi possível ler a foto');
    if (opcoes.formato === 'jpeg') {
      ctx.fillStyle = '#fff'; // PNG e WEBP transparentes ficam sobre o branco no JPG
      ctx.fillRect(0, 0, largura, altura);
    }
    ctx.drawImage(imagem, 0, 0, largura, altura);
    const tipo = opcoes.formato === 'jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, opcoes.formato === 'jpeg' ? QUALIDADE_JPG : undefined));
    if (!blob) throw new Error('Não foi possível ler a foto');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    imagem.close();
  }
}

/** Reduz a foto num canvas e devolve os bytes do JPG. */
export function reduzirFoto(arquivo: File): Promise<Uint8Array> {
  return reduzirImagem(arquivo, OPCOES_FOTO);
}
