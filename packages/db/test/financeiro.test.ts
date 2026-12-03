import { beforeEach, describe, expect, it } from 'vitest';
import {
  type Autor, type Cliente, type Fornecedor, type Comando, type Contexto, type Insumo, type ItemFinanceiro, type NovoLancamento, type Pessoa, type Produto,
} from '@origem/core';
import {
  aPagar, aReceber, aReceberPorCliente, cmvDoPeriodo, criarRecorrente, devedores, driverNodeSqlite, encerrarRecorrente, estornarLancamento,
  estornarQuitacao, eventosFinanceiro, executarComando, executarComandoCaixa, exportarCliente, lancarCompra, lancarFinanceiro,
  lancarFinanceiroPorCategoria, migrar, movimentosFinanceiros, pagos, quitarFinanceiro, recorrentes, registrarEntrada, repo,
  resumoDoPeriodo, saldoFiadoDe, salvarCliente, salvarFornecedor, sessaoAberta, type SqlDriver, arquivarCliente,
} from '../src';

const AGORA = '2026-12-02T15:00:00Z';
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const comGerente: Autor = { ...caixa, gerente: pessoa({ id: 'gil', nome: 'Gil', gerente: true }) };
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'x', lojaId: 'L1', nome: 'X', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
  estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'p-sand', lojaId: 'L1', nome: 'Sanduíche', categoria: 'Lanches', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'pao', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const cliente = (over: Partial<Cliente> = {}): Cliente => ({
  id: 'k1', lojaId: 'L1', nome: 'João da Silva', telefone: '11988881111', email: null, aniversarioDia: null, aniversarioMes: null,
  tipoDocumento: null, documento: null, razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '',
  atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
let n = 0;
let agora = AGORA;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const exec = (cmd: Comando, autor: Autor = caixa) => executarComando(db, cmd, autor, ctx());
// o período "Últimos 7 dias" de 03/12/2026
const DE = '2026-11-27T03:00:00.000Z';
const ATE = '2026-12-04T03:00:00.000Z';
const saldoPao = () => repo.saldos(db, 'L1').get('pao')?.principal ?? 0;

const avulso = (valor: number, categoria = 'Vendas', descricao = 'Encomenda'): ItemFinanceiro =>
  ({ descricao, quantidade: 1, valorUnitarioCentavos: valor, categoria });
const aReceberDe = (id: string, itens: ItemFinanceiro[], over: Partial<NovoLancamento> = {}): NovoLancamento => {
  const total = itens.reduce((t, i) => t + i.quantidade * i.valorUnitarioCentavos, 0);
  return {
    lancamentoId: id, natureza: 'a_receber', itens, clienteId: null, emitidoEm: '2026-12-02',
    parcelas: [{ numero: 1, vencimento: '2026-12-09', valorCentavos: total }], observacao: '', ...over,
  };
};
const pagoDe = (id: string, valor: number, over: Partial<NovoLancamento> = {}): NovoLancamento => ({
  lancamentoId: id, natureza: 'pago', itens: [avulso(valor, 'Energia', 'Conta de luz')], emitidoEm: '2026-12-02',
  forma: 'pix', pagoEm: '2026-12-02', ...over,
});

/** Comanda de balcão com `quantidade` do produto, paga inteira na forma dada. */
function venda(comandaId: string, produtoId: string, quantidade: number, valor: number, forma: 'pix' | 'fiado') {
  exec({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true });
  exec({ tipo: 'lancar', comandaId, loteId: `lote-${comandaId}`, itens: [{
    id: `i-${comandaId}`, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  }] });
  exec({
    tipo: 'pagar', comandaId, pagamentoId: `pg-${comandaId}`, forma, valorCentavos: valor, recebidoCentavos: null, itens: [],
    ...(forma === 'fiado' ? { devedor: { tipo: 'cliente', id: 'k1' } as const } : {}),
  });
}

beforeEach(() => {
  n = 0;
  agora = AGORA;
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, insumo({ id: 'pao', nome: 'Pão' }));
  // custo médio R$ 3,00 por pão
  registrarEntrada(db, { insumoId: 'pao', embalagem: null, quantidade: 10, custoTotalCentavos: 3000 }, { ...ctx(), agora: '2026-11-01T12:00:00Z' });
  repo.salvarProduto(db, produto());
  repo.salvarProduto(db, produto({ id: 'p-cerveja', nome: 'Cerveja', precoCentavos: 1000, ficha: { fixos: [], grupos: [] } }));
  salvarCliente(db, cliente());
  executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 100000 }, caixa, ctx());
});

