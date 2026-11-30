import { describe, expect, it } from 'vitest';
import {
  acharCodigo, driverNodeSqlite, listarClientes, listarFornecedores, migrar, MIGRACOES, repo, SCHEMA, VERSAO_SCHEMA,
} from '../src';

const versao = (db: ReturnType<typeof driverNodeSqlite>) => db.get<{ user_version: number }>('PRAGMA user_version')!.user_version;

describe('migrar (PRAGMA user_version)', () => {
  it('banco novo termina na versão mais recente', () => {
    const db = driverNodeSqlite(':memory:');
    migrar(db);
    expect(VERSAO_SCHEMA).toBe(MIGRACOES.length);
    expect(versao(db)).toBe(VERSAO_SCHEMA);
  });

  it('rodar migrar duas vezes não muda nada', () => {
    const db = driverNodeSqlite(':memory:');
    migrar(db);
    repo.inserirMovimentos(db, [{
      id: 'm1', lojaId: 'L1', insumoId: 'x', parte: 'principal', quantidade: 2, tipo: 'entrada',
      custoUnitarioCentavos: 0.5, custoTotalCentavos: 1, referencia: null, aparelho: 'a', criadoEm: '2026-01-01T00:00:00Z',
    }]);
    expect(() => migrar(db)).not.toThrow();
    expect(versao(db)).toBe(VERSAO_SCHEMA);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })).toHaveLength(1);
  });

  it('banco criado na v1 migra para a última e mantém os dados', () => {
    const db = driverNodeSqlite(':memory:');
    db.exec(SCHEMA);
    db.exec('PRAGMA user_version = 1');
    db.run(
      `INSERT INTO movimentos (id, loja_id, insumo_id, parte, quantidade, tipo, custo_unitario_centavos, referencia, aparelho, criado_em)
       VALUES ('e1', 'L1', 'cerveja', 'principal', 24, 'entrada', 250, NULL, 'a', '2026-01-01T00:00:00Z'),
              ('v1', 'L1', 'cerveja', 'principal', -1, 'venda', NULL, 'r', 'a', '2026-01-02T00:00:00Z')`,
    );
    migrar(db);
    expect(versao(db)).toBe(VERSAO_SCHEMA);
    const ms = repo.listarMovimentos(db, { lojaId: 'L1' });
    expect(ms.map((m) => [m.id, m.custoUnitarioCentavos, m.custoTotalCentavos])).toEqual([
      ['e1', 250, 6000],
      ['v1', null, null],
    ]);
    const idx = db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'movimentos'");
    expect(idx.map((i) => i.name)).toContain('idx_movimentos_loja_criado');
  });

  it('banco antigo sem versão (user_version 0, tabelas já criadas) também migra', () => {
    const db = driverNodeSqlite(':memory:');
    db.exec(SCHEMA);
    db.run(
      `INSERT INTO movimentos (id, loja_id, insumo_id, parte, quantidade, tipo, custo_unitario_centavos, aparelho, criado_em)
       VALUES ('e1', 'L1', 'gelo', 'principal', 10, 'entrada', 3, 'a', '2026-01-01T00:00:00Z')`,
    );
    migrar(db);
    expect(versao(db)).toBe(VERSAO_SCHEMA);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })[0]?.custoTotalCentavos).toBe(30);
  });
});

describe('migração v6', () => {
  it('banco na v5 com cliente migra para a v6 e mantém os dados', () => {
    const v5 = driverNodeSqlite(':memory:');
    for (const m of MIGRACOES.slice(0, 5)) v5.exec(m);
    v5.exec('PRAGMA user_version = 5');
    v5.run(
      `INSERT INTO clientes (id, loja_id, nome, telefone, atualizado_em) VALUES ('k1', 'L1', 'João', '11988881111', '2026-11-29T20:00:00Z')`,
    );
    migrar(v5);
    expect(VERSAO_SCHEMA).toBe(6);
    expect(versao(v5)).toBe(6);
    expect(listarClientes(v5, 'L1').map((c) => c.nome)).toEqual(['João']);
    expect(listarFornecedores(v5, 'L1')).toEqual([]);
    expect(acharCodigo(v5, 'L1', 'ean', '789')).toBeUndefined();
  });
});
