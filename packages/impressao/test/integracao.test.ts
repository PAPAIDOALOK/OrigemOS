import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Contexto, Insumo, Pessoa, Produto } from '@origem/core';
import {
  definirCategoriasCozinha, driverNodeSqlite, executarComando, migrar, registrarEntrada, repo, type SqlDriver,
} from '@origem/db';
import { processarFila, reimprimir } from '../src';

const AGORA = '2026-11-28T20:00:00Z';
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});
const garcom: Autor = { pessoa: pessoa(), gerente: null, origem: 'celular', aparelho: 'cel-1' };
const gerente = pessoa({ id: 'gil', nome: 'Gil', gerente: true });

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'vodka', lojaId: 'L1', nome: 'Vodka', unidade: 'ml', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarProduto(db, {
    id: 'p-copao', lojaId: 'L1', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2000, codigo: null, faixasPreco: [], combo: null, promocao: null,
    ficha: { fixos: [], grupos: [{ id: 'g-dest', nome: 'Destilado', min: 1, max: 1, opcoes: [
      { id: 'o-vodka', nome: 'Vodka Smirnoff', componentes: [{ insumoId: 'vodka', quantidade: 100 }], acrescimoCentavos: 0 },
    ] }] }, ativo: true, atualizadoEm: AGORA,
  } satisfies Produto);
  registrarEntrada(db, { insumoId: 'vodka', embalagem: null, quantidade: 1000, custoTotalCentavos: 1000 }, ctx());
  definirCategoriasCozinha(db, 'L1', ['Drinks']);
  db.run(
    `INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel) VALUES ('cz', 'L1', 'Cozinha', 'rede', 'x', 80, 'cozinha')`,
  );
});

describe('payload real do @origem/db renderizado pela fila', () => {
  it('pedido e cancelamento saem com produto, escolhas e observação', async () => {
    executarComando(db, { tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 57, balcao: false }, garcom, ctx());
    executarComando(db, {
      tipo: 'lancar', comandaId: 'c1', loteId: 'lote1',
      itens: [{ id: 'i1', produtoId: 'p-copao', quantidade: 2, escolhas: { 'g-dest': ['o-vodka'] }, observacao: 'bem gelado', escolhasCombo: null }],
    }, garcom, ctx());

    const enviados: string[] = [];
    const transportes = () => ({ enviar: async (b: Uint8Array) => { enviados.push(Buffer.from(b).toString('latin1')); } });
    expect(await processarFila(db, transportes)).toEqual({ impressos: 1, erros: 0 });
    expect(enviados[0]).toContain('CARTAO 57');
    expect(enviados[0]).toContain('2x Copao');
    expect(enviados[0]).toContain('- Vodka Smirnoff');
    expect(enviados[0]).toContain('OBS: bem gelado');

    // reimprimir não solta o item: cancelar continua exigindo o gerente
    reimprimir(db, 'lote1');
    const cancelar = { tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'cliente desistiu' } as const;
    expect(() => executarComando(db, cancelar, garcom, ctx())).toThrow('Precisa do PIN de um gerente');
    executarComando(db, cancelar, { ...garcom, gerente }, ctx());

    expect(await processarFila(db, transportes)).toEqual({ impressos: 2, erros: 0 });
    const aviso = enviados.at(-1)!;
    expect(aviso).toContain('CANCELADO');
    expect(aviso).toContain('2x Copao');
    expect(aviso).toContain('Motivo: cliente desistiu');
  });
});
