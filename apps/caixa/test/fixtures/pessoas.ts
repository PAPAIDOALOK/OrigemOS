import type { Pessoa } from '@origem/core';
import { driverNodeSqlite, migrar, salvarPessoa, type SqlDriver } from '@origem/db';

export const pessoa = (id: string, gerente = false): Pessoa => ({
  id, lojaId: 'origem', nome: id, gerente, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});

const COLUNAS = ['id', 'loja_id', 'nome', 'gerente', 'ativo', 'pin_hash', 'pin_sal', 'atualizado_em'] as const;
let prontas: Record<string, unknown>[] | null = null;

/**
 * Ana (garçom, PIN 1234) e Bia (gerente, PIN 9999). O hash scrypt é calculado uma vez por arquivo e as linhas são
 * copiadas para cada banco novo: scrypt em todo beforeEach pesa e deixa outros testes lentos.
 */
export function semearPessoas(db: SqlDriver): void {
  if (!prontas) {
    const t = driverNodeSqlite(':memory:');
    migrar(t);
    salvarPessoa(t, pessoa('ana'), '1234');
    salvarPessoa(t, pessoa('bia', true), '9999');
    prontas = t.all<Record<string, unknown>>(`SELECT ${COLUNAS.join(', ')} FROM pessoas ORDER BY rowid`);
    t.close();
  }
  for (const l of prontas) {
    db.run(`INSERT INTO pessoas (${COLUNAS.join(', ')}) VALUES (${COLUNAS.map(() => '?').join(', ')})`, COLUNAS.map((c) => l[c]));
  }
}
