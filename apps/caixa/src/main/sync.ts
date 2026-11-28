import { createClient } from '@supabase/supabase-js';
import { repo, type SqlDriver } from '@origem/db';
import { receberCadastros, remotoSupabase, restaurarMovimentos, sincronizar, type Remoto } from '@origem/sync';
import { ESTADO_SYNC_DESLIGADO, type EstadoSync } from '../shared/api';
import { INTERVALO_SYNC_MS, LOJA_ID } from './config';

export interface CredenciaisSync { url: string; chave: string; email: string; senha: string }

export function lerCredenciais(env: Record<string, string | undefined>): CredenciaisSync | null {
  const { SUPABASE_URL: url, SUPABASE_ANON_KEY: chave, SUPABASE_EMAIL: email, SUPABASE_SENHA: senha } = env;
  return url && chave && email && senha ? { url, chave, email, senha } : null;
}

export interface Sincronizador {
  estado(): EstadoSync;
  disparar(): void;
  parar(): void;
  /** termina quando a primeira rodada (restauração inclusive) acaba, com ou sem erro */
  primeira: Promise<void>;
}

async function conectarSupabase(cred: CredenciaisSync): Promise<Remoto> {
  const client = createClient(cred.url, cred.chave);
  const { error } = await client.auth.signInWithPassword({ email: cred.email, password: cred.senha });
  if (error) throw new Error(`login: ${error.message}`);
  return remotoSupabase(client);
}

export function iniciarSync(
  db: SqlDriver,
  cred: CredenciaisSync | null,
  deps: { conectar?: (c: CredenciaisSync) => Promise<Remoto>; intervaloMs?: number } = {},
): Sincronizador {
  const estado: EstadoSync = { ...ESTADO_SYNC_DESLIGADO };
  if (!cred) return { estado: () => ({ ...estado }), disparar() {}, parar() {}, primeira: Promise.resolve() };
  const conectar = deps.conectar ?? conectarSupabase;

  estado.ativo = true;
  // reinstalação (banco vazio: sem movimentos, sem eventos, nunca restaurado): antes de liberar registros, puxa cadastros e movimentos da nuvem.
  // Sem rede, continua restaurando (registros bloqueados) e tenta de novo a cada intervalo.
  estado.restaurando = repo.bancoVazio(db);
  let rodando = false;
  let remoto: Remoto | null = null;
  const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  async function rodar(): Promise<void> {
    if (rodando) return; // nunca sobrepor execuções
    rodando = true;
    try {
      remoto ??= await conectar(cred!);
      if (estado.restaurando) {
        await receberCadastros(db, remoto);
        await restaurarMovimentos(db, remoto, LOJA_ID);
        estado.restaurando = false;
      }
      const agora = new Date().toISOString();
      const r = await sincronizar(db, remoto, agora);
      estado.erro = r.erro;
      if (!r.erro) estado.ultimo = agora;
    } catch (e) {
      estado.erro = msg(e);
    } finally {
      rodando = false;
    }
  }

  const primeira = rodar();
  const timer = setInterval(() => void rodar(), deps.intervaloMs ?? INTERVALO_SYNC_MS);
  return { estado: () => ({ ...estado }), disparar: () => void rodar(), parar: () => clearInterval(timer), primeira };
}
