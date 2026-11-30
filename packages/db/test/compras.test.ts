import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  contasAPagar, custoMedio, lerNfe, type Autor, type Contexto, type Fornecedor, type Insumo, type Pessoa,
} from '@origem/core';
import {
  aPagarPorFornecedor, acharCodigo, arquivarFornecedor, buscarFornecedorPorId, driverNodeSqlite, estornarCompra,
  estornarPagamentoConta, eventosCompras, executarComandoCaixa, lancarCompra, listarCompras, listarFornecedores, migrar,
  pagarConta, perfilFornecedor, registrarEntrada, registrarPerda, repo, salvarFornecedor, sessaoAberta,
  type LancamentoCompra, type SqlDriver,
} from '../src';

const nota = lerNfe(readFileSync(new URL('../../core/test/fixtures/nfe-exemplo.xml', import.meta.url), 'utf8'));
const CNPJ = '11222333000181';

const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'x', lojaId: 'L1', nome: 'X', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
  estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const comGerente: Autor = { ...caixa, gerente: pessoa({ id: 'gil', nome: 'Gil', gerente: true }) };

let db: SqlDriver;
let n = 0;
let agora = '2026-11-28T15:00:00Z';
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });

/** A nota do fixture: coca e cerveja ligadas a insumos, gelo "Não entra no estoque", a prazo pelas duplicatas. */
function daNota(compraId: string, over: Partial<LancamentoCompra> = {}): LancamentoCompra {
  const ligacao: Record<string, { insumoId: string | null; embalagem: string | null }> = {
    '1001': { insumoId: 'coca', embalagem: 'CX12' },
    '2002': { insumoId: null, embalagem: null },
    '3003': { insumoId: 'cerveja', embalagem: 'CX24' },
  };
  return {
    compraId, fornecedorId: null, numeroPedido: null, dataEntrada: '2026-11-28',
    nota: { chave: nota.chave, numero: nota.numero, serie: nota.serie, emitidaEm: nota.emitidaEm },
    itens: nota.itens.map((i) => ({
      ...ligacao[i.codigo]!, quantidade: i.quantidade, custoTotalCentavos: i.custoCentavos, descricao: i.descricao,
      codigoNota: i.codigo, ean: i.ean,
    })),
    pagamento: { tipo: 'a_prazo', parcelas: nota.duplicatas.map((d, k) => ({ numero: k + 1, vencimento: d.vencimento, valorCentavos: d.valorCentavos })) },
    emitente: nota.emitente,
    aprender: [
      { tipo: 'ean', codigo: '7894900011517', insumoId: 'coca', embalagem: 'CX12' },
      { tipo: 'fornecedor', codigo: `${CNPJ}:2002`, insumoId: null, embalagem: null },
    ],
    ...over,
  };
}

/** Compra sem nota de 1 linha de coca (unidade principal), do fornecedor informado. */
function semNota(compraId: string, fornecedorId: string | null, custo: number, pagamento: LancamentoCompra['pagamento']): LancamentoCompra {
  return {
    compraId, fornecedorId, numeroPedido: null, nota: null, dataEntrada: '2026-11-29', emitente: null, aprender: [],
    itens: [{ insumoId: 'coca', embalagem: null, quantidade: 10, custoTotalCentavos: custo, descricao: 'Coca', codigoNota: null, ean: null }],
    pagamento,
  };
}

const saldo = (id: string) => repo.saldos(db, 'L1').get(id)?.principal ?? 0;
const custo = (id: string) => custoMedio(repo.listarMovimentos(db, { lojaId: 'L1', insumoId: id, tipo: 'entrada' }), id);
const abrirCaixa = (troco = 200000) =>
  executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: troco }, caixa, ctx());
const fornecedorF1 = (over: Partial<Fornecedor> = {}): Fornecedor => ({
  id: 'f1', lojaId: 'L1', nome: 'Atacadão', cnpj: null, telefone: '', celular: '', email: null, endereco: null,
  observacoes: '', arquivado: false, atualizadoEm: agora, ...over,
});

beforeEach(() => {
  n = 0;
  agora = '2026-11-28T15:00:00Z';
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, insumo({ id: 'coca', nome: 'Coca lata', embalagens: [{ nome: 'CX12', fator: 12 }] }));
  repo.salvarInsumo(db, insumo({ id: 'cerveja', nome: 'Brahma 600', embalagens: [{ nome: 'CX24', fator: 24 }] }));
  registrarEntrada(db, { insumoId: 'coca', embalagem: null, quantidade: 12, custoTotalCentavos: 3600 }, ctx());
});

