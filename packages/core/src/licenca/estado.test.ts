import { describe, expect, it } from 'vitest';
import { aposConferencia, estadoEfetivo, FOLGA_RELOGIO_MIN, TOLERANCIA_DIAS, type EstadoLocal } from './estado';
import type { Licenca } from './licenca';

const DIA = 86_400_000;
const em = (iso: string, dias: number, min = 0) => new Date(new Date(iso).getTime() + dias * DIA + min * 60_000).toISOString();

const AGORA = '2026-12-15T15:00:00.000Z'; // 12:00 em São Paulo
const licenca = (extra: Partial<Licenca> = {}): Licenca => ({
  lojaId: 'l1', nomeLoja: 'Bar', plano: 'giro', situacao: 'ativa', validaAte: '2027-01-31', emitidaEm: AGORA,
  planos: [{ id: 'giro', nome: 'Giro', ordem: 1, precoMensal: 0, precoSemestral: 0, precoAnual: 0, frase: '', itens: [], maisEscolhido: false }],
  whatsappVendas: '', implementacao: null, pagamentos: [], ...extra,
});
const estado = (extra: Partial<EstadoLocal> = {}): EstadoLocal => ({
  licenca: licenca(), conferidaEm: AGORA, ultimoVisto: AGORA, primeiraVez: AGORA, ...extra,
});

describe('constantes', () => {
  it('seguem a especificação', () => {
    expect([TOLERANCIA_DIAS, FOLGA_RELOGIO_MIN]).toEqual([7, 5]);
  });
});

describe('estadoEfetivo sem licença (prazo de ativação)', () => {
  it('dentro de 7 dias da primeiraVez dá prazo-ativacao com a data', () => {
    const e = estadoEfetivo(estado({ licenca: null, conferidaEm: null, primeiraVez: em(AGORA, -2), ultimoVisto: AGORA }), AGORA);
    expect(e).toEqual({ tipo: 'prazo-ativacao', ate: '2026-12-20' });
  });
  it('no primeiro dia o prazo termina 7 dias depois', () => {
    const e = estadoEfetivo(estado({ licenca: null, conferidaEm: null }), AGORA);
    expect(e).toEqual({ tipo: 'prazo-ativacao', ate: '2026-12-22' });
  });
  it('depois de 7 dias bloqueia com sem-ativacao', () => {
    const agora = em(AGORA, 8);
    const e = estadoEfetivo(estado({ licenca: null, conferidaEm: null, primeiraVez: AGORA, ultimoVisto: agora }), agora);
    expect(e).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
  });
  it('o prazo vale até o fim do dia mostrado em "ate" (São Paulo), não até a hora exata', () => {
    // primeiraVez 15/12 12:00 SP; 7×24 h depois é 22/12 12:00 SP: às 23:59 de 22/12 (SP) ainda está no prazo
    const tarde = '2026-12-23T02:59:00.000Z';
    const e = estadoEfetivo(estado({ licenca: null, conferidaEm: null, primeiraVez: AGORA, ultimoVisto: tarde }), tarde);
    expect(e).toEqual({ tipo: 'prazo-ativacao', ate: '2026-12-22' });
  });
  it('à 00:00 do dia seguinte ao "ate" (São Paulo) bloqueia', () => {
    const meiaNoite = '2026-12-23T03:00:00.000Z';
    const e = estadoEfetivo(estado({ licenca: null, conferidaEm: null, primeiraVez: AGORA, ultimoVisto: meiaNoite }), meiaNoite);
    expect(e).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
  });
  it('relógio voltado não estende o prazo de ativação', () => {
    const e = estadoEfetivo(estado({ licenca: null, conferidaEm: null, primeiraVez: AGORA, ultimoVisto: em(AGORA, 9) }), AGORA);
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-ativacao' });
  });
});

