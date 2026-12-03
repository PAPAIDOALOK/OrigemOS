import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Autor, Cliente, Contexto, NovoLancamento } from '@origem/core';
import { criarRecorrente, driverNodeSqlite, lancarFinanceiro, migrar, salvarCliente, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { pessoa, semearPessoas } from './fixtures/pessoas';

// 03/12/2026 12:00 em São Paulo
const AGORA = '2026-12-03T15:00:00.000Z';
const cliente: Cliente = {
  id: 'k1', lojaId: 'origem', nome: 'Rita', telefone: '11988881111', email: null, aniversarioDia: null, aniversarioMes: null,
  tipoDocumento: null, documento: null, razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '',
  atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: AGORA,
};
const autor: Autor = { pessoa: pessoa('ana'), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'origem', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });

const aReceberDe = (id: string, valor: number, vencimento: string, over: Partial<NovoLancamento> = {}): NovoLancamento => ({
  lancamentoId: id, natureza: 'a_receber', itens: [{ descricao: 'Encomenda', quantidade: 1, valorUnitarioCentavos: valor, categoria: 'Vendas' }],
  clienteId: 'k1', emitidoEm: '2026-12-01', parcelas: [{ numero: 1, vencimento, valorCentavos: valor }], observacao: '', ...over,
});
const aPagarDe = (id: string, valor: number, vencimento: string): NovoLancamento => ({
  lancamentoId: id, natureza: 'a_pagar', itens: [{ descricao: 'Conta de luz', quantidade: 1, valorUnitarioCentavos: valor, categoria: 'Energia' }],
  fornecedorNome: 'Enel', emitidoEm: '2026-12-01', parcelas: [{ numero: 1, vencimento, valorCentavos: valor }], observacao: '',
});

let db: SqlDriver;
let api: ApiCaixa;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(AGORA));
  n = 0;
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  salvarCliente(db, cliente);
  api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
  await api.entrarOperador('1234'); // ana, garçom
});
afterEach(() => { vi.useRealTimers(); });

describe('Financeiro pela ponte', () => {
  it('sem operador, as consultas e ações pedem o PIN', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    const chamadas: Promise<unknown>[] = [
      sem.financeiroPeriodo('ultimos_7'), sem.financeiroAReceber(), sem.financeiroAPagar(), sem.financeiroPagos('hoje'),
      sem.financeiroRecorrentes(),
      sem.quitarFinanceiro({ quitacaoId: 'q', lancamentoId: 'l', parcela: 1, valorCentavos: 1, forma: 'pix', em: '2026-12-03' }),
      sem.estornarQuitacaoFinanceiro('q', 'erro', '9999'), sem.estornarLancamentoFinanceiro('l', 'erro', '9999'),
      sem.encerrarRecorrente('r', '9999'),
    ];
    for (const c of chamadas) await expect(c).rejects.toThrow(/PIN/);
  });

  it('o período vem do relógio do main, no dia de São Paulo; cards e lista do período', async () => {
    lancarFinanceiro(db, { ...aReceberDe('r1', 5000, '2026-12-10') }, autor, ctx());
    await api.quitarFinanceiro({ quitacaoId: 'q1', lancamentoId: 'r1', parcela: 1, valorCentavos: 2000, forma: 'pix', em: '2026-12-03' });
    const p = await api.financeiroPeriodo('ultimos_7');
    expect(p.de).toBe('2026-11-27T03:00:00.000Z');
    expect(p.ate).toBe('2026-12-04T03:00:00.000Z');
    expect(p.resumo).toMatchObject({ entradasCentavos: 2000, saidasCentavos: 0, saldoCentavos: 2000 });
    expect(p.movimentos).toHaveLength(1);
    expect(p.movimentos[0]).toMatchObject({ origem: 'financeiro', valorCentavos: 2000 });
    expect((await api.financeiroPeriodo('mes_passado')).movimentos).toEqual([]);
    // 02:00Z do dia 4 ainda é dia 3 em São Paulo
    vi.setSystemTime(new Date('2026-12-04T02:00:00.000Z'));
    expect((await api.financeiroPeriodo('hoje')).de).toBe('2026-12-03T03:00:00.000Z');
  });

  it('A receber, A pagar (com recorrente), Pagos e Recorrentes; o perfil do cliente separa fiado e Financeiro', async () => {
    lancarFinanceiro(db, aReceberDe('r1', 5000, '2026-12-01'), autor, ctx());
    lancarFinanceiro(db, aPagarDe('p1', 12000, '2026-12-05'), autor, ctx());
    criarRecorrente(db, { recorrenteId: 'rec', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 300000, dia: 10, desde: '2026-12' }, autor, ctx());

    const ar = await api.financeiroAReceber();
    expect(ar.fiado).toEqual([]);
    expect(ar.financeiro).toMatchObject([{ lancamentoId: 'r1', saldoCentavos: 5000, clienteNome: 'Rita', vencida: true }]);

    const ap = await api.financeiroAPagar();
    expect(ap.map((i) => [i.origem, i.id, i.venceEmBreve])).toEqual([
      ['financeiro', 'p1', true], ['recorrente', 'recorrente:rec:2026-12', false],
    ]);

    await api.quitarFinanceiro({ quitacaoId: 'q2', lancamentoId: 'p1', parcela: 1, valorCentavos: 12000, forma: 'boleto', em: '2026-12-03' });
    const pg = await api.financeiroPagos('este_mes');
    expect(pg).toMatchObject([{ estorno: 'quitacao', id: 'q2', valorCentavos: 12000 }]);

    expect(await api.financeiroRecorrentes()).toMatchObject([{ recorrenteId: 'rec', proxima: { vencimento: '2026-12-10' } }]);

    const perfil = await api.perfilCliente('k1');
    expect(perfil.fiado.devidoCentavos).toBe(0);
    expect(perfil.aReceber).toMatchObject([{ lancamentoId: 'r1', totalCentavos: 5000 }]);
  });

  it('estornar e encerrar só com o PIN de um gerente', async () => {
    lancarFinanceiro(db, aReceberDe('r1', 5000, '2026-12-10'), autor, ctx());
    criarRecorrente(db, { recorrenteId: 'rec', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 300000, dia: 10, desde: '2026-12' }, autor, ctx());
    await api.quitarFinanceiro({ quitacaoId: 'q1', lancamentoId: 'r1', parcela: 1, valorCentavos: 1000, forma: 'pix', em: '2026-12-03' });

    await expect(api.estornarLancamentoFinanceiro('r1', 'erro', '9999')).rejects.toThrow('Estorne os recebimentos antes.');
    await expect(api.estornarQuitacaoFinanceiro('q1', 'erro', '1234')).rejects.toThrow();
    await api.estornarQuitacaoFinanceiro('q1', 'erro', '9999');
    await api.estornarLancamentoFinanceiro('r1', 'erro', '9999');
    expect((await api.financeiroAReceber()).financeiro).toEqual([]);

    await expect(api.encerrarRecorrente('rec', '1234')).rejects.toThrow();
    await api.encerrarRecorrente('rec', '9999');
    expect(await api.financeiroRecorrentes()).toEqual([]);
  });
});
