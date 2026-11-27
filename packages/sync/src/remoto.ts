import type { Insumo, Movimento, Produto } from '@origem/core';

export interface Remoto {
  enviarMovimentos(ms: Movimento[]): Promise<void>; // upsert por id
  enviarCadastros(c: { insumos: Insumo[]; produtos: Produto[] }): Promise<void>;
  // cursor: marco atribuído pelo servidor (recebido_em); devolve o maior visto, ou o recebido se nada veio
  buscarCadastrosDesde(cursor: string): Promise<{ insumos: Insumo[]; produtos: Produto[]; cursor: string }>;
  // página `pagina` (0, 1, ...) de PAGINA_MOVIMENTOS movimentos com criado_em > desde (null: todos),
  // em ordem de criado_em, id; uma página curta é a última
  buscarMovimentos(desde: string | null, pagina: number): Promise<Movimento[]>;
}

export const PAGINA_MOVIMENTOS = 1000;
