import { diaDaLoja, formatarReais, parseReais, situacaoDaLoja } from '@origem/core';
import type { Loja } from './central';

export const reais = (c: number): string => formatarReais(c).replace(/ /g, ' ');
/** centavos para o campo de texto: 8990 -> '89,90' */
export const emReais = (c: number): string => (c / 100).toFixed(2).replace('.', ',');
/** texto digitado para centavos; `null` quando não é valor (ou é negativo) */
export const centavos = (t: string): number | null => { const c = parseReais(t); return c === null || c < 0 ? null : c; };
/** AAAA-MM-DD para DD/MM/AAAA */
export const dia = (d: string | null): string => (d ? d.split('-').reverse().join('/') : '—');
export const hoje = (): string => diaDaLoja(new Date().toISOString());
export const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** a situação da licença (o core exporta outro `Situacao`, o da comanda) */
export type Situacao = ReturnType<typeof situacaoDaLoja>;

export const ROTULO: Record<Situacao, string> = {
  teste: 'Em teste', ativa: 'Ativa', vencida: 'Vencida', bloqueada: 'Bloqueada', vitalicia: 'Vitalícia',
};

/** A mesma regra do caixa (`situacaoDaLoja` do core). */
export const situacao = (l: Loja, hojeDia: string = hoje()): Situacao =>
  situacaoDaLoja({ situacaoManual: l.situacaoManual, testeAte: l.testeAte, pagoAte: l.pagoAte }, hojeDia);

/** 'há 2 h', 'há 5 min', 'há 3 dias' */
export function haQuanto(iso: string | null, agora: number = Date.now()): string {
  if (!iso) return 'nunca';
  const min = Math.max(0, Math.floor((agora - Date.parse(iso)) / 60_000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.floor(min / 60)} h`;
  const d = Math.floor(min / 1440);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}
