/** Contas de cor do tema: hex, HSL e contraste WCAG. Tudo em '#rrggbb' minúsculo. */

export interface Hsl { h: number; s: number; l: number } // h em graus (0..360); s e l em porcentagem (0..100)

export const HEX = /^#[0-9a-fA-F]{6}$/;

function rgb(hex: string): [number, number, number] {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}
const doisDigitos = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

export function rgbParaHex(r: number, g: number, b: number): string {
  return `#${doisDigitos(r)}${doisDigitos(g)}${doisDigitos(b)}`;
}
export function hexParaRgb(hex: string): [number, number, number] { return rgb(hex); }

export function hexParaHsl(hex: string): Hsl {
  const [r, g, b] = rgb(hex).map((n) => n / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: s * 100, l: l * 100 };
}

export function hslParaHex(h: number, s: number, l: number): string {
  const S = Math.max(0, Math.min(100, s)) / 100, L = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  const [r1, g1, b1] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x];
  const m = L - c / 2;
  return rgbParaHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

/** Luminância relativa (WCAG 2.x). */
export function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex).map((n) => { const c = n / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG entre duas cores (1 a 21). */
export function contraste(a: string, b: string): number {
  const la = luminancia(a), lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const passa = (cor: string, fundos: readonly string[], alvo: number) => fundos.every((f) => contraste(cor, f) >= alvo);

/** Clareia `cor` (luminosidade de 2 em 2%) até contrastar `alvo` com o(s) fundo(s); no limite, branco. */
export function clarearAte(cor: string, fundo: string | readonly string[], alvo = 4.5): string {
  const fundos = typeof fundo === 'string' ? [fundo] : fundo;
  if (passa(cor, fundos, alvo)) return cor;
  const { h, s, l } = hexParaHsl(cor);
  for (let n = Math.floor(l / 2) * 2 + 2; n < 100; n += 2) {
    const c = hslParaHex(h, s, n);
    if (passa(c, fundos, alvo)) return c;
  }
  return '#ffffff';
}

/** Escurece `cor` (luminosidade de 2 em 2%) até contrastar `alvo` com o(s) fundo(s); no limite, preto. */
export function escurecerAte(cor: string, fundo: string | readonly string[], alvo = 4.5): string {
  const fundos = typeof fundo === 'string' ? [fundo] : fundo;
  if (passa(cor, fundos, alvo)) return cor;
  const { h, s, l } = hexParaHsl(cor);
  for (let n = Math.ceil(l / 2) * 2 - 2; n > 0; n -= 2) {
    const c = hslParaHex(h, s, n);
    if (passa(c, fundos, alvo)) return c;
  }
  return '#000000';
}

/** O texto que se lê sobre `cor`: `#0a0a0a` ou `#ffffff`, o que contrastar mais (preto puro se nenhum chegar a 4,5). */
export function textoSobre(cor: string): string {
  const escuro = '#0a0a0a', claro = '#ffffff';
  const melhor = contraste(escuro, cor) >= contraste(claro, cor) ? escuro : claro;
  return contraste(melhor, cor) >= 4.5 ? melhor : '#000000';
}

/** `cor` com transparência: o alfa como dois dígitos hex ('22', '33'…). */
export const comAlfa = (cor: string, alfa: string): string => `${cor}${alfa}`;

/** Diferença entre dois matizes, em graus (0 a 180). */
export function diferencaDeMatiz(a: string, b: string): number {
  const d = Math.abs(hexParaHsl(a).h - hexParaHsl(b).h) % 360;
  return d > 180 ? 360 - d : d;
}
