// Edge Function `conferir` da central (Deno). Só liga o Deno.serve à lógica de `_shared/central.ts`, testada no Node.
// Segredos: LICENCA_CHAVE_PRIVADA (o JWK do `pnpm central:chaves`); SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY vêm do Supabase.
import { conferir, rpcDaCentral } from '../_shared/central.ts';

Deno.serve((req) =>
  conferir(req, {
    rpc: rpcDaCentral(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''),
    chavePrivada: Deno.env.get('LICENCA_CHAVE_PRIVADA') ?? '',
  }));
