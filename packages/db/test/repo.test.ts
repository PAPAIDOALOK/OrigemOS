import { beforeEach, describe, expect, it } from 'vitest';
import { calcularSaldos } from '@origem/core';
import type { Insumo, Movimento, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '../src';

const insumo = (over: Partial<Insumo> = {}): Insumo => ({
  id: 'vodka', lojaId: 'L1', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000,
  embalagens: [{ nome: 'caixa', fator: 12 }], estoqueMinimo: 2.5, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'drink', lojaId: 'L1', nome: 'Drink', categoria: 'Bar', precoCentavos: 2500, codigo: null,
  faixasPreco: [{ aPartirDe: 3, precoUnitarioCentavos: 2200 }],
  ficha: {
    fixos: [{ insumoId: 'vodka', quantidade: 50 }],
    grupos: [{ id: 'g1', nome: 'Mix', min: 1, max: 1, opcoes: [{ id: 'o1', nome: 'Tônica', componentes: [{ insumoId: 'tonica', quantidade: 1 }], acrescimoCentavos: 100 }] }],
  },
  combo: null, promocao: null, ativo: false, atualizadoEm: '2026-01-02T00:00:00Z', ...over,
});
const mov = (id: string, insumoId: string, parte: 'principal' | 'aberta', quantidade: number, over: Partial<Movimento> = {}): Movimento => ({
  id, lojaId: 'L1', insumoId, parte, quantidade, tipo: 'venda', custoUnitarioCentavos: null, custoTotalCentavos: null,
  referencia: null, aparelho: 'caixa-1', criadoEm: '2026-01-01T00:00:00Z', ...over,
});

let db: SqlDriver;
beforeEach(() => { db = driverNodeSqlite(':memory:'); migrar(db); });

describe('repo', () => {
  it('migrar duas vezes não falha', () => {
    expect(() => migrar(db)).not.toThrow();
  });

  it('salva e lista insumo (upsert, JSON e booleanos)', () => {
    repo.salvarInsumo(db, insumo());
    repo.salvarInsumo(db, insumo({ nome: 'Vodka 2', ativo: false }));
    repo.salvarInsumo(db, insumo({ id: 'outra', lojaId: 'L2' }));
    const r = repo.listarInsumos(db, 'L1');
    expect(r).toEqual([insumo({ nome: 'Vodka 2', ativo: false })]);
  });

  it('salva e lista produto', () => {
    repo.salvarProduto(db, produto());
    expect(repo.listarProdutos(db, 'L1')).toEqual([produto()]);
    repo.salvarProduto(db, produto({ codigo: 'X1', ativo: true }));
    expect(repo.listarProdutos(db, 'L1')).toEqual([produto({ codigo: 'X1', ativo: true })]);
  });

  it('inserirMovimentos com mesmo id 2x entra uma vez', () => {
    const m = mov('m1', 'vodka', 'principal', 5);
    expect(repo.inserirMovimentos(db, [m])).toBe(1);
    expect(repo.inserirMovimentos(db, [m])).toBe(0);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })).toEqual([m]);
  });

  it('listarMovimentos filtra', () => {
    repo.inserirMovimentos(db, [
      mov('a', 'vodka', 'principal', 5, { tipo: 'entrada', criadoEm: '2026-01-01T00:00:00Z', referencia: 'r1' }),
      mov('b', 'vodka', 'principal', -1, { criadoEm: '2026-01-02T00:00:00Z', referencia: 'r2' }),
      mov('c', 'copo', 'principal', -1, { criadoEm: '2026-01-03T00:00:00Z', referencia: 'r2' }),
      mov('d', 'vodka', 'principal', 1, { lojaId: 'L2' }),
    ]);
    const ids = (f: Parameters<typeof repo.listarMovimentos>[1]) => repo.listarMovimentos(db, f).map((m) => m.id);
    expect(ids({ lojaId: 'L1' })).toEqual(['a', 'b', 'c']);
    expect(ids({ lojaId: 'L1', insumoId: 'vodka' })).toEqual(['a', 'b']);
    expect(ids({ lojaId: 'L1', tipo: 'entrada' })).toEqual(['a']);
    expect(ids({ lojaId: 'L1', referencia: 'r2' })).toEqual(['b', 'c']);
    expect(ids({ lojaId: 'L1', de: '2026-01-02T00:00:00Z', ate: '2026-01-02T00:00:00Z' })).toEqual(['b']);
  });

  it('listarMovimentos com limite/offset pagina do mais recente para o mais antigo', () => {
    repo.inserirMovimentos(db, [
      mov('a', 'vodka', 'principal', 1, { criadoEm: '2026-01-01T00:00:00Z' }),
      mov('b', 'vodka', 'principal', 1, { criadoEm: '2026-01-03T00:00:00Z' }),
      mov('c', 'vodka', 'principal', 1, { criadoEm: '2026-01-02T00:00:00Z' }),
      mov('d', 'vodka', 'principal', 1, { criadoEm: '2026-01-03T00:00:00Z' }), // empate: o inserido depois vem antes
      mov('e', 'copo', 'principal', 1, { criadoEm: '2026-01-04T00:00:00Z' }),
    ]);
    const ids = (f: Parameters<typeof repo.listarMovimentos>[1]) => repo.listarMovimentos(db, f).map((m) => m.id);
    expect(ids({ lojaId: 'L1', limite: 2 })).toEqual(['e', 'd']);
    expect(ids({ lojaId: 'L1', limite: 2, offset: 2 })).toEqual(['b', 'c']);
    expect(ids({ lojaId: 'L1', limite: 2, offset: 4 })).toEqual(['a']);
    expect(ids({ lojaId: 'L1', insumoId: 'vodka', limite: 10, de: '2026-01-02T00:00:00Z' })).toEqual(['d', 'b', 'c']);
    expect(ids({ lojaId: 'L1' })).toEqual(['a', 'c', 'b', 'd', 'e']); // sem limite: cronológico
  });

  it('buscarProduto acha por id e loja', () => {
    repo.salvarProduto(db, produto());
    expect(repo.buscarProduto(db, 'L1', 'drink')).toEqual(produto());
    expect(repo.buscarProduto(db, 'L2', 'drink')).toBeUndefined();
    expect(repo.buscarProduto(db, 'L1', 'x')).toBeUndefined();
  });

  it('saldos filtra por insumoIds', () => {
    repo.inserirMovimentos(db, [mov('m1', 'a', 'principal', 5), mov('m2', 'b', 'principal', 3), mov('m3', 'b', 'aberta', 7)]);
    expect([...repo.saldos(db, 'L1', ['b']).keys()]).toEqual(['b']);
    expect(repo.saldos(db, 'L1', ['b']).get('b')).toEqual({ insumoId: 'b', principal: 3, abertaMl: 7 });
    expect(repo.saldos(db, 'L1', []).size).toBe(0);
    expect(repo.saldos(db, 'L1').size).toBe(2);
  });

  it('saldos bate com calcularSaldos', () => {
    const ms = [
      mov('1', 'vodka', 'principal', 5, { tipo: 'entrada' }), mov('2', 'vodka', 'principal', -1, { tipo: 'abertura_garrafa' }),
      mov('3', 'vodka', 'aberta', 1000, { tipo: 'abertura_garrafa' }), mov('4', 'vodka', 'aberta', -50.5),
      mov('5', 'copo', 'principal', 10, { tipo: 'entrada' }), mov('6', 'copo', 'principal', -1),
      mov('7', 'copo', 'principal', 99, { lojaId: 'L2' }),
    ];
    repo.inserirMovimentos(db, ms);
    const esperado = calcularSaldos(ms.filter((m) => m.lojaId === 'L1'));
    expect(repo.saldos(db, 'L1')).toEqual(esperado);
  });

  it('pendentesSync e marcarSincronizados', () => {
    repo.inserirMovimentos(db, [mov('a', 'x', 'principal', 1), mov('b', 'x', 'principal', 1), mov('c', 'x', 'principal', 1)]);
    expect(repo.pendentesSync(db, 2).map((m) => m.id)).toEqual(['a', 'b']);
    repo.marcarSincronizados(db, ['a', 'b']);
    expect(repo.pendentesSync(db, 10).map((m) => m.id)).toEqual(['c']);
    expect(() => repo.marcarSincronizados(db, [])).not.toThrow();
  });

  it('cadastrosAlteradosDesde é estrito', () => {
    repo.salvarInsumo(db, insumo({ atualizadoEm: '2026-01-01T00:00:00Z' }));
    repo.salvarProduto(db, produto({ atualizadoEm: '2026-01-02T00:00:00Z' }));
    const r = repo.cadastrosAlteradosDesde(db, '2026-01-01T00:00:00Z');
    expect(r.insumos).toEqual([]);
    expect(r.produtos.map((p) => p.id)).toEqual(['drink']);
  });
});