describe('estadoEfetivo com licença', () => {
  it('ativa conferida há 6 dias está liberada', () => {
    const agora = em(AGORA, 6);
    const e = estadoEfetivo(estado({ ultimoVisto: agora }), agora);
    expect(e).toMatchObject({ tipo: 'liberado', selo: 'Plano Giro', aviso: null });
  });
  it('conferida há 8 dias bloqueia como sem-conferencia (a loja continua com a licença guardada)', () => {
    const agora = em(AGORA, 8);
    const e = estadoEfetivo(estado({ ultimoVisto: agora }), agora);
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    expect((e as { licenca: Licenca | null }).licenca).toEqual(licenca());
  });
  it('a internet cair numa loja que pagou não bloqueia até 7 dias depois da última conferência boa', () => {
    const agora = em(AGORA, 7);
    expect(estadoEfetivo(estado({ ultimoVisto: agora }), agora).tipo).toBe('liberado');
    const depois = em(AGORA, 7, 1);
    expect(estadoEfetivo(estado({ ultimoVisto: depois }), depois)).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
  });
  it('licença sem conferência registrada é sem-conferencia', () => {
    expect(estadoEfetivo(estado({ conferidaEm: null }), AGORA)).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
  });
  it('relógio 10 min antes do ultimoVisto dá sem-conferencia', () => {
    const e = estadoEfetivo(estado({ ultimoVisto: em(AGORA, 0, 10) }), AGORA);
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
  });
  it('relógio 3 min antes do ultimoVisto ainda está dentro da folga', () => {
    expect(estadoEfetivo(estado({ ultimoVisto: em(AGORA, 0, 3) }), AGORA).tipo).toBe('liberado');
  });
  it('relógio voltado para esticar a tolerância não funciona', () => {
    // conferida há 10 dias de verdade, relógio voltado para 5 dias depois da conferência
    const visto = em(AGORA, 10);
    const e = estadoEfetivo(estado({ ultimoVisto: visto }), em(AGORA, 5));
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
  });
  it('relógio voltado do dia 6 para o dia 1 continua bloqueado', () => {
    const e = estadoEfetivo(estado({ ultimoVisto: em(AGORA, 6) }), em(AGORA, 1));
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
  });
  it('vencida bloqueia com motivo vencida', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ situacao: 'vencida', validaAte: '2026-12-10' }) }), AGORA);
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'vencida' });
  });
  it('bloqueada bloqueia com motivo bloqueada', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ situacao: 'bloqueada' }) }), AGORA);
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'bloqueada' });
  });
  it('ativa cuja validade passou enquanto estava sem internet vira vencida', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-16' }), ultimoVisto: em(AGORA, 2) }), em(AGORA, 2));
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'vencida' });
  });
  it('ativa que vence hoje ainda vale', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-15' }) }), AGORA);
    expect(e).toMatchObject({ tipo: 'liberado', aviso: 'Vence hoje' });
  });
  it('com validaAte em 3 dias o selo é "Plano Giro" e o aviso "Vence em 3 dias"', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-18' }) }), AGORA);
    expect(e).toMatchObject({ tipo: 'liberado', selo: 'Plano Giro', aviso: 'Vence em 3 dias' });
  });
  it('aviso no singular e só nos últimos 7 dias', () => {
    expect(estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-16' }) }), AGORA)).toMatchObject({ aviso: 'Vence em 1 dia' });
    expect(estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-22' }) }), AGORA)).toMatchObject({ aviso: 'Vence em 7 dias' });
    expect(estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-23' }) }), AGORA)).toMatchObject({ aviso: null });
  });
  it('teste mostra "Plano trial · N dias"', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ situacao: 'teste', validaAte: '2026-12-20' }) }), AGORA);
    expect(e).toMatchObject({ tipo: 'liberado', selo: 'Plano trial · 5 dias' });
  });
  it('teste no último dia e com 1 dia', () => {
    expect(estadoEfetivo(estado({ licenca: licenca({ situacao: 'teste', validaAte: '2026-12-16' }) }), AGORA)).toMatchObject({ selo: 'Plano trial · 1 dia' });
    expect(estadoEfetivo(estado({ licenca: licenca({ situacao: 'teste', validaAte: '2026-12-15' }) }), AGORA)).toMatchObject({ selo: 'Plano trial · último dia' });
  });
  it('teste vencido durante a tolerância bloqueia como vencida', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ situacao: 'teste', validaAte: '2026-12-16' }), ultimoVisto: em(AGORA, 3) }), em(AGORA, 3));
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'vencida' });
  });
  it('vitalicia mostra "Plano <nome>" sem aviso e nunca vence', () => {
    const agora = em(AGORA, 5);
    const e = estadoEfetivo(estado({ licenca: licenca({ situacao: 'vitalicia', validaAte: null }), ultimoVisto: agora }), agora);
    expect(e).toMatchObject({ tipo: 'liberado', selo: 'Plano Giro', aviso: null });
  });
  it('plano que não está na lista usa o próprio id no selo', () => {
    const e = estadoEfetivo(estado({ licenca: licenca({ plano: 'especial', planos: [] }) }), AGORA);
    expect(e).toMatchObject({ selo: 'Plano especial' });
  });
  it('usa o dia da loja (fuso de São Paulo) e não o dia UTC', () => {
    // 01:00 UTC de 16/12 ainda é 15/12 à noite em São Paulo
    const agora = '2026-12-16T01:00:00.000Z';
    const e = estadoEfetivo(estado({ licenca: licenca({ validaAte: '2026-12-15' }), conferidaEm: agora, ultimoVisto: agora }), agora);
    expect(e).toMatchObject({ tipo: 'liberado', aviso: 'Vence hoje' });
  });

  it('ativa ou teste sem validaAte conta como vencida; só a vitalícia pode ser sem data', () => {
    expect(estadoEfetivo(estado({ licenca: licenca({ validaAte: null }) }), AGORA)).toMatchObject({ motivo: 'vencida' });
    expect(estadoEfetivo(estado({ licenca: licenca({ situacao: 'teste', validaAte: null }) }), AGORA)).toMatchObject({ motivo: 'vencida' });
  });
});

