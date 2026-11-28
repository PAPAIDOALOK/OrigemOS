// Fluxo completo da loja: o celular abre a mesa e lança, o caixa transfere, divide, recebe, fecha a mesa e fecha o caixa.
// Banco SQLite real em arquivo, servidor real em porta 0 e o cardápio real. Todo valor esperado sai dos preços do cardápio.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dividirIgual, type Evento, type Insumo, type Produto } from '@origem/core';
import {
  definirCategoriasCozinha, driverNodeSqlite, migrar, repo, salvarImpressora, salvarMesa, type SqlDriver,
} from '@origem/db';
import { processarFila, type Transporte } from '@origem/impressao';
import { criarApi, semearCardapio } from '../src/main/api';
import { iniciarServidor, type ServidorLoja } from '../src/main/servidor';
import { semearPessoas } from './fixtures/pessoas';

const LOJA = 'origem';
const cardapio = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'dados', 'cardapio-origem.json'), 'utf8')) as Produto[];
const achar = (nome: string): Produto => {
  const p = cardapio.find((x) => x.nome === nome);
  if (!p) throw new Error(`Produto ${nome} não está no cardápio`);
  return p;
};

// entradas do teste (não são resultados esperados)
const FAIXA_A_PARTIR_DE = 6;
const PRECO_FAIXA_CENTAVOS = 400;
const ESTOQUE_INICIAL_LATAS = 24;
const CUSTO_LATA_CENTAVOS = 300;
const TROCO_INICIAL_CENTAVOS = 5000;
const NOTA_RECEBIDA_CENTAVOS = 2000;
const CARTAO = 57;

let pasta: string;
let db: SqlDriver;
let srv: ServidorLoja;
let base: string;

beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'origem-ponta-a-ponta-'));
  db = driverNodeSqlite(join(pasta, 'origem.db'));
  migrar(db);
  semearCardapio(db, cardapio, LOJA);
  semearPessoas(db);
  srv = await iniciarServidor({ db, lojaId: LOJA, porta: 0, pastaGarcom: join(pasta, 'sem-garcom'), host: '127.0.0.1', aoMudar: () => {} });
  base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
});
afterAll(async () => {
  await srv.parar();
  db.close();
  rmSync(pasta, { recursive: true, force: true });
});

