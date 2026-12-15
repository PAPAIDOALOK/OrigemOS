import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { SQL_SUPABASE } from '../../test/preparar';

export { comoPapel } from '../../test/preparar';

/**
 * O `auth.email()` do Supabase, igual ao de verdade: lê o e-mail do JWT que o PostgREST põe em `request.jwt.claims`.
 * No teste, quem define o JWT é `definirEmail`.
 */
const SQL_AUTH = `
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.email() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.email', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  )::text
$$;
grant execute on function auth.email() to anon, authenticated, service_role;
`;

export const SQL_CENTRAL = readFileSync(fileURLToPath(new URL('../0001_licencas.sql', import.meta.url)), 'utf8');

/** Um Postgres em memória como um projeto novo do Supabase, com a central aplicada. */
export async function prepararCentral(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SQL_SUPABASE);
  await db.exec(SQL_AUTH);
  await db.exec(SQL_CENTRAL);
  return db;
}

/** O e-mail do usuário logado (o JWT da requisição); `null` = sem login. */
export async function definirEmail(db: PGlite, email: string | null): Promise<void> {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [email === null ? '' : JSON.stringify({ email })]);
}

/** Fixa o "hoje" da central (`_hoje()`); `null` = o dia de verdade. */
export async function definirHoje(db: PGlite, dia: string | null): Promise<void> {
  await db.query(`select set_config('origem.hoje', $1, false)`, [dia ?? '']);
}
