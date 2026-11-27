import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '../src';

const inserir = (db: SqlDriver, id: string) =>
  db.run(
    "INSERT INTO movimentos (id, loja_id, insumo_id, parte, quantidade, tipo, aparelho, criado_em) VALUES (?, 'L1', 'x', 'principal', 1, 'venda', 'a', '2026-01-01')",
    [id],
  );
const ids = (db: SqlDriver) => repo.listarMovimentos(db, { lojaId: 'L1' }).map((m) => m.id);

describe('driverNodeSqlite.transaction', () => {
  it('BEGIN que falha não deixa a trava presa: a próxima transação continua atômica', () => {
    const db = driverNodeSqlite(':memory:');
    migrar(db);
    db.exec('BEGIN'); // transação aberta por fora: o BEGIN do driver vai falhar
    expect(() => db.transaction(() => inserir(db, 'nunca'))).toThrow();
    db.exec('ROLLBACK');
    expect(() => db.transaction(() => { inserir(db, 'a'); throw new Error('boom'); })).toThrow('boom');
    expect(ids(db)).toEqual([]); // o rollback aconteceu
    db.transaction(() => inserir(db, 'b'));
    expect(ids(db)).toEqual(['b']);
  });

  it('ROLLBACK que falha não esconde o erro original', () => {
    const db = driverNodeSqlite(':memory:');
    migrar(db);
    expect(() => db.transaction(() => { db.exec('COMMIT'); throw new Error('original'); })).toThrow('original');
    db.transaction(() => inserir(db, 'depois'));
    expect(ids(db)).toEqual(['depois']);
  });
});

describe('driverNodeSqlite pragmas', () => {
  let dir = '';
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });

  it('arquivo usa WAL e busy_timeout de 5 s', () => {
    dir = mkdtempSync(join(tmpdir(), 'origem-db-'));
    const db = driverNodeSqlite(join(dir, 't.db'));
    try {
      expect(db.get<{ journal_mode: string }>('PRAGMA journal_mode')?.journal_mode).toBe('wal');
      expect(db.get<{ timeout: number }>('PRAGMA busy_timeout')?.timeout).toBe(5000);
    } finally {
      db.close();
    }
  });

  it(':memory: não tenta WAL, mas tem busy_timeout', () => {
    const db = driverNodeSqlite(':memory:');
    expect(db.get<{ journal_mode: string }>('PRAGMA journal_mode')?.journal_mode).toBe('memory');
    expect(db.get<{ timeout: number }>('PRAGMA busy_timeout')?.timeout).toBe(5000);
  });
});
