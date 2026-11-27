import type { Movimento, Saldo } from './tipos';

/** Soma os movimentos por insumo: parte 'principal' vai em `principal`, 'aberta' em `abertaMl`. */
export function calcularSaldos(movimentos: Movimento[]): Map<string, Saldo> {
  const saldos = new Map<string, Saldo>();
  for (const m of movimentos) {
    let s = saldos.get(m.insumoId);
    if (!s) {
      s = { insumoId: m.insumoId, principal: 0, abertaMl: 0 };
      saldos.set(m.insumoId, s);
    }
    if (m.parte === 'principal') s.principal += m.quantidade;
    else s.abertaMl += m.quantidade;
  }
  return saldos;
}
