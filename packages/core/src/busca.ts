/**
 * Busca de cardápio / PDV — roda 100% no navegador (ou Node), sem dependências.
 *
 * Baseada no que Saipos, Anota AI e InstaDelivery fazem (ver EVIDENCIAS.md):
 *  - ignora acentos e maiúsculas (as 3 plataformas)
 *  - várias palavras em qualquer ordem (Saipos)
 *  - modo PDV também procura pelo código interno (modo caixa do InstaDelivery)
 * e melhora:
 *  - não monta RegExp com o texto digitado (bug do Anota AI)
 *  - palavras podem estar espalhadas entre nome, descrição e categoria
 *  - ordena por relevância, destaca o trecho e sugere correção ("Você quis dizer…")
 *
 * Formato esperado do cardápio (os nomes dos campos são configuráveis em `fields`):
 *   [{ id, name, items: [{ id, name, description, code, ... }] }]
 */

const DIACRITICS = /[̀-ͯ]/g;

/** "MACARRÃO na Chápa!" -> "macarrao na chapa" */
export function normalize(text: unknown): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(DIACRITICS, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const tokenize = (q: unknown): string[] => normalize(q).split(' ').filter(Boolean);
const startsWord = (text: string, t: string): boolean => text.startsWith(t) || text.includes(' ' + t);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>;

export interface SearchFields {
  name: string;
  description: string;
  code: string;
  items: string;
  categoryName: string;
}

export interface SearchOptions {
  mode?: 'cardapio' | 'pdv';
  fields?: Partial<SearchFields>;
}

export interface SearchHit {
  item: Obj;
  category: Obj;
  score: number;
}

export interface SearchResult {
  query: string;
  total: number;
  /** lista plana ordenada por relevância (ideal para PDV) */
  items: SearchHit[];
  /** categorias na ordem original, só com os itens encontrados (ideal para cardápio) */
  categories: Obj[];
  suggestion: string | null;
}

interface Entry {
  item: Obj;
  order: number;
  name: string;
  nameCompact: string;
  description: string;
  category: string;
  code: string;
}

interface InternalHit extends SearchHit {
  order: number;
}

const DEFAULT_FIELDS: SearchFields = {
  name: 'name',
  description: 'description',
  code: 'code',
  items: 'items',
  categoryName: 'name',
};

export function createMenuSearch(categories: Obj[] | null | undefined, options: SearchOptions = {}) {
  const mode = options.mode ?? 'cardapio';
  const f: SearchFields = { ...DEFAULT_FIELDS, ...options.fields };

  // Pré-processa uma vez: a busca em si só compara strings já normalizadas.
  let order = 0;
  const index: Array<{ cat: Obj; entries: Entry[] }> = (categories ?? []).map((cat) => {
    const catName = normalize(cat[f.categoryName]);
    return {
      cat,
      entries: ((cat[f.items] ?? []) as Obj[]).map((item): Entry => {
        const name = normalize(item[f.name]);
        return {
          item,
          order: order++,
          name,
          nameCompact: name.replace(/ /g, ''), // "x tudo" -> "xtudo"
          description: normalize(item[f.description]),
          category: catName,
          code: mode === 'pdv' ? normalize(item[f.code]) : '',
        };
      }),
    };
  });

  const vocabulary = new Set<string>();
  for (const { entries } of index)
    for (const e of entries)
      for (const w of `${e.name} ${e.description} ${e.category}`.split(' ')) if (w.length >= 3) vocabulary.add(w);

  function scoreToken(e: Entry, t: string): number {
    let s = 0;
    if (e.code) {
      if (e.code === t) s = Math.max(s, 200);
      else if (e.code.startsWith(t)) s = Math.max(s, 60);
    }
    if (e.name.startsWith(t)) s = Math.max(s, 40);
    else if (startsWord(e.name, t)) s = Math.max(s, 30);
    else if (t.length > 1 && (e.name.includes(t) || e.nameCompact.includes(t))) s = Math.max(s, 15);
    if (!s && (startsWord(e.description, t) || (t.length > 1 && e.description.includes(t)))) s = 5;
    if (!s && (startsWord(e.category, t) || (t.length > 1 && e.category.includes(t)))) s = 3;
    return s;
  }

  function scoreEntry(e: Entry, tokens: string[], phrase: string): number {
    let total = 0;
    for (const t of tokens) {
      const s = scoreToken(e, t);
      if (!s) return 0; // todas as palavras precisam aparecer
      total += s;
    }
    if (tokens.length > 1 && e.name.includes(phrase)) total += 20;
    if (e.code && e.code === phrase) total += 1000;
    return total;
  }

  function suggest(tokens: string[]): string | null {
    let changed = false;
    const fixed = tokens.map((t) => {
      if (t.length < 4 || vocabulary.has(t) || [...vocabulary].some((w) => w.includes(t))) return t;
      const max = t.length >= 7 ? 2 : 1;
      let best: string | null = null;
      let bestD = max + 1;
      for (const w of vocabulary) {
        if (Math.abs(w.length - t.length) > max) continue;
        const d = distance(t, w, bestD);
        if (d < bestD) [best, bestD] = [w, d];
      }
      if (best) changed = true;
      return best ?? t;
    });
    return changed ? fixed.join(' ') : null;
  }

  function search(query: unknown): SearchResult {
    const tokens = tokenize(query);
    const phrase = tokens.join(' ');
    const hits: InternalHit[] = [];
    const cats: Obj[] = [];

    for (const { cat, entries } of index) {
      const found: InternalHit[] = [];
      for (const e of entries) {
        const score = tokens.length ? scoreEntry(e, tokens, phrase) : 1;
        if (score) {
          const hit: InternalHit = { item: e.item, category: cat, score, order: e.order };
          found.push(hit);
          hits.push(hit);
        }
      }
      if (found.length) {
        found.sort(byRelevance);
        cats.push({ ...cat, [f.items]: found.map((h) => h.item) });
      }
    }

    hits.sort(byRelevance);
    return {
      query: phrase,
      total: hits.length,
      items: hits.map(({ order: _order, ...h }) => h),
      categories: cats,
      suggestion: hits.length === 0 && tokens.length ? suggest(tokens) : null,
    };
  }

  return { search };
}

const byRelevance = (a: InternalHit, b: InternalHit): number => b.score - a.score || a.order - b.order;

/** Distância de edição (Levenshtein) com parada antecipada. */
function distance(a: string, b: string, limit: number): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]!);
    }
    if (rowMin >= limit) return limit;
    prev = cur;
  }
  return prev[b.length]!;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);

