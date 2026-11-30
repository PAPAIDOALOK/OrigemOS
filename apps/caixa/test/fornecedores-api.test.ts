import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { lerNfe, type Fornecedor, type Insumo } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type LancamentoCompra, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa, type OpcoesApi } from '../src/main/api';
import { semearPessoas } from './fixtures/pessoas';

const XML = readFileSync(resolve(__dirname, '../../../packages/core/test/fixtures/nfe-exemplo.xml'), 'utf-8');
const NOTA = lerNfe(XML);
const AGORA = '2026-11-29T20:00:00Z';
const cerveja: Insumo = {
  id: 'cerveja', lojaId: 'origem', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [{ nome: 'fardo', fator: 12 }], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
};
const fornecedor = (over: Partial<Fornecedor> = {}): Fornecedor => ({
  id: 'f1', lojaId: 'origem', nome: 'Distribuidora', cnpj: null, telefone: '', celular: '', email: null, endereco: null,
  observacoes: '', arquivado: false, atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
let abertos: string[];
let api: ApiCaixa;

const montar = (extra: OpcoesApi = {}): ApiCaixa =>
  criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { abrirExterno: async (url) => { abertos.push(url); }, ...extra });

/** Lança a nota do fixture a prazo, ligando o primeiro item (por EAN) e o segundo (por código do fornecedor). */
const lancamento = (compraId = 'c1'): LancamentoCompra => ({
  compraId, fornecedorId: null, numeroPedido: null,
  nota: { chave: NOTA.chave, numero: NOTA.numero, serie: NOTA.serie, emitidaEm: NOTA.emitidaEm },
  dataEntrada: '2026-11-29', emitente: NOTA.emitente,
  itens: NOTA.itens.map((i, n) => ({
    insumoId: n < 2 ? 'cerveja' : null, embalagem: null, quantidade: i.quantidade, custoTotalCentavos: i.custoCentavos,
    descricao: i.descricao, codigoNota: i.codigo, ean: i.ean,
  })),
  pagamento: { tipo: 'a_prazo', parcelas: NOTA.duplicatas.map((d, n) => ({ numero: n + 1, vencimento: d.vencimento, valorCentavos: d.valorCentavos })) },
  aprender: [
    { tipo: 'ean', codigo: NOTA.itens[0]!.ean!, insumoId: 'cerveja', embalagem: null },
    { tipo: 'fornecedor', codigo: `${NOTA.emitente.cnpj}:${NOTA.itens[1]!.codigo}`, insumoId: 'cerveja', embalagem: null },
  ],
});

beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  repo.salvarInsumo(db, cerveja);
  abertos = [];
  api = montar();
  await api.entrarOperador('1234'); // ana, garçom
});

