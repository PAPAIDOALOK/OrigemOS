import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Comando, Contexto, Insumo, Pessoa, PedidoOnlineNuvem, Produto } from '@origem/core';
import { estadoComanda } from '@origem/core';
import { configurarMinhaLoja, driverNodeSqlite, migrar, relatorioVendas, repo, type SqlDriver } from '../src';
import { eventosDaComanda, executarComando, executarComandoCaixa, lerComanda } from '../src/comandas';
import { desempenhoOnline, pedidosOnlineDaLoja, receberPedidoOnline, statusParaNuvem } from '../src/pedidoOnline';
import { definirCategoriasCozinha } from '../src/pessoas';
import { catalogoDoDono, categoriasDaLoja } from '../src/minhaLoja';

const AGORA = '2026-12-09T20:00:00.000Z';
const DE = '2026-12-01T03:00:00.000Z';
const ATE = '2027-01-01T03:00:00.000Z';
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa: Pessoa = { id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA };
const caixa: Autor = { pessoa, gerente: null, origem: 'caixa', aparelho: 'caixa-1' };

let db: SqlDriver;
let n = 0;
let agora = AGORA;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const gerente: Autor = { ...caixa, gerente: { ...pessoa, id: 'gil', nome: 'Gil', gerente: true } };
const exec = (cmd: Comando, autor: Autor = caixa) => executarComando(db, cmd, autor, ctx());
const abrirCaixa = () => executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
const entrada = (insumoId: string, quantidade: number) => repo.inserirMovimentos(db, [{
  id: `mov${++n}`, lojaId: 'L1', insumoId, parte: 'principal', quantidade, tipo: 'entrada',
  custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 'teste', aparelho: 'caixa-1', criadoEm: AGORA,
}]);

