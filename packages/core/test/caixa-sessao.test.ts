import { describe, expect, it } from 'vitest';
import { decidirCaixa, ErroComando, resumoSessao } from '../src';
import type { Autor, ComandoCaixa, Evento, Pessoa } from '../src';
import type { Contexto } from '../src/tipos';

const pessoa = (id: string): Pessoa =>
  ({ id, lojaId: 'L1', nome: id, gerente: false, ativo: true, atualizadoEm: '' });
const caixa: Autor = { pessoa: pessoa('u1'), gerente: null, origem: 'caixa', aparelho: 'pc' };
const celular: Autor = { ...caixa, origem: 'celular', aparelho: 'cel' };

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: '2026-01-02T00:00:00Z', novoId: () => `ev${++n}` });

const ev = (corpo: Record<string, unknown>, extra: Record<string, unknown> = {}): Evento =>
  ({ id: `e${++n}`, lojaId: 'L1', comandaId: null, sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc',
    criadoEm: '2026-01-01T10:00:00Z', ...corpo, ...extra } as Evento);
const pagamento = (pagamentoId: string, forma: string, valorCentavos: number): Evento =>
  ev({ tipo: 'pagamento', pagamentoId, forma, valorCentavos, recebidoCentavos: null, itens: [] }, { comandaId: 'C1' });

const sessao = (): Evento[] => [
  ev({ tipo: 'caixa_aberto', trocoCentavos: 10000 }),
  pagamento('p1', 'dinheiro', 4500),
  pagamento('p2', 'pix', 3000),
  ev({ tipo: 'sangria', valorCentavos: 2000, motivo: 'banco' }),
  ev({ tipo: 'suprimento', valorCentavos: 500, motivo: 'troco' }),
];

describe('resumoSessao', () => {
  it('calcula o esperado em dinheiro', () => {
    const r = resumoSessao(sessao());
    expect(r.esperadoDinheiroCentavos).toBe(13000);
    expect(r.porForma).toEqual({ dinheiro: 4500, pix: 3000, debito: 0, credito: 0, fiado: 0 });
    expect(r.sangriasCentavos).toBe(2000);
    expect(r.suprimentosCentavos).toBe(500);
    expect(r.operadorId).toBe('u1');
    expect(r.abertaEm).toBe('2026-01-01T10:00:00Z');
    expect(r.fechada).toBe(false);
    expect(r.contadoDinheiroCentavos).toBeNull();
    expect(r.diferencaCentavos).toBeNull();
  });

  it('pagamento estornado sai de porForma', () => {
    const r = resumoSessao([...sessao(), ev({ tipo: 'pagamento_estornado', pagamentoId: 'p1', motivo: 'erro' }, { comandaId: 'C1' })]);
    expect(r.porForma.dinheiro).toBe(0);
    expect(r.esperadoDinheiroCentavos).toBe(8500);
  });

  it('estorno de pagamento de outra sessão sai da forma original na sessão que estornou', () => {
    const s2 = [
      ev({ tipo: 'caixa_aberto', trocoCentavos: 10000 }, { sessaoId: 'S2' }),
      ev({ tipo: 'pagamento_estornado', pagamentoId: 'antigo', motivo: 'erro' }, { comandaId: 'C1', sessaoId: 'S2' }),
      ev({ tipo: 'pagamento_estornado', pagamentoId: 'cartao', motivo: 'erro' }, { comandaId: 'C1', sessaoId: 'S2' }),
    ];
    const deS1 = [
      { ...pagamento('antigo', 'dinheiro', 5000), sessaoId: 'S1' } as Evento,
      { ...pagamento('cartao', 'credito', 1200), sessaoId: 'S1' } as Evento,
    ];
    const r = resumoSessao(s2, deS1);
    expect(r.porForma).toEqual({ dinheiro: -5000, pix: 0, debito: 0, credito: -1200, fiado: 0 });
    expect(r.esperadoDinheiroCentavos).toBe(10000 - 5000);
    // sem o pagamento original à mão, nada muda (e mesma sessão continua igual)
    expect(resumoSessao(s2).porForma.dinheiro).toBe(0);
  });

  it('fechada com contado 12900 dá diferença -100', () => {
    const r = resumoSessao([...sessao(), ev({ tipo: 'caixa_fechado', contadoDinheiroCentavos: 12900 })]);
    expect(r.fechada).toBe(true);
    expect(r.contadoDinheiroCentavos).toBe(12900);
    expect(r.diferencaCentavos).toBe(-100);
  });
});

