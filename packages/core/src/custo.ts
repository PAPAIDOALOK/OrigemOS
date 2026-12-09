import { semRemovidos } from './baixa';
import type { ComponenteFicha, Insumo, Movimento, Produto } from './tipos';

/**
 * Custo médio ponderado (centavos por unidade principal, SEM arredondar) das entradas da parte principal:
 * Σ custo total / Σ quantidade. Entradas antigas sem total usam unitário × quantidade. 0 sem entradas.
 */
export function custoMedio(movimentos: Movimento[], insumoId: string): number {
  let total = 0;
  let qtd = 0;
  for (const m of movimentos) {
    if (m.insumoId !== insumoId || m.tipo !== 'entrada' || m.parte !== 'principal') continue;
    const custo = m.custoTotalCentavos ?? (m.custoUnitarioCentavos === null ? null : m.custoUnitarioCentavos * m.quantidade);
    if (custo === null) continue;
    total += custo;
    qtd += m.quantidade;
  }
  return qtd > 0 ? total / qtd : 0;
}

/** Garrafa: custo por ml. Simples: o próprio custo. Sem arredondar (arredonda só quem mostra ou soma valor). */
export function custoPorUnidadeBase(insumo: Pick<Insumo, 'tipo' | 'volumeMl'>, custoMedioCentavos: number): number {
  if (insumo.tipo !== 'garrafa') return custoMedioCentavos;
  const ml = insumo.volumeMl;
  if (ml === null || !(ml > 0)) return 0;
  return custoMedioCentavos / ml;
}

/**
 * Custo teórico da ficha com as escolhas dadas, em centavos (arredondado só no fim). Não valida min/max. Os
 * `removidos` saem como na baixa (dos fixos e do tamanho, não dos adicionais).
 */
export function custoTeorico(
  produto: Produto,
  escolhas: Record<string, string[]>,
  insumos: Map<string, Insumo>,
  custoBase: Map<string, number>,
  removidos?: string[],
): number {
  const componentes: ComponenteFicha[] = [...semRemovidos(produto.ficha.fixos, removidos, null)];
  for (const g of produto.ficha.grupos) {
    const ids = escolhas[g.id] ?? [];
    for (const o of g.opcoes) if (ids.includes(o.id)) componentes.push(...semRemovidos(o.componentes, removidos, g));
  }
  let total = 0;
  for (const c of componentes) {
    if (!insumos.has(c.insumoId)) continue;
    total += c.quantidade * (custoBase.get(c.insumoId) ?? 0);
  }
  return Math.round(total);
}
