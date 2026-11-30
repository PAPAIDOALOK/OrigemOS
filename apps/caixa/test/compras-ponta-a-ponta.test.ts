// Fornecedores e compras de ponta a ponta com a API real e banco em memória: insumos, nota do fixture a prazo, 1ª parcela paga
// com dinheiro do caixa (a gaveta cai), perfil do fornecedor, estorno do pagamento e da compra (estoque e custo voltam), e a
// subida do fornecedor, dos códigos e dos eventos para uma nuvem falsa. Os valores esperados saem do fixture e das entradas.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { custoMedio, lerNfe, type Insumo, type Movimento } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type LancamentoCompra, type LinhaEvento, type SqlDriver } from '@origem/db';
import { sincronizar, type Cadastros, type Remoto } from '@origem/sync';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { semearPessoas } from './fixtures/pessoas';

const LOJA = 'origem';
const AGORA = '2026-11-29T20:00:00.000Z';
const XML = readFileSync(resolve(__dirname, '../../../packages/core/test/fixtures/nfe-exemplo.xml'), 'utf-8');
const NOTA = lerNfe(XML);

// entradas do teste
const TROCO_CENTAVOS = 200000;
const COCA_INICIAL = { quantidade: 12, custoTotalCentavos: 3600 };
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'x', lojaId: LOJA, nome: 'X', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const coca = insumo({ id: 'coca', nome: 'Coca lata', embalagens: [{ nome: 'CX12', fator: 12 }] });
const cerveja = insumo({ id: 'cerveja', nome: 'Brahma 600', embalagens: [{ nome: 'CX24', fator: 24 }] });
const LIGACAO: Record<string, { insumoId: string | null; embalagem: string | null }> = {
  '1001': { insumoId: 'coca', embalagem: 'CX12' },
  '2002': { insumoId: null, embalagem: null },
  '3003': { insumoId: 'cerveja', embalagem: 'CX24' },
};
const PARCELA_1 = NOTA.duplicatas[0]!.valorCentavos;
const PARCELA_2 = NOTA.duplicatas[1]!.valorCentavos;

const lancamento: LancamentoCompra = {
  compraId: 'compra-1', fornecedorId: null, numeroPedido: null, dataEntrada: '2026-11-29',
  nota: { chave: NOTA.chave, numero: NOTA.numero, serie: NOTA.serie, emitidaEm: NOTA.emitidaEm },
  emitente: NOTA.emitente,
  itens: NOTA.itens.map((i) => ({
    ...LIGACAO[i.codigo]!, quantidade: i.quantidade, custoTotalCentavos: i.custoCentavos, descricao: i.descricao, codigoNota: i.codigo, ean: i.ean,
  })),
  pagamento: { tipo: 'a_prazo', parcelas: NOTA.duplicatas.map((d, k) => ({ numero: k + 1, vencimento: d.vencimento, valorCentavos: d.valorCentavos })) },
  aprender: [{ tipo: 'ean', codigo: NOTA.itens[0]!.ean!, insumoId: 'coca', embalagem: 'CX12' }],
};

/** Nuvem falsa que só guarda o que sobe. */
function remotoFalso() {
  const guardado = { fornecedores: [] as Cadastros['fornecedores'], codigos: [] as Cadastros['codigosInsumo'], eventos: [] as LinhaEvento[] };
  const remoto: Remoto = {
    async enviarMovimentos(_: Movimento[]) {},
    async enviarCadastros(c) { guardado.fornecedores.push(...c.fornecedores); guardado.codigos.push(...c.codigosInsumo); },
    async buscarCadastrosDesde(cursor) {
      return { insumos: [], produtos: [], regrasLeveN: [], configsLoja: [], clientes: [], fornecedores: [], codigosInsumo: [], cursor };
    },
    async buscarMovimentos() { return []; },
    async enviarEventos(linhas) { guardado.eventos.push(...linhas); },
    async baixarEventos() { return []; },
  };
  return { remoto, guardado };
}

let db: SqlDriver;
let api: ApiCaixa;
const saldo = (id: string) => repo.saldos(db, LOJA).get(id)?.principal ?? 0;
const custo = (id: string) => custoMedio(repo.listarMovimentos(db, { lojaId: LOJA, insumoId: id, tipo: 'entrada' }), id);

beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  api = criarApi(db, { lojaId: LOJA, aparelho: 'caixa-pc' });
  await api.entrarOperador('9999'); // gerente
  await api.salvarInsumo(coca);
  await api.salvarInsumo(cerveja);
  await api.registrarEntrada({ insumoId: 'coca', embalagem: null, ...COCA_INICIAL });
  await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 'sessao-1', trocoCentavos: TROCO_CENTAVOS });
});