describe('decidirCaixa', () => {
  const aberta = () => resumoSessao(sessao());
  const erro = (fn: () => unknown): string => {
    try { fn(); } catch (e) { expect(e).toBeInstanceOf(ErroComando); return (e as Error).message; }
    return '';
  };

  it('abre o caixa com a sessão do comando', () => {
    const [e] = decidirCaixa({ tipo: 'abrir_caixa', sessaoId: 'S9', trocoCentavos: 5000 }, null, caixa, ctx());
    expect(e).toMatchObject({ tipo: 'caixa_aberto', trocoCentavos: 5000, sessaoId: 'S9', comandaId: null, pessoaId: 'u1' });
  });

  it('não abre com caixa já aberto', () => {
    expect(erro(() => decidirCaixa({ tipo: 'abrir_caixa', sessaoId: 'S2', trocoCentavos: 0 }, aberta(), caixa, ctx())))
      .toBe('Já existe um caixa aberto');
  });

  it('sangria e suprimento usam a sessão aberta', () => {
    const [s] = decidirCaixa({ tipo: 'sangria', valorCentavos: 100, motivo: 'x' }, aberta(), caixa, ctx());
    expect(s).toMatchObject({ tipo: 'sangria', sessaoId: 'S1', comandaId: null });
    const [u] = decidirCaixa({ tipo: 'suprimento', valorCentavos: 100, motivo: 'x' }, aberta(), caixa, ctx());
    expect(u).toMatchObject({ tipo: 'suprimento' });
  });

  it('sem caixa aberto', () => {
    for (const cmd of [
      { tipo: 'sangria', valorCentavos: 100, motivo: 'x' },
      { tipo: 'suprimento', valorCentavos: 100, motivo: 'x' },
      { tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 },
    ] as ComandoCaixa[]) {
      expect(erro(() => decidirCaixa(cmd, null, caixa, ctx()))).toBe('Abra o caixa antes');
    }
  });

  it('caixa já fechado conta como sem caixa aberto', () => {
    const fechada = resumoSessao([...sessao(), ev({ tipo: 'caixa_fechado', contadoDinheiroCentavos: 13000 })]);
    expect(erro(() => decidirCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 }, fechada, caixa, ctx()))).toBe('Abra o caixa antes');
  });

  it('o celular não faz nada de caixa', () => {
    for (const cmd of [
      { tipo: 'abrir_caixa', sessaoId: 'S2', trocoCentavos: 0 },
      { tipo: 'sangria', valorCentavos: 100, motivo: 'x' },
      { tipo: 'suprimento', valorCentavos: 100, motivo: 'x' },
      { tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 },
    ] as ComandoCaixa[]) {
      expect(erro(() => decidirCaixa(cmd, aberta(), celular, ctx()))).toBe('Só o caixa pode fazer isso');
    }
  });

  it('valida valores e motivo', () => {
    expect(erro(() => decidirCaixa({ tipo: 'abrir_caixa', sessaoId: 'S2', trocoCentavos: -1 }, null, caixa, ctx()))).toBe('Valor inválido');
    expect(erro(() => decidirCaixa({ tipo: 'abrir_caixa', sessaoId: 'S2', trocoCentavos: 10.5 }, null, caixa, ctx()))).toBe('Valor inválido');
    expect(decidirCaixa({ tipo: 'abrir_caixa', sessaoId: 'S2', trocoCentavos: 0 }, null, caixa, ctx())).toHaveLength(1);
    expect(erro(() => decidirCaixa({ tipo: 'sangria', valorCentavos: 0, motivo: 'x' }, aberta(), caixa, ctx()))).toBe('Valor inválido');
    expect(erro(() => decidirCaixa({ tipo: 'suprimento', valorCentavos: 1.5, motivo: 'x' }, aberta(), caixa, ctx()))).toBe('Valor inválido');
    expect(erro(() => decidirCaixa({ tipo: 'sangria', valorCentavos: 100, motivo: '  ' }, aberta(), caixa, ctx()))).toBe('Informe o motivo');
    expect(erro(() => decidirCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: -5 }, aberta(), caixa, ctx()))).toBe('Valor inválido');
  });

  it('fecha sem exigir comandas fechadas', () => {
    const [e] = decidirCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 12900 }, aberta(), caixa, ctx());
    expect(e).toMatchObject({ tipo: 'caixa_fechado', contadoDinheiroCentavos: 12900, sessaoId: 'S1', comandaId: null });
  });
});