/**
 * Devolve HTML seguro com <mark> nos trechos encontrados, respeitando acentos:
 * highlight('Macarrão na Chapa', 'macarrao') -> '<mark>Macarrão</mark> na Chapa'
 */
export function highlight(text: unknown, query: unknown): string {
  const original = String(text ?? '');
  const tokens = tokenize(query).filter((t) => t.length > 1).sort((a, b) => b.length - a.length);
  if (!tokens.length) return escapeHtml(original);

  // Texto "achatado" (minúsculo, sem acento) com mapa de volta para o índice original.
  let flat = '';
  const map: number[] = [];
  for (let i = 0; i < original.length; i++) {
    const c = original[i]!.toLowerCase().normalize('NFD').replace(DIACRITICS, '');
    for (const ch of c) {
      flat += ch;
      map.push(i);
    }
  }

  const marked: boolean[] = new Array(original.length).fill(false);
  for (const t of tokens) {
    let from = 0;
    let at: number;
    while ((at = flat.indexOf(t, from)) !== -1) {
      for (let k = at; k < at + t.length; k++) marked[map[k]!] = true;
      from = at + t.length;
    }
  }

  let out = '';
  let open = false;
  for (let i = 0; i < original.length; i++) {
    if (marked[i] !== open) {
      out += marked[i] ? '<mark>' : '</mark>';
      open = marked[i]!;
    }
    out += escapeHtml(original[i]!);
  }
  return open ? out + '</mark>' : out;
}

/** Atraso entre teclas para listas grandes (as 3 plataformas filtram a cada tecla). */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms = 120): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
