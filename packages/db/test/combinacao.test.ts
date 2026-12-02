import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Comando, Contexto, Insumo, ItemLancadoEntrada, Pessoa, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, registrarEntrada, repo, type SqlDriver } from '../src';
import { executarComando, lerComanda } from '../src/comandas';
import { definirCategoriasCozinha } from '../src/pessoas';

const AGORA = '2026-12-02T20:00:00Z';
const insumo = (id: string, unidade: Insumo['unidade'] = 'g'): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade, tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
});
const produto = (over: Partial<Produto> & { id: string }): Produto => ({
  lojaId: 'L1', nome: over.id, categoria: 'Porções', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa: Pessoa = { id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA };
const garcom: Autor = { pessoa, gerente: null, origem: 'celular', aparelho: 'cel-1' };

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const exec = (cmd: Comando) => executarComando(db, cmd, garcom, ctx());
const saldos = () => Object.fromEntries([...repo.saldos(db, 'L1')].map(([id, s]) => [id, s.principal]));
const fila = () => db.all<{ conteudo: Uint8Array; itens: string }>("SELECT conteudo, itens FROM fila_impressao WHERE papel = 'cozinha' ORDER BY rowid");
const conteudo = (c: Uint8Array) => JSON.parse(new TextDecoder().decode(c));
const item = (over: Partial<ItemLancadoEntrada> & { id: string }): ItemLancadoEntrada => ({
  produtoId: 'p-meio', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...over,
});
const lancar = (comandaId: string, loteId: string, itens: ItemLancadoEntrada[]) => exec({ tipo: 'lancar', comandaId, loteId, itens });

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  for (const i of [insumo('batata'), insumo('oleo', 'ml'), insumo('calabresa'), insumo('cebola'), insumo('caixinha', 'un')]) {
    repo.salvarInsumo(db, i);
    registrarEntrada(db, { insumoId: i.id, embalagem: null, quantidade: 1000, custoTotalCentavos: 1000 }, ctx());
  }
  repo.salvarProduto(db, produto({ id: 'p-batata', nome: 'Batata', precoCentavos: 3000,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 400 }, { insumoId: 'oleo', quantidade: 50 }], grupos: [] } }));
  repo.salvarProduto(db, produto({ id: 'p-calabresa', nome: 'Calabresa', precoCentavos: 3500,
    ficha: { fixos: [{ insumoId: 'calabresa', quantidade: 300 }, { insumoId: 'cebola', quantidade: 100 }], grupos: [] } }));
  repo.salvarProduto(db, produto({ id: 'p-meio', nome: 'Meio a meio', categoria: 'Combinações', precoCentavos: 0,
    ficha: { fixos: [{ insumoId: 'caixinha', quantidade: 1 }], grupos: [],
      combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] } } }));
  definirCategoriasCozinha(db, 'L1', ['Combinações']);
  exec({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 1 });
  exec({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: 2 });
});

describe('combinação no banco', () => {
  it('Review Focus 1: vender 1 baixa metade de cada sabor e a caixinha (referência = item)', () => {
    const r = lancar('c1', 'l1', [item({ id: 'i1', sabores: ['p-batata', 'p-calabresa'] })]);
    expect(r.avisos).toEqual([]);
    expect(saldos()).toEqual({ batata: 800, oleo: 975, calabresa: 850, cebola: 950, caixinha: 999 });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'i1' })).toHaveLength(5);
    // relançar o mesmo lote não baixa de novo
    lancar('c1', 'l1', [item({ id: 'i1', sabores: ['p-batata', 'p-calabresa'] })]);
    expect(saldos()).toMatchObject({ batata: 800, caixinha: 999 });
  });

  it('a cozinha recebe um texto de sabores por unidade', () => {
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 2, sabores: ['p-batata', 'p-calabresa', 'p-calabresa', 'p-batata'] })]);
    expect(conteudo(fila()[0]!.conteudo).itens).toEqual([{
      produto: 'Meio a meio', quantidade: 2, escolhas: [], observacao: '',
      sabores: ['½ Batata + ½ Calabresa', '½ Calabresa + ½ Batata'],
    }]);
  });

  it('cancelar o pedido pendente de parte transferida tira os sabores dela', () => {
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 2, sabores: ['p-batata', 'p-calabresa', 'p-calabresa', 'p-batata'] })]);
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'errado' });
    expect(conteudo(fila()[0]!.conteudo).itens[0]).toMatchObject({ quantidade: 1, sabores: ['½ Batata + ½ Calabresa'] });
  });

  it('Review Focus 5: transferir 1 de 2 e cancelar devolve exatamente o que a unidade dela baixou', () => {
    // a 2ª unidade tem outro par: a parte transferida tem sabores diferentes da que fica
    repo.salvarProduto(db, produto({ id: 'p-cebola', nome: 'Cebola', precoCentavos: 2000,
      ficha: { fixos: [{ insumoId: 'cebola', quantidade: 200 }], grupos: [] } }));
    lancar('c1', 'l2', [item({ id: 'i2', quantidade: 2, sabores: ['p-batata', 'p-calabresa', 'p-batata', 'p-cebola'] })]);
    expect(saldos()).toEqual({ batata: 600, oleo: 950, calabresa: 850, cebola: 850, caixinha: 998 });
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i2', quantidade: 1, novoItemId: 'i2b' }] });
    expect(lerComanda(db, 'L1', 'c2')!.itens[0]).toMatchObject({ sabores: ['p-batata', 'p-cebola'] });
    expect(lerComanda(db, 'L1', 'c1')!.itens[0]).toMatchObject({ sabores: ['p-batata', 'p-calabresa'] });

    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i2b', motivo: 'errado' });
    // volta ½ batata, ½ cebola e a caixinha; a calabresa não
    expect(saldos()).toEqual({ batata: 800, oleo: 975, calabresa: 850, cebola: 950, caixinha: 999 });
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i2', motivo: 'errado' });
    expect(saldos()).toEqual({ batata: 1000, oleo: 1000, calabresa: 1000, cebola: 1000, caixinha: 1000 });
  });

  it('celular antigo (sem sabores) recebe o erro e nada é gravado', () => {
    expect(() => lancar('c1', 'l1', [item({ id: 'i1' })])).toThrow('Escolha um sabor diferente para cada parte');
    expect(lerComanda(db, 'L1', 'c1')!.itens).toEqual([]);
    expect(saldos()).toMatchObject({ batata: 1000, caixinha: 1000 });
  });
});
