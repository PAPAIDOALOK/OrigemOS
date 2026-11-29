// Clientes e fiado de ponta a ponta: cadastro pelo caixa, garçom lança no celular, caixa vincula o cliente, metade em pix e
// metade em fiado, fecha, recebe o fiado em dinheiro, e confere saldo, histórico, perfil e caixa. Banco SQLite real em arquivo,
// servidor real em porta 0. Todo valor esperado sai dos preços do cardápio e das entradas do teste.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Cliente, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, salvarMesa, type SqlDriver } from '@origem/db';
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
const TROCO_INICIAL_CENTAVOS = 5000;
const QUANTIDADE = 4;
const AGORA = '2026-11-29T20:00:00.000Z';
const rita: Cliente = {
  id: 'cli-rita', lojaId: LOJA, nome: 'Rita Alves', telefone: '11912345678', email: null, aniversarioDia: null, aniversarioMes: null,
  tipoDocumento: null, documento: null, razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '',
  atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: AGORA,
};

let pasta: string;
let db: SqlDriver;
let srv: ServidorLoja;
let base: string;

beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'origem-clientes-pap-'));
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

describe('cliente, fiado e recebimento', () => {
  it('cadastra, lança no celular, divide pix e fiado, fecha, recebe o fiado e confere tudo', async () => {
    const copao = achar('Copao GIN');
    salvarMesa(db, { id: 'mesa-7', lojaId: LOJA, numero: 7, nome: null, ativo: true, atualizadoEm: AGORA });

    // ---- caixa: gerente entra, cadastra o cliente pelo IPC e abre o caixa; aprova o celular ----
    const api = criarApi(db, { lojaId: LOJA, aparelho: 'caixa-pc' });
    await api.entrarOperador('9999');
    await api.salvarCliente(rita);
    expect((await api.listarClientes()).map((c) => c.id)).toEqual([rita.id]);
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 'sessao-1', trocoCentavos: TROCO_INICIAL_CENTAVOS });
    const pedido = await chamar('POST', '/api/aparelho', { nome: 'Celular da Ana' });
    await api.aprovarAparelho(pedido.json.aparelhoId, 'Celular da Ana');
    const entrada = await chamar('POST', '/api/entrar', { pin: '1234' }, { 'x-aparelho': `${pedido.json.aparelhoId}:${pedido.json.token}` });
    const cel = { 'x-aparelho': `${pedido.json.aparelhoId}:${pedido.json.token}`, authorization: `Bearer ${entrada.json.sessaoToken}` };
    const comando = (c: unknown) => chamar('POST', '/api/comando', { comando: c }, cel);

    // ---- celular: o garçom abre a mesa e lança ----
    expect((await comando({ tipo: 'abrir', comandaId: 'c-mesa7', mesaId: 'mesa-7', cartao: null })).status).toBe(200);
    const lancado = await comando({
      tipo: 'lancar', comandaId: 'c-mesa7', loteId: 'lote-1',
      itens: [{ id: 'i-copoes', produtoId: copao.id, quantidade: QUANTIDADE, escolhas: {}, observacao: '' }],
    });
    expect(lancado.status).toBe(200);

    // ---- celular não lança fiado nem vincula cliente (só o caixa) ----
    const total = QUANTIDADE * copao.precoCentavos;
    const fiadoDoCelular = await comando({
      tipo: 'pagar', comandaId: 'c-mesa7', pagamentoId: 'pg-celular', forma: 'fiado', valorCentavos: total, recebidoCentavos: null,
      itens: [], devedor: { tipo: 'cliente', id: rita.id },
    });
    expect(fiadoDoCelular).toEqual({ status: 422, json: { erro: 'Só o caixa pode fazer isso' } });
    const vinculoDoCelular = await comando({ tipo: 'vincular_cliente', comandaId: 'c-mesa7', clienteId: rita.id });
    expect(vinculoDoCelular).toEqual({ status: 422, json: { erro: 'Só o caixa pode fazer isso' } });
    expect((await api.lerComanda('c-mesa7'))!.clienteId).toBeNull();
    expect((await api.contaDe('c-mesa7')).pagoCentavos).toBe(0);

    // ---- caixa: vincula o cliente e divide a conta: metade em pix, metade em fiado ----
    await api.executarComando({ tipo: 'vincular_cliente', comandaId: 'c-mesa7', clienteId: rita.id });
    const conta = await api.contaDe('c-mesa7');
    expect(conta.totalCentavos).toBe(total);
    const metadePix = Math.floor(conta.restanteCentavos / 2);
    const metadeFiado = conta.restanteCentavos - metadePix;
    await api.executarComando({ tipo: 'pagar', comandaId: 'c-mesa7', pagamentoId: 'pg-pix', forma: 'pix', valorCentavos: metadePix, recebidoCentavos: null, itens: [] });
    await api.executarComando({
      tipo: 'pagar', comandaId: 'c-mesa7', pagamentoId: 'pg-fiado', forma: 'fiado', valorCentavos: metadeFiado, recebidoCentavos: null,
      itens: [], devedor: { tipo: 'cliente', id: rita.id },
    });
    expect((await api.contaDe('c-mesa7')).restanteCentavos).toBe(0);
    await api.executarComando({ tipo: 'fechar', comandaId: 'c-mesa7' });
    expect((await api.lerComanda('c-mesa7'))!.situacao).toBe('fechada');

    // ---- o cliente aparece devendo a metade a prazo ----
    expect(await api.devedores()).toEqual([{ clienteId: rita.id, devidoCentavos: metadeFiado }]);
    let perfil = await api.perfilCliente(rita.id);
    expect(perfil.fiado).toMatchObject({ devidoCentavos: metadeFiado, recebidoCentavos: 0 });
    expect(perfil.fiado.comprasAPrazo).toMatchObject([{ comandaId: 'c-mesa7', valorCentavos: metadeFiado, quitadoCentavos: 0 }]);

    // ---- caixa: o cliente volta e paga o fiado em dinheiro, na mesma sessão ----
    await api.executarComandoCaixa({
      tipo: 'receber_fiado', recebimentoId: 'rec-1', devedor: { tipo: 'cliente', id: rita.id }, valorCentavos: metadeFiado, forma: 'dinheiro', observacao: '',
    });

    // ---- saldo zerado, histórico com a compra, números do perfil ----
    expect(await api.devedores()).toEqual([]);
    perfil = await api.perfilCliente(rita.id);
    expect(perfil.fiado).toMatchObject({ devidoCentavos: 0, recebidoCentavos: metadeFiado });
    expect(perfil.fiado.comprasAPrazo).toMatchObject([{ comandaId: 'c-mesa7', valorCentavos: metadeFiado, quitadoCentavos: metadeFiado }]);
    expect(perfil.compras).toMatchObject([{ comandaId: 'c-mesa7', totalCentavos: total, aPrazo: true }]);
    expect(perfil.compras[0]!.formas).toEqual(expect.arrayContaining(['pix', 'fiado']));
    expect(perfil.numeros).toMatchObject({ totalGastoCentavos: total, ticketMedioCentavos: total, itemFavorito: copao.nome });

    // ---- fecha o caixa: o fiado recebido em dinheiro entra no esperado em dinheiro; o fiado lançado não ----
    const esperado = TROCO_INICIAL_CENTAVOS + metadeFiado;
    const fechado = await api.executarComandoCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: esperado });
    expect(fechado.resumo).toMatchObject({
      fechada: true, trocoCentavos: TROCO_INICIAL_CENTAVOS, esperadoDinheiroCentavos: esperado, diferencaCentavos: 0,
    });
    expect(fechado.resumo.porForma).toMatchObject({ pix: metadePix, fiado: metadeFiado });
    expect(await api.devedores()).toEqual([]);
  });
});
