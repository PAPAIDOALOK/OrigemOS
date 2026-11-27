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
