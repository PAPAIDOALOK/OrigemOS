import type { ResumoSessao } from '../comanda/caixa';
import type { Evento, FormaPagamento, PercentuaisMaquininha } from '../comanda/tipos';
import { dataValida } from '../compra';
import { diaDaLoja } from '../financeiro';
import type { VendaRelatorio } from './vendas';

// ---------------------------------------------------------------- operador de caixa

export interface SessaoDoRelatorio {
  resumo: ResumoSessao;
  /** quando o caixa foi fechado; null se ainda aberto */
  fechadaEm: string | null;
  /** as vendas fechadas nesta sessão */
  vendas: readonly VendaRelatorio[];
}

export interface LinhaOperador {
  sessaoId: string; operadorId: string; abertaEm: string; fechadaEm: string | null;
  vendas: number; vendidoCentavos: number;
  porForma: Record<FormaPagamento, number>;
  sangriasCentavos: number; suprimentosCentavos: number;
  esperadoDinheiroCentavos: number; contadoDinheiroCentavos: number | null;
  /** contado − esperado (negativo: faltou); null com o caixa aberto */
  diferencaCentavos: number | null;
}

/** Uma linha por abertura de caixa (pelo `resumoSessao`), na ordem da abertura, e os cards. */
export function operadoresDeCaixa(sessoes: readonly SessaoDoRelatorio[]): {
  linhas: LinhaOperador[]; caixasAbertos: number; vendidoCentavos: number; diferencaTotalCentavos: number;
} {
  const linhas = sessoes.map(({ resumo: r, fechadaEm, vendas }): LinhaOperador => ({
    sessaoId: r.sessaoId, operadorId: r.operadorId, abertaEm: r.abertaEm, fechadaEm,
    vendas: vendas.length, vendidoCentavos: vendas.reduce((t, v) => t + v.vendidoCentavos, 0),
    porForma: { ...r.porForma }, sangriasCentavos: r.sangriasCentavos, suprimentosCentavos: r.suprimentosCentavos,
    esperadoDinheiroCentavos: r.esperadoDinheiroCentavos, contadoDinheiroCentavos: r.contadoDinheiroCentavos,
    diferencaCentavos: r.diferencaCentavos,
  })).sort((a, b) => (a.abertaEm < b.abertaEm ? -1 : a.abertaEm > b.abertaEm ? 1 : 0));
  return {
    linhas, caixasAbertos: linhas.length, vendidoCentavos: linhas.reduce((t, l) => t + l.vendidoCentavos, 0),
    diferencaTotalCentavos: linhas.reduce((t, l) => t + (l.diferencaCentavos ?? 0), 0),
  };
}

// ---------------------------------------------------------------- taxas da maquininha

export type FormaMaquininha = keyof PercentuaisMaquininha;
export const FORMAS_MAQUININHA: readonly FormaMaquininha[] = ['debito', 'credito', 'pix'];

export interface DefinicaoTaxas {
  definicaoId: string; percentuais: PercentuaisMaquininha; desde: string; criadoEm: string; pessoaId: string;
  /** o gerente que liberou */
  gerenteId: string;
}

/** Taxa de um valor: valor × percentual (centésimos de ponto percentual), arredondada ao centavo. */
export const taxaDe = (valorCentavos: number, centesimos: number): number => Math.round((valorCentavos * centesimos) / 10000);

/** As definições de taxas, em ordem de gravação. */
export function definicoesDeTaxas(eventos: readonly Evento[]): DefinicaoTaxas[] {
  return eventos.flatMap((e) => (e.tipo === 'taxas_maquininha_definidas'
    ? [{ definicaoId: e.definicaoId, percentuais: { ...e.percentuais }, desde: e.desde, criadoEm: e.criadoEm, pessoaId: e.pessoaId,
        gerenteId: e.gerenteId }]
    : []));
}

const ZERO: PercentuaisMaquininha = { debito: 0, credito: 0, pix: 0 };

/** As taxas que valem no dia (AAAA-MM-DD): a última gravada com `desde` até o dia; sem nenhuma, zero. */
export function taxasVigentes(definicoes: readonly DefinicaoTaxas[], dia: string): PercentuaisMaquininha {
  const vale = [...definicoes].reverse().find((d) => d.desde <= dia);
  return { ...(vale?.percentuais ?? ZERO) };
}

/** Percentual inteiro de 0 a 100% (0 a 10000) em cada forma e `desde` uma data válida. */
export function validarTaxas(t: { percentuais: PercentuaisMaquininha; desde: string }): void {
  for (const f of FORMAS_MAQUININHA) {
    const v = t.percentuais?.[f];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 10000) throw new Error('Taxa inválida');
  }
  if (!dataValida(t.desde)) throw new Error('Data inválida');
}

/**
 * Taxa estimada: cada pagamento não estornado em débito, crédito ou Pix × a taxa que valia no dia (da loja) dele,
 * arredondada ao centavo por pagamento.
 */
export function taxasDoPeriodo(
  pagamentos: readonly { forma: FormaPagamento; valorCentavos: number; criadoEm: string; estornado: boolean }[],
  definicoes: readonly DefinicaoTaxas[],
): { porForma: Record<FormaMaquininha, { recebidoCentavos: number; taxaCentavos: number }>; totalCentavos: number } {
  const porForma = Object.fromEntries(FORMAS_MAQUININHA.map((f) => [f, { recebidoCentavos: 0, taxaCentavos: 0 }])) as
    Record<FormaMaquininha, { recebidoCentavos: number; taxaCentavos: number }>;
  for (const p of pagamentos) {
    if (p.estornado || !(FORMAS_MAQUININHA as readonly string[]).includes(p.forma)) continue;
    const f = p.forma as FormaMaquininha;
    porForma[f].recebidoCentavos += p.valorCentavos;
    porForma[f].taxaCentavos += taxaDe(p.valorCentavos, taxasVigentes(definicoes, diaDaLoja(p.criadoEm))[f]);
  }
  return { porForma, totalCentavos: FORMAS_MAQUININHA.reduce((t, f) => t + porForma[f].taxaCentavos, 0) };
}
