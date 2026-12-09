import { diaDaLoja, resumirPeriodo, type MovimentoFinanceiro } from '../financeiro';

/** Central de custos: as compras de fornecedor pagas entram nesta categoria. */
export const CATEGORIA_COMPRAS = 'Mercadoria (compras)';
/** A categoria do Financeiro que já está no CMV (fica fora das despesas do DRE). */
export const CATEGORIA_MERCADORIA = 'Mercadoria';

/** Valor ÷ total em centésimos de ponto percentual (12,5% = 1250); null sem total. */
const centesimos = (valor: number, total: number): number | null => (total === 0 ? null : Math.round((valor * 10000) / total));

const categoriaDoCusto = (m: MovimentoFinanceiro): string => (m.origem === 'fornecedores' ? CATEGORIA_COMPRAS : m.categoria);

// ---------------------------------------------------------------- central de custos

export interface LancamentoDoCusto {
  em: string; descricao: string; origem: MovimentoFinanceiro['origem']; forma: string | null;
  /** o que saiu (positivo) */
  valorCentavos: number;
  ref: MovimentoFinanceiro['ref'];
}

export interface CategoriaDeCusto {
  categoria: string; valorCentavos: number;
  /** % das saídas do período, em centésimos (para a barra) */
  centesimos: number;
  /** os lançamentos dela, como vieram (`movimentosDoPeriodo`: do mais novo para o mais antigo) */
  lancamentos: LancamentoDoCusto[];
}

/** As saídas de `movimentos` por categoria (Fornecedores → "Mercadoria (compras)"), da maior para a menor. */
function porCategoria(movimentos: readonly MovimentoFinanceiro[]): { categoria: string; valorCentavos: number; lancamentos: LancamentoDoCusto[] }[] {
  const grupos = new Map<string, { categoria: string; valorCentavos: number; lancamentos: LancamentoDoCusto[] }>();
  for (const m of movimentos) {
    if (m.valorCentavos >= 0) continue;
    const categoria = categoriaDoCusto(m);
    const g = grupos.get(categoria) ?? { categoria, valorCentavos: 0, lancamentos: [] };
    g.valorCentavos -= m.valorCentavos;
    g.lancamentos.push({ em: m.em, descricao: m.descricao, origem: m.origem, forma: m.forma, valorCentavos: -m.valorCentavos, ref: m.ref });
    grupos.set(categoria, g);
  }
  return [...grupos.values()].sort((a, b) => b.valorCentavos - a.valorCentavos || a.categoria.localeCompare(b.categoria, 'pt-BR'));
}

/**
 * Central de custos: as saídas do período (`movimentosFinanceiros`, as mesmas regras do Financeiro) por categoria, com
 * a % de cada uma; as compras de fornecedor pagas entram como "Mercadoria (compras)".
 */
export function centralDeCustos(movimentos: readonly MovimentoFinanceiro[]): { categorias: CategoriaDeCusto[]; totalCentavos: number } {
  const grupos = porCategoria(movimentos);
  const total = grupos.reduce((t, g) => t + g.valorCentavos, 0);
  return { categorias: grupos.map((g) => ({ ...g, centesimos: centesimos(g.valorCentavos, total) ?? 0 })), totalCentavos: total };
}

// ---------------------------------------------------------------- fluxo de caixa

export interface DiaDoFluxo {
  /** AAAA-MM-DD (dia da loja) */
  dia: string;
  entradasCentavos: number; saidasCentavos: number; saldoCentavos: number;
  /** o saldo somado do primeiro dia do período até este */
  acumuladoCentavos: number;
}

/** Uma parcela em aberto (A receber ou A pagar). */
export interface ParcelaPrevista {
  /** AAAA-MM-DD */
  vencimento: string; saldoCentavos: number; descricao: string; categoria: string; origem: string;
}

export interface FluxoDeCaixa {
  /** os cards do Financeiro: Entradas · Saídas · Saldo */
  resumo: { entradasCentavos: number; saidasCentavos: number; saldoCentavos: number };
  /** só os dias com movimento, do mais antigo para o mais novo */
  dias: DiaDoFluxo[];
  /** "Previsto": o que vence no período e ainda está em aberto, por vencimento */
  previsto: {
    aReceber: ParcelaPrevista[]; aPagar: ParcelaPrevista[];
    aReceberCentavos: number; aPagarCentavos: number; saldoCentavos: number;
  };
}

/**
 * Fluxo de caixa: `movimentos` do período (`movimentosFinanceiros`) por dia da loja, com o saldo acumulado; e o
 * Previsto: as parcelas em aberto (saldo > 0) de `emAberto` que vencem de `diaDe` a `diaAte` (inclusivo).
 */
