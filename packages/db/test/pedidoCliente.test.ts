import { beforeEach, describe, expect, it } from 'vitest';
import { CLIENTE_QR, estadoComanda, type Autor, type Comando, type Contexto, type Insumo, type Pessoa, type Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '../src';
import {
  avancarPedido, comandasAbertas, eventosDaComanda, executarComando, executarComandoCaixa, lerComanda,
} from '../src/comandas';
import { esgotadoNoCardapio, MSG_CAIXA_FECHADO, receberPedidoCliente, statusPedidoCliente, type PedidoCliente } from '../src/pedidoCliente';
import { conferirPin, definirCategoriasCozinha, listarPessoas, salvarMesa, salvarPessoa } from '../src/pessoas';

const AGORA = '2026-12-09T20:00:00Z';
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const exec = (cmd: Comando, autor: Autor = caixa) => executarComando(db, cmd, autor, ctx());
const abrirCaixa = () => executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
const entrada = (insumoId: string, quantidade: number) => repo.inserirMovimentos(db, [{
  id: `mov${++n}`, lojaId: 'L1', insumoId, parte: 'principal', quantidade, tipo: 'entrada',
  custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 'teste', aparelho: 'caixa-1', criadoEm: AGORA,
}]);

let seq = 0;
const pedido = (over: Partial<PedidoCliente> = {}): PedidoCliente => ({
  pedidoId: `pedido-${String(++seq).padStart(6, '0')}`,
  itens: [{ produtoId: 'p-batata', quantidade: 1 }], totalVistoCentavos: 3000, nome: 'João', ...over,
});
const balcao = { tipo: 'balcao' } as const;
const receber = (p: PedidoCliente, alvo: Parameters<typeof receberPedidoCliente>[1] = balcao) =>
  receberPedidoCliente(db, alvo, p, 'cardapio:192.168.0.20', ctx());
const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};
const contar = (tabela: string, onde = '1 = 1'): number =>
  db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${onde}`)!.n;
/** nada do pedido ficou: nem comanda, nem lançamento, nem baixa, nem papel na cozinha, nem a chave de repetição */
const nadaGravado = () => {
  expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);
  expect(contar('movimentos', "tipo = 'venda'")).toBe(0);
  expect(contar('fila_impressao')).toBe(0);
  expect(contar('comandos_executados', "id LIKE 'cliente:%'")).toBe(0);
};

beforeEach(() => {
  n = 0;
  seq = 0;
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
  salvarMesa(db, { id: 'm4', lojaId: 'L1', numero: 4, nome: null, ativo: true, atualizadoEm: AGORA });
  salvarMesa(db, { id: 'm5', lojaId: 'L1', numero: 5, nome: null, ativo: true, atualizadoEm: AGORA });
  definirCategoriasCozinha(db, 'L1', ['Porções']);
  abrirCaixa();
});

describe('Review Focus 1: o preço do celular nunca vale', () => {
  it('total certo: entra pelo comando de sempre, com o preço do caixa e o Cliente (QR) como autor', () => {
    const r = receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 2 }, { produtoId: 'p-cerveja', quantidade: 1, observacao: ' bem gelada ' }], totalVistoCentavos: 6800 }));
    expect(r).toMatchObject({ jaExecutado: false, numeroCozinha: 1 });
    const eventos = eventosDaComanda(db, 'L1', r.comandaId);
    expect(eventos.map((e) => e.tipo)).toEqual(['comanda_aberta', 'itens_lancados']);
    expect(eventos.every((e) => e.pessoaId === 'cliente-qr' && e.aparelho === 'cardapio:192.168.0.20')).toBe(true);
    expect(eventos[1]).toMatchObject({ loteId: r.loteId, numeroCozinha: 1 });
    const itens = (eventos[1] as Extract<typeof eventos[number], { tipo: 'itens_lancados' }>).itens;
    expect(itens.map((i) => i.observacao)).toEqual(['', 'bem gelada']);
    expect(itens[0]!.retrato.precoBaseCentavos).toBe(3000);
    // a baixa e o papel da cozinha de sempre
    expect(contar('movimentos', "tipo = 'venda'")).toBeGreaterThan(0);
    expect(contar('fila_impressao')).toBe(1);
  });

  it('total diferente do recalculado: recusa com o nome do produto e nada é gravado', () => {
    const msg = erro(() => receber(pedido({ totalVistoCentavos: 2500 })));
    expect(msg).toBe('O preço de Batata frita mudou: confira a sacola');
    nadaGravado();
  });

  it('preço que mudou entre ver e enviar também recusa, e o mesmo pedido volta a valer com o total novo', () => {
    const p = pedido();
    repo.salvarProduto(db, produto({
      id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3500,
      ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
    }));
    expect(erro(() => receber(p))).toBe('O preço de Batata frita mudou: confira a sacola');
    nadaGravado();
    expect(receber({ ...p, totalVistoCentavos: 3500 }).jaExecutado).toBe(false);
  });

  it('o corpo não traz preço: um campo de preço a mais é ignorado', () => {
    const p = { ...pedido(), itens: [{ produtoId: 'p-batata', quantidade: 1, precoCentavos: 1 }] } as unknown as PedidoCliente;
    const r = receber(p);
    expect(eventosDaComanda(db, 'L1', r.comandaId)[1]).toMatchObject({ itens: [{ retrato: { precoBaseCentavos: 3000 } }] });
  });
});

describe('Review Focus 2: esgotou ou não está no cardápio', () => {
  it('esgotou entre ver e enviar: recusa o pedido inteiro, mesmo com outro item bom', () => {
    entrada('cerveja', -10);
    const msg = erro(() => receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 1 }, { produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 3800 })));
    expect(msg).toBe('Cerveja acabou: tire da sacola');
    nadaGravado();
  });

  it('pedir mais do que tem também é esgotado (a soma das linhas do mesmo produto vale)', () => {
    entrada('cerveja', -7); // sobram 3
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 2 }, { produtoId: 'p-cerveja', quantidade: 2 }], totalVistoCentavos: 3200 }))))
      .toBe('Cerveja acabou: tire da sacola');
    nadaGravado();
    expect(receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 3 }], totalVistoCentavos: 2400 })).jaExecutado).toBe(false);
  });

  it('combo esgota pelo "dá para montar" (a regra do Esgotado das Promoções)', () => {
    repo.salvarProduto(db, produto({
      id: 'p-combo', nome: 'Combo cerveja', categoria: 'Bar', precoCentavos: 700,
      ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p-cerveja', quantidade: 2 }], utensilios: [] },
    }));
    entrada('cerveja', -7); // sobram 3: dá para 1 combo
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-combo', quantidade: 2 }], totalVistoCentavos: 1400 }))))
      .toBe('Combo cerveja acabou: tire da sacola');
    nadaGravado();
  });

  it('inativo, por peso e inexistente: não está no cardápio, e nada é gravado', () => {
    repo.salvarProduto(db, produto({ id: 'p-velho', nome: 'Velho', ativo: false }));
    repo.salvarProduto(db, produto({
      id: 'p-kg', nome: 'Picanha kg', precoCentavos: 9000,
      ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 1, balancaId: null } },
    }));
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-velho', quantidade: 1 }] })))).toBe('Velho não está no cardápio');
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-kg', quantidade: 1 }] })))).toBe('Picanha kg não está no cardápio');
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'nao-existe', quantidade: 1 }] })))).toBe('Este produto não está no cardápio');
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-velho', quantidade: 1 }] }), { tipo: 'mesa', mesaId: 'm4' }))).toBe('Velho não está no cardápio');
    nadaGravado();
  });

  it('pedido sem itens, quantidade quebrada ou id curto é recusado', () => {
    expect(erro(() => receber(pedido({ itens: [] })))).toBe('Confira o pedido e tente de novo');
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 1.5 }] })))).toBe('Confira o pedido e tente de novo');
    expect(erro(() => receber(pedido({ pedidoId: 'a' })))).toBe('Confira o pedido e tente de novo');
    nadaGravado();
  });
});

describe('Review Focus 3: a origem cliente só abre e lança', () => {
  const cliente: Autor = { pessoa: { ...CLIENTE_QR, lojaId: 'L1' }, gerente: null, origem: 'cliente', aparelho: 'cardapio:10.0.0.9' };

  it('repetir o mesmo pedido não duplica: devolve o que já foi gravado', () => {
    const p = pedido();
    const a = receber(p);
    const b = receber(p);
    expect(b).toEqual({ ...a, jaExecutado: true });
    expect(contar('eventos', "tipo = 'itens_lancados'")).toBe(1);
    expect(contar('eventos', "tipo = 'comanda_aberta'")).toBe(1);
    expect(contar('fila_impressao')).toBe(1);
  });

  it('pagar, fechar, cancelar item, desconto e status são recusados (mesmo com a comanda do cliente)', () => {
    const { comandaId, loteId } = receber(pedido());
    const item = (lerComanda(db, 'L1', comandaId)!).itens[0]!;
    const recusar = (cmd: Comando) => expect(erro(() => executarComando(db, cmd, cliente, ctx()))).toBe('Só o caixa pode fazer isso');
    recusar({ tipo: 'pagar', comandaId, pagamentoId: 'pg1', forma: 'pix', valorCentavos: 3000, recebidoCentavos: null, itens: [] });
    recusar({ tipo: 'fechar', comandaId });
    recusar({ tipo: 'cancelar_item', comandaId, itemId: item.id, motivo: 'x' });
    recusar({ tipo: 'aplicar_desconto', comandaId, descontoId: 'd1', alvo: 'conta', itemId: null, modo: 'reais', valor: 100, motivo: 'x' });
    recusar({ tipo: 'mudar_status_pedido', comandaId, loteId, status: 'finalizado' });
    recusar({ tipo: 'renomear', comandaId, nome: 'Outro' });
    recusar({ tipo: 'cancelar_comanda', comandaId, motivo: 'x' });
    expect(lerComanda(db, 'L1', comandaId)).toMatchObject({ situacao: 'aberta', pagamentos: [] });
  });

  it('um pedidoId que já é lote de outro lançamento não passa por repetido', () => {
    const { comandaId } = receber(pedido());
    const lote = (eventosDaComanda(db, 'L1', comandaId)[1] as { loteId: string }).loteId;
    exec({ tipo: 'abrir', comandaId: 'cx', mesaId: 'm4', cartao: null });
    exec({ tipo: 'lancar', comandaId: 'cx', loteId: 'lote-caixa', itens: [{ id: 'ix', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    expect(erro(() => receber(pedido({ pedidoId: 'lote-caixa', itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 })))).toBe('Confira o pedido e tente de novo');
    expect(lote).toBeTruthy();
  });
});

describe('Review Focus 4: mesa, balcão e caixa fechado', () => {
  it('caixa fechado: recusa e nada é gravado', () => {
    executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 10000 }, caixa, ctx(), 'fecha-1');
    expect(MSG_CAIXA_FECHADO).toBe('O caixa está fechado agora');
    expect(erro(() => receber(pedido()))).toBe('O caixa está fechado agora');
    expect(erro(() => receber(pedido(), { tipo: 'mesa', mesaId: 'm4' }))).toBe('O caixa está fechado agora');
    nadaGravado();
  });

  it('mesa sem comanda: abre uma com qr mesa e lança nela', () => {
    const r = receber(pedido(), { tipo: 'mesa', mesaId: 'm4' });
    const c = lerComanda(db, 'L1', r.comandaId)!;
    expect(c).toMatchObject({ mesaId: 'm4', qr: 'mesa', balcao: false, nome: null, situacao: 'aberta' });
    expect(c.itens).toHaveLength(1);
  });

  it('mesa com duas comandas abertas: o pedido cai na aberta primeiro, sem abrir outra', () => {
    exec({ tipo: 'abrir', comandaId: 'ca', mesaId: 'm4', cartao: null });
    exec({ tipo: 'abrir', comandaId: 'cb', mesaId: 'm4', cartao: null });
    const r = receber(pedido(), { tipo: 'mesa', mesaId: 'm4' });
    expect(r.comandaId).toBe('ca');
    expect(lerComanda(db, 'L1', 'ca')!.itens).toHaveLength(1);
    expect(lerComanda(db, 'L1', 'cb')!.itens).toHaveLength(0);
    expect(comandasAbertas(db, 'L1')).toHaveLength(2);
  });

  it('mesa com itens: o total conferido é o do pedido, não o da conta toda', () => {
    exec({ tipo: 'abrir', comandaId: 'ca', mesaId: 'm4', cartao: null });
    receber(pedido(), { tipo: 'mesa', mesaId: 'm4' });
    const r = receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 }), { tipo: 'mesa', mesaId: 'm4' });
    expect(r.comandaId).toBe('ca');
    expect(lerComanda(db, 'L1', 'ca')!.itens).toHaveLength(2);
  });

  it('mesa que não existe ou inativa: recusa', () => {
    salvarMesa(db, { id: 'm9', lojaId: 'L1', numero: 9, nome: null, ativo: false, atualizadoEm: AGORA });
    expect(erro(() => receber(pedido(), { tipo: 'mesa', mesaId: 'm9' }))).toBe('Mesa não encontrada');
    expect(erro(() => receber(pedido(), { tipo: 'mesa', mesaId: 'zzz' }))).toBe('Mesa não encontrada');
    nadaGravado();
  });

  it('balcão: abre a comanda balcão com o nome, o marcador qr e o celular do cliente', () => {
    const r = receber(pedido({ nome: '  Maria  ', telefone: '(11) 99999-8888' }));
    expect(lerComanda(db, 'L1', r.comandaId)).toMatchObject({
      balcao: true, nome: 'Maria', numeroNome: 1, qr: 'balcao', telefone: '(11) 99999-8888', mesaId: null,
    });
  });

  it('balcão sem telefone: a comanda fica sem o campo', () => {
    const c = lerComanda(db, 'L1', receber(pedido()).comandaId)!;
    expect(c.telefone).toBeUndefined();
  });

  it('balcão sem nome ou com nome grande: recusa e nada é gravado', () => {
    expect(erro(() => receber(pedido({ nome: '' })))).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro(() => receber(pedido({ nome: undefined })))).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro(() => receber(pedido({ nome: 'x'.repeat(41) })))).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro(() => receber(pedido({ telefone: 'abc' })))).toBe('Confira o número do celular');
    nadaGravado();
  });

  it('balcão: o nome repetido abre outra comanda com o número seguinte, sem recusar', () => {
    const a = receber(pedido({ nome: 'João' }));
    const b = receber(pedido({ nome: 'João' }));
    expect(b.comandaId).not.toBe(a.comandaId);
    expect(lerComanda(db, 'L1', a.comandaId)).toMatchObject({ nome: 'João', numeroNome: 1 });
    expect(lerComanda(db, 'L1', b.comandaId)).toMatchObject({ nome: 'João', numeroNome: 2 });
  });
});

describe('status do pedido no celular', () => {
  it('novo → recebido, em preparo, o depois do preparo → pronto, comanda fechada → retirado', () => {
    const r = receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 2 }], totalVistoCentavos: 6000 }));
    const status = () => statusPedidoCliente(db, 'L1', r.loteId);
    expect(status()).toEqual({ numero: 1, status: 'recebido', itens: [{ nome: 'Batata frita', quantidade: 2 }] });
    avancarPedido(db, 'L1', 1, caixa, ctx(), 'av1');
    expect(status()!.status).toBe('em_preparo');
    avancarPedido(db, 'L1', 1, caixa, ctx(), 'av2'); // o balcão passa só por Em preparo: o que vem depois é Finalizado
    expect(status()!.status).toBe('pronto');
    exec({ tipo: 'pagar', comandaId: r.comandaId, pagamentoId: 'pg1', forma: 'pix', valorCentavos: 6000, recebidoCentavos: null, itens: [] });
    expect(status()!.status).toBe('pronto');
    exec({ tipo: 'fechar', comandaId: r.comandaId });
    expect(status()!.status).toBe('retirado');
  });

  it('na mesa, o depois do preparo é Em entrega (também pronto)', () => {
    const r = receber(pedido(), { tipo: 'mesa', mesaId: 'm5' });
    avancarPedido(db, 'L1', 1, caixa, ctx(), 'av1');
    avancarPedido(db, 'L1', 1, caixa, ctx(), 'av2');
    expect(statusPedidoCliente(db, 'L1', r.loteId)!.status).toBe('pronto');
  });

  it('todos os itens cancelados → cancelado', () => {
    const r = receber(pedido({ itens: [{ produtoId: 'p-batata', quantidade: 1 }, { produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 3800 }));
    for (const i of lerComanda(db, 'L1', r.comandaId)!.itens) {
      exec({ tipo: 'cancelar_item', comandaId: r.comandaId, itemId: i.id, motivo: 'acabou' });
    }
    expect(statusPedidoCliente(db, 'L1', r.loteId)!.status).toBe('cancelado');
  });

  it('pedido só de bebida (sem cozinha): sem número, recebido', () => {
    const r = receber(pedido({ itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 }));
    expect(r.numeroCozinha).toBeNull();
    expect(statusPedidoCliente(db, 'L1', r.loteId)).toMatchObject({ numero: null, status: 'recebido' });
  });

  it('lote que não veio do QR (garçom, caixa) ou que não existe: null', () => {
    exec({ tipo: 'abrir', comandaId: 'cx', mesaId: 'm4', cartao: null });
    exec({ tipo: 'lancar', comandaId: 'cx', loteId: 'lote-caixa', itens: [{ id: 'ix', produtoId: 'p-batata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    expect(statusPedidoCliente(db, 'L1', 'lote-caixa')).toBeNull();
    expect(statusPedidoCliente(db, 'L1', 'nao-existe-123')).toBeNull();
    expect(estadoComanda(eventosDaComanda(db, 'L1', 'cx')).qr).toBeUndefined();
  });
});

describe('Cliente (QR) nunca entra como pessoa', () => {
  it('não é gravada em pessoas, não aparece na Equipe e nenhum PIN a encontra', () => {
    receber(pedido());
    expect(contar('pessoas', "id = 'cliente-qr'")).toBe(0);
    expect(listarPessoas(db, 'L1').some((p) => p.id === 'cliente-qr')).toBe(false);
    for (const pin of ['0000', '1234', '123456']) expect(conferirPin(db, 'L1', pin)?.id).not.toBe('cliente-qr');
  });

  it('não dá para cadastrar uma pessoa com o id dela (nem com PIN)', () => {
    expect(() => salvarPessoa(db, pessoa({ id: 'cliente-qr', nome: 'Cliente (QR)' }), '1234')).toThrow('Esse cadastro é reservado');
    expect(conferirPin(db, 'L1', '1234')).toBeNull();
    expect(contar('pessoas', "id = 'cliente-qr'")).toBe(0);
  });
});

describe('Cliente (QR) recusado no login', () => {
  it('mesmo com uma linha de id cliente-qr e PIN válido na tabela, o PIN não entra', () => {
    salvarPessoa(db, pessoa({ id: 'x1', nome: 'Falso' }), '4321');
    expect(conferirPin(db, 'L1', '4321')?.id).toBe('x1');
    db.run("UPDATE pessoas SET id = 'cliente-qr' WHERE id = 'x1'");
    expect(conferirPin(db, 'L1', '4321')).toBeNull();
  });
});

describe('Cliente (online) é tratado como o Cliente (QR)', () => {
  it('não dá para cadastrar uma pessoa com o id dele, e o login recusa uma linha com esse id', () => {
    expect(() => salvarPessoa(db, pessoa({ id: 'cliente-online', nome: 'Cliente (online)' }), '1234')).toThrow('Esse cadastro é reservado');
    salvarPessoa(db, pessoa({ id: 'x2', nome: 'Falso' }), '4322');
    db.run("UPDATE pessoas SET id = 'cliente-online' WHERE id = 'x2'");
    expect(conferirPin(db, 'L1', '4322')).toBeNull();
  });
});

describe('ajustes: esgotado só com insumo controlado, preço por item e combos pelo QR', () => {
  it('insumo nunca controlado não esgota o produto; controlado com saldo 0 esgota', () => {
    repo.salvarInsumo(db, insumo({ id: 'novo', nome: 'Novo' }));
    repo.salvarProduto(db, produto({ id: 'p-novo', nome: 'Novo', ficha: { fixos: [{ insumoId: 'novo', quantidade: 1 }], grupos: [] } }));
    const p = repo.buscarProduto(db, 'L1', 'p-novo')!;
    expect(esgotadoNoCardapio(db, 'L1', p, 1)).toBe(false);
    expect(receber(pedido({ itens: [{ produtoId: 'p-novo', quantidade: 1 }], totalVistoCentavos: 800 })).jaExecutado).toBe(false);
    entrada('novo', 5);
    entrada('novo', -5); // controlado, saldo 0
    expect(esgotadoNoCardapio(db, 'L1', p, 1)).toBe(true);
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-novo', quantidade: 1 }], totalVistoCentavos: 800 })))).toBe('Novo acabou: tire da sacola');
  });

  it('combo com insumo nunca controlado não esgota', () => {
    repo.salvarInsumo(db, insumo({ id: 'novo', nome: 'Novo' }));
    repo.salvarProduto(db, produto({ id: 'p-novo', nome: 'Novo', ficha: { fixos: [{ insumoId: 'novo', quantidade: 1 }], grupos: [] } }));
    repo.salvarProduto(db, produto({ id: 'p-c', nome: 'Combo novo', ficha: { fixos: [], grupos: [] }, combo: { componentes: [{ produtoId: 'p-novo', quantidade: 1 }], utensilios: [] } }));
    expect(esgotadoNoCardapio(db, 'L1', repo.buscarProduto(db, 'L1', 'p-c')!, 3)).toBe(false);
  });

  it('dois itens em que só o 2º mudou de preço: cita o 2º e nada é gravado', () => {
    repo.salvarProduto(db, produto({ precoCentavos: 900 })); // a cerveja subiu depois de o celular ver R$ 8,00
    const msg = erro(() => receber(pedido({
      itens: [{ produtoId: 'p-batata', quantidade: 1, precoVistoCentavos: 3000 }, { produtoId: 'p-cerveja', quantidade: 1, precoVistoCentavos: 800 }],
      totalVistoCentavos: 3800,
    })));
    expect(msg).toBe('O preço de Cerveja mudou: confira a sacola');
    nadaGravado();
  });

  it('com o preço de cada unidade certo, o pedido entra', () => {
    const r = receber(pedido({
      itens: [{ produtoId: 'p-batata', quantidade: 2, precoVistoCentavos: 3000 }], totalVistoCentavos: 6000,
    }));
    expect(r.jaExecutado).toBe(false);
  });

  it('combo com escolhasCombo válidas entra; escolhas que não conferem são recusadas', () => {
    repo.salvarProduto(db, produto({
      id: 'p-combo', nome: 'Combo cerveja', precoCentavos: 1400, ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p-cerveja', quantidade: 2 }], utensilios: [] },
    }));
    const escolhasCombo = [{ produtoId: 'p-cerveja', escolhas: {} }, { produtoId: 'p-cerveja', escolhas: {} }];
    const r = receber(pedido({ itens: [{ produtoId: 'p-combo', quantidade: 1, escolhasCombo }], totalVistoCentavos: 1400 }));
    const lote = eventosDaComanda(db, 'L1', r.comandaId)[1] as { itens: { escolhasCombo: unknown }[] };
    expect(lote.itens[0]!.escolhasCombo).toEqual(escolhasCombo);
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-combo', quantidade: 1, escolhasCombo: escolhasCombo.slice(1) }], totalVistoCentavos: 1400 }))))
      .toBe('Escolhas do combo não conferem');
  });

  it('meio a meio com sabores entra, com o preço pelos sabores', () => {
    repo.salvarProduto(db, produto({ id: 'p-vinho', nome: 'Vinho', precoCentavos: 1200 }));
    repo.salvarProduto(db, produto({
      id: 'p-meio', nome: 'Meio a meio', categoria: 'Meio', precoCentavos: 0, ficha: { fixos: [], grupos: [],
        combinacao: { categorias: ['Bar'], partes: 2, preco: 'mais_cara', utensilios: [] } },
    }));
    const r = receber(pedido({ itens: [{ produtoId: 'p-meio', quantidade: 1, sabores: ['p-cerveja', 'p-vinho'] }], totalVistoCentavos: 1200 }));
    const lote = eventosDaComanda(db, 'L1', r.comandaId)[1] as { itens: { sabores: string[] }[] };
    expect(lote.itens[0]!.sabores).toEqual(['p-cerveja', 'p-vinho']);
  });
});

describe('correções: preço visto sem regras de quantidade e limites', () => {
  const lata = () => repo.salvarProduto(db, produto({ id: 'p-lata', nome: 'Lata', precoCentavos: 1000, ficha: { fixos: [], grupos: [] } }));
  const leveN = () => repo.salvarRegraLeveN(db, {
    id: 'r3', lojaId: 'L1', nome: 'Lata 3 por R$ 25', categorias: [], produtos: ['p-lata'], n: 3, precoGrupoCentavos: 2500,
    acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: AGORA,
  });
  const tresLatas = () => pedido({ itens: [{ produtoId: 'p-lata', quantidade: 3, precoVistoCentavos: 1000 }], totalVistoCentavos: 3000 });

  it('Leve N: 3 por R$ 25 com preço visto R$ 10 e total R$ 30 entra (o cliente paga menos)', () => {
    lata(); leveN();
    const r = receber(tresLatas());
    expect(r.jaExecutado).toBe(false);
    expect(contar('eventos', "tipo = 'itens_lancados'")).toBe(1);
  });

  it('Leve N na mesa que já tem 2 unidades: o mesmo pedido entra', () => {
    lata(); leveN();
    exec({ tipo: 'abrir', comandaId: 'ca', mesaId: 'm4', cartao: null });
    exec({ tipo: 'lancar', comandaId: 'ca', loteId: 'lote-ca', itens: [{ id: 'ia', produtoId: 'p-lata', quantidade: 2, escolhas: {}, observacao: '', escolhasCombo: null }] });
    expect(receber(tresLatas(), { tipo: 'mesa', mesaId: 'm4' }).comandaId).toBe('ca');
  });

  it('o total maior que o visto ainda recusa', () => {
    lata();
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 3 }], totalVistoCentavos: 2900 })))).toBe('O preço de Lata mudou: confira a sacola');
    nadaGravado();
  });

  it('preço por item: o que desceu desde que o cliente viu é aceito, o que subiu é recusado', () => {
    lata();
    expect(receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 1, precoVistoCentavos: 1200 }], totalVistoCentavos: 1200 })).jaExecutado).toBe(false);
    expect(erro(() => receber(pedido({ pedidoId: 'ped-outro', itens: [{ produtoId: 'p-lata', quantidade: 1, precoVistoCentavos: 900 }], totalVistoCentavos: 1200 }))))
      .toBe('O preço de Lata mudou: confira a sacola');
  });

  it('promoção que mudou: recusa e cita o item', () => {
    repo.salvarProduto(db, produto({ id: 'p-lata', nome: 'Lata', precoCentavos: 1000, ficha: { fixos: [], grupos: [] },
      promocao: { precoCentavos: 600, inicio: '2026-12-01T00:00:00Z', fim: '2026-12-31T00:00:00Z' } }));
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 1, precoVistoCentavos: 500 }], totalVistoCentavos: 700 }))))
      .toBe('O preço de Lata mudou: confira a sacola');
    nadaGravado();
    expect(receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 1, precoVistoCentavos: 600 }], totalVistoCentavos: 600 })).jaExecutado).toBe(false);
  });

  it('limites: 30 unidades, 40 linhas, observação de 140 letras, nome de 1 a 40; nada é gravado', () => {
    lata();
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 31 }], totalVistoCentavos: 31000 })))).toBe('No máximo 30 unidades por pedido');
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 20 }, { produtoId: 'p-lata', quantidade: 11 }], totalVistoCentavos: 31000 })))).toBe('No máximo 30 unidades por pedido');
    expect(erro(() => receber(pedido({ itens: Array.from({ length: 41 }, () => ({ produtoId: 'p-lata', quantidade: 1 })), totalVistoCentavos: 41000 })))).toBe('No máximo 40 itens por pedido');
    expect(erro(() => receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 1, observacao: 'x'.repeat(141) }], totalVistoCentavos: 1000 })))).toBe('Observação com no máximo 140 letras');
    expect(erro(() => receber(pedido({ nome: '   ' })))).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro(() => receber(pedido({ nome: 'y'.repeat(41) })))).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro(() => receber(pedido({ itens: [null as never] })))).toBe('Confira o pedido e tente de novo');
    nadaGravado();
    expect(receber(pedido({ itens: [{ produtoId: 'p-lata', quantidade: 30, observacao: 'x'.repeat(140) }], totalVistoCentavos: 30000 })).jaExecutado).toBe(false);
  });
});
