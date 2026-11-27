import type { ComponenteFicha, Insumo, Movimento, Produto } from './tipos';

/** Custo médio ponderado (centavos por unidade principal) das entradas da parte principal. 0 sem entradas. */
export function custoMedio(movimentos: Movimento[], insumoId: string): number {
  let total = 0;
  let qtd = 0;
  for (const m of movimentos) {
    if (m.insumoId !== insumoId || m.tipo !== 'entrada' || m.parte !== 'principal') continue;
    if (m.custoUnitarioCentavos === null) continue;
    total += m.quantidade * m.custoUnitarioCentavos;
    qtd += m.quantidade;
  }
  return qtd > 0 ? Math.round(total / qtd) : 0;
}

/** Garrafa: custo por ml (pode ser fracionário). Simples: o próprio custo. */
export function custoPorUnidadeBase(insumo: Insumo, custoMedioCentavos: number): number {
  if (insumo.tipo !== 'garrafa') return custoMedioCentavos;
  const ml = insumo.volumeMl;
  if (ml === null || !(ml > 0)) return 0;
  return custoMedioCentavos / ml;
}

/** Custo teórico da ficha com as escolhas dadas, em centavos (arredondado só no fim). Não valida min/max. */
export function custoTeorico(
  produto: Produto,
  escolhas: Record<string, string[]>,
  insumos: Map<string, Insumo>,
  custoBase: Map<string, number>,
): number {
  const componentes: ComponenteFicha[] = [...produto.ficha.fixos];
  for (const g of produto.ficha.grupos) {
    const ids = escolhas[g.id] ?? [];
    for (const o of g.opcoes) if (ids.includes(o.id)) componentes.push(...o.componentes);
  }
  let total = 0;
  for (const c of componentes) {
    if (!insumos.has(c.insumoId)) continue;
    total += c.quantidade * (custoBase.get(c.insumoId) ?? 0);
  }
  return Math.round(total);
}
