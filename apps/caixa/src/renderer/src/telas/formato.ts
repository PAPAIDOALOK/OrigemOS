import type { Insumo, Saldo } from '@origem/core';
import { formatarReais, parseNumeroBR } from '@origem/core';

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
export const fmtNum = (n: number): string => numero.format(n);

export function textoSaldo(i: Insumo, s: Saldo | undefined): string {
  const principal = s?.principal ?? 0;
  if (i.tipo === 'garrafa') return `${fmtNum(principal)} fechadas + ${fmtNum(s?.abertaMl ?? 0)} ml`;
  return `${fmtNum(principal)} ${i.unidade}`;
}

/** formatarReais usa espaço não separável entre "R$" e o valor */
export const reais = (centavos: number): string => formatarReais(centavos).replace(/ /g, ' ');
export const msgErro = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** Diferença com sinal: negativos usam o menos tipográfico (U+2212), ex.: "−1.400 ml" */
export const fmtDif = (n: number): string => (n < 0 ? `−${fmtNum(-n)}` : fmtNum(n));
/** número digitado em pt-BR ('1.000' -> 1000, '1,5' -> 1.5); NaN se inválido */
export const num = (t: string): number => parseNumeroBR(t);
