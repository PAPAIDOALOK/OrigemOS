/** O que um comando de configuração traz: só os campos que mudam (objetos juntam com o anterior; listas e `null` trocam). */
export type Parcial<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Parcial<T[K]> } : T;

export const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Junta `p` em `base`: objetos juntam campo a campo; listas, `null` e valores simples trocam. Campo `undefined` não muda nada. */
export function juntarParcial<T>(base: T, p: unknown): T {
  if (p === undefined) return base;
  if (ehObjeto(p) && ehObjeto(base)) {
    const saida: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(p)) saida[k] = juntarParcial(saida[k], v);
    return saida as T;
  }
  return structuredClone(p) as T;
}
