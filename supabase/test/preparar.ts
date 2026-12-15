import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

/**
 * O que um projeto novo do Supabase já tem antes da 0009: os papéis da API (anon, authenticated, service_role com
 * BYPASSRLS), os privilégios padrão que o Supabase dá a eles em tudo o que nasce no schema public, o schema
 * `extensions` e um `storage` mínimo (buckets e objects com RLS ligado).
 */
export const SQL_SUPABASE = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text not null unique, public boolean default false, created_at timestamptz default now()
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text,
  owner uuid, created_at timestamptz default now(), metadata jsonb
);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
`;

export const SQL_0009 = readFileSync(fileURLToPath(new URL('../migrations/0009_loja_online.sql', import.meta.url)), 'utf8');

/** Um Postgres em memória com o que o Supabase tem e a 0009 aplicada. */
export async function prepararBanco(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(SQL_SUPABASE);
  await db.exec(SQL_0009);
  return db;
}

/** Os cabeçalhos da requisição como o PostgREST repassa (`request.headers`); `null` = sem cabeçalhos. */
export async function definirCabecalhos(db: PGlite, cabecalhos: Record<string, string> | null): Promise<void> {
  await db.query(`select set_config('request.headers', $1, false)`, [cabecalhos ? JSON.stringify(cabecalhos) : '']);
}

/** Roda `fn` com o papel dado (o público é `anon`) e volta ao dono no fim, mesmo com erro. */
export async function comoPapel<T>(db: PGlite, papel: 'anon' | 'authenticated' | 'service_role', fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${papel}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}
