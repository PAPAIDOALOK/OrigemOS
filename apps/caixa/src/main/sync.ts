import { createClient } from '@supabase/supabase-js';
import type { SqlDriver } from '@origem/db';
import { remotoSupabase, sincronizar } from '@origem/sync';
import type { EstadoSync } from './api';
import { INTERVALO_SYNC_MS } from './config';

export interface CredenciaisSync { url: string; chave: string; email: string; senha: string }

export function lerCredenciais(env: Record<string, string | undefined>): CredenciaisSync | null {
  const { SUPABASE_URL: url, SUPABASE_ANON_KEY: chave, SUPABASE_EMAIL: email, SUPABASE_SENHA: senha } = env;
  return url && chave && email && senha ? { url, chave, email, senha } : null;
}

export interface Sincronizador { estado(): EstadoSync; disparar(): void; parar(): void }

export function iniciarSync(db: SqlDriver, cred: CredenciaisSync | null): Sincronizador {
  const estado: EstadoSync = { ativo: false, ultimo: null, erro: null };
  if (!cred) return { estado: () => ({ ...estado }), disparar() {}, parar() {} };

  estado.ativo = true;
  let rodando = false;
  let remoto: ReturnType<typeof remotoSupabase> | null = null;
  const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

  async function rodar(): Promise<void> {
    if (rodando) return; // nunca sobrepor execuções
    rodando = true;
    try {
      if (!remoto) {
        const client = createClient(cred!.url, cred!.chave);
        const { error } = await client.auth.signInWithPassword({ email: cred!.email, password: cred!.senha });
        if (error) throw new Error(`login: ${error.message}`);
        remoto = remotoSupabase(client);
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

  void rodar();
  const timer = setInterval(() => void rodar(), INTERVALO_SYNC_MS);
  return { estado: () => ({ ...estado }), disparar: () => void rodar(), parar: () => clearInterval(timer) };
}
