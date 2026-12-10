import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Contexto, Evento, Insumo, ItemLancado, Movimento, Pessoa, Produto } from '@origem/core';
import {
  criarRecorrente, definirTaxasMaquininha, driverNodeSqlite, gravarEventos, lancarCompra, lancarFinanceiro, migrar, registrarEntrada,
  registrarPerda, relatorioAjustes, relatorioCentralDeCustos, relatorioDre, relatorioEstoqueParado, relatorioFluxoDeCaixa, relatorioMesas,
  relatorioPorProduto, repo, salvarMesa, salvarPessoa, type SqlDriver,
} from '../src';

const AGORA = '2026-12-09T15:00:00.000Z';
// Este mês de 09/12/2026
const DE = '2026-12-01T03:00:00.000Z';
const ATE = '2027-01-01T03:00:00.000Z';
const T = '2026-12-05T20:00:00.000Z';

const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({ id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA, ...over });
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const comGerente: Autor = { ...caixa, gerente: pessoa({ id: 'gil', nome: 'Gil', gerente: true }) };
const produto = (id: string, nome: string, categoria: string): Produto => ({
  id, lojaId: 'L1', nome, categoria, precoCentavos: 100, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null,
  promocao: null, ativo: true, atualizadoEm: AGORA,
});
const insumo = (id: string, nome: string): Insumo => ({ id, lojaId: 'L1', nome, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
  estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA });

let db: SqlDriver;
let n = 0;
const ctx = (agora = AGORA): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const base = (comandaId: string | null, criadoEm = T, pessoaId = 'ana') =>
  ({ id: `e${++n}`, lojaId: 'L1', comandaId, sessaoId: 's1', pessoaId, aparelho: 'cx', criadoEm });
const item = (id: string, produtoId: string, quantidade: number, preco: number): ItemLancado => ({
  id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: preco, promocao: null, combo: null, acrescimoCentavos: 0 },
});
const venda = (insumoId: string, quantidade: number, referencia: string, criadoEm = T): Movimento => ({
  id: `m${++n}`, lojaId: 'L1', insumoId, parte: 'principal', quantidade, tipo: 'venda', custoUnitarioCentavos: null, custoTotalCentavos: null,
  referencia, aparelho: 'cx', criadoEm,
});

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarProduto(db, produto('picanha', 'Picanha', 'Porções'));
  repo.salvarProduto(db, produto('batata', 'Batata', 'Porções'));
  salvarPessoa(db, pessoa(), null);
  salvarPessoa(db, pessoa({ id: 'bia', nome: 'Bia' }), null);
  salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: true }), null);
  salvarMesa(db, { id: 'm1', lojaId: 'L1', numero: 7, nome: null, ativo: true, atualizadoEm: AGORA });
});

describe('relatorioMesas', () => {
  it('Review Focus 3 pelo banco: Cozinha 12, Balcão 13, prato esperando, cancelado depois de pronto; e os garçons', () => {
    gravarEventos(db, [
      { ...base('c1', '2026-12-05T22:50:00.000Z'), tipo: 'comanda_aberta', mesaId: 'm1', cartao: null } as Evento,
      { ...base('c1', '2026-12-05T23:00:00.000Z'), tipo: 'itens_lancados', loteId: 'l1', numeroCozinha: 7, itensPedido: ['i1', 'i2'],
        itens: [item('i1', 'picanha', 1, 5000), item('i2', 'batata', 1, 2000)] } as Evento,
      { ...base('c1', '2026-12-05T23:02:00.000Z'), tipo: 'pedido_status', loteId: 'l1', status: 'em_preparo' } as Evento,
      { ...base('c1', '2026-12-05T23:12:00.000Z', 'bia'), tipo: 'pedido_status', loteId: 'l1', status: 'em_entrega' } as Evento,
      { ...base('c1', '2026-12-05T23:15:00.000Z'), tipo: 'item_cancelado', itemId: 'i2', motivo: 'Caiu', gerenteId: 'gil' } as Evento,
      { ...base('c1', '2026-12-05T23:25:00.000Z', 'bia'), tipo: 'pedido_status', loteId: 'l1', status: 'finalizado' } as Evento,
      { ...base('c1', '2026-12-05T23:50:00.000Z', 'gil'), tipo: 'comanda_fechada', totalCentavos: 5000,
        linhasFinais: [{ itemId: 'i1', unidades: [{ precoCentavos: 5000, reducaoCentavos: 0, regra: 'Normal' }] }] } as Evento,
    ]);
    const r = relatorioMesas(db, 'L1', DE, ATE);
    expect(r.salao.tempos).toEqual({ cozinhaMinutos: 12, balcaoMinutos: 13, mesaMinutos: 60 });
    expect(r.salao.movimento).toEqual({ mesas: 1, clientes: 1, giro: 1, giradoCentavos: 5000 });
    expect(r.salao.pico).toBeNull();
    expect(r.salao.pratosEsperando).toEqual([expect.objectContaining({ loteId: 'l1', numeroCozinha: 7, esperaMinutos: 13 })]);
    expect(r.salao.canceladosDepoisDePronto).toEqual([expect.objectContaining({ itemId: 'i2', motivo: 'Caiu', gerenteId: 'gil', valorCentavos: 2000 })]);
    expect(r.garcons).toEqual([
      { pessoaId: 'ana', itensUnidades: 1, itensCentavos: 5000, pedidosLevados: 0, comandasFechadas: 0, fechadoCentavos: 0 },
      { pessoaId: 'gil', itensUnidades: 0, itensCentavos: 0, pedidosLevados: 0, comandasFechadas: 1, fechadoCentavos: 5000 },
      { pessoaId: 'bia', itensUnidades: 0, itensCentavos: 0, pedidosLevados: 1, comandasFechadas: 0, fechadoCentavos: 0 },
    ]);
    expect(r.nomes.pessoas).toMatchObject({ ana: 'Ana', bia: 'Bia' });
    // fora do período: nada
    expect(relatorioMesas(db, 'L1', '2026-11-01T03:00:00.000Z', DE).salao.movimento.clientes).toBe(0);
  });
});