describe('cards do período (Review Focus 1)', () => {
  it('pix 50, fiado 30, fiado recebido 20, compra à vista 40, Pago 100 e A receber quitado 15: 85 − 140 = −55', () => {
    venda('c1', 'p-cerveja', 5, 5000, 'pix');
    venda('c2', 'p-cerveja', 3, 3000, 'fiado');
    executarComandoCaixa(db, { tipo: 'receber_fiado', recebimentoId: 'r1', devedor: { tipo: 'cliente', id: 'k1' }, valorCentavos: 2000, forma: 'dinheiro', observacao: '' }, caixa, ctx());
    lancarCompra(db, {
      compraId: 'co1', fornecedorId: null, numeroPedido: null, nota: null, dataEntrada: '2026-12-02', emitente: null, aprender: [],
      itens: [{ insumoId: null, embalagem: null, quantidade: 1, custoTotalCentavos: 4000, descricao: 'Gelo', codigoNota: null, ean: null }],
      pagamento: { tipo: 'pago', forma: 'pix', pagoEm: '2026-12-02' },
    }, caixa, ctx());
    lancarFinanceiro(db, pagoDe('luz', 10000), caixa, ctx());
    lancarFinanceiro(db, aReceberDe('ar1', [avulso(4000)]), caixa, ctx());
    quitarFinanceiro(db, { quitacaoId: 'q1', lancamentoId: 'ar1', parcela: 1, valorCentavos: 1500, forma: 'pix', em: '2026-12-02' }, caixa, ctx());
    // não entram: sangria, suprimento e um pagamento estornado
    executarComandoCaixa(db, { tipo: 'sangria', valorCentavos: 900, motivo: 'troco' }, caixa, ctx(), 'sg1');
    executarComandoCaixa(db, { tipo: 'suprimento', valorCentavos: 700, motivo: 'troco' }, caixa, ctx(), 'sp1');
    venda('c3', 'p-cerveja', 1, 1000, 'pix');
    exec({ tipo: 'estornar', comandaId: 'c3', pagamentoId: 'pg-c3', motivo: 'errado' }, comGerente);

    const r = resumoDoPeriodo(db, 'L1', DE, ATE);
    expect(r).toMatchObject({ entradasCentavos: 8500, saidasCentavos: 14000, saldoCentavos: -5500, cmvCentavos: 0, lucroRecebidoCentavos: 8500 });

    const movs = movimentosFinanceiros(db, 'L1', DE, ATE);
    expect(movs.map((m) => [m.origem, m.valorCentavos]).sort()).toEqual([
      ['caixa', 5000], ['fiado', 2000], ['financeiro', -10000], ['financeiro', 1500], ['fornecedores', -4000],
    ].sort());
    expect(movs.find((m) => m.origem === 'fiado')!.descricao).toBe('Fiado – João da Silva');
    expect(movs.find((m) => m.origem === 'fornecedores')!.descricao).toBe('Compra – Sem fornecedor');
    // fora do período não entra
    expect(resumoDoPeriodo(db, 'L1', ATE, '2026-12-10T03:00:00.000Z').entradasCentavos).toBe(0);

    expect(pagos(db, 'L1', DE, ATE).map((p) => [p.estorno, p.id, p.valorCentavos]).sort()).toEqual([
      ['conta', 'co1:1', 4000], ['lancamento', 'luz', 10000],
    ]);
  });
});

