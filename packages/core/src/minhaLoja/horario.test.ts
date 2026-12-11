import { describe, expect, it } from 'vitest';
import { aberturaDoBalcao, FUSO_DA_LOJA, horarioPadrao, type HorarioBalcao, type HorarioDoDia } from './horario';

// 2026-12-10 é quinta (dia 4); São Paulo é UTC-3
const em = (hhmm: string, dia = '10') => `2026-12-${dia}T${hhmm}:00-03:00`;
const todos = (d: HorarioDoDia): HorarioBalcao => {
  const h = horarioPadrao();
  for (const k of [0, 1, 2, 3, 4, 5, 6] as const) h[k] = { ...d };
  return h;
};
const janela = (inicio: string, fim: string): HorarioDoDia => ({ modo: 'horario', inicio, fim });
const fechado: HorarioDoDia = { modo: 'fechado', inicio: '08:00', fim: '18:00' };
const topo = (h: HorarioBalcao, agora: string) => aberturaDoBalcao(h, agora, FUSO_DA_LOJA);

describe('aberturaDoBalcao', () => {
  it('aberto: a hora em que fecha hoje', () => {
    expect(topo(todos(janela('18:00', '22:30')), em('20:00'))).toEqual({ fechaAs: '22:30', abreEm: null });
  });
  it('janela que vira a noite: fecha às 02:00, de noite e de madrugada', () => {
    const h = todos(janela('18:00', '02:00'));
    expect(topo(h, em('23:00'))).toEqual({ fechaAs: '02:00', abreEm: null });
    expect(topo(h, em('01:00'))).toEqual({ fechaAs: '02:00', abreEm: null });
  });
  it('dia todo: aberto sem hora de fechar', () => {
    expect(topo(todos({ modo: 'dia_todo', inicio: '08:00', fim: '18:00' }), em('03:00'))).toEqual({ fechaAs: null, abreEm: null });
  });
  it('fechado antes de abrir hoje: "hoje às"', () => {
    expect(topo(todos(janela('18:00', '22:00')), em('10:00'))).toEqual({ fechaAs: null, abreEm: 'hoje às 18:00' });
  });
  it('fechado depois de fechar: "amanhã às"', () => {
    expect(topo(todos(janela('18:00', '22:00')), em('23:00'))).toEqual({ fechaAs: null, abreEm: 'amanhã às 18:00' });
  });
  it('dias fechados no meio: o dia abreviado', () => {
    const h = todos(fechado);
    h[1] = janela('09:30', '17:00');
    // quinta 23:00: sex, sáb e dom fechados; abre segunda
    expect(topo(h, em('23:00'))).toEqual({ fechaAs: null, abreEm: 'seg às 09:30' });
    h[0] = { modo: 'dia_todo', inicio: '08:00', fim: '18:00' };
    expect(topo(h, em('23:00'))).toEqual({ fechaAs: null, abreEm: 'dom às 00:00' });
  });
  it('só abre no mesmo dia da semana que vem: o dia abreviado', () => {
    const h = todos(fechado);
    h[4] = janela('18:00', '22:00');
    expect(topo(h, em('23:00'))).toEqual({ fechaAs: null, abreEm: 'qui às 18:00' });
  });
  it('sem abertura na semana (ou horário inválido): null', () => {
    expect(topo(todos(fechado), em('12:00'))).toEqual({ fechaAs: null, abreEm: null });
    expect(topo(todos(janela('18:00', '18:00')), em('12:00'))).toEqual({ fechaAs: null, abreEm: null });
  });
});