export function fluxoDeCaixa<R extends ParcelaPrevista, P extends ParcelaPrevista>(
  movimentos: readonly MovimentoFinanceiro[], emAberto: { aReceber: readonly R[]; aPagar: readonly P[] }, diaDe: string, diaAte: string,
): FluxoDeCaixa & { previsto: { aReceber: R[]; aPagar: P[] } } {
  const { entradasCentavos, saidasCentavos, saldoCentavos } = resumirPeriodo(movimentos, 0);
  const dias = new Map<string, DiaDoFluxo>();
  for (const m of movimentos) {
    const dia = diaDaLoja(m.em);
    const d = dias.get(dia) ?? { dia, entradasCentavos: 0, saidasCentavos: 0, saldoCentavos: 0, acumuladoCentavos: 0 };
    if (m.valorCentavos >= 0) d.entradasCentavos += m.valorCentavos;
    else d.saidasCentavos -= m.valorCentavos;
    d.saldoCentavos += m.valorCentavos;
    dias.set(dia, d);
  }
  let acumulado = 0;
  const lista = [...dias.values()].sort((a, b) => (a.dia < b.dia ? -1 : 1)).map((d) => ({ ...d, acumuladoCentavos: (acumulado += d.saldoCentavos) }));
  const vence = <T extends ParcelaPrevista>(ps: readonly T[]): T[] => ps.filter((p) => p.saldoCentavos > 0 && p.vencimento >= diaDe && p.vencimento <= diaAte)
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
  const aReceber = vence(emAberto.aReceber);
  const aPagar = vence(emAberto.aPagar);
  const soma = (ps: readonly ParcelaPrevista[]) => ps.reduce((t, p) => t + p.saldoCentavos, 0);
  return {
    resumo: { entradasCentavos, saidasCentavos, saldoCentavos }, dias: lista,
    previsto: { aReceber, aPagar, aReceberCentavos: soma(aReceber), aPagarCentavos: soma(aPagar), saldoCentavos: soma(aReceber) - soma(aPagar) },
  };
}

// ---------------------------------------------------------------- DRE

/**
 * As despesas do DRE: o que foi pago no período (`movimentosFinanceiros`) por categoria, sem as compras de fornecedor e
 * sem a categoria "Mercadoria" (já estão no CMV), da maior para a menor.
 */
export function despesasDoDre(movimentos: readonly MovimentoFinanceiro[]): { categoria: string; valorCentavos: number }[] {
  return porCategoria(movimentos.filter((m) => m.origem !== 'fornecedores' && m.categoria !== CATEGORIA_MERCADORIA))
    .map(({ categoria, valorCentavos }) => ({ categoria, valorCentavos }));
}

export interface EntradaDre {
  /** o vendido antes dos descontos (`vendasDoPeriodo`: `brutoCentavos`) e os descontos */
  brutoCentavos: number; descontosCentavos: number;
  /** o custo do que foi vendido no período (o custo casado das vendas, o mesmo do Por produto) */
  cmvCentavos: number;
  /** taxas da maquininha estimadas (`relatorioTaxas`) */
  taxasCentavos: number;
  despesas: readonly { categoria: string; valorCentavos: number }[];
  /** consumo interno (casa e equipe) a custo: entra no resultado, logo depois das taxas */
  consumoInternoCustoCentavos: number;
}

export interface Dre {
  receitaBrutaCentavos: number; descontosCentavos: number; receitaLiquidaCentavos: number; cmvCentavos: number;
  lucroBrutoCentavos: number;
  /** lucro bruto ÷ receita líquida, em centésimos; null sem receita */
  margemBrutaCentesimos: number | null;
  taxasCentavos: number;
  despesas: { categoria: string; valorCentavos: number }[]; despesasCentavos: number;
  resultadoCentavos: number;
  /** resultado ÷ receita líquida, em centésimos; null sem receita */
  resultadoCentesimos: number | null;
  consumoInternoCustoCentavos: number;
}

/**
 * DRE sobre o vendido: Receita bruta − Descontos = Receita líquida − CMV = Lucro bruto − Taxas − Consumo interno (a
 * custo) − Despesas = Resultado.
 */
export function dre(e: EntradaDre): Dre {
  const receitaLiquida = e.brutoCentavos - e.descontosCentavos;
  const lucroBruto = receitaLiquida - e.cmvCentavos;
  const despesas = e.despesas.reduce((t, d) => t + d.valorCentavos, 0);
  const resultado = lucroBruto - e.taxasCentavos - e.consumoInternoCustoCentavos - despesas;
  return {
    receitaBrutaCentavos: e.brutoCentavos, descontosCentavos: e.descontosCentavos, receitaLiquidaCentavos: receitaLiquida,
    cmvCentavos: e.cmvCentavos, lucroBrutoCentavos: lucroBruto, margemBrutaCentesimos: centesimos(lucroBruto, receitaLiquida),
    taxasCentavos: e.taxasCentavos, despesas: e.despesas.map((d) => ({ ...d })), despesasCentavos: despesas,
    resultadoCentavos: resultado, resultadoCentesimos: centesimos(resultado, receitaLiquida),
    consumoInternoCustoCentavos: e.consumoInternoCustoCentavos,
  };
}