describe('lancarCompra', () => {
  it('a nota do fixture: +120 latas, custo médio, 2 contas a pagar, códigos aprendidos e fornecedor criado do emitente', () => {
    const r = lancarCompra(db, daNota('c1'), caixa, ctx());
    expect(r.jaExecutado).toBe(false);
    expect(saldo('coca')).toBe(12 + 120);
    expect(saldo('cerveja')).toBe(5 * 24);
    expect(custo('coca')).toBeCloseTo((3600 + 45800) / 132, 10);
    const ms = repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'compra:c1' });
    expect(ms.map((m) => [m.insumoId, m.quantidade, m.custoTotalCentavos])).toEqual([['coca', 120, 45800], ['cerveja', 120, 65400]]);
    expect(ms[0]!.custoUnitarioCentavos).toBeCloseTo(45800 / 120, 12);

    const contas = contasAPagar(eventosCompras(db, 'L1'));
    expect(contas.map((c) => [c.parcela, c.vencimento, c.saldoCentavos])).toEqual([[1, '2026-12-30', 66000], [2, '2027-01-29', 66000]]);

    expect(acharCodigo(db, 'L1', 'ean', '7894900011517')).toMatchObject({ insumoId: 'coca', embalagem: 'CX12' });
    expect(acharCodigo(db, 'L1', 'fornecedor', `${CNPJ}:2002`)).toMatchObject({ insumoId: null, embalagem: null });

    const f = buscarFornecedorPorId(db, 'L1', r.compra.fornecedorId!)!;
    expect(f).toMatchObject({
      nome: 'DISTRIBUIDORA EXEMPLO LTDA', cnpj: CNPJ, telefone: '1133334444', observacoes: 'Nome fantasia: DIST EXEMPLO', arquivado: false,
    });
    expect(f.endereco).toMatchObject({ rua: 'RUA DAS FLORES', numero: '100', referencia: '' });
    expect(r.compra).toMatchObject({ compraId: 'c1', totalCentavos: 132000, situacao: 'a_prazo', criadoEm: agora });
    expect(listarCompras(db, 'L1').map((c) => c.compraId)).toEqual(['c1']);
  });

  it('mesmo compraId de novo não duplica; a mesma nota com outro id é recusada; depois do estorno pode lançar de novo', () => {
    lancarCompra(db, daNota('c1'), caixa, ctx());
    const eventos = eventosCompras(db, 'L1').length;
    agora = '2026-11-30T12:00:00Z';
    const r = lancarCompra(db, daNota('c1'), caixa, ctx());
    expect(r.jaExecutado).toBe(true);
    expect(r.compra.compraId).toBe('c1');
    expect(eventosCompras(db, 'L1')).toHaveLength(eventos);
    expect(saldo('coca')).toBe(132);
    expect(listarFornecedores(db, 'L1')).toHaveLength(1);

    expect(() => lancarCompra(db, daNota('c2'), caixa, ctx())).toThrow('Esta nota já foi lançada em 28/11/26.');
    expect(saldo('coca')).toBe(132);

    estornarCompra(db, 'c1', 'nota errada', comGerente, ctx());
    lancarCompra(db, daNota('c2'), caixa, ctx());
    expect(saldo('coca')).toBe(132);
    expect(listarCompras(db, 'L1').map((c) => [c.compraId, c.situacao])).toEqual([['c2', 'a_prazo'], ['c1', 'estornada']]);
    expect(listarFornecedores(db, 'L1')).toHaveLength(1);
  });

  it('dia da nota anterior no fuso de São Paulo (23h30 de 28/11 em SP = 02h30Z de 29/11)', () => {
    agora = '2026-11-29T02:30:00Z';
    lancarCompra(db, daNota('c1'), caixa, ctx());
    expect(() => lancarCompra(db, daNota('c2'), caixa, ctx())).toThrow('Esta nota já foi lançada em 28/11/26.');
  });

  it('insumo ou embalagem inexistentes; validação da compra; nada fica gravado', () => {
    const l = daNota('c1');
    const trocar = (k: number, over: object): LancamentoCompra => ({ ...l, itens: l.itens.map((i, j) => (j === k ? { ...i, ...over } : i)) });
    expect(() => lancarCompra(db, trocar(0, { insumoId: 'fanta' }), caixa, ctx())).toThrow('Insumo não encontrado');
    expect(() => lancarCompra(db, trocar(0, { embalagem: 'CX6' }), caixa, ctx())).toThrow('Embalagem não encontrada');
    expect(() => lancarCompra(db, { ...l, aprender: [{ tipo: 'ean', codigo: '1', insumoId: 'fanta', embalagem: null }] }, caixa, ctx()))
      .toThrow('Insumo não encontrado');
    expect(() => lancarCompra(db, { ...l, itens: [] }, caixa, ctx())).toThrow('Bipe ou pesquise os produtos da compra.');
    expect(eventosCompras(db, 'L1')).toEqual([]);
    expect(saldo('coca')).toBe(12);
    expect(listarFornecedores(db, 'L1')).toEqual([]);
    expect(acharCodigo(db, 'L1', 'ean', '7894900011517')).toBeUndefined();
  });

  it('emitente com o CNPJ de um fornecedor arquivado: reaproveita e reativa, sem criar outro nem mudar o cadastro', () => {
    salvarFornecedor(db, fornecedorF1({ cnpj: CNPJ, nome: 'Dist. antiga' }));
    arquivarFornecedor(db, 'L1', 'f1', agora);
    agora = '2026-11-29T12:00:00Z';
    const r = lancarCompra(db, daNota('c1'), caixa, ctx());
    expect(r.compra.fornecedorId).toBe('f1');
    expect(listarFornecedores(db, 'L1').map((f) => f.nome)).toEqual(['Dist. antiga']);
    expect(listarFornecedores(db, 'L1', { arquivados: true })).toEqual([]);
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.atualizadoEm).toBe('2026-11-29T12:00:00Z');
  });

  it('fornecedor criado da nota: telefone sem DDD (8 dígitos) ou com 0 na frente fica vazio; sem nome usa o CNPJ formatado', () => {
    const r = lancarCompra(db, daNota('c1', { emitente: { ...nota.emitente, telefone: '33334444', nome: '' } }), caixa, ctx());
    const f = buscarFornecedorPorId(db, 'L1', r.compra.fornecedorId!)!;
    expect(f.telefone).toBe('');
    expect(f.nome).toBe('11.222.333/0001-81');
    expect(f.cnpj).toBe(CNPJ);
    const r2 = lancarCompra(db, daNota('c2', {
      nota: null, emitente: { ...nota.emitente, cnpj: '11444777000161', telefone: '011333344445' },
    }), caixa, ctx());
    expect(buscarFornecedorPorId(db, 'L1', r2.compra.fornecedorId!)!.telefone).toBe('');
  });

  it('fornecedorId informado ganha do emitente; fornecedor inexistente é recusado', () => {
    salvarFornecedor(db, fornecedorF1());
    expect(lancarCompra(db, daNota('c1', { fornecedorId: 'f1' }), caixa, ctx()).compra.fornecedorId).toBe('f1');
    expect(listarFornecedores(db, 'L1')).toHaveLength(1);
    expect(() => lancarCompra(db, semNota('c2', 'fx', 100, { tipo: 'pago', forma: 'pix', pagoEm: '2026-11-29' }), caixa, ctx()))
      .toThrow('Fornecedor não encontrado');
  });

  it('compra paga: conta_paga da parcela 1 com pagamentoId <compraId>:1, situação paga', () => {
    const r = lancarCompra(db, semNota('c1', null, 5000, { tipo: 'pago', forma: 'pix', pagoEm: '2026-11-29' }), caixa, ctx());
    expect(r.compra.situacao).toBe('paga');
    const paga = eventosCompras(db, 'L1').find((e) => e.tipo === 'conta_paga');
    expect(paga).toMatchObject({ pagamentoId: 'c1:1', compraId: 'c1', parcela: 1, valorCentavos: 5000, forma: 'pix', pagoEm: '2026-11-29' });
  });
});

