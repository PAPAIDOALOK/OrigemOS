/**
 * Lê um número digitado no padrão brasileiro. Devolve NaN quando não reconhece (inclusive texto vazio).
 * - Com vírgula: '.' é milhar e ',' é decimal ('1.234,5' -> 1234.5; '1,5' -> 1.5).
 * - Sem vírgula, '.' seguido de grupos de exatamente 3 dígitos é milhar ('1.000' -> 1000).
 * - Sem vírgula, um único '.' com outra quantidade de casas é decimal ('12.5' -> 12.5).
 */
export function parseNumeroBR(texto: string): number {
  const t = texto.trim();
  let normalizado: string;
  if (t.includes(',')) {
    if (!/^-?(\d{1,3}(\.\d{3})+|\d+),\d+$/.test(t)) return NaN;
    normalizado = t.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    normalizado = t.replace(/\./g, '');
  } else if (/^-?\d+(\.\d+)?$/.test(t)) {
    normalizado = t;
  } else {
    return NaN;
  }
  return Number(normalizado);
}

/**
 * Um peso digitado, em gramas inteiras (NaN se vazio, negativo ou inválido). Diferente de `parseNumeroBR`, sem vírgula
 * um único '.' é sempre a casa decimal: '1.500' kg é um quilo e meio, nunca 1500 kg. Com vírgula vale o padrão
 * brasileiro ('1.234,5'). Em `kg` o número vira gramas (× 1000).
 */
export function pesoDigitadoEmGramas(texto: string, unidade: 'g' | 'kg'): number {
  const t = texto.trim();
  let v: number;
  if (t.includes(',')) v = /^\d/.test(t) ? parseNumeroBR(t) : NaN;
  else v = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  if (!Number.isFinite(v)) return NaN;
  return Math.round(unidade === 'kg' ? v * 1000 : v);
}

/** Um peso digitado em kg ("0,679", "0.679", "1.500"), em gramas inteiras (NaN se inválido). */
export function kgDigitadoParaGramas(texto: string): number {
  return pesoDigitadoEmGramas(texto, 'kg');
}
