import type { PeriodoEscolhido, PeriodoRelatorio } from '@origem/core';
import { Traco } from '../financeiro/pecas';

/** As abas dos Relatórios, na ordem do spec (pílulas com rolagem lateral). */
export const ABAS_RELATORIOS = [
  'Vendas detalhadas', 'Vendas por produto', 'Por forma de pagamento', 'Fluxo de caixa', 'Operador de caixa', 'Mesas',
  'Central de custos', 'Descontos', 'Taxas', 'Estoque parado', 'Ajustes de estoque', 'Consumo interno', 'DRE',
] as const;
export type AbaRelatorio = (typeof ABAS_RELATORIOS)[number];

/** O que toda aba recebe: o período escolhido (vale para todas), o resolvido pelo main e o texto dele para o PDF. */
export interface PropsAba {
  aba: AbaRelatorio;
  escolhido: PeriodoEscolhido;
  periodo: PeriodoRelatorio | null;
  /** "Este mês · 01/12/2026 – 31/12/2026" */
  textoPeriodo: string;
}

const ICONE_ABA: Record<AbaRelatorio, string> = {
  'Vendas detalhadas': 'M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17',
  'Vendas por produto': 'M12 3 3 7.5l9 4.5 9-4.5L12 3zM3 7.5v9L12 21l9-4.5v-9M12 12v9',
  'Por forma de pagamento': 'M3 6h18v12H3zM3 10h18M7 15h3',
  'Fluxo de caixa': 'M3 7h16v12H3zM3 7l12-4v4M15 13h2',
  'Operador de caixa': 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M22 21v-1a5 5 0 0 0-4-4.9',
  'Mesas': 'M4 18h16M6 18a6 6 0 0 1 12 0M12 9V6M10 6h4',
  'Central de custos': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 3v9l6.4 6.4',
  'Descontos': 'M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  'Taxas': 'M19 5 5 19M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  'Estoque parado': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  'Ajustes de estoque': 'M3 7h10M17 7h4M15 5v4M3 17h4M11 17h10M9 15v4',
  'Consumo interno': 'M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8',
  'DRE': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
};

/** As pílulas (a ativa na cor do Origem), com rolagem lateral. */
export function Abas({ ativa, aoMudar }: { ativa: AbaRelatorio; aoMudar: (a: AbaRelatorio) => void }) {
  return (
    <div className="rel-abas" role="tablist" aria-label="Relatórios">
      {ABAS_RELATORIOS.map((a) => (
        <button key={a} type="button" role="tab" aria-selected={a === ativa} className={`rel-aba${a === ativa ? ' ativa' : ''}`}
          onClick={() => aoMudar(a)}><Traco d={ICONE_ABA[a]} />{a}</button>
      ))}
    </div>
  );
}

/** As abas que ainda vão ser construídas. */
export function EmConstrucaoAba({ aba }: { aba: AbaRelatorio }) {
  return (
    <section className="rel-em-construcao" aria-label={aba}>
      <h3>{aba}</h3>
      <p>Esta aba está sendo construída. Em breve ela aparece aqui.</p>
    </section>
  );
}
