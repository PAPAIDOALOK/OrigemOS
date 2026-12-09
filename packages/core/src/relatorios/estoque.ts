import { custoPorUnidadeBase } from '../custo';
import { diaDaLoja } from '../financeiro';
import { ehVendaDeTeste } from '../teste';
import type { Insumo, Movimento, Saldo, TipoMovimento } from '../tipos';

type InsumoDoRelatorio = Pick<Insumo, 'id' | 'nome' | 'unidade' | 'tipo' | 'volumeMl'>;

/** Custo de uma unidade da parte: principal = o custo médio; aberta (garrafa, ml) = o custo médio ÷ o volume. */
const custoDaParte = (insumo: InsumoDoRelatorio | undefined, parte: Movimento['parte'], custoMedio: number): number =>
  parte === 'principal' || !insumo ? custoMedio : custoPorUnidadeBase(insumo, custoMedio);

/** Dias inteiros entre dois dias da loja (AAAA-MM-DD). */
function diasEntre(de: string, ate: string): number {
  const utc = (d: string) => { const [a, m, x] = d.split('-').map(Number) as [number, number, number]; return Date.UTC(a, m - 1, x); };
  return Math.round((utc(ate) - utc(de)) / 86_400_000);
}

/** Saída por venda: movimento `venda` que tirou do estoque (a devolução volta com sinal contrário) e não é teste. */
const ehSaidaPorVenda = (m: Pick<Movimento, 'tipo' | 'quantidade' | 'referencia'>): boolean =>
  m.tipo === 'venda' && m.quantidade < 0 && !ehVendaDeTeste(m.referencia);

export interface LinhaEstoqueParado {
  insumoId: string; nome: string; unidade: Insumo['unidade']; saldo: Saldo;
  /** saldo × custo médio (a garrafa aberta pelo ml), arredondado ao centavo */
  valorCentavos: number;
  /** a última saída por venda (antes de `agora`); null se nunca vendeu */
  ultimaVendaEm: string | null;
  /** dias da loja da última venda até hoje; null se nunca vendeu */
  diasSemVender: number | null;
}

/**
 * Estoque parado: os insumos com saldo > 0 que não tiveram saída por venda no período [de, ate), do maior valor para o
 * menor. `custoMedio`: centavos por unidade principal (sem arredondar); `vendas`: os movimentos `venda` da loja (de
 * qualquer data, para achar a última venda).
 */
export function estoqueParado(
  insumos: readonly InsumoDoRelatorio[], saldos: ReadonlyMap<string, Saldo>, custoMedio: (insumoId: string) => number,
  vendas: readonly Pick<Movimento, 'insumoId' | 'tipo' | 'quantidade' | 'referencia' | 'criadoEm'>[],
  periodo: { de: string; ate: string }, agora: string,
): { linhas: LinhaEstoqueParado[]; paradoCentavos: number } {
  const ultima = new Map<string, string>();
  const vendeuNoPeriodo = new Set<string>();
  for (const m of vendas) {
    if (!ehSaidaPorVenda(m) || m.criadoEm > agora) continue;
    if (m.criadoEm >= periodo.de && m.criadoEm < periodo.ate) vendeuNoPeriodo.add(m.insumoId);
    if (m.criadoEm > (ultima.get(m.insumoId) ?? '')) ultima.set(m.insumoId, m.criadoEm);
  }
  const hoje = diaDaLoja(agora);
  const linhas: LinhaEstoqueParado[] = [];
  for (const i of insumos) {
    const s = saldos.get(i.id);
    if (!s || !(s.principal > 0 || s.abertaMl > 0) || vendeuNoPeriodo.has(i.id)) continue;
    const cm = custoMedio(i.id);
    const valor = Math.max(0, s.principal) * custoDaParte(i, 'principal', cm) + Math.max(0, s.abertaMl) * custoDaParte(i, 'aberta', cm);
    const em = ultima.get(i.id) ?? null;
    linhas.push({
      insumoId: i.id, nome: i.nome, unidade: i.unidade, saldo: { ...s }, valorCentavos: Math.round(valor),
      ultimaVendaEm: em, diasSemVender: em === null ? null : diasEntre(diaDaLoja(em), hoje),
    });
  }
  linhas.sort((a, b) => b.valorCentavos - a.valorCentavos || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { linhas, paradoCentavos: linhas.reduce((t, l) => t + l.valorCentavos, 0) };
}

/** Os movimentos da aba Ajustes de estoque. */
export const TIPOS_AJUSTE: readonly TipoMovimento[] = ['perda', 'ajuste_contagem', 'abertura_garrafa'];
const PREFIXO_PERDA = 'perda:';

export interface LinhaAjuste {
  movimentoId: string; em: string; insumoId: string; nome: string; tipo: TipoMovimento; parte: Movimento['parte'];
  /** com sinal, na unidade da parte (garrafa aberta: ml) */
  quantidade: number;
  /** quantidade × custo médio (com sinal), arredondado ao centavo */
  valorCentavos: number;
  /** só na perda: o motivo (da referência `perda:<motivo>`) */
  motivo: string | null;
  /** o movimento não guarda a pessoa: o aparelho que fez */
  aparelho: string;
}

/**
 * Ajustes de estoque: as perdas (com o motivo), os ajustes de contagem e as aberturas de garrafa dos `movimentos`
 * (os de outros tipos ficam de fora), em ordem cronológica. Cards: Perdas R$ (positivo) e Ajustes de contagem R$ (+/−).
 */
export function ajustesDeEstoque(
  movimentos: readonly Movimento[], insumos: ReadonlyMap<string, InsumoDoRelatorio>, custoMedio: (insumoId: string) => number,
): { linhas: LinhaAjuste[]; perdasCentavos: number; ajustesContagemCentavos: number } {
  const linhas = movimentos.filter((m) => TIPOS_AJUSTE.includes(m.tipo)).map((m): LinhaAjuste => {
    const insumo = insumos.get(m.insumoId);
    return {
      movimentoId: m.id, em: m.criadoEm, insumoId: m.insumoId, nome: insumo?.nome ?? m.insumoId, tipo: m.tipo, parte: m.parte,
      quantidade: m.quantidade, valorCentavos: Math.round(m.quantidade * custoDaParte(insumo, m.parte, custoMedio(m.insumoId))) || 0,
      motivo: m.tipo === 'perda' && m.referencia?.startsWith(PREFIXO_PERDA) ? m.referencia.slice(PREFIXO_PERDA.length) : null,
      aparelho: m.aparelho,
    };
  }).sort((a, b) => (a.em < b.em ? -1 : a.em > b.em ? 1 : 0));
  const soma = (t: TipoMovimento) => linhas.reduce((s, l) => (l.tipo === t ? s + l.valorCentavos : s), 0);
  return { linhas, perdasCentavos: -soma('perda') || 0, ajustesContagemCentavos: soma('ajuste_contagem') };
}
