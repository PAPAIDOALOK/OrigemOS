import { balcaoAberto, minutosAteFechar, type HorarioBalcao } from '../minhaLoja/horario';

const MARGEM_MINUTOS = 3;

/**
 * Até quando a nuvem aceita pedido: o menor entre agora + 3 min e o fim do horário de hoje do balcão (no fuso da loja).
 * `null` com a loja online desligada, o caixa fechado ou o balcão fechado agora; `dia_todo` não tem fim.
 */
export function aceitaAte(p: { ligada: boolean; caixaAberto: boolean; horario: HorarioBalcao; agora: string; fuso: string }): string | null {
  if (!p.ligada || !p.caixaAberto) return null;
  if (!balcaoAberto(p.horario, p.agora, p.fuso).aberto) return null;
  const agora = new Date(p.agora).getTime();
  const margem = agora + MARGEM_MINUTOS * 60_000;
  const falta = minutosAteFechar(p.horario, p.agora, p.fuso);
  if (falta === null) return new Date(margem).toISOString();
  // o relógio do fuso só tem minutos: o fechamento é no minuto cheio, descartando os segundos já corridos
  const fechamento = Math.floor(agora / 60_000) * 60_000 + falta * 60_000;
  return new Date(Math.min(margem, fechamento)).toISOString();
}