describe('CMV e lucro (Review Focus 2)', () => {
  it('vender 2 de custo médio R$ 3 → CMV R$ 6; lucro recebido = entradas de venda − CMV', () => {
    venda('c1', 'p-sand', 2, 2000, 'pix');
    expect(cmvDoPeriodo(db, 'L1', DE, ATE)).toBe(600);
    expect(resumoDoPeriodo(db, 'L1', DE, ATE)).toEqual({
      entradasCentavos: 2000, saidasCentavos: 0, saldoCentavos: 2000, cmvCentavos: 600, lucroRecebidoCentavos: 1400,
    });
    // o Pago (saída) não muda o lucro recebido
    lancarFinanceiro(db, pagoDe('luz', 500), caixa, ctx());
    expect(resumoDoPeriodo(db, 'L1', DE, ATE).lucroRecebidoCentavos).toBe(1400);
  });
});

describe('um lançamento por categoria (Review Focus 3)', () => {
  it('A pagar R$ 100,01 (Gás 60 + Manutenção 40,01) em 3 parcelas → 2 lançamentos exatos, sobra na última', () => {
    const r = lancarFinanceiroPorCategoria(db, {
      lancamentoId: 'ap1', natureza: 'a_pagar', emitidoEm: '2026-12-02', fornecedorNome: 'Ultragaz', forma: 'boleto',
      itens: [avulso(6000, 'Gás', 'Botijão'), avulso(4001, 'Manutenção', 'Conserto')],
      parcelas: [
        { numero: 1, vencimento: '2026-12-10', valorCentavos: 3334 }, { numero: 2, vencimento: '2027-01-09', valorCentavos: 3334 },
        { numero: 3, vencimento: '2027-02-08', valorCentavos: 3333 },
      ],
    }, caixa, ctx());
    expect(r.lancamentos.map((l) => [l.lancamentoId, l.categoria, l.totalCentavos, l.parcelas.map((p) => p.valorCentavos)])).toEqual([
      ['ap1:1', 'Gás', 6000, [2000, 2000, 2000]], ['ap1:2', 'Manutenção', 4001, [1333, 1333, 1335]],
    ]);
    const lista = aPagar(db, 'L1', '2026-12-08');
    expect(lista).toHaveLength(6);
    expect(lista[0]).toMatchObject({ origem: 'financeiro', id: 'ap1:1', vencimento: '2026-12-10', fornecedorNome: 'Ultragaz', venceEmBreve: true, vencida: false });
    expect(lista.reduce((t, x) => t + x.saldoCentavos, 0)).toBe(10001);
  });
});

describe('recorrente (Review Focus 4)', () => {
  it('dia 31 desde novembro → 30/11 e 31/12; pagar dezembro some do A pagar; encerrar para de gerar', () => {
    agora = '2026-12-03T15:00:00Z';
    criarRecorrente(db, { recorrenteId: 'alug', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 150000, dia: 31, desde: '2026-11' }, caixa, ctx());
    const ocs = () => aPagar(db, 'L1', '2026-12-03').filter((x) => x.origem === 'recorrente');
    expect(ocs().map((o) => [o.id, o.vencimento, o.vencida])).toEqual([
      ['recorrente:alug:2026-11', '2026-11-30', true], ['recorrente:alug:2026-12', '2026-12-31', false],
    ]);
    quitarFinanceiro(db, { quitacaoId: 'qa', lancamentoId: 'recorrente:alug:2026-12', parcela: 1, valorCentavos: 150000, forma: 'pix', em: '2026-12-03' }, caixa, ctx());
    expect(ocs().map((o) => o.id)).toEqual(['recorrente:alug:2026-11']);
    expect(resumoDoPeriodo(db, 'L1', DE, ATE).saidasCentavos).toBe(150000);
    expect(pagos(db, 'L1', DE, ATE).map((p) => [p.estorno, p.id, p.descricao])).toEqual([['quitacao', 'qa', 'Aluguel']]);
    expect(recorrentes(db, 'L1', '2026-12-03')[0]!.proxima!.vencimento).toBe('2027-01-31');

    encerrarRecorrente(db, 'alug', '2026-12-03', caixa, ctx());
    expect(recorrentes(db, 'L1', '2026-12-03')).toEqual([]);
    expect(aPagar(db, 'L1', '2027-03-01').filter((x) => x.origem === 'recorrente').map((o) => o.id)).toEqual(['recorrente:alug:2026-11']);
    expect(() => encerrarRecorrente(db, 'alug', '2026-12-04', caixa, ctx())).toThrow('Recorrente já encerrado');
    expect(() => quitarFinanceiro(db, { quitacaoId: 'qb', lancamentoId: 'recorrente:alug:2027-01', parcela: 1, valorCentavos: 1, forma: 'pix', em: '2026-12-03' }, caixa, ctx()))
      .toThrow('Parcela não encontrada');
  });
});

