import type { Insumo, Saldo } from '@origem/core';

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
export const fmtNum = (n: number): string => numero.format(n);

export function textoSaldo(i: Insumo, s: Saldo | undefined): string {
  const principal = s?.principal ?? 0;
  if (i.tipo === 'garrafa') return `${fmtNum(principal)} fechadas + ${fmtNum(s?.abertaMl ?? 0)} ml`;
  return `${fmtNum(principal)} ${i.unidade}`;
}