describe('estornarCompra', () => {
  it('custo médio volta exatamente ao de antes; validações', () => {
    const antes = custo('coca');
    lancarCompra(db, daNota('c1'), caixa, ctx());
    expect(() => estornarCompra(db, 'c1', 'erro', caixa, ctx())).toThrow('Precisa do PIN de um gerente');
    expect(() => estornarCompra(db, 'c1', ' ', comGerente, ctx())).toThrow('Informe o motivo');
    expect(() => estornarCompra(db, 'cx', 'erro', comGerente, ctx())).toThrow('Compra não encontrada');
    const r = estornarCompra(db, 'c1', 'erro', comGerente, ctx());
    expect(r.avisos).toEqual([]);
    expect(custo('coca')).toBe(antes);
    expect(saldo('coca')).toBe(12);
    expect(saldo('cerveja')).toBe(0);
    const negativos = repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'compra:c1' }).filter((m) => m.quantidade < 0);
    expect(negativos.map((m) => [m.insumoId, m.tipo, m.quantidade, m.custoTotalCentavos])).toEqual([
      ['coca', 'entrada', -120, -45800], ['cerveja', 'entrada', -120, -65400]]);
    expect(negativos[0]!.custoUnitarioCentavos).toBeCloseTo(45800 / 120, 12);
    expect(contasAPagar(eventosCompras(db, 'L1'))).toEqual([]);
    expect(eventosCompras(db, 'L1').at(-1)).toMatchObject({ tipo: 'compra_estornada', compraId: 'c1', motivo: 'erro', gerenteId: 'gil' });
    expect(() => estornarCompra(db, 'c1', 'erro', comGerente, ctx())).toThrow('Compra já estornada');
  });

  it('estoque já vendido: o estorno é aceito com aviso de estoque negativo', () => {
    lancarCompra(db, daNota('c1'), caixa, ctx());
    registrarPerda(db, { insumoId: 'coca', parte: 'principal', quantidade: 100, motivo: 'vendido' }, ctx());
    const r = estornarCompra(db, 'c1', 'erro', comGerente, ctx());
    expect(r.avisos).toEqual([{ tipo: 'estoque_negativo', insumoId: 'coca' }]);
    expect(saldo('coca')).toBe(12 + 120 - 100 - 120);
  });
});

