// Um supabase-js falso: guarda as tabelas, grava as chamadas e responde as funções (rpc) com o que o teste mandar.
import type { SupabaseLike } from '../src/central';

export type Linha = Record<string, unknown>;
export interface Chamada { tipo: string; tabela?: string; nome?: string; args?: unknown }

export interface Falso {
  cliente: SupabaseLike;
  tabelas: Record<string, Linha[]>;
  chamadas: Chamada[];
  rpcs: Record<string, (args: Record<string, unknown>) => unknown>;
  sessao: { email: string } | null;
  login: { erro?: string };
  /** tabelas cuja leitura falha com esta mensagem (rede ou servidor) */
  falhas: Record<string, string>;
  /** tabelas cuja leitura nunca responde (ainda carregando) */
  travadas: Set<string>;
}

export function criarFalso(tabelas: Record<string, Linha[]> = {}, sessao: { email: string } | null = null): Falso {
  const f: Falso = { cliente: null as never, tabelas, chamadas: [], rpcs: {}, sessao, login: {}, falhas: {}, travadas: new Set() };
  const consulta = (tabela: string) => {
    let filtros: [string, unknown][] = [];
    let modo: 'select' | 'update' | 'upsert' | 'insert' = 'select';
    let dados: unknown;
    const linhas = (): Linha[] => (f.tabelas[tabela] ?? []).filter((l) => filtros.every(([c, v]) => l[c] === v));
    const falha = () => ({ data: null, error: { message: f.falhas[tabela]! } });
    const resolver = () => {
      if (modo !== 'select') f.chamadas.push({ tipo: modo, tabela, args: { dados, filtros } });
      if (modo === 'select' && f.falhas[tabela]) return falha();
      if (modo === 'insert') {
        const nova = dados as Linha;
        const lista = (f.tabelas[tabela] ??= []);
        if (lista.some((l) => l['id'] === nova['id'])) {
          return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "${tabela}_pkey"` } };
        }
        lista.push(nova);
      }
      return { data: modo === 'select' ? linhas() : null, error: null };
    };
    const q: Record<string, unknown> = {
      select: () => q,
      order: () => q,
      eq: (c: string, v: unknown) => { filtros.push([c, v]); return q; },
      update: (d: unknown) => { modo = 'update'; dados = d; return q; },
      upsert: (d: unknown) => { modo = 'upsert'; dados = d; return q; },
      insert: (d: unknown) => { modo = 'insert'; dados = d; return q; },
      maybeSingle: async () => (f.falhas[tabela] ? falha() : { data: linhas()[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) =>
        modo === 'select' && f.travadas.has(tabela) ? new Promise(() => {}) : Promise.resolve(resolver()).then(ok, ko),
    };
    return q;
  };
  f.cliente = {
    auth: {
      getSession: async () => ({ data: { session: f.sessao ? { user: { email: f.sessao.email } } : null }, error: null }),
      signInWithPassword: async ({ email }: { email: string; password: string }) => {
        if (f.login.erro) return { data: { session: null }, error: { message: f.login.erro } };
        f.sessao = { email };
        return { data: { session: { user: { email } } }, error: null };
      },
      signOut: async () => { f.sessao = null; return { error: null }; },
    },
    from: (t: string) => consulta(t),
    rpc: async (nome: string, args: Record<string, unknown>) => {
      f.chamadas.push({ tipo: 'rpc', nome, args });
      const r = f.rpcs[nome]?.(args);
      return { data: r ?? null, error: null };
    },
  } as unknown as SupabaseLike;
  return f;
}