describe('fornecedores e compras de ponta a ponta', () => {
  it('lança a nota a prazo, paga com dinheiro do caixa, confere o perfil, estorna o pagamento e a compra e sobe tudo para a nuvem', async () => {
    const cocaAntes = { saldo: saldo('coca'), custo: custo('coca') };
    expect(saldo('cerveja')).toBe(0);

    // ---- confere a nota (nada conhecido ainda) e lança a prazo ----
    const antes = await api.conferirNota(XML);
    expect(antes).toMatchObject({ fornecedor: null, ligacoes: [null, null, null], jaLancadaEm: null });
    const { compra } = await api.lancarCompra(lancamento);
    expect(compra).toMatchObject({ compraId: 'compra-1', situacao: 'a_prazo' });
    const fornecedorId = compra.fornecedorId!;
    const qtdCoca = NOTA.itens[0]!.quantidade * 12;
    expect(saldo('coca')).toBe(cocaAntes.saldo + qtdCoca);
    expect(saldo('cerveja')).toBe(NOTA.itens[2]!.quantidade * 24);
    expect(custo('coca')).toBeCloseTo((COCA_INICIAL.custoTotalCentavos + NOTA.itens[0]!.custoCentavos) / (COCA_INICIAL.quantidade + qtdCoca), 10);
    expect((await api.conferirNota(XML)).jaLancadaEm).not.toBeNull();
    await expect(api.lancarCompra({ ...lancamento, compraId: 'compra-2' })).rejects.toThrow('Esta nota já foi lançada em');

    // ---- paga a 1ª parcela com dinheiro do caixa: a gaveta cai ----
    expect((await api.sessaoAberta())!.esperadoDinheiroCentavos).toBe(TROCO_CENTAVOS);
    await api.pagarConta({ pagamentoId: 'pg-1', compraId: 'compra-1', parcela: 1, valorCentavos: PARCELA_1, forma: 'dinheiro_caixa', pagoEm: '2026-11-29' });
    expect((await api.sessaoAberta())!.esperadoDinheiroCentavos).toBe(TROCO_CENTAVOS - PARCELA_1);

    // ---- perfil do fornecedor: só a 2ª parcela a pagar ----
    expect(await api.aPagarPorFornecedor()).toMatchObject([{ fornecedorId, saldoCentavos: PARCELA_2 }]);
    const perfil = await api.perfilFornecedor(fornecedorId);
    expect(perfil.fornecedor.cnpj).toBe(NOTA.emitente.cnpj);
    expect(perfil.contas.filter((c) => c.saldoCentavos > 0).map((c) => [c.parcela, c.saldoCentavos])).toEqual([[2, PARCELA_2]]);
    expect(perfil.compras).toMatchObject([{ compraId: 'compra-1' }]);

    // ---- estorna o pagamento (a gaveta volta) e a compra (estoque e custo como no início) ----
    await api.estornarPagamentoConta('pg-1', 'engano', '9999');
    expect((await api.sessaoAberta())!.esperadoDinheiroCentavos).toBe(TROCO_CENTAVOS);
    expect(await api.aPagarPorFornecedor()).toMatchObject([{ fornecedorId, saldoCentavos: PARCELA_1 + PARCELA_2 }]);
    const r = await api.estornarCompra('compra-1', 'nota errada', '9999');
    expect(r.avisos).toEqual([]);
    expect(saldo('coca')).toBe(cocaAntes.saldo);
    expect(saldo('cerveja')).toBe(0);
    expect(custo('coca')).toBe(cocaAntes.custo);
    expect(await api.aPagarPorFornecedor()).toEqual([]);
    expect((await api.listarCompras())[0]).toMatchObject({ compraId: 'compra-1', situacao: 'estornada' });
    expect((await api.conferirNota(XML)).jaLancadaEm).toBeNull();
    // o código do EAN aprendido continua valendo
    expect(await api.acharCodigoBarras(NOTA.itens[0]!.ean!)).toMatchObject({ insumoId: 'coca', embalagem: 'CX12' });

    // ---- sync: fornecedor, código e eventos sobem; uma segunda rodada não repete ----
    const { remoto, guardado } = remotoFalso();
    const rodada = await sincronizar(db, remoto, AGORA);
    expect(rodada.erro).toBeNull();
    expect(guardado.fornecedores.map((f) => f.id)).toEqual([fornecedorId]);
    expect(guardado.codigos).toMatchObject([{ tipo: 'ean', codigo: NOTA.itens[0]!.ean, insumoId: 'coca' }]);
    expect(guardado.eventos.map((e) => e.tipo)).toEqual(
      expect.arrayContaining(['compra_lancada', 'conta_paga', 'conta_pagamento_estornado', 'compra_estornada']),
    );
    const subidos = guardado.eventos.length;
    await sincronizar(db, remoto, AGORA);
    expect(guardado.eventos).toHaveLength(subidos);
  });
});
