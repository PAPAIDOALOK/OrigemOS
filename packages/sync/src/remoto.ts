import type { Insumo, Movimento, Produto } from '@origem/core';

export interface Remoto {
  enviarMovimentos(ms: Movimento[]): Promise<void>; // upsert por id
  enviarCadastros(c: { insumos: Insumo[]; produtos: Produto[] }): Promise<void>;
  // cursor: marco atribuído pelo servidor (recebido_em); devolve o maior visto, ou o recebido se nada veio
  buscarCadastrosDesde(cursor: string): Promise<{ insumos: Insumo[]; produtos: Produto[]; cursor: string }>;
}
