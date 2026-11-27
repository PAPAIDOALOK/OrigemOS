import { DatabaseSync } from 'node:sqlite';

export interface SqlDriver {
  exec(sql: string): void;
  run(sql: string, params?: unknown[]): number;
  all<T>(sql: string, params?: unknown[]): T[];
  get<T>(sql: string, params?: unknown[]): T | undefined;
  transaction<T>(fn: () => T): T;
  close(): void;
}

type Param = null | number | bigint | string | Uint8Array;

export function driverNodeSqlite(caminho: string): SqlDriver {
  const db = new DatabaseSync(caminho);
  // espera em vez de falhar na hora se outro processo segura o arquivo; WAL deixa ler enquanto se escreve
  db.exec('PRAGMA busy_timeout = 5000');
  if (caminho !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  let emTransacao = false;
  return {
    exec: (sql) => { db.exec(sql); },
    close: () => { db.close(); },
    run: (sql, params = []) => Number(db.prepare(sql).run(...(params as Param[])).changes),
    all: <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as Param[])) as T[],
    get: <T>(sql: string, params: unknown[] = []) => db.prepare(sql).get(...(params as Param[])) as T | undefined,
    transaction<T>(fn: () => T): T {
      if (emTransacao) return fn();
      try {
        db.exec('BEGIN'); // se falhar, a trava nunca chega a ser ligada
        emTransacao = true;
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        if (emTransacao) {
          try { db.exec('ROLLBACK'); } catch { /* o erro que importa é o original */ }
        }
        throw e;
      } finally {
        emTransacao = false;
      }
    },
  };
}
