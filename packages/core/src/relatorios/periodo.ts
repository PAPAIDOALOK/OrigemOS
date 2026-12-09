import { dataValida } from '../compra';
import { diaDaLoja, inicioDoDiaDaLoja, periodoDaLoja, somarDias } from '../financeiro';

/** Os períodos da lista do seletor (Personalizado é um intervalo de dias). */
export const CHAVES_PERIODO = ['hoje', 'ontem', 'ultimos_7', 'ultimos_14', 'ultimos_30', 'este_mes', 'mes_passado', 'maximo'] as const;
export type ChavePeriodo = (typeof CHAVES_PERIODO)[number];

/** O que o dono escolheu: um período da lista ou Personalizado (`de` e `ate` AAAA-MM-DD, o fim inclusivo). */
export type PeriodoEscolhido = ChavePeriodo | { de: string; ate: string };

export interface PeriodoRelatorio {
  chave: ChavePeriodo | 'personalizado';
  /** [de, ate) em instantes ISO, pelos dias da loja */
  de: string; ate: string;
  /** o primeiro e o último dia (inclusivo), AAAA-MM-DD, para mostrar `dd/mm/aaaa – dd/mm/aaaa` */
  diaDe: string; diaAte: string;
}

function dias(chave: PeriodoRelatorio['chave'], diaDe: string, diaAte: string): PeriodoRelatorio {
  return { chave, de: inicioDoDiaDaLoja(diaDe), ate: inicioDoDiaDaLoja(somarDias(diaAte, 1)), diaDe, diaAte };
}

/**
 * O período do relatório pelos dias da loja (America/Sao_Paulo), como `periodoDaLoja`. `agora`: instante ISO;
 * `primeiroEvento`: o instante do primeiro evento da loja (Máximo começa no dia dele; sem evento, hoje).
 * Personalizado: o fim é inclusivo e a ordem dos dois dias não importa. Data inválida ou chave fora da lista é erro.
 */
export function periodoRelatorio(p: PeriodoEscolhido, agora: string, primeiroEvento: string | null): PeriodoRelatorio {
  const hoje = diaDaLoja(agora);
  if (typeof p === 'object') {
    if (!dataValida(p.de) || !dataValida(p.ate)) throw new Error('Data inválida');
    return p.de <= p.ate ? dias('personalizado', p.de, p.ate) : dias('personalizado', p.ate, p.de);
  }
  if (!(CHAVES_PERIODO as readonly string[]).includes(p)) throw new Error('Período inválido');
  if (p === 'ontem') return dias(p, somarDias(hoje, -1), somarDias(hoje, -1));
  if (p === 'ultimos_14') return dias(p, somarDias(hoje, -13), hoje);
  if (p === 'maximo') {
    const primeiro = primeiroEvento === null ? hoje : diaDaLoja(primeiroEvento);
    return dias(p, primeiro < hoje ? primeiro : hoje, hoje);
  }
  const { de, ate } = periodoDaLoja(p, hoje);
  // ate é o começo do dia seguinte ao último: o último dia é o anterior a ele
  return { chave: p, de, ate, diaDe: de.slice(0, 10), diaAte: somarDias(ate.slice(0, 10), -1) };
}