describe('fornecedores e compras pela ponte', () => {
  it('sem operador, tudo pede o PIN', async () => {
    const sem = montar();
    const chamadas: Promise<unknown>[] = [
      sem.listarFornecedores(), sem.salvarFornecedor(fornecedor()), sem.arquivarFornecedor('f1'), sem.reativarFornecedor('f1'),
      sem.perfilFornecedor('f1'), sem.aPagarPorFornecedor(), sem.abrirWhatsAppFornecedor('f1'), sem.conferirNota(XML),
      sem.acharCodigoBarras('7894900011517'), sem.lancarCompra(lancamento()), sem.listarCompras(),
      sem.pagarConta({ pagamentoId: 'p', compraId: 'c1', parcela: 1, valorCentavos: 1, forma: 'pix', pagoEm: '2026-11-29' }),
      sem.estornarCompra('c1', 'erro', '9999'), sem.estornarPagamentoConta('p', 'erro', '9999'),
    ];
    for (const c of chamadas) await expect(c).rejects.toThrow('Entre com seu PIN');
    expect(abertos).toEqual([]);
  });

  it('salva, lista, arquiva e reativa (a loja vem do caixa)', async () => {
    await api.salvarFornecedor(fornecedor({ lojaId: 'outra' }));
    expect(await api.listarFornecedores()).toMatchObject([{ id: 'f1', lojaId: 'origem' }]);
    await api.arquivarFornecedor('f1');
    expect(await api.listarFornecedores()).toEqual([]);
    expect(await api.listarFornecedores({ arquivados: true })).toHaveLength(1);
    await api.reativarFornecedor('f1');
    expect(await api.listarFornecedores()).toHaveLength(1);
  });

  it('WhatsApp do fornecedor: celular, senão telefone, sem texto; sem número recusa', async () => {
    await api.salvarFornecedor(fornecedor({ telefone: '1133334444', celular: '11988887777' }));
    await api.abrirWhatsAppFornecedor('f1');
    await api.salvarFornecedor(fornecedor({ telefone: '1133334444', celular: '' }));
    await api.abrirWhatsAppFornecedor('f1');
    expect(abertos).toEqual(['https://wa.me/5511988887777', 'https://wa.me/551133334444']);
    await api.salvarFornecedor(fornecedor({ telefone: '' }));
    await expect(api.abrirWhatsAppFornecedor('f1')).rejects.toThrow('Fornecedor sem telefone');
  });

  it('conferirNota: ligações nulas na 1ª vez, preenchidas depois de lançar com aprender; jaLancadaEm preenchido', async () => {
    const antes = await api.conferirNota(XML);
    expect(antes.nota.chave).toBe(NOTA.chave);
    expect(antes.fornecedor).toBeNull();
    expect(antes.ligacoes).toEqual([null, null, null]);
    expect(antes.jaLancadaEm).toBeNull();

    const r = await api.lancarCompra(lancamento());
    expect(r.compra).toMatchObject({ compraId: 'c1', situacao: 'a_prazo' });

    const depois = await api.conferirNota(XML);
    expect(depois.fornecedor).toMatchObject({ cnpj: NOTA.emitente.cnpj });
    expect(depois.ligacoes.map((l) => l?.insumoId ?? null)).toEqual(['cerveja', 'cerveja', null]);
    expect(depois.jaLancadaEm).toMatch(/^\d{2}\/\d{2}\/\d{2}$/);
    expect(await api.acharCodigoBarras(NOTA.itens[0]!.ean!)).toMatchObject({ insumoId: 'cerveja' });
    expect(await api.acharCodigoBarras('0000000000000')).toBeNull();
    expect(await api.listarCompras()).toHaveLength(1);
    expect(await api.aPagarPorFornecedor()).toMatchObject([{ saldoCentavos: 132000, vencida: false }]);
  });

  it('nota que não é NF-e propaga o erro do núcleo', async () => {
    await expect(api.conferirNota('<oi/>')).rejects.toThrow('Este arquivo não é uma NF-e');
  });

  it('paga conta e estorna o pagamento só com PIN de gerente', async () => {
    await api.lancarCompra(lancamento());
    await api.pagarConta({ pagamentoId: 'p1', compraId: 'c1', parcela: 1, valorCentavos: 66000, forma: 'pix', pagoEm: '2026-11-29' });
    await expect(api.estornarPagamentoConta('p1', 'engano', '1234')).rejects.toThrow('Precisa do PIN de um gerente');
    await api.estornarPagamentoConta('p1', 'engano', '9999');
    expect(await api.aPagarPorFornecedor()).toMatchObject([{ saldoCentavos: 132000 }]);
  });

  it('estornar a compra: PIN de garçom recusa; gerente estorna e devolve os avisos', async () => {
    await api.lancarCompra(lancamento());
    await expect(api.estornarCompra('c1', 'engano', '1234')).rejects.toThrow('Precisa do PIN de um gerente');
    const r = await api.estornarCompra('c1', 'engano', '9999');
    expect(r.avisos).toEqual([]);
    expect((await api.listarCompras())[0]!.situacao).toBe('estornada');
    expect((await api.conferirNota(XML)).jaLancadaEm).toBeNull();
  });
});
