import { DatabaseSync } from 'node:sqlite';

export interface SqlDriver {
  exec(sql: string): void;
  run(sql: string, params?: unknown[]): number;
  all<T>(sql: string, params?: unknown[]): T[];
  get<T>(sql: string, params?: unknown[]): T | undefined;
  transaction<T>(fn: () => T): T;
}

type Param = null | number | bigint | string | Uint8Array;

export function driverNodeSqlite(caminho: string): SqlDriver {
  const db = new DatabaseSync(caminho);
  let emTransacao = false;
  return {
    exec: (sql) => { db.exec(sql); },
    run: (sql, params = []) => Number(db.prepare(sql).run(...(params as Param[])).changes),
    all: <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as Param[])) as T[],
    get: <T>(sql: string, params: unknown[] = []) => db.prepare(sql).get(...(params as Param[])) as T | undefined,
    transaction<T>(fn: () => T): T {
      if (emTransacao) throw new Error('transação aninhada não suportada');
      emTransacao = true;
      db.exec('BEGIN');
      try {
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        emTransacao = false;
      }
    },
  };
}