let seq = 0;
const pedido = (over: Partial<PedidoOnlineNuvem> = {}): PedidoOnlineNuvem => ({
  id: `nuvem-${++seq}`, numero: 100 + seq, criadoEm: agora, tipo: 'entrega', nome: 'João da Silva', telefone: '11999990000',
  endereco: { cep: '01001000', rua: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', referencia: '', lat: -23.5, lng: -46.6 },
  pagamento: { forma: 'pix', trocoParaCentavos: null }, taxaCentavos: 900, de: 'whatsapp',
  itens: [{ produtoId: 'p-batata', quantidade: 1 }], totalVistoCentavos: 3000, ...over,
});
const receber = (p: PedidoOnlineNuvem) => receberPedidoOnline(db, p, ctx());
const contar = (tabela: string, onde = '1 = 1'): number =>
  db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${onde}`)!.n;

beforeEach(() => {
  n = 0; seq = 0; agora = AGORA;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarInsumo(db, insumo({ id: 'batata', nome: 'Batata', unidade: 'g' }));
  repo.salvarProduto(db, produto({}));
  repo.salvarProduto(db, produto({
    id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
  }));
  entrada('cerveja', 10);
  entrada('batata', 3000);
  definirCategoriasCozinha(db, 'L1', ['Porções']);
  configurarMinhaLoja(db, { configId: 'ligar', parcial: { lojaOnlineLigada: true } }, gerente, ctx());
  abrirCaixa();
});

describe('receberPedidoOnline', () => {
  it('Entrega válida abre a comanda online, vai à cozinha e põe a taxa no total sem pôr no pedido da cozinha', () => {
    const p = pedido();
    const r = receber(p);
    expect(r).toMatchObject({ aceito: true, numeroCozinha: 1, jaExecutado: false });
    if (!r.aceito) throw new Error('recusou');
    const eventos = eventosDaComanda(db, 'L1', r.comandaId);
    expect(eventos.map((e) => e.tipo)).toEqual(['comanda_aberta', 'itens_lancados']);
    expect(eventos.every((e) => e.pessoaId === 'cliente-online')).toBe(true);
    const c = estadoComanda(eventos);
    expect(c.online).toMatchObject({ tipo: 'entrega', pedidoNuvemId: p.id, numero: p.numero, taxaCentavos: 900, telefone: '11999990000' });
    expect(c.nome).toBe('João da Silva');
    expect(c.qr).toBeUndefined();
    // a taxa é um item da comanda, fora da cozinha e sem estoque
    const lote = eventos[1]!;
    if (lote.tipo !== 'itens_lancados') throw new Error('lote');
    expect(lote.itens.map((i) => i.quantidade)).toEqual([1, 1]);
    expect(lote.itensPedido).toEqual([lote.itens[0]!.id]);
    expect(contar('fila_impressao')).toBe(1);
    expect(contar('movimentos', "tipo = 'venda'")).toBe(1);
    const lista = pedidosOnlineDaLoja(db, 'L1', DE);
    expect(lista).toEqual([{ comandaId: r.comandaId, pedidoNuvemId: p.id, numero: p.numero, criadoEm: AGORA, nome: 'João da Silva', tipo: 'entrega', totalCentavos: 3900, status: 'novo' }]);
  });

  it('Retirada sem taxa não cria o item da taxa', () => {
    const r = receber(pedido({ tipo: 'retirada', endereco: null, taxaCentavos: 0, totalVistoCentavos: 3000 }));
    if (!r.aceito) throw new Error('recusou');
    const c = lerComanda(db, 'L1', r.comandaId)!;
    expect(c.itens).toHaveLength(1);
    expect(c.online?.tipo).toBe('retirada');
  });

  it('Retirada com taxa é recusada e nada é gravado', () => {
    const r = receber(pedido({ tipo: 'retirada', endereco: null, taxaCentavos: 500 }));
    expect(r).toEqual({ aceito: false, motivo: 'Pedido inválido' });
    expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);
    expect(contar('comandos_executados', "id LIKE 'online:%'")).toBe(0);
  });

  it('o mesmo pedido de novo devolve jaExecutado e uma comanda só', () => {
    const p = pedido();
    const a = receber(p);
    const b = receber(p);
    expect(b).toMatchObject({ aceito: true, jaExecutado: true, numeroCozinha: 1 });
    if (!a.aceito || !b.aceito) throw new Error('recusou');
    expect(b.comandaId).toBe(a.comandaId);
    expect(contar('eventos', "tipo = 'comanda_aberta'")).toBe(1);
    expect(contar('fila_impressao')).toBe(1);
  });

  it('com o caixa fechado recusa e não grava nenhum evento nem a chave de repetição', () => {
    executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 10000 }, caixa, ctx());
    const antes = contar('eventos');
    const r = receber(pedido());
    expect(r).toEqual({ aceito: false, motivo: 'A loja fechou antes de aceitar o pedido' });
    expect(contar('eventos')).toBe(antes);
    expect(contar('comandos_executados', "id LIKE 'online:%'")).toBe(0);
    expect(contar('movimentos', "tipo = 'venda'")).toBe(0);
    expect(contar('fila_impressao')).toBe(0);
  });

  it('com a loja online desligada recusa com "A loja online foi desligada" e não grava nada', () => {
    configurarMinhaLoja(db, { configId: 'desligar', parcial: { lojaOnlineLigada: false } }, gerente, ctx());
    const antes = contar('eventos');
    expect(receber(pedido())).toEqual({ aceito: false, motivo: 'A loja online foi desligada' });
    expect(contar('eventos')).toBe(antes);
    expect(contar('comandos_executados', "id LIKE 'online:%'")).toBe(0);
  });

  it('pedido feito há mais de 30 min é recusado; com 30 min ainda entra', () => {
    const velho = pedido({ criadoEm: '2026-12-09T19:29:59.000Z' });
    expect(receber(velho)).toEqual({ aceito: false, motivo: 'O pedido demorou demais para chegar à loja' });
    expect(contar('comandos_executados', "id LIKE 'online:%'")).toBe(0);
    expect(receber(pedido({ criadoEm: '2026-12-09T19:30:00.000Z' }))).toMatchObject({ aceito: true });
  });

  it('o pedido já aceito, puxado de novo depois de desligar a loja, devolve a mesma comanda', () => {
    const p = pedido();
    const a = receber(p);
    configurarMinhaLoja(db, { configId: 'desligar', parcial: { lojaOnlineLigada: false } }, gerente, ctx());
    agora = '2026-12-09T21:00:00.000Z';
    const b = receber(p);
    expect(b).toMatchObject({ aceito: true, jaExecutado: true });
    if (!a.aceito || !b.aceito) throw new Error('recusou');
    expect(b.comandaId).toBe(a.comandaId);
  });

  it('item que ficou mais caro é recusado com a mensagem do QR; mais barato é aceito pelo preço novo', () => {
    const p = pedido({ itens: [{ produtoId: 'p-batata', quantidade: 1, precoVistoCentavos: 3000 }], totalVistoCentavos: 3000 });
    repo.salvarProduto(db, produto({ id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3500, ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] } }));
    expect(receber(p)).toEqual({ aceito: false, motivo: 'O preço de Batata frita mudou: confira a sacola' });
    expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);
    expect(contar('comandos_executados', "id LIKE 'online:%'")).toBe(0);

    repo.salvarProduto(db, produto({ id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 2500, ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] } }));
    const r = receber(p);
    if (!r.aceito) throw new Error(r.motivo);
    expect(pedidosOnlineDaLoja(db, 'L1', DE)[0]!.totalCentavos).toBe(2500 + 900);
  });

  it('item esgotado ou fora do ar é recusado', () => {
    expect(receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 11 }], totalVistoCentavos: 99999 })))
      .toEqual({ aceito: false, motivo: 'Batata frita acabou: tire da sacola' });
    repo.salvarProduto(db, produto({ id: 'p-cerveja', ativo: false }));
    expect(receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 })))
      .toEqual({ aceito: false, motivo: 'Cerveja não está no cardápio' });
    expect(contar('eventos', "pessoa_id = 'cliente-online'")).toBe(0);
  });

  it('item escondido da loja online (visibilidade) é recusado', () => {
    db.run(
      `INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em)
       VALUES ('ev-vis', 9999, 'L1', NULL, NULL, 'cardapio_visibilidade', '{"visId":"v1","produtoId":"p-cerveja","online":false}', 'bia', 'caixa-1', ?)`,
      [AGORA],
    );
    expect(receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 })))
      .toEqual({ aceito: false, motivo: 'Cerveja não está no cardápio' });
  });
});

describe('nome e taxa de entrega', () => {
  it('a comanda guarda o nome inteiro, até 60 letras', () => {
    const nome = 'Maria Aparecida de Souza e Silva Albuquerque Pereira Cavalcante';
    expect(nome.length).toBeGreaterThan(60);
    const n60 = nome.slice(0, 60).trim();
    const r = receber(pedido({ nome: `${n60}`.padEnd(60, 'x') }));
    if (!r.aceito) throw new Error(r.motivo);
    expect(lerComanda(db, 'L1', r.comandaId)!.nome).toHaveLength(60);
  });

  it('a taxa nunca vai para a cozinha, mesmo com a categoria dela marcada como da cozinha', () => {
    definirCategoriasCozinha(db, 'L1', ['Porções', 'Taxa de entrega']);
    const r = receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 }));
    if (!r.aceito) throw new Error(r.motivo);
    expect(r.numeroCozinha).toBeNull();
    expect(contar('fila_impressao')).toBe(0);
  });

  it('o cadastro da taxa volta ao fixo (inativo, sem ficha) antes de cada pedido', () => {
    receber(pedido());
    repo.salvarProduto(db, { ...repo.buscarProduto(db, 'L1', 'taxa-entrega')!, ativo: true, categoria: 'Porções', ficha: { fixos: [{ insumoId: 'batata', quantidade: 5 }], grupos: [] } });
    receber(pedido());
    expect(repo.buscarProduto(db, 'L1', 'taxa-entrega')).toMatchObject({ ativo: false, categoria: 'Taxa de entrega', ficha: { fixos: [], grupos: [] }, precoCentavos: 900 });
    // a segunda taxa não baixou estoque da batata
    expect(contar('movimentos', "tipo = 'venda' AND insumo_id = 'batata'")).toBe(2);
  });

  it('a taxa não aparece no catálogo do dono nem nas categorias da Minha loja', () => {
    receber(pedido());
    expect(catalogoDoDono(db, 'L1').map((x) => x.produtoId)).not.toContain('taxa-entrega');
    expect(JSON.stringify(categoriasDaLoja(db, 'L1'))).not.toContain('Taxa de entrega');
  });
});

describe('status para a nuvem', () => {
  it('reflete mudar_status_pedido e a comanda cancelada sai cancelado', () => {
    const a = receber(pedido());
    const b = receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 2 }], totalVistoCentavos: 6000 }));
    if (!a.aceito || !b.aceito) throw new Error('recusou');
    const pa = pedidosOnlineDaLoja(db, 'L1', DE);
    const idA = pa[0]!.pedidoNuvemId;
    const idB = pa[1]!.pedidoNuvemId;
    // `novo` ainda não vai à nuvem: ela segue em `recebido`
    expect(statusParaNuvem(db, 'L1', DE)).toEqual([]);
    exec({ tipo: 'mudar_status_pedido', comandaId: b.comandaId, loteId: idB, status: 'em_preparo' });
    expect(statusParaNuvem(db, 'L1', DE)).toEqual([{ pedidoNuvemId: idB, status: 'em_preparo' }]);
    exec({ tipo: 'mudar_status_pedido', comandaId: a.comandaId, loteId: idA, status: 'em_entrega' });
    exec({ tipo: 'cancelar_comanda', comandaId: b.comandaId, motivo: 'Cliente desistiu' }, gerente);
    expect(statusParaNuvem(db, 'L1', DE)).toEqual([
      { pedidoNuvemId: idA, status: 'em_entrega' }, { pedidoNuvemId: idB, status: 'cancelado' },
    ]);
    expect(pedidosOnlineDaLoja(db, 'L1', DE).map((x) => x.status)).toEqual(['em_entrega', 'cancelado']);
    // `desde` corta o que abriu antes
    expect(statusParaNuvem(db, 'L1', '2026-12-10T00:00:00.000Z')).toEqual([]);
  });

  it('comanda online fechada (paga) sai finalizado', () => {
    const a = receber(pedido());
    if (!a.aceito) throw new Error('recusou');
    const c = lerComanda(db, 'L1', a.comandaId)!;
    exec({ tipo: 'pagar', comandaId: a.comandaId, pagamentoId: 'pg1', forma: 'dinheiro', valorCentavos: 3900, recebidoCentavos: null, itens: c.itens.map((i) => ({ itemId: i.id, quantidade: i.quantidade })) });
    exec({ tipo: 'fechar', comandaId: a.comandaId });
    expect(statusParaNuvem(db, 'L1', DE)[0]!.status).toBe('finalizado');
  });
});

describe('desempenhoOnline', () => {
  const periodo = { de: DE, ate: ATE };

  it('sem pedidos: tudo zero (ticket médio 0)', () => {
    expect(desempenhoOnline(db, 'L1', periodo)).toEqual({ pedidos: 0, faturamentoCentavos: 0, ticketMedioCentavos: 0, porDia: [], maisVendidos: [], clientesQueVoltaram: 0 });
  });

  it('conta só as comandas online, com os totais recalculados, e ignora as canceladas', () => {
    // uma comanda de balcão comum não entra
    exec({ tipo: 'abrir', comandaId: 'balcao1', mesaId: null, cartao: null, nome: 'Zé' });
    exec({ tipo: 'lancar', comandaId: 'balcao1', loteId: 'lb', itens: [{ id: 'ib', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    // a nuvem viu 3000 + 900, mas o preço baixou: vale o que o caixa recalculou
    repo.salvarProduto(db, produto({ id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 2500, ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] } }));
    receber(pedido({ telefone: '11999990000' }));
    agora = '2026-12-10T20:00:00.000Z';
    receber(pedido({ tipo: 'retirada', endereco: null, taxaCentavos: 0, telefone: '11999990000', itens: [{ produtoId: 'p-cerveja', quantidade: 2 }], totalVistoCentavos: 1600 }));
    receber(pedido({ telefone: '11888880000', itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 }));
    const cancelada = receber(pedido({ telefone: '11888880000', itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 }));
    if (!cancelada.aceito) throw new Error('recusou');
    exec({ tipo: 'cancelar_comanda', comandaId: cancelada.comandaId, motivo: 'Desistiu' }, gerente);

    const d = desempenhoOnline(db, 'L1', periodo);
    // 2500+900, 1600, 800+900
    expect(d.pedidos).toBe(3);
    expect(d.faturamentoCentavos).toBe(3400 + 1600 + 1700);
    expect(d.ticketMedioCentavos).toBe(Math.round(6700 / 3));
    expect(d.porDia).toEqual([{ dia: '2026-12-09', centavos: 3400 }, { dia: '2026-12-10', centavos: 3300 }]);
    expect(d.maisVendidos).toEqual([{ nome: 'Cerveja', quantidade: 3 }, { nome: 'Batata frita', quantidade: 1 }]);
    // 11999990000 pediu 2 vezes; 11888880000 só 1 (a outra foi cancelada)
    expect(d.clientesQueVoltaram).toBe(1);
    // o período corta pelo dia em que a comanda abriu
    expect(desempenhoOnline(db, 'L1', { de: '2026-12-10T03:00:00.000Z', ate: ATE }).pedidos).toBe(2);
  });
});

describe('relatórios', () => {
  it('a porta Loja online soma o pedido online e o autor sai Cliente (online)', () => {
    const a = receber(pedido());
    if (!a.aceito) throw new Error('recusou');
    const c = lerComanda(db, 'L1', a.comandaId)!;
    exec({ tipo: 'pagar', comandaId: a.comandaId, pagamentoId: 'pg1', forma: 'dinheiro', valorCentavos: 3900, recebidoCentavos: null, itens: c.itens.map((i) => ({ itemId: i.id, quantidade: i.quantidade })) });
    exec({ tipo: 'fechar', comandaId: a.comandaId });
    // uma venda de balcão comum
    exec({ tipo: 'abrir', comandaId: 'b1', mesaId: null, cartao: null, nome: 'Zé' });
    exec({ tipo: 'lancar', comandaId: 'b1', loteId: 'lb', itens: [{ id: 'ib', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    exec({ tipo: 'pagar', comandaId: 'b1', pagamentoId: 'pg2', forma: 'dinheiro', valorCentavos: 800, recebidoCentavos: null, itens: [{ itemId: 'ib', quantidade: 1 }] });
    exec({ tipo: 'fechar', comandaId: 'b1' });

    const r = relatorioVendas(db, 'L1', DE, ATE);
    expect(r.porta).toEqual({ balcao: { valorCentavos: 800, vendas: 1 }, lojaOnline: { valorCentavos: 3900, pedidos: 1 } });
    expect(r.resumo.vendidoCentavos).toBe(4700);
    const venda = r.vendas.find((v) => v.comandaId === a.comandaId)!;
    expect(venda.tipo).toBe('entrega');
    expect(venda.itens.map((i) => r.nomes.pessoas[i.lancadoPor])).toEqual(['Cliente (online)', 'Cliente (online)']);
    expect(venda.itens.map((i) => r.nomes.produtos[i.produtoId])).toEqual(['Batata frita', 'Taxa de entrega']);
  });
});

