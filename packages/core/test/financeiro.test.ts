import { describe, expect, it } from 'vitest';
import {
  categoriasFinanceiro, diaDaLoja, dividirPorCategoria, lancamentosFinanceiros, movimentosDoPeriodo, ocorrenciasRecorrentes,
  parcelaVenceEmBreve, parcelaVencida, periodoDaLoja, proximaOcorrencia, quitacoesFinanceiras, recorrentesDe, resumirPeriodo,
  validarLancamento, vencimentoNoMes, type Evento, type ItemFinanceiro, type NovoLancamento,
} from '../src';

let seq = 0;
const ev = (e: object, criadoEm = '2026-12-02T15:00:00Z'): Evento =>
  ({ id: `e${++seq}`, lojaId: 'L1', comandaId: null, sessaoId: null, pessoaId: 'p1', aparelho: 'a1', criadoEm, ...e }) as Evento;
const item = (categoria: string, valor: number, extra: Partial<ItemFinanceiro> = {}): ItemFinanceiro =>
  ({ descricao: categoria, quantidade: 1, valorUnitarioCentavos: valor, categoria, ...extra });

describe('dividirPorCategoria (Review Focus 3)', () => {
  it('R$ 100,01 com Gás R$ 60 e Manutenção R$ 40,01 em 3 parcelas: 2 lançamentos, cada um somando exato, sobra na última', () => {
    const parcelas = [
      { numero: 1, vencimento: '2026-12-10', valorCentavos: 3334 },
      { numero: 2, vencimento: '2027-01-09', valorCentavos: 3334 },
      { numero: 3, vencimento: '2027-02-08', valorCentavos: 3333 },
    ];
    const grupos = dividirPorCategoria([item('Gás', 6000), item('Manutenção', 4001)], parcelas);
    expect(grupos.map((g) => g.categoria)).toEqual(['Gás', 'Manutenção']);
    expect(grupos[0]!.parcelas).toEqual([
      { numero: 1, vencimento: '2026-12-10', valorCentavos: 2000 }, { numero: 2, vencimento: '2027-01-09', valorCentavos: 2000 },
      { numero: 3, vencimento: '2027-02-08', valorCentavos: 2000 },
    ]);
    expect(grupos[1]!.parcelas.map((p) => p.valorCentavos)).toEqual([1333, 1333, 1335]);
    for (const g of grupos) {
      expect(() => validarLancamento({ lancamentoId: 'x', natureza: 'a_pagar', itens: g.itens, emitidoEm: '2026-12-03', parcelas: g.parcelas }))
        .not.toThrow();
    }
  });

  it('itens da mesma categoria ficam juntos; Pago (sem parcelas) só separa os itens', () => {
    const grupos = dividirPorCategoria([item('Gás', 100), item('Energia', 200), item('Gás', 300)], []);
    expect(grupos.map((g) => [g.categoria, g.itens.length, g.parcelas])).toEqual([['Gás', 2, []], ['Energia', 1, []]]);
  });
});

describe('validarLancamento', () => {
  const base = (over: Partial<NovoLancamento> = {}): NovoLancamento => ({
    lancamentoId: 'l1', natureza: 'a_pagar', itens: [item('Gás', 10000)], emitidoEm: '2026-12-03',
    parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 10000 }], ...over,
  });
  it('erros', () => {
    expect(() => validarLancamento(base({ itens: [] }))).toThrow('Adicione um item.');
    expect(() => validarLancamento(base({ parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 9000 }] })))
      .toThrow('As parcelas somam R$ 90,00; o total é R$ 100,00.');
    expect(() => validarLancamento(base({ natureza: 'pago', parcelas: [], pagoEm: '2026-12-03' }))).toThrow('Escolha a forma de pagamento');
    expect(() => validarLancamento(base({ itens: [item('Gás', 100, { produtoId: 'p1' })], parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 100 }] })))
      .toThrow('Produto só no A receber');
    expect(() => validarLancamento(base({ clienteId: 'k1' }))).toThrow('Lançamento inválido');
    expect(() => validarLancamento(base({ natureza: 'pago', parcelas: [], forma: 'pix', pagoEm: '2026-12-03' }))).not.toThrow();
  });
});