describe('dinheiro do caixa', () => {
  const pagoCaixa = { tipo: 'pago', forma: 'dinheiro_caixa', pagoEm: '2026-11-28' } as const;

  it('sem caixa aberto é recusado e nada fica gravado', () => {
    expect(() => lancarCompra(db, semNota('c1', null, 5000, pagoCaixa), caixa, ctx())).toThrow('Abra o caixa para pagar com dinheiro do caixa');
    expect(eventosCompras(db, 'L1')).toEqual([]);
    expect(saldo('coca')).toBe(12);
  });

  it('erro dentro da sangria (aparelho que não é o caixa) desfaz a compra inteira', () => {
    abrirCaixa();
    const celular: Autor = { ...caixa, origem: 'celular', aparelho: 'cel-1' };
    expect(() => lancarCompra(db, daNota('c1', { pagamento: { tipo: 'pago', forma: 'dinheiro_caixa', pagoEm: '2026-11-28' } }), celular, ctx()))
      .toThrow('Só o caixa pode fazer isso');
    expect(eventosCompras(db, 'L1')).toEqual([]);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'compra:c1' })).toEqual([]);
    expect(listarFornecedores(db, 'L1')).toEqual([]);
    expect(acharCodigo(db, 'L1', 'ean', '7894900011517')).toBeUndefined();
    expect(sessaoAberta(db, 'L1')!.esperadoDinheiroCentavos).toBe(200000);
    // a chave de idempotência também sumiu: o caixa consegue lançar a mesma compra
    expect(lancarCompra(db, daNota('c1', { pagamento: { tipo: 'pago', forma: 'dinheiro_caixa', pagoEm: '2026-11-28' } }), caixa, ctx()).jaExecutado).toBe(false);
  });

  it('pago no lançamento: sangria; o estorno da compra estorna o pagamento e devolve com suprimento', () => {
    abrirCaixa();
    salvarFornecedor(db, fornecedorF1());
    lancarCompra(db, semNota('c1', 'f1', 5000, pagoCaixa), caixa, ctx());
    expect(sessaoAberta(db, 'L1')!.esperadoDinheiroCentavos).toBe(200000 - 5000);
    const sangria = db.get<{ dados: string }>("SELECT dados FROM eventos WHERE tipo = 'sangria'")!;
    expect(JSON.parse(sangria.dados)).toMatchObject({ valorCentavos: 5000, motivo: 'Compra – Atacadão' });

    estornarCompra(db, 'c1', 'erro', comGerente, ctx());
    expect(sessaoAberta(db, 'L1')!.esperadoDinheiroCentavos).toBe(200000);
    const suprimento = db.get<{ dados: string }>("SELECT dados FROM eventos WHERE tipo = 'suprimento'")!;
    expect(JSON.parse(suprimento.dados)).toMatchObject({ valorCentavos: 5000, motivo: 'Estorno – Compra – Atacadão' });
    expect(eventosCompras(db, 'L1').map((e) => e.tipo))
      .toEqual(['compra_lancada', 'conta_paga', 'conta_pagamento_estornado', 'compra_estornada']);
  });

  it('estorno da compra paga do caixa com o caixa fechado é recusado', () => {
    abrirCaixa();
    lancarCompra(db, semNota('c1', null, 5000, pagoCaixa), caixa, ctx());
    executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 195000 }, caixa, ctx(), 'fechar-1');
    expect(() => estornarCompra(db, 'c1', 'erro', comGerente, ctx())).toThrow('Abra o caixa para devolver o dinheiro');
    expect(eventosCompras(db, 'L1').map((e) => e.tipo)).toEqual(['compra_lancada', 'conta_paga']);
  });

  it('pagarConta do caixa: sangria; estornar o pagamento: suprimento (sem fornecedor no motivo)', () => {
    lancarCompra(db, daNota('c1'), caixa, ctx());
    const p = { pagamentoId: 'p1', compraId: 'c1', parcela: 1, valorCentavos: 66000, forma: 'dinheiro_caixa', pagoEm: '2026-11-30' } as const;
    expect(() => pagarConta(db, p, caixa, ctx())).toThrow('Abra o caixa para pagar com dinheiro do caixa');
    abrirCaixa();
    pagarConta(db, p, caixa, ctx());
    pagarConta(db, p, caixa, ctx()); // repetido: nada muda
    expect(sessaoAberta(db, 'L1')!.esperadoDinheiroCentavos).toBe(200000 - 66000);
    estornarPagamentoConta(db, 'p1', 'pagou errado', comGerente, ctx());
    expect(sessaoAberta(db, 'L1')!.esperadoDinheiroCentavos).toBe(200000);

    lancarCompra(db, semNota('c9', null, 1000, { tipo: 'a_prazo', parcelas: [{ numero: 1, vencimento: '2026-12-01', valorCentavos: 1000 }] }), caixa, ctx());
    pagarConta(db, { ...p, pagamentoId: 'p9', compraId: 'c9', valorCentavos: 1000 }, caixa, ctx());
    estornarPagamentoConta(db, 'p9', 'erro', comGerente, ctx());
    const motivos = db.all<{ tipo: string; dados: string }>("SELECT tipo, dados FROM eventos WHERE tipo IN ('sangria', 'suprimento') ORDER BY seq")
      .map((r) => [r.tipo, JSON.parse(r.dados).motivo]);
    expect(motivos).toEqual([
      ['sangria', 'Compra – DISTRIBUIDORA EXEMPLO LTDA'], ['suprimento', 'Estorno – Compra – DISTRIBUIDORA EXEMPLO LTDA'],
      ['sangria', 'Compra – Sem fornecedor'], ['suprimento', 'Estorno – Compra – Sem fornecedor'],
    ]);
  });
});

