import type { Insumo, Movimento, Produto } from '@origem/core';

export interface Remoto {
  enviarMovimentos(ms: Movimento[]): Promise<void>; // upsert por id
  enviarCadastros(c: { insumos: Insumo[]; produtos: Produto[] }): Promise<void>;
  buscarCadastrosDesde(iso: string): Promise<{ insumos: Insumo[]; produtos: Produto[] }>;
}
