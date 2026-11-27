const formatador = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Converte um valor digitado (ou numérico) em reais para centavos inteiros.
 * - Com vírgula: '.' é separador de milhar e ',' é decimal ('1.234,56' -> 123456).
 * - Sem vírgula, '.' seguido de exatamente 3 dígitos é milhar ('1.234' -> 123400).
 * - Sem vírgula, '.' seguido de 1 ou 2 dígitos é decimal ('12.9' -> 1290).
 * Retorna null quando o valor não é reconhecido.
 */
export function parseReais(texto: string | number): number | null {
  if (typeof texto === 'number') {
    return Number.isFinite(texto) ? Math.round(texto * 100) : null;
  }

  const limpo = texto.replace(/R\$/g, '').replace(/\s/g, '');
  if (limpo === '') return null;

  let normalizado: string;
  if (limpo.includes(',')) {
    if (!/^-?(\d{1,3}(\.\d{3})+|\d+),\d+$/.test(limpo)) return null;
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(limpo)) {
    normalizado = limpo.replace(/\./g, '');
  } else if (/^-?\d+(\.\d+)?$/.test(limpo)) {
    normalizado = limpo;
  } else {
    return null;
  }

  const valor = Number(normalizado);
  return Number.isFinite(valor) ? Math.round(valor * 100) : null;
}

/** Formata centavos como moeda brasileira, ex.: 123456 -> 'R$ 1.234,56' (com espaço não separável). */
export function formatarReais(centavos: number): string {
  return formatador.format(centavos / 100);
}