describe('pagarConta e estornarPagamentoConta', () => {
  it('parcial, maior que o saldo, estornar compra com pagamento, estornar o pagamento', () => {
    lancarCompra(db, daNota('c1'), caixa, ctx());
    const p = { pagamentoId: 'p1', compraId: 'c1', parcela: 1, valorCentavos: 30000, forma: 'pix', pagoEm: '2026-12-01' } as const;
    pagarConta(db, p, caixa, ctx());
    pagarConta(db, p, caixa, ctx());
    const conta = () => contasAPagar(eventosCompras(db, 'L1')).find((c) => c.parcela === 1)!;
    expect(conta()).toMatchObject({ pagoCentavos: 30000, saldoCentavos: 36000 });
    expect(() => pagarConta(db, { ...p, pagamentoId: 'p2', valorCentavos: 36001 }, caixa, ctx())).toThrow('Valor maior que o saldo da parcela');
    expect(() => pagarConta(db, { ...p, pagamentoId: 'p2', valorCentavos: 0 }, caixa, ctx())).toThrow('Valor inválido');
    expect(() => pagarConta(db, { ...p, pagamentoId: 'p2', valorCentavos: 10.5 }, caixa, ctx())).toThrow('Valor inválido');
    expect(() => pagarConta(db, { ...p, pagamentoId: 'p2', compraId: 'cx' }, caixa, ctx())).toThrow('Compra não encontrada');
    expect(() => pagarConta(db, { ...p, pagamentoId: 'p2', parcela: 3 }, caixa, ctx())).toThrow('Parcela não encontrada');

    expect(() => estornarCompra(db, 'c1', 'erro', comGerente, ctx())).toThrow('Estorne os pagamentos antes.');
    expect(() => estornarPagamentoConta(db, 'p1', 'erro', caixa, ctx())).toThrow('Precisa do PIN de um gerente');
    expect(() => estornarPagamentoConta(db, 'p1', '', comGerente, ctx())).toThrow('Informe o motivo');
    expect(() => estornarPagamentoConta(db, 'px', 'erro', comGerente, ctx())).toThrow('Pagamento não encontrado');
    estornarPagamentoConta(db, 'p1', 'erro', comGerente, ctx());
    expect(conta()).toMatchObject({ pagoCentavos: 0, saldoCentavos: 66000 });
    expect(() => estornarPagamentoConta(db, 'p1', 'erro', comGerente, ctx())).toThrow('Pagamento já estornado');

    estornarCompra(db, 'c1', 'erro', comGerente, ctx());
    expect(() => pagarConta(db, { ...p, pagamentoId: 'p3' }, caixa, ctx())).toThrow('Compra estornada');
  });
});