describe('A receber com produto e cliente (Review Focus 5)', () => {
  const comProduto = (id: string) => aReceberDe(id, [
    { descricao: 'Sanduíche', quantidade: 2, valorUnitarioCentavos: 1000, categoria: 'Vendas', produtoId: 'p-sand' },
    avulso(500, 'Vendas', 'Taxa de entrega'),
  ], {
    clienteId: 'k1', parcelas: [
      { numero: 1, vencimento: '2026-12-09', valorCentavos: 1250 }, { numero: 2, vencimento: '2027-01-08', valorCentavos: 1250 },
    ],
  });

  it('baixa o estoque como venda; soma no devendo e no perfil; o fiado não muda; parcial deixa saldo; estornar devolve', () => {
    venda('c1', 'p-cerveja', 3, 3000, 'fiado');
    const fiadoAntes = saldoFiadoDe(db, 'L1', { tipo: 'cliente', id: 'k1' });
    const r = lancarFinanceiro(db, comProduto('ar1'), caixa, ctx());
    expect(r.jaExecutado).toBe(false);
    expect(saldoPao()).toBe(8);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'financeiro:ar1' }).map((m) => [m.tipo, m.quantidade])).toEqual([['venda', -2]]);
    expect(cmvDoPeriodo(db, 'L1', DE, ATE)).toBe(600);

    expect(devedores(db, 'L1')).toEqual([{ clienteId: 'k1', devidoCentavos: 5500 }]);
    expect(aReceberPorCliente(db, 'L1')).toEqual(new Map([['k1', 2500]]));
    expect(saldoFiadoDe(db, 'L1', { tipo: 'cliente', id: 'k1' })).toEqual(fiadoAntes);
    expect(exportarCliente(db, 'L1', 'k1').aReceber.map((l) => [l.lancamentoId, l.totalCentavos])).toEqual([['ar1', 2500]]);
    expect(() => arquivarCliente(db, 'L1', 'k1', AGORA)).toThrow('Este cliente ainda deve R$ 55,00. Receba antes de arquivar.');

    quitarFinanceiro(db, { quitacaoId: 'q1', lancamentoId: 'ar1', parcela: 1, valorCentavos: 1000, forma: 'pix', em: '2026-12-02' }, caixa, ctx());
    const ar = aReceber(db, 'L1', '2026-12-10');
    expect(ar.fiado).toEqual([{ devedor: { tipo: 'cliente', id: 'k1' }, nome: 'João da Silva', devidoCentavos: 3000 }]);
    expect(ar.financeiro.map((p) => [p.parcela, p.recebidoCentavos, p.saldoCentavos, p.vencida, p.clienteNome])).toEqual([
      [1, 1000, 250, true, 'João da Silva'], [2, 0, 1250, false, 'João da Silva'],
    ]);
    expect(devedores(db, 'L1')).toEqual([{ clienteId: 'k1', devidoCentavos: 4500 }]);
    expect(() => quitarFinanceiro(db, { quitacaoId: 'q2', lancamentoId: 'ar1', parcela: 1, valorCentavos: 251, forma: 'pix', em: '2026-12-02' }, caixa, ctx()))
      .toThrow('Valor maior que o saldo da parcela');

    expect(() => estornarLancamento(db, 'ar1', 'errado', comGerente, ctx())).toThrow('Estorne os recebimentos antes.');
    expect(() => estornarQuitacao(db, 'q1', 'errado', caixa, ctx())).toThrow();
    estornarQuitacao(db, 'q1', 'errado', comGerente, ctx());
    estornarLancamento(db, 'ar1', 'errado', comGerente, ctx());
    expect(saldoPao()).toBe(10);
    expect(cmvDoPeriodo(db, 'L1', DE, ATE)).toBe(0);
    expect(devedores(db, 'L1')).toEqual([{ clienteId: 'k1', devidoCentavos: 3000 }]);
    expect(aReceber(db, 'L1', '2026-12-10').financeiro).toEqual([]);
    expect(() => estornarLancamento(db, 'ar1', 'errado', comGerente, ctx())).toThrow('Lançamento já estornado');
  });

  it('combo, combinação, por quilo e produto com escolha obrigatória não são lançados aqui', () => {
    const proibidos: Partial<Produto>[] = [
      { id: 'p-combo', combo: { componentes: [{ produtoId: 'p-sand', quantidade: 1 }], utensilios: [] } },
      { id: 'p-meio', ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Lanches'], partes: 2, preco: 'media', utensilios: [] } } },
      { id: 'p-kg', ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 1, balancaId: null } } },
      { id: 'p-tam', ficha: { fixos: [], grupos: [{ id: 'g', nome: 'Tamanho', min: 1, max: 1, opcoes: [] }] } },
    ];
    for (const p of proibidos) {
      repo.salvarProduto(db, produto(p));
      expect(() => lancarFinanceiro(db, aReceberDe(`x-${p.id}`, [
        { descricao: 'X', quantidade: 1, valorUnitarioCentavos: 100, categoria: 'Vendas', produtoId: p.id! },
      ]), caixa, ctx())).toThrow('Este produto não pode ser lançado aqui');
    }
    expect(eventosFinanceiro(db, 'L1')).toEqual([]);
  });
});

