import { ErroComando } from '../comanda/comandos';
import type { Evento } from '../comanda/tipos';

export const OUTROS_DEPARTAMENTOS = 'Outros departamentos';
export const SEM_CATEGORIA = 'Sem categoria';

/** A organização que o dono guardou (a última `categorias_organizadas`): a ordem dos departamentos e das categorias. */
export interface Organizacao { departamentos: { nome: string; categorias: string[] }[]; vazias: string[] }
export interface CategoriaListada { nome: string; produtos: number }
export interface DepartamentoListado { nome: string; categorias: CategoriaListada[] }

/** O nome que a lista mostra: produto sem categoria cai em "Sem categoria". */
export const nomeDaCategoria = (c: string): string => (c.trim() === '' ? SEM_CATEGORIA : c);

/** A última definição de organização (vale a última), ou null se o dono nunca organizou. */
export function ultimaOrganizacao(eventos: readonly Evento[]): Organizacao | null {
  let o: Organizacao | null = null;
  for (const e of eventos) if (e.tipo === 'categorias_organizadas') o = { departamentos: e.departamentos, vazias: e.vazias };
  return o;
}

/**
 * As categorias da loja em departamentos. Os departamentos e a ordem são os da organização guardada; uma categoria só
 * aparece se tem produto (qualquer um, ativo ou não) ou foi criada vazia (`vazias`). As categorias dos produtos que a
 * organização não conhece entram sozinhas em "Outros departamentos" (no fim). `vazias` = quantas categorias têm 0 produtos.
 */
export function listarCategorias(
  categoriasDosProdutos: readonly string[], org: Organizacao | null,
): { departamentos: DepartamentoListado[]; vazias: number } {
  const contagem = new Map<string, number>();
  for (const c of categoriasDosProdutos) contagem.set(nomeDaCategoria(c), (contagem.get(nomeDaCategoria(c)) ?? 0) + 1);
  const criadasVazias = new Set(org?.vazias ?? []);
  const existe = (c: string) => contagem.has(c) || criadasVazias.has(c);
  const usadas = new Set<string>();
  const linha = (c: string): CategoriaListada => ({ nome: c, produtos: contagem.get(c) ?? 0 });

  const departamentos: DepartamentoListado[] = (org?.departamentos ?? []).map((d) => ({
    nome: d.nome,
    categorias: d.categorias.filter((c) => existe(c) && !usadas.has(c) && usadas.add(c)).map(linha),
  }));
  const soltas = [...contagem.keys(), ...criadasVazias].filter((c, k, todas) => !usadas.has(c) && todas.indexOf(c) === k);
  if (soltas.length > 0) {
    const outros = departamentos.find((d) => d.nome === OUTROS_DEPARTAMENTOS);
    if (outros) outros.categorias.push(...soltas.map(linha));
    else departamentos.push({ nome: OUTROS_DEPARTAMENTOS, categorias: soltas.map(linha) });
  }
  const vazias = departamentos.reduce((t, d) => t + d.categorias.filter((c) => c.produtos === 0).length, 0);
  return { departamentos, vazias };
}

/** A organização com a categoria `de` trocada por `para` (onde ela estiver). */
export function renomearNaOrganizacao(org: Organizacao | null, de: string, para: string): Organizacao | null {
  if (!org) return null;
  const troca = (lista: string[]) => [...new Set(lista.map((c) => (c === de ? para : c)))];
  return { departamentos: org.departamentos.map((d) => ({ nome: d.nome, categorias: troca(d.categorias) })), vazias: troca(org.vazias) };
}

/** A organização sem a categoria. */
export function tirarDaOrganizacao(org: Organizacao | null, categoria: string): Organizacao | null {
  if (!org) return null;
  return {
    departamentos: org.departamentos.map((d) => ({ nome: d.nome, categorias: d.categorias.filter((c) => c !== categoria) })),
    vazias: org.vazias.filter((c) => c !== categoria),
  };
}

const MSG = 'Confira os departamentos e as categorias';

/** Confere (e apara) o que o comando traz: nomes de 1 a 40 letras, sem repetir departamento. */
export function validarOrganizacao(o: Organizacao): Organizacao {
  const nome = (v: unknown): string => {
    const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
    if (t === '' || [...t].length > 40) throw new ErroComando(MSG);
    return t;
  };
  if (!o || !Array.isArray(o.departamentos) || !Array.isArray(o.vazias)) throw new ErroComando(MSG);
  const vistos = new Set<string>();
  const departamentos = o.departamentos.map((d) => {
    const n = nome(d?.nome);
    if (vistos.has(n) || !Array.isArray(d.categorias)) throw new ErroComando(MSG);
    vistos.add(n);
    return { nome: n, categorias: [...new Set(d.categorias.map(nome))] };
  });
  return { departamentos, vazias: [...new Set(o.vazias.map(nome))] };
}