describe('aPagarPorFornecedor e perfilFornecedor', () => {
  it('saldo por fornecedor com vencida; perfil com números sem as estornadas, contas, compras e produtos', () => {
    salvarFornecedor(db, fornecedorF1());
    lancarCompra(db, daNota('c1', { fornecedorId: 'f1' }), caixa, ctx());
    agora = '2026-11-29T15:00:00Z';
    lancarCompra(db, semNota('c2', 'f1', 4000, { tipo: 'pago', forma: 'pix', pagoEm: '2026-11-29' }), caixa, ctx());
    lancarCompra(db, semNota('c3', 'f1', 9900, { tipo: 'pago', forma: 'pix', pagoEm: '2026-11-29' }), caixa, ctx());
    estornarCompra(db, 'c3', 'erro', comGerente, ctx());
    lancarCompra(db, semNota('c4', null, 100, { tipo: 'a_prazo', parcelas: [{ numero: 1, vencimento: '2026-11-01', valorCentavos: 100 }] }), caixa, ctx());

    expect(aPagarPorFornecedor(db, 'L1', '2026-12-01')).toEqual([{ fornecedorId: 'f1', saldoCentavos: 132000, vencida: false }]);
    expect(aPagarPorFornecedor(db, 'L1', '2026-12-31')).toEqual([{ fornecedorId: 'f1', saldoCentavos: 132000, vencida: true }]);

    const perfil = perfilFornecedor(db, 'L1', 'f1', '2026-12-31');
    expect(perfil.fornecedor.nome).toBe('Atacadão');
    expect(perfil.numeros).toEqual({ totalCompradoCentavos: 136000, compras: 2, ultimaCompra: '2026-11-29' });
    expect(perfil.contas.map((c) => [c.compraId, c.parcela, c.saldoCentavos])).toEqual([['c2', 1, 0], ['c1', 1, 66000], ['c1', 2, 66000]]);
    expect(perfil.compras.map((c) => [c.compraId, c.situacao])).toEqual([['c3', 'estornada'], ['c2', 'paga'], ['c1', 'a_prazo']]);
    expect(perfil.produtos).toHaveLength(2);
    expect(perfil.produtos[0]).toEqual({ insumoId: 'cerveja', nome: 'Brahma 600', custoUnitarioCentavos: 65400 / 120, em: '2026-11-28' });
    expect(perfil.produtos[1]).toEqual({ insumoId: 'coca', nome: 'Coca lata', custoUnitarioCentavos: 400, em: '2026-11-29' });
    expect(() => perfilFornecedor(db, 'L1', 'fx', '2026-12-31')).toThrow('Fornecedor não encontrado');
  });
});