describe('idempotência (Review Focus 6)', () => {
  it('repetir lançar, lançar por categoria, quitar e criar recorrente não duplica', () => {
    const l = aReceberDe('ar1', [{ descricao: 'Sanduíche', quantidade: 1, valorUnitarioCentavos: 1000, categoria: 'Vendas', produtoId: 'p-sand' }]);
    lancarFinanceiro(db, l, caixa, ctx());
    expect(lancarFinanceiro(db, l, caixa, ctx()).jaExecutado).toBe(true);
    expect(saldoPao()).toBe(9);
    const lote: NovoLancamento = { ...pagoDe('lote', 0), itens: [avulso(100, 'Gás'), avulso(200, 'Água')] };
    lancarFinanceiroPorCategoria(db, lote, caixa, ctx());
    const de2 = lancarFinanceiroPorCategoria(db, lote, caixa, ctx());
    expect(de2.jaExecutado).toBe(true);
    expect(de2.lancamentos.map((x) => x.lancamentoId)).toEqual(['lote:1', 'lote:2']);
    const q = { quitacaoId: 'q1', lancamentoId: 'ar1', parcela: 1, valorCentavos: 400, forma: 'pix' as const, em: '2026-12-02' };
    quitarFinanceiro(db, q, caixa, ctx());
    quitarFinanceiro(db, q, caixa, ctx());
    const rec = { recorrenteId: 'r1', descricao: 'Internet', categoria: 'Internet e telefone', valorCentavos: 9990, dia: 5, desde: '2026-12' };
    criarRecorrente(db, rec, caixa, ctx());
    criarRecorrente(db, rec, caixa, ctx());
    expect(eventosFinanceiro(db, 'L1').map((e) => e.tipo)).toEqual([
      'financeiro_lancado', 'financeiro_lancado', 'financeiro_lancado', 'financeiro_quitado', 'financeiro_recorrente_criado',
    ]);
    // o id de um lançamento do lote também é idempotente: devolve o que já existe
    expect(lancarFinanceiro(db, pagoDe('lote:1', 100), caixa, ctx())).toMatchObject({ jaExecutado: true, lancamento: { totalCentavos: 100 } });
  });
});

