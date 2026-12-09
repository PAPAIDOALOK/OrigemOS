import type { PeriodoRelatorio } from '@origem/core';
import { fmtNum, reais } from '@origem/ui';
import type { RelatorioPdf, TabelaPdf } from '../../../../shared/api';
import { baixarArquivo, montarCsv, valorCsv } from '../csv';
import { dataDoDia, percentual, registros } from './dados';

/** Como a coluna mostra o valor: dinheiro em centavos, número, percentual em centésimos de ponto ou texto. */
export type TipoColuna = 'texto' | 'dinheiro' | 'numero' | 'percentual';
export interface Coluna { rotulo: string; tipo?: TipoColuna }
/** null: sem valor ("—" na tela e no PDF, vazio no CSV) */
export type Celula = string | number | null;

/** A tabela de uma aba: o que a tela mostra e o que o CSV e o PDF exportam (a tabela visível, com os filtros). */
export interface DadosTabela {
  titulo: string; subtitulo: string; colunas: readonly Coluna[]; linhas: readonly (readonly Celula[])[];
  /** linhas riscadas (estornadas): aparecem e não somam */
  riscadas?: readonly boolean[];
  /** null: a tabela não tem total em dinheiro (ex.: Prato esperando no balcão) */
  totalCentavos: number | null;
}

export interface CardRelatorio {
  rotulo: string; valor: string; nota?: string; aviso?: string;
  /** o valor em vermelho (faltou, saldo negativo) */
  negativo?: boolean;
  /** o valor em verde (Resultado positivo do DRE) */
  positivo?: boolean;
}

/** Dinheiro na tela e no PDF: negativo com o menos tipográfico ("− R$ 5,00"), como no resto do Origem. */
export const dinheiro = (centavos: number): string => (centavos < 0 ? `− ${reais(-centavos)}` : reais(centavos));

/** A célula fica em vermelho: dinheiro negativo. */
export const celulaNegativa = (c: Celula, tipo: TipoColuna = 'texto'): boolean => tipo === 'dinheiro' && typeof c === 'number' && c < 0;

/** O valor como aparece na tela e no PDF. */
export function textoCelula(c: Celula, tipo: TipoColuna = 'texto'): string {
  if (c === null) return '—';
  if (typeof c === 'string') return c;
  if (tipo === 'dinheiro') return dinheiro(c);
  if (tipo === 'percentual') return percentual(c);
  return fmtNum(c);
}

/** Texto que a planilha leria como fórmula (= + - @, tab ou CR no começo) ganha um apóstrofo na frente. */
const semFormula = (t: string): string => (/^[=+\-@\t\r]/.test(t) ? `'${t}` : t);

/**
 * O valor no CSV: dinheiro "12,50", percentual "55,56", número com vírgula decimal; sem valor, vazio. O texto vem do
 * dono e dos clientes (nomes, motivos): não pode virar fórmula na planilha.
 */
function csvCelula(c: Celula, tipo: TipoColuna = 'texto'): string {
  if (c === null) return '';
  if (typeof c === 'string') return semFormula(c);
  if (tipo === 'dinheiro') return valorCsv(c);
  if (tipo === 'percentual') return valorCsv(c);
  return String(c).replace('.', ',');
}

/** A tabela em CSV (como o de Produtos); com linhas riscadas, uma coluna "Estornado". */
export function csvDaTabela(t: DadosTabela): string {
  const riscadas = t.riscadas;
  return montarCsv([
    [...t.colunas.map((c) => c.rotulo), ...(riscadas ? ['Estornado'] : [])],
    ...t.linhas.map((l, k) => [...l.map((c, i) => csvCelula(c, t.colunas[i]?.tipo)), ...(riscadas ? [riscadas[k] ? 'sim' : ''] : [])]),
  ]);
}

const slug = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "relatorio-vendas-detalhadas-2026-12-01-a-2026-12-31.csv" */
export const nomeDoCsv = (aba: string, periodo: PeriodoRelatorio | null): string =>
  `relatorio-${slug(aba)}${periodo ? `-${periodo.diaDe}-a-${periodo.diaAte}` : ''}.csv`;

/** "Este mês · 01/12/2026 – 31/12/2026" */
export const textoDoPeriodo = (rotulo: string, periodo: PeriodoRelatorio | null): string =>
  (periodo ? `${rotulo} · ${dataDoDia(periodo.diaDe)} – ${dataDoDia(periodo.diaAte)}` : rotulo);

export function exportarCsv(aba: string, periodo: PeriodoRelatorio | null, t: DadosTabela): void {
  baixarArquivo(nomeDoCsv(aba, periodo), csvDaTabela(t));
}

const tabelaDoPdf = (t: DadosTabela): TabelaPdf => ({
  titulo: t.titulo, subtitulo: t.subtitulo, colunas: t.colunas.map((c) => c.rotulo),
  linhas: t.linhas.map((l) => l.map((c, i) => textoCelula(c, t.colunas[i]?.tipo))),
  ...(t.riscadas ? { riscadas: [...t.riscadas] } : {}),
  registros: registros(t.linhas.length), total: t.totalCentavos === null ? '' : dinheiro(t.totalCentavos),
});

/** O que o main precisa para o PDF: tudo já formatado como na tela. `outras`: seções a mais, depois da tabela. */
export function dadosDoPdf(
  aba: string, periodo: string, cards: readonly CardRelatorio[], t: DadosTabela, outras: readonly DadosTabela[] = [],
): RelatorioPdf {
  return {
    aba, periodo,
    cards: cards.map((c) => {
      const nota = [c.nota, c.aviso].filter(Boolean).join(' · ');
      return nota ? { rotulo: c.rotulo, valor: c.valor, nota } : { rotulo: c.rotulo, valor: c.valor };
    }),
    tabela: tabelaDoPdf(t),
    ...(outras.length > 0 ? { outrasTabelas: outras.map(tabelaDoPdf) } : {}),
  };
}