describe('aposConferencia e ultimoVisto de lixo', () => {
  it('reseta conferidaEm e ultimoVisto para o emitidaEm assinado, mesmo para trás', () => {
    const lic = licenca({ emitidaEm: AGORA });
    const novo = aposConferencia(estado({ licenca: null, conferidaEm: null, ultimoVisto: '2030-01-01T00:00:00.000Z', primeiraVez: em(AGORA, -3) }), lic);
    expect(novo).toEqual({ licenca: lic, conferidaEm: AGORA, ultimoVisto: AGORA, primeiraVez: em(AGORA, -3) });
  });
  it('um ultimoVisto de 2030 trava mesmo com licença, e só uma conferência com emitidaEm novo recupera', () => {
    const preso = estado({ licenca: licenca({ validaAte: '2035-01-01' }), ultimoVisto: '2030-01-01T00:00:00.000Z' });
    expect(estadoEfetivo(preso, AGORA)).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    const depois = em(AGORA, 1);
    const novo = aposConferencia(preso, licenca({ emitidaEm: depois, validaAte: '2035-01-01' }));
    expect(estadoEfetivo(novo, depois).tipo).toBe('liberado');
  });
  it('conferidaEm no futuro não estica a tolerância', () => {
    const e = estadoEfetivo(estado({ conferidaEm: '2030-01-01T00:00:00.000Z' }), AGORA);
    expect(e).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    const depois = em(AGORA, 30);
    expect(estadoEfetivo(estado({ conferidaEm: '2030-01-01T00:00:00.000Z', ultimoVisto: depois }), depois).tipo).toBe('bloqueado');
  });
});

describe('sem licença: relógio e datas absurdas', () => {
  const semLicenca = (extra: Partial<EstadoLocal>) => estado({ licenca: null, conferidaEm: null, ...extra });
  it('primeiraVez no futuro não dá uso grátis', () => {
    expect(estadoEfetivo(semLicenca({ primeiraVez: '2030-01-01T00:00:00.000Z' }), AGORA)).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
  });
  it('relógio voltado bloqueia', () => {
    const e = estadoEfetivo(semLicenca({ primeiraVez: em(AGORA, -1), ultimoVisto: em(AGORA, 0, 10) }), AGORA);
    expect(e).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
  });
});

describe('tempo inválido nunca lança', () => {
  it('agora inválido bloqueia', () => {
    expect(estadoEfetivo(estado(), 'ontem')).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    expect(estadoEfetivo(estado({ licenca: null, conferidaEm: null }), '')).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
  });
  it('ultimoVisto, conferidaEm e primeiraVez inválidos bloqueiam', () => {
    expect(estadoEfetivo(estado({ ultimoVisto: 'x' }), AGORA)).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    expect(estadoEfetivo(estado({ conferidaEm: 'x' }), AGORA)).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    expect(estadoEfetivo(estado({ licenca: null, conferidaEm: null, primeiraVez: 'x' }), AGORA)).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-ativacao' });
  });
});