describe('dinheiro do caixa', () => {
  it('Pago e pagamento de A pagar do caixa viram sangria; recebimento, suprimento; nada disso conta duas vezes', () => {
    lancarFinanceiro(db, pagoDe('gas', 3000, { forma: 'dinheiro_caixa' }), caixa, ctx());
    lancarFinanceiro(db, aReceberDe('ar1', [avulso(2000)]), caixa, ctx());
    quitarFinanceiro(db, { quitacaoId: 'q1', lancamentoId: 'ar1', parcela: 1, valorCentavos: 2000, forma: 'dinheiro_caixa', em: '2026-12-02' }, caixa, ctx());
    const s = sessaoAberta(db, 'L1')!;
    expect([s.sangriasCentavos, s.suprimentosCentavos]).toEqual([3000, 2000]);
    expect(resumoDoPeriodo(db, 'L1', DE, ATE)).toMatchObject({ entradasCentavos: 2000, saidasCentavos: 3000 });
    estornarLancamento(db, 'gas', 'errado', comGerente, ctx());
    estornarQuitacao(db, 'q1', 'errado', comGerente, ctx());
    const depois = sessaoAberta(db, 'L1')!;
    expect([depois.sangriasCentavos, depois.suprimentosCentavos]).toEqual([5000, 5000]);
    expect(resumoDoPeriodo(db, 'L1', DE, ATE)).toMatchObject({ entradasCentavos: 0, saidasCentavos: 0 });
  });

  it('sem caixa aberto, dinheiro do caixa é recusado', () => {
    executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 100000 }, caixa, ctx(), 'f1');
    expect(() => lancarFinanceiro(db, pagoDe('gas', 3000, { forma: 'dinheiro_caixa' }), caixa, ctx()))
      .toThrow('Abra o caixa para pagar com dinheiro do caixa');
    expect(eventosFinanceiro(db, 'L1')).toEqual([]);
  });
});

describe('fornecedor digitado (F1)', () => {
  it('nome igual ao de um cadastrado (sem maiúsculas e espaços) liga ao cadastro, no lançamento e no recorrente', () => {
    const f: Fornecedor = {
      id: 'f1', lojaId: 'L1', nome: 'Ambev', cnpj: null, telefone: '', celular: '', email: null, endereco: null,
      observacoes: '', arquivado: false, atualizadoEm: AGORA,
    };
    salvarFornecedor(db, f);
    const [l] = lancarFinanceiroPorCategoria(db, {
      lancamentoId: 'ap', natureza: 'a_pagar', itens: [avulso(1000, 'Mercadoria', 'Cerveja')], fornecedorNome: '  aMBEV ',
      emitidoEm: '2026-12-02', parcelas: [{ numero: 1, vencimento: '2026-12-09', valorCentavos: 1000 }],
    }, caixa, ctx()).lancamentos;
    expect([l!.fornecedorId, l!.fornecedorNome]).toEqual(['f1', 'Ambev']);
    criarRecorrente(db, { recorrenteId: 'r', descricao: 'Chopp', categoria: 'Mercadoria', valorCentavos: 500, dia: 5, fornecedorNome: 'ambev', desde: '2026-12' }, caixa, ctx());
    expect(recorrentes(db, 'L1', '2026-12-02')[0]).toMatchObject({ fornecedorId: 'f1', fornecedorNome: 'Ambev' });
    lancarFinanceiro(db, pagoDe('outro', 100, { fornecedorNome: 'Ambev Sul' }), caixa, ctx());
    expect(pagos(db, 'L1', DE, ATE).find((p) => p.id === 'outro')?.fornecedorNome).toBe('Ambev Sul');
  });
});