describe('recorrentes (Review Focus 4)', () => {
  const criado = ev({
    tipo: 'financeiro_recorrente_criado', recorrenteId: 'r1', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 150000,
    dia: 31, fornecedorId: null, fornecedorNome: null, forma: null, desde: '2026-11',
  }, '2026-11-01T12:00:00Z');

  it('dia 31 desde novembro: 30/11 e 31/12; pagar dezembro zera o saldo dela', () => {
    const ocs = ocorrenciasRecorrentes(recorrentesDe([criado]), [], '2026-12-03');
    expect(ocs.map((o) => [o.ocorrenciaId, o.vencimento, o.saldoCentavos])).toEqual([
      ['recorrente:r1:2026-11', '2026-11-30', 150000], ['recorrente:r1:2026-12', '2026-12-31', 150000],
    ]);
    const pago = ev({ tipo: 'financeiro_quitado', quitacaoId: 'q1', lancamentoId: 'recorrente:r1:2026-12', parcela: 1, valorCentavos: 150000, forma: 'pix', em: '2026-12-03' });
    const depois = ocorrenciasRecorrentes(recorrentesDe([criado, pago]), quitacoesFinanceiras([pago]), '2026-12-03');
    expect(depois.filter((o) => o.saldoCentavos > 0).map((o) => o.mes)).toEqual(['2026-11']);
  });

  it('encerrado para de gerar depois do mês do encerramento; fevereiro cai no dia 28', () => {
    const fim = ev({ tipo: 'financeiro_recorrente_encerrado', recorrenteId: 'r1', em: '2026-12-15' });
    const rs = recorrentesDe([criado, fim]);
    expect(rs[0]!.encerradoEm).toBe('2026-12-15');
    expect(ocorrenciasRecorrentes(rs, [], '2027-03-01').map((o) => o.mes)).toEqual(['2026-11', '2026-12']);
    expect(proximaOcorrencia(rs[0]!, [], '2027-01-01')).toBeNull();
    expect(vencimentoNoMes('2027-02', 31)).toBe('2027-02-28');
    expect(proximaOcorrencia(recorrentesDe([criado])[0]!, [], '2026-12-03')!.vencimento).toBe('2026-12-31');
  });
});

describe('dias e prazos', () => {
  it('dia da loja em São Paulo; períodos; vencida e vence em 3 dias', () => {
    expect(diaDaLoja('2026-12-03T02:59:00Z')).toBe('2026-12-02');
    expect(periodoDaLoja('ultimos_7', '2026-12-03')).toEqual({ de: '2026-11-27T03:00:00.000Z', ate: '2026-12-04T03:00:00.000Z' });
    expect(periodoDaLoja('mes_passado', '2026-01-15')).toEqual({ de: '2025-12-01T03:00:00.000Z', ate: '2026-01-01T03:00:00.000Z' });
    expect(parcelaVencida({ saldoCentavos: 1, vencimento: '2026-12-02' }, '2026-12-03')).toBe(true);
    expect(parcelaVenceEmBreve({ saldoCentavos: 1, vencimento: '2026-12-06' }, '2026-12-03')).toBe(true);
    expect(parcelaVenceEmBreve({ saldoCentavos: 1, vencimento: '2026-12-07' }, '2026-12-03')).toBe(false);
  });
});

describe('movimentosDoPeriodo e resumirPeriodo', () => {
  it('quitação parcial de A receber entra; estornada não; categoria nova aparece nas categorias', () => {
    const l = ev({
      tipo: 'financeiro_lancado', lancamentoId: 'l1', natureza: 'a_receber', itens: [item('Vendas', 3000), item('Eventos', 1000)],
      clienteId: null, fornecedorId: null, fornecedorNome: null, emitidoEm: '2026-12-02',
      parcelas: [{ numero: 1, vencimento: '2026-12-09', valorCentavos: 4000 }], forma: null, pagoEm: null, observacao: '',
      comprovante: null, totalCentavos: 4000,
    });
    const q1 = ev({ tipo: 'financeiro_quitado', quitacaoId: 'q1', lancamentoId: 'l1', parcela: 1, valorCentavos: 2000, forma: 'pix', em: '2026-12-02' });
    const q2 = ev({ tipo: 'financeiro_quitado', quitacaoId: 'q2', lancamentoId: 'l1', parcela: 1, valorCentavos: 1000, forma: 'pix', em: '2026-12-02' });
    const est = ev({ tipo: 'financeiro_quitacao_estornada', quitacaoId: 'q2', motivo: 'errado', gerenteId: 'g' });
    const eventos = [l, q1, q2, est];
    expect(lancamentosFinanceiros(eventos)[0]!.parcelas[0]).toMatchObject({ quitadoCentavos: 2000, saldoCentavos: 2000 });
    const movs = movimentosDoPeriodo(eventos, '2026-12-01T03:00:00.000Z', '2026-12-04T03:00:00.000Z');
    expect(movs).toHaveLength(1);
    expect(movs[0]).toMatchObject({ em: '2026-12-02T15:00:00Z', valorCentavos: 2000, vendaCentavos: 1500, origem: 'financeiro', descricao: 'Vendas + 1' });
    expect(resumirPeriodo(movs, 500)).toEqual({ entradasCentavos: 2000, saidasCentavos: 0, saldoCentavos: 2000, cmvCentavos: 500, lucroRecebidoCentavos: 1000 });
    expect(categoriasFinanceiro(eventos).slice(-2)).toEqual(['Outros', 'Eventos']);
  });
});