describe('transaction', () => {
  it('commit e rollback', () => {
    repo.inserirMovimentos(db, [mov('a', 'x', 'principal', 1)]);
    expect(() => db.transaction(() => { db.run("INSERT INTO movimentos (id, loja_id, insumo_id, parte, quantidade, tipo, aparelho, criado_em) VALUES ('b','L1','x','principal',1,'venda','c','2026-01-01')"); throw new Error('boom'); })).toThrow('boom');
    expect(repo.listarMovimentos(db, { lojaId: 'L1' }).map((m) => m.id)).toEqual(['a']);
  });
  it('inserirMovimentos é atômico', () => {
    const ok = mov('ok', 'x', 'principal', 1);
    const ruim = { ...mov('ruim', 'x', 'principal', 1), aparelho: null } as unknown as Movimento;
    expect(() => repo.inserirMovimentos(db, [ok, ruim])).toThrow();
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })).toEqual([]);
  });
  it('aninhada participa da transação externa', () => {
    db.transaction(() => {
      db.transaction(() => repo.inserirMovimentos(db, [mov('i', 'x', 'principal', 1)]));
      repo.inserirMovimentos(db, [mov('o', 'x', 'principal', 1)]);
    });
    expect(repo.listarMovimentos(db, { lojaId: 'L1' }).map((m) => m.id)).toEqual(['i', 'o']);
  });
  it('erro na interna desfaz a externa', () => {
    expect(() => db.transaction(() => {
      repo.inserirMovimentos(db, [mov('o', 'x', 'principal', 1)]);
      db.transaction(() => { throw new Error('interna'); });
    })).toThrow('interna');
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })).toEqual([]);
    expect(db.transaction(() => 7)).toBe(7);
  });
});
