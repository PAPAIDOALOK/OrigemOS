export { fmtNum, textoSaldo, reais, msgErro, fmtDif, num } from '@origem/ui';

/** data local (AAAA-MM-DD) de `dias` atrás */
export function diaLocal(dias = 0, hoje = new Date()): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - dias);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
