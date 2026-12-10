import type { Modo, VariaveisTema } from '@origem/core';

/** O que o servidor da loja devolve em `GET /api/tema` (e o que o caixa monta com `window.api.tema()`). */
export interface TemaPublico {
  versao: string | null;
  versaoModo: string | null;
  modo: Modo | null;
  variaveis: { claro: VariaveisTema; escuro: VariaveisTema };
  logos: { claro: string | null; escuro: string | null };
  logoMenu: { claro: number; escuro: number };
  login: { mostrarLogo: boolean; mensagem: string };
}

/** as variáveis que este módulo pôs na raiz, para tirar as que o tema seguinte não traz */
const aplicadas = new WeakMap<HTMLElement, Set<string>>();

/** Põe cada variável na raiz e tira as do tema anterior que não vieram desta vez. */
export function aplicarVariaveis(v: VariaveisTema, raiz: HTMLElement = document.documentElement): void {
  const antes = aplicadas.get(raiz) ?? new Set<string>();
  const agora = new Set(Object.keys(v));
  for (const nome of antes) if (!agora.has(nome)) raiz.style.removeProperty(nome);
  for (const [nome, valor] of Object.entries(v)) raiz.style.setProperty(nome, valor);
  aplicadas.set(raiz, agora);
}

/** A escolha local do sol/lua, sem apagar nada (para o primeiro desenho, antes de o tema da loja chegar). */
export function escolhaLocal(chave: string): { escolha: 'claro' | 'escuro'; versaoModo: string | null } | null {
  return lerEscolhaLocal(chave);
}

function lerEscolhaLocal(chave: string): { escolha: 'claro' | 'escuro'; versaoModo: string | null } | null {
  try {
    const bruto = localStorage.getItem(chave);
    if (bruto === null) return null;
    const o: unknown = JSON.parse(bruto);
    if (typeof o !== 'object' || o === null) return null;
    const { escolha, versaoModo } = o as { escolha?: unknown; versaoModo?: unknown };
    if (escolha !== 'claro' && escolha !== 'escuro') return null;
    return { escolha, versaoModo: typeof versaoModo === 'string' ? versaoModo : null };
  } catch {
    return null;
  }
}

/**
 * O modo que vale neste aparelho: a escolha local (sol/lua) vale só enquanto o `versaoModo` guardado é o atual;
 * se o modo salvo da loja mudou, a escolha local é esquecida. Sem modo salvo, vale o padrão do app.
 */
export function modoEfetivo(
  t: { modo: Modo | null; versaoModo: string | null }, chave: string, padraoDoApp: 'claro' | 'escuro' | 'sistema',
): 'claro' | 'escuro' {
  const local = lerEscolhaLocal(chave);
  if (local) {
    if (local.versaoModo === t.versaoModo) return local.escolha;
    try { localStorage.removeItem(chave); } catch { /* sem Storage */ }
  }
  const modo = t.modo ?? padraoDoApp;
  if (modo === 'sistema') {
    const escuro = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
    return escuro ? 'escuro' : 'claro';
  }
  return modo;
}

/** Guarda a escolha do sol/lua deste aparelho, junto do `versaoModo` em que ela foi feita. */
export function guardarEscolhaLocal(chave: string, escolha: 'claro' | 'escuro', versaoModo: string | null): void {
  try { localStorage.setItem(chave, JSON.stringify({ escolha, versaoModo })); } catch { /* sem Storage */ }
}

/** O modo do primeiro desenho, antes de o tema da loja chegar: a escolha local (sem apagar) ou o padrão do app. */
export function modoInicial(chave: string, padraoDoApp: 'claro' | 'escuro' | 'sistema'): 'claro' | 'escuro' {
  const local = lerEscolhaLocal(chave);
  if (local) return local.escolha;
  if (padraoDoApp === 'sistema') return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  return padraoDoApp;
}

/**
 * Chegou o tema da loja: grava antes a escolha que o operador fez enquanto ele não vinha (`pendente`, agora com o
 * `versaoModo` de verdade) e devolve o modo que vale.
 */
export function modoAoChegarTema(
  t: { modo: Modo | null; versaoModo: string | null }, chave: string, padraoDoApp: 'claro' | 'escuro' | 'sistema',
  pendente: 'claro' | 'escuro' | null,
): 'claro' | 'escuro' {
  if (pendente) guardarEscolhaLocal(chave, pendente, t.versaoModo);
  return modoEfetivo(t, chave, padraoDoApp);
}

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** Só aceita o que tem o formato de `TemaPublico` (um servidor antigo ou outra resposta vira "sem tema"). */
export function temaValido(x: unknown): x is TemaPublico {
  if (!ehObjeto(x)) return false;
  const { variaveis, logos, logoMenu, login, modo, versaoModo } = x;
  return ehObjeto(variaveis) && ehObjeto(variaveis['claro']) && ehObjeto(variaveis['escuro'])
    && ehObjeto(logos) && ehObjeto(logoMenu)
    && ehObjeto(login) && typeof login['mostrarLogo'] === 'boolean' && typeof login['mensagem'] === 'string'
    && (modo === null || modo === 'claro' || modo === 'escuro' || modo === 'sistema')
    && (versaoModo === null || typeof versaoModo === 'string');
}

/**
 * Enquanto `ativo`, avisa `aoMudar(escuro)` quando o aparelho troca entre claro e escuro (o modo 'sistema' acompanha
 * no meio do uso). Sem `matchMedia`, não faz nada. Devolve a função que para de escutar.
 */
export function seguirSistema(aoMudar: (escuro: boolean) => void): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  const mq = matchMedia('(prefers-color-scheme: dark)');
  if (typeof mq.addEventListener !== 'function') return () => {};
  const ouvir = () => aoMudar(mq.matches);
  mq.addEventListener('change', ouvir);
  return () => mq.removeEventListener('change', ouvir);
}

/** GET do tema público da loja. Nunca lança: caixa fora do ar, erro ou resposta estranha devolvem `null`. */
export async function buscarTema(
  buscar: (url: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i), url = '/api/tema',
): Promise<TemaPublico | null> {
  try {
    const r = await buscar(url, { cache: 'no-store' });
    if (!r.ok) return null;
    const t: unknown = await r.json();
    return temaValido(t) ? t : null;
  } catch {
    return null;
  }
}
