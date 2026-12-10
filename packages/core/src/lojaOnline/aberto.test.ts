import { describe, expect, it } from 'vitest';
import { FUSO_DA_LOJA, horarioPadrao, type HorarioBalcao } from '../minhaLoja/horario';
import { aceitaAte } from './aberto';

// 2026-12-10 é quinta (dia 4); São Paulo é UTC-3
const em = (hhmm: string) => `2026-12-10T${hhmm}:00-03:00`;
const ate22: HorarioBalcao = (() => {
  const h = horarioPadrao();
  for (const d of [0, 1, 2, 3, 4, 5, 6] as const) h[d] = { modo: 'horario', inicio: '18:00', fim: '22:00' };
  return h;
})();
const base = { ligada: true, caixaAberto: true, horario: ate22, fuso: FUSO_DA_LOJA };
const iso = (s: string) => new Date(s).toISOString();

describe('aceitaAte', () => {
  it('às 20:00 com horário até 22:00 dá agora + 3 min', () => {
    expect(aceitaAte({ ...base, agora: em('20:00') })).toBe(iso(em('20:03')));
  });
  it('às 21:58 dá 22:00', () => {
    expect(aceitaAte({ ...base, agora: em('21:58') })).toBe(iso(em('22:00')));
  });
  it('o segundo corrente não adianta o fechamento', () => {
    expect(aceitaAte({ ...base, agora: '2026-12-10T21:58:30-03:00' })).toBe(iso(em('22:00')));
  });
  it('caixa fechado, loja online desligada ou fora do horário dá null', () => {
    expect(aceitaAte({ ...base, agora: em('20:00'), caixaAberto: false })).toBeNull();
    expect(aceitaAte({ ...base, agora: em('20:00'), ligada: false })).toBeNull();
    expect(aceitaAte({ ...base, agora: em('23:00') })).toBeNull();
    expect(aceitaAte({ ...base, agora: em('10:00') })).toBeNull();
  });
  it('dia_todo dá agora + 3 min', () => {
    expect(aceitaAte({ ...base, horario: horarioPadrao(), agora: em('21:58') })).toBe(iso(em('22:01')));
  });
  it('janela que vira a noite fecha na madrugada', () => {
    const h = horarioPadrao();
    for (const d of [0, 1, 2, 3, 4, 5, 6] as const) h[d] = { modo: 'horario', inicio: '22:00', fim: '02:00' };
    expect(aceitaAte({ ...base, horario: h, agora: em('23:00') })).toBe(iso(em('23:03')));
    expect(aceitaAte({ ...base, horario: h, agora: '2026-12-11T01:59:00-03:00' })).toBe(iso('2026-12-11T02:00:00-03:00'));
    expect(aceitaAte({ ...base, horario: h, agora: '2026-12-10T01:00:00-03:00' })).toBe(iso('2026-12-10T01:03:00-03:00'));
  });
});
