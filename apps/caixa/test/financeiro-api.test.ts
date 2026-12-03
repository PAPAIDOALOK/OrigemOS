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

  it('Lançar: sem operador pede o PIN', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await expect(sem.lancarFinanceiro(aPagarDe('p1', 1000, '2026-12-10'))).rejects.toThrow(/PIN/);
    await expect(sem.criarRecorrente({ recorrenteId: 'r', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 1, dia: 1, desde: '2026-12' }))
      .rejects.toThrow(/PIN/);
    await expect(sem.categoriasFinanceiro()).rejects.toThrow(/PIN/);
  });

  it('Lançar A pagar com duas categorias: um lançamento por categoria, numa chamada; repetir não lança de novo', async () => {
    const l: NovoLancamento = {
      lancamentoId: 'lote', natureza: 'a_pagar', fornecedorNome: 'Atacadão', emitidoEm: '2026-12-03', observacao: '', forma: 'boleto',
      itens: [
        { descricao: 'Detergente', quantidade: 2, valorUnitarioCentavos: 500, categoria: 'Limpeza' },
        { descricao: 'Gás', quantidade: 1, valorUnitarioCentavos: 10000, categoria: 'Gás' },
      ],
      parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 5500 }, { numero: 2, vencimento: '2027-01-09', valorCentavos: 5500 }],
    };
    const r = await api.lancarFinanceiro(l);
    expect(r.lancamentos.map((x) => [x.lancamentoId, x.categoria, x.totalCentavos])).toEqual([['lote:1', 'Limpeza', 1000], ['lote:2', 'Gás', 10000]]);
    await api.lancarFinanceiro(l);
    expect((await api.financeiroAPagar()).filter((i) => i.origem === 'financeiro')).toHaveLength(4);
    expect(await api.categoriasFinanceiro()).toContain('Limpeza');
  });

  it('Pago não pode ser depois de hoje (dia de São Paulo do main)', async () => {
    const pago = (pagoEm: string): NovoLancamento => ({
      lancamentoId: `pg-${pagoEm}`, natureza: 'pago', fornecedorNome: null, emitidoEm: '2026-12-03', observacao: '', forma: 'pix', pagoEm,
      itens: [{ descricao: 'Mercadinho', quantidade: 1, valorUnitarioCentavos: 3000, categoria: 'Mercadoria' }],
    });
    await expect(api.lancarFinanceiro(pago('2026-12-04'))).rejects.toThrow('A data do pagamento não pode ser depois de hoje.');
    await api.lancarFinanceiro(pago('2026-12-03'));
    expect(await api.financeiroPagos('hoje')).toMatchObject([{ estorno: 'lancamento', valorCentavos: 3000 }]);
  });

  it('criarRecorrente pela ponte entra em Recorrentes', async () => {
    await api.criarRecorrente({ recorrenteId: 'rec', descricao: 'Internet', categoria: 'Internet', valorCentavos: 9990, dia: 15, fornecedorNome: 'Vivo', forma: 'pix', desde: '2026-12' });
    expect(await api.financeiroRecorrentes()).toMatchObject([{ recorrenteId: 'rec', fornecedorNome: 'Vivo', proxima: { vencimento: '2026-12-15' } }]);
  });
  it('comprovante do A receber: vai para a fila do caixa com itens, parcelas, cliente e as vias', async () => {
    let avisos = 0;
    const comFila = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoImprimir: () => { avisos++; } });
    await expect(comFila.imprimirComprovanteAReceber('r1', true)).rejects.toThrow(/PIN/);
    await comFila.entrarOperador('1234');
    await comFila.lancarFinanceiro(aReceberDe('r1', 5000, '2026-12-10', {
      itens: [
        { descricao: 'Bolo', quantidade: 2, valorUnitarioCentavos: 2000, categoria: 'Vendas' },
        { descricao: 'Frete', quantidade: 1, valorUnitarioCentavos: 1000, categoria: 'Vendas' },
      ],
      parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 2500 }, { numero: 2, vencimento: '2027-01-10', valorCentavos: 2500 }],
      observacao: 'Entregar sábado',
    }));
    await comFila.imprimirComprovanteAReceber('r1', true);
    await comFila.lancarFinanceiro(aReceberDe('r2', 900, '2026-12-10', { clienteId: null }));
    await comFila.imprimirComprovanteAReceber('r2', false);
    expect(avisos).toBe(2);
    const fila = (await comFila.filaImpressao()).filter((i) => i.conteudo?.tipo === 'comprovante_a_receber');
    expect(fila.map((i) => i.papel)).toEqual(['caixa', 'caixa']);
    expect(fila.map((i) => i.conteudo)).toEqual(expect.arrayContaining([
      {
        tipo: 'comprovante_a_receber', emitidoEm: '03/12/26 12:00', cliente: 'Rita',
        itens: [{ quantidade: 2, descricao: 'Bolo', totalCentavos: 4000 }, { quantidade: 1, descricao: 'Frete', totalCentavos: 1000 }],
        totalCentavos: 5000,
        parcelas: [{ numero: 1, vencimento: '10/12/26', valorCentavos: 2500 }, { numero: 2, vencimento: '10/01/27', valorCentavos: 2500 }],
        observacao: 'Entregar sábado', duasVias: true,
      },
      {
        tipo: 'comprovante_a_receber', emitidoEm: '03/12/26 12:00', cliente: null,
        itens: [{ quantidade: 1, descricao: 'Encomenda', totalCentavos: 900 }], totalCentavos: 900,
        parcelas: [{ numero: 1, vencimento: '10/12/26', valorCentavos: 900 }], observacao: '', duasVias: false,
      },
    ]));
    await comFila.lancarFinanceiro(aPagarDe('p1', 100, '2026-12-10'));
    await expect(comFila.imprimirComprovanteAReceber('p1', false)).rejects.toThrow('Lançamento não encontrado');
    await expect(comFila.imprimirComprovanteAReceber('nada', false)).rejects.toThrow('Lançamento não encontrado');
  });
  it('receber ou pagar com data depois de hoje é recusado (F2); dinheiro do caixa no Pago só com Pago em hoje (F3)', async () => {
    lancarFinanceiro(db, aReceberDe('r1', 5000, '2026-12-10'), autor, ctx());
    await expect(api.quitarFinanceiro({ quitacaoId: 'q1', lancamentoId: 'r1', parcela: 1, valorCentavos: 1000, forma: 'pix', em: '2026-12-04' }))
      .rejects.toThrow('A data não pode ser depois de hoje.');
    await api.quitarFinanceiro({ quitacaoId: 'q1', lancamentoId: 'r1', parcela: 1, valorCentavos: 1000, forma: 'pix', em: '2026-12-03' });
    const pago: NovoLancamento = {
      lancamentoId: 'pg', natureza: 'pago', fornecedorNome: null, emitidoEm: '2026-12-02', observacao: '', forma: 'dinheiro_caixa', pagoEm: '2026-12-02',
      itens: [{ descricao: 'Gelo', quantidade: 1, valorUnitarioCentavos: 1000, categoria: 'Mercadoria' }],
    };
    await expect(api.lancarFinanceiro(pago)).rejects.toThrow('Dinheiro do caixa só para pagamento de hoje.');
  });
});