async function chamar(metodo: string, caminho: string, corpo?: unknown, cab: Record<string, string> = {}) {
  const r = await fetch(base + caminho, {
    method: metodo, headers: { 'content-type': 'application/json', ...cab }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, json: (await r.json()) as any };
}

describe('da mesa ao fechamento do caixa', () => {
  it('mesa 4 + cartão 57, cozinha, faixa, transferência, divisão, troco e fechamento', async () => {
    // ---- cardápio: lata com faixa e ficha de 1 lata; copão na cozinha; Bebidas não imprime ----
    const lataBase = achar('Coca cola lata 350ml');
    const copao = achar('Copao GIN');
    const lataInsumo: Insumo = {
      id: 'ins-lata', lojaId: LOJA, nome: 'Lata Coca 350ml', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-11-28T00:00:00.000Z',
    };
    const lata: Produto = {
      ...lataBase, faixasPreco: [{ aPartirDe: FAIXA_A_PARTIR_DE, precoUnitarioCentavos: PRECO_FAIXA_CENTAVOS }],
      ficha: { fixos: [{ insumoId: lataInsumo.id, quantidade: 1 }], grupos: [] },
    };
    repo.salvarInsumo(db, lataInsumo);
    repo.salvarProduto(db, lata);
    definirCategoriasCozinha(db, LOJA, [copao.categoria]);
    expect(lata.categoria).not.toBe(copao.categoria);
    salvarMesa(db, { id: 'mesa-4', lojaId: LOJA, numero: 4, nome: null, ativo: true, atualizadoEm: '2026-11-28T00:00:00.000Z' });
    salvarImpressora(db, { id: 'imp-cozinha', lojaId: LOJA, nome: 'Cozinha', tipo: 'rede', endereco: '10.0.0.9', largura: 80, papel: 'cozinha', gaveta: false });
    const impressoes: Uint8Array[] = [];
    const transporte: Transporte = { enviar: async (bytes) => { impressoes.push(bytes); } };

    // ---- caixa: operador gerente por PIN, entrada de estoque, abre o caixa, aprova o celular ----
    const api = criarApi(db, { lojaId: LOJA, aparelho: 'caixa-pc' });
    await api.entrarOperador('9999');
    await api.registrarEntrada({
      insumoId: lataInsumo.id, embalagem: null, quantidade: ESTOQUE_INICIAL_LATAS,
      custoTotalCentavos: ESTOQUE_INICIAL_LATAS * CUSTO_LATA_CENTAVOS,
    });
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 'sessao-1', trocoCentavos: TROCO_INICIAL_CENTAVOS });

    const pedido = await chamar('POST', '/api/aparelho', { nome: 'Celular da Ana' });
    expect(pedido.status).toBe(200);
    await api.aprovarAparelho(pedido.json.aparelhoId, 'Celular da Ana');
    const entrada = await chamar('POST', '/api/entrar', { pin: '1234' }, { 'x-aparelho': `${pedido.json.aparelhoId}:${pedido.json.token}` });
    expect(entrada.status).toBe(200);
    const cel = { 'x-aparelho': `${pedido.json.aparelhoId}:${pedido.json.token}`, authorization: `Bearer ${entrada.json.sessaoToken}` };
    const comando = (c: unknown) => chamar('POST', '/api/comando', { comando: c }, cel);

    // ---- celular: abre a mesa 4 e lança 2 + 4 latas (dois lotes) e 1 copão ----
    expect((await comando({ tipo: 'abrir', comandaId: 'c-mesa4', mesaId: 'mesa-4', cartao: null })).status).toBe(200);
    const item = (id: string, produto: Produto, quantidade: number) => ({ id, produtoId: produto.id, quantidade, escolhas: {}, observacao: '' });
    expect((await comando({ tipo: 'lancar', comandaId: 'c-mesa4', loteId: 'lote-1', itens: [item('i-2-latas', lata, 2)] })).status).toBe(200);
    expect((await comando({
      tipo: 'lancar', comandaId: 'c-mesa4', loteId: 'lote-2', itens: [item('i-4-latas', lata, 4), item('i-copao', copao, 1)],
    })).status).toBe(200);

    // cozinha: um único pedido, só com o copão (Bebidas não imprime)
    expect(await processarFila(db, () => transporte)).toEqual({ impressos: 1, erros: 0 });
    expect(impressoes).toHaveLength(1);
    const fila = await api.filaImpressao();
    expect(fila).toHaveLength(1);
    expect(fila[0]!.papel).toBe('cozinha');
    expect(fila[0]!.conteudo).toMatchObject({ tipo: 'pedido', itens: [{ produto: copao.nome, quantidade: 1 }] });

    // faixa: 2 + 4 = 6 latas na mesma comanda, todas a preço de faixa
    const lancadas = 2 + 4;
    expect(lancadas).toBeGreaterThanOrEqual(FAIXA_A_PARTIR_DE);
    let mesa4 = await api.contaDe('c-mesa4');
    expect(mesa4.linhas.find((l) => l.itemId === 'i-2-latas')!.precoUnitarioCentavos).toBe(PRECO_FAIXA_CENTAVOS);
    expect(mesa4.totalCentavos).toBe(lancadas * PRECO_FAIXA_CENTAVOS + copao.precoCentavos);

    // ---- caixa: abre o cartão 57 e transfere 1 lata da mesa; as duas contas se recalculam ----
    await api.executarComando({ tipo: 'abrir', comandaId: 'c-cartao57', mesaId: null, cartao: CARTAO });
    await api.executarComando({
      tipo: 'transferir', comandaId: 'c-mesa4', paraComandaId: 'c-cartao57', itens: [{ itemId: 'i-2-latas', quantidade: 1, novoItemId: 'i-lata-cartao' }],
    });
    mesa4 = await api.contaDe('c-mesa4');
    const cartao57 = await api.contaDe('c-cartao57');
    const naMesa = lancadas - 1; // 5 < 6: perdeu a faixa, volta ao preço base
    expect(naMesa).toBeLessThan(FAIXA_A_PARTIR_DE);
    expect(mesa4.totalCentavos).toBe(naMesa * lata.precoCentavos + copao.precoCentavos);
    expect(cartao57.totalCentavos).toBe(1 * lata.precoCentavos);

    // ---- caixa: divide o restante da mesa por 2; uma parte no Pix, a outra em dinheiro com troco ----
    const [parteA, parteB] = dividirIgual(mesa4.restanteCentavos, 2) as [number, number];
    expect(parteA + parteB).toBe(mesa4.totalCentavos);
    const pix = await api.executarComando({ tipo: 'pagar', comandaId: 'c-mesa4', pagamentoId: 'pg-pix', forma: 'pix', valorCentavos: parteA, recebidoCentavos: null, itens: [] });
    expect(pix.eventos[0]).toMatchObject({ tipo: 'pagamento', forma: 'pix', valorCentavos: parteA });
    const dinheiro = await api.executarComando({
      tipo: 'pagar', comandaId: 'c-mesa4', pagamentoId: 'pg-dinheiro', forma: 'dinheiro', valorCentavos: parteB,
      recebidoCentavos: NOTA_RECEBIDA_CENTAVOS, itens: [],
    });
    expect(dinheiro.eventos[0]).toMatchObject({ tipo: 'pagamento', forma: 'dinheiro', valorCentavos: parteB, recebidoCentavos: NOTA_RECEBIDA_CENTAVOS });
    const trocoDevolvido = NOTA_RECEBIDA_CENTAVOS - parteB;
    expect(trocoDevolvido).toBeGreaterThan(0);
    expect((await api.contaDe('c-mesa4')).restanteCentavos).toBe(0);

    // ---- caixa: fecha a mesa 4; o cartão 57 paga no débito e fecha ----
    await api.executarComando({ tipo: 'fechar', comandaId: 'c-mesa4' });
    expect((await api.lerComanda('c-mesa4'))!.situacao).toBe('fechada');
    const debito = cartao57.restanteCentavos;
    await api.executarComando({ tipo: 'pagar', comandaId: 'c-cartao57', pagamentoId: 'pg-debito', forma: 'debito', valorCentavos: debito, recebidoCentavos: null, itens: [] });
    await api.executarComando({ tipo: 'fechar', comandaId: 'c-cartao57' });
    expect(await api.comandasAbertas()).toEqual([]);

    // ---- fecha o caixa: o troco devolvido não entra no esperado em dinheiro ----
    const esperado = TROCO_INICIAL_CENTAVOS + parteB;
    const fechado = await api.executarComandoCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: esperado });
    expect(fechado.resumo).toMatchObject({
      fechada: true, trocoCentavos: TROCO_INICIAL_CENTAVOS, esperadoDinheiroCentavos: esperado,
      contadoDinheiroCentavos: esperado, diferencaCentavos: 0, sangriasCentavos: 0, suprimentosCentavos: 0,
      porForma: { dinheiro: parteB, pix: parteA, debito, credito: 0, fiado: 0 },
    });
    expect(await api.sessaoAberta()).toBeNull();

    // ---- estoque: cada lata lançada baixou 1; a transferência e os pagamentos não mexem ----
    const [saldoLata] = repo.saldos(db, LOJA, [lataInsumo.id]).values();
    expect(saldoLata!.principal).toBe(ESTOQUE_INICIAL_LATAS - lancadas);

    // ---- sincronização: eventos e movimentos ficaram pendentes de envio ----
    const eventos = repo.eventosPendentes(db, 1000);
    const porTipo: Partial<Record<Evento['tipo'], number>> = {};
    for (const e of eventos) porTipo[e.tipo as Evento['tipo']] = (porTipo[e.tipo as Evento['tipo']] ?? 0) + 1;
    expect(porTipo).toEqual({
      caixa_aberto: 1, comanda_aberta: 2, itens_lancados: 2,
      itens_transferidos: 2, // uma cópia na origem e outra no destino
      pagamento: 3, comanda_fechada: 2, caixa_fechado: 1,
    });
    expect(repo.pendentesSync(db, 1000).length).toBeGreaterThan(0);
  });
});