/**
 * O cenário do Review Focus 5: vendido bruto R$ 100 com desconto de R$ 10 (R$ 50 no débito a 4% = R$ 2 de taxa e R$ 40
 * em dinheiro), CMV R$ 30, Pago Energia R$ 20 e compra de mercadoria R$ 50 paga à vista.
 */
function gravarFoco5(): void {
  definirTaxasMaquininha(db, { definicaoId: 't1', percentuais: { debito: 400, credito: 0, pix: 0 }, desde: '2026-12-01' }, comGerente, ctx());
  repo.salvarInsumo(db, insumo('carne', 'Carne'));
  registrarEntrada(db, { insumoId: 'carne', embalagem: null, quantidade: 10, custoTotalCentavos: 30000 }, ctx('2026-11-20T15:00:00.000Z'));
  repo.inserirMovimentos(db, [venda('carne', -1, 'i1')]);
  gravarEventos(db, [
    { ...base('c1'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
    { ...base('c1'), tipo: 'itens_lancados', loteId: 'l1', itens: [item('i1', 'picanha', 1, 10000)] } as Evento,
    { ...base('c1'), tipo: 'desconto_aplicado', descontoId: 'd1', alvo: 'conta', itemId: null, motivo: 'Cliente fiel', gerenteId: 'gil',
      reducoes: [{ itemId: 'i1', centavosPorUnidade: [1000] }] } as Evento,
    { ...base('c1'), tipo: 'pagamento', pagamentoId: 'p1', forma: 'debito', valorCentavos: 5000, recebidoCentavos: null, itens: [] } as Evento,
    { ...base('c1'), tipo: 'pagamento', pagamentoId: 'p2', forma: 'dinheiro', valorCentavos: 4000, recebidoCentavos: null, itens: [] } as Evento,
    { ...base('c1'), tipo: 'comanda_fechada', totalCentavos: 9000,
      linhasFinais: [{ itemId: 'i1', unidades: [{ precoCentavos: 10000, reducaoCentavos: 1000, regra: 'Normal' }] }] } as Evento,
  ]);
  lancarFinanceiro(db, { lancamentoId: 'luz', natureza: 'pago', emitidoEm: '2026-12-05', forma: 'pix', pagoEm: '2026-12-05',
    itens: [{ descricao: 'Conta de luz', quantidade: 1, valorUnitarioCentavos: 2000, categoria: 'Energia' }] }, caixa, ctx());
  lancarCompra(db, {
    compraId: 'co1', fornecedorId: null, numeroPedido: null, nota: null, dataEntrada: '2026-12-05', emitente: null, aprender: [],
    itens: [{ insumoId: null, embalagem: null, quantidade: 1, custoTotalCentavos: 5000, descricao: 'Gelo', codigoNota: null, ean: null }],
    pagamento: { tipo: 'pago', forma: 'pix', pagoEm: '2026-12-05' },
  }, caixa, ctx());
}

describe('relatorioDre (Review Focus 5)', () => {
  it('bruto 100, descontos 10, CMV 30, taxas 2, Energia 20, compra 50 → Resultado 38; a compra não entra nas despesas', () => {
    gravarFoco5();
    const r = relatorioDre(db, 'L1', DE, ATE);
    expect(r).toMatchObject({
      receitaBrutaCentavos: 10000, descontosCentavos: 1000, receitaLiquidaCentavos: 9000, cmvCentavos: 3000, lucroBrutoCentavos: 6000,
      taxasCentavos: 200, despesas: [{ categoria: 'Energia', valorCentavos: 2000 }], despesasCentavos: 2000, resultadoCentavos: 3800,
      consumoInternoCustoCentavos: 0,
    });
  });

  it('o CMV é o custo do que foi vendido: a baixa de uma comanda ainda aberta não entra (Lucro bruto = margem do Por produto)', () => {
    gravarFoco5();
    // mesa aberta no meio do serviço: a cozinha já baixou o estoque, mas nada foi vendido ainda
    repo.inserirMovimentos(db, [venda('carne', -2, 'i9')]);
    gravarEventos(db, [
      { ...base('c9'), tipo: 'comanda_aberta', mesaId: 'm1', cartao: null } as Evento,
      { ...base('c9'), tipo: 'itens_lancados', loteId: 'l9', itens: [item('i9', 'picanha', 2, 10000)] } as Evento,
    ]);
    const r = relatorioDre(db, 'L1', DE, ATE);
    expect(r).toMatchObject({ cmvCentavos: 3000, lucroBrutoCentavos: 6000, resultadoCentavos: 3800 });
    expect(r.lucroBrutoCentavos).toBe(relatorioPorProduto(db, 'L1', DE, ATE).resumo.margemCentavos);
  });

  it('o consumo interno (casa e equipe) a custo sai do resultado', () => {
    gravarFoco5();
    // a casa consumiu uma picanha: 1 kg de carne a R$ 30
    repo.inserirMovimentos(db, [venda('carne', -1, 'i8')]);
    gravarEventos(db, [
      { ...base('c8'), tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true } as Evento,
      { ...base('c8'), tipo: 'itens_lancados', loteId: 'l8', itens: [item('i8', 'picanha', 1, 10000)] } as Evento,
      { ...base('c8'), tipo: 'pagamento', pagamentoId: 'p8', forma: 'fiado', valorCentavos: 10000, recebidoCentavos: null, itens: [],
        devedor: { tipo: 'loja', id: null }, gerenteId: 'gil' } as Evento,
      { ...base('c8'), tipo: 'comanda_fechada', totalCentavos: 10000,
        linhasFinais: [{ itemId: 'i8', unidades: [{ precoCentavos: 10000, reducaoCentavos: 0, regra: 'Normal' }] }] } as Evento,
    ]);
    const r = relatorioDre(db, 'L1', DE, ATE);
    expect(r).toMatchObject({
      receitaLiquidaCentavos: 9000, cmvCentavos: 3000, lucroBrutoCentavos: 6000, taxasCentavos: 200, consumoInternoCustoCentavos: 3000,
      despesasCentavos: 2000, resultadoCentavos: 800,
    });
  });
});

describe('relatorioCentralDeCustos', () => {
  it('as saídas do Financeiro por categoria; a compra de fornecedor como "Mercadoria (compras)"', () => {
    gravarFoco5();
    const r = relatorioCentralDeCustos(db, 'L1', DE, ATE);
    expect(r.totalCentavos).toBe(7000);
    expect(r.categorias.map((c) => [c.categoria, c.valorCentavos, c.centesimos])).toEqual([
      ['Mercadoria (compras)', 5000, 7143], ['Energia', 2000, 2857],
    ]);
    expect(r.categorias[0]!.lancamentos).toEqual([expect.objectContaining({ descricao: 'Compra – Sem fornecedor', origem: 'fornecedores', valorCentavos: 5000 })]);
  });
});

describe('relatorioFluxoDeCaixa', () => {
  it('os cards do Financeiro, por dia com o acumulado, e o Previsto (A receber, fornecedor, Financeiro e recorrente)', () => {
    gravarFoco5();
    // em aberto, vencendo no período
    lancarCompra(db, {
      compraId: 'co2', fornecedorId: null, numeroPedido: null, nota: null, dataEntrada: '2026-12-06', emitente: null, aprender: [],
      itens: [{ insumoId: null, embalagem: null, quantidade: 1, custoTotalCentavos: 1000, descricao: 'Gelo', codigoNota: null, ean: null }],
      pagamento: { tipo: 'a_prazo', parcelas: [{ numero: 1, vencimento: '2026-12-20', valorCentavos: 600 }, { numero: 2, vencimento: '2027-01-20', valorCentavos: 400 }] },
    }, caixa, ctx());
    criarRecorrente(db, { recorrenteId: 'alu', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 800, dia: 10, desde: '2026-12' }, caixa, ctx());
    lancarFinanceiro(db, { lancamentoId: 'ar1', natureza: 'a_receber', emitidoEm: '2026-12-06', clienteId: null,
      itens: [{ descricao: 'Encomenda', quantidade: 1, valorUnitarioCentavos: 1500, categoria: 'Vendas' }],
      parcelas: [{ numero: 1, vencimento: '2026-12-15', valorCentavos: 1500 }] }, caixa, ctx());
    lancarFinanceiro(db, { lancamentoId: 'ap1', natureza: 'a_pagar', emitidoEm: '2026-12-06',
      itens: [{ descricao: 'Internet', quantidade: 1, valorUnitarioCentavos: 300, categoria: 'Internet e telefone' }],
      parcelas: [{ numero: 1, vencimento: '2026-12-28', valorCentavos: 300 }] }, caixa, ctx());

    const r = relatorioFluxoDeCaixa(db, 'L1', DE, ATE);
    expect(r.resumo).toEqual({ entradasCentavos: 9000, saidasCentavos: 7000, saldoCentavos: 2000 });
    expect(r.dias).toEqual([{ dia: '2026-12-05', entradasCentavos: 9000, saidasCentavos: 7000, saldoCentavos: 2000, acumuladoCentavos: 2000 }]);
    expect(r.previsto.aReceber.map((p) => [p.descricao, p.vencimento, p.saldoCentavos])).toEqual([['Encomenda', '2026-12-15', 1500]]);
    expect(r.previsto.aPagar.map((p) => [p.descricao, p.vencimento, p.saldoCentavos])).toEqual([
      ['Aluguel', '2026-12-10', 800], ['Compra', '2026-12-20', 600], ['Internet', '2026-12-28', 300],
    ]);
    expect(r.previsto).toMatchObject({ aReceberCentavos: 1500, aPagarCentavos: 1700, saldoCentavos: -200 });
  });
});

describe('relatorioEstoqueParado (Review Focus 7)', () => {
  it('com saldo e sem venda nos últimos 30 dias entra (saldo × custo médio); o que vendeu ontem não', () => {
    repo.salvarInsumo(db, insumo('arroz', 'Arroz'));
    repo.salvarInsumo(db, insumo('carne', 'Carne'));
    registrarEntrada(db, { insumoId: 'arroz', embalagem: null, quantidade: 4, custoTotalCentavos: 1000 }, ctx('2026-09-01T15:00:00.000Z'));
    registrarEntrada(db, { insumoId: 'carne', embalagem: null, quantidade: 10, custoTotalCentavos: 30000 }, ctx('2026-09-01T15:00:00.000Z'));
    repo.inserirMovimentos(db, [venda('carne', -1, 'x1', '2026-12-08T15:00:00.000Z')]);
    // últimos 30 dias de 09/12
    const r = relatorioEstoqueParado(db, 'L1', '2026-11-10T03:00:00.000Z', '2026-12-10T03:00:00.000Z', AGORA);
    expect(r.linhas).toEqual([expect.objectContaining({ insumoId: 'arroz', nome: 'Arroz', valorCentavos: 1000, ultimaVendaEm: null, diasSemVender: null })]);
    expect(r.paradoCentavos).toBe(1000);
  });
});

describe('relatorioAjustes', () => {
  it('a perda com o motivo e o valor ao custo médio; só o período', () => {
    repo.salvarInsumo(db, insumo('carne', 'Carne'));
    registrarEntrada(db, { insumoId: 'carne', embalagem: null, quantidade: 10, custoTotalCentavos: 30000 }, ctx('2026-11-20T15:00:00.000Z'));
    registrarPerda(db, { insumoId: 'carne', parte: 'principal', quantidade: 1, motivo: 'Estragou' }, ctx(T));
    registrarPerda(db, { insumoId: 'carne', parte: 'principal', quantidade: 2, motivo: 'Antiga' }, ctx('2026-11-25T15:00:00.000Z'));
    const r = relatorioAjustes(db, 'L1', DE, ATE);
    expect(r.linhas).toEqual([expect.objectContaining({ tipo: 'perda', insumoId: 'carne', nome: 'Carne', quantidade: -1, valorCentavos: -3000,
      motivo: 'Estragou', aparelho: 'caixa-1', em: T })]);
    expect(r).toMatchObject({ perdasCentavos: 3000, ajustesContagemCentavos: 0 });
  });
});

describe('Cliente (QR) nos relatórios', () => {
  it('os nomes trazem a pessoa fixa do QR, sem ela estar em pessoas, e o cadastro real não é sobrescrito', () => {
    const r = relatorioMesas(db, 'L1', DE, ATE);
    expect(r.nomes.pessoas['cliente-qr']).toBe('Cliente (QR)');
    salvarPessoa(db, pessoa({ id: 'ana', nome: 'Ana' }), '1234');
    expect(relatorioMesas(db, 'L1', DE, ATE).nomes.pessoas['ana']).toBe('Ana');
  });
});
