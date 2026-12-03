import type { CodigoInsumo, ConfigLojaSalva, LinhaEvento } from '@origem/db';
import type { Balanca, Cliente, Fornecedor, Insumo, Movimento, Produto, RegraLeveN } from '@origem/core';

export type { ConfigLojaSalva };

/** Cadastros que sobem e descem por "última edição vence" (`atualizadoEm`). */
export interface Cadastros { insumos: Insumo[]; produtos: Produto[]; regrasLeveN: RegraLeveN[]; configsLoja: ConfigLojaSalva[]; clientes: Cliente[];
  fornecedores: Fornecedor[]; codigosInsumo: CodigoInsumo[];
  /** 0007; opcional para quem ainda não manda (ausente = nenhuma) */
  balancas?: Balanca[];
}

export interface Remoto {
  enviarMovimentos(ms: Movimento[]): Promise<void>; // upsert por id
  enviarCadastros(c: Cadastros): Promise<void>;
  // cursor: marco atribuído pelo servidor (recebido_em); devolve o maior visto, ou o recebido se nada veio
  buscarCadastrosDesde(cursor: string): Promise<Cadastros & { cursor: string }>;
  // página `pagina` (0, 1, ...) de PAGINA_MOVIMENTOS movimentos com criado_em > desde (null: todos),
  // em ordem de criado_em, id; uma página curta é a última
  buscarMovimentos(desde: string | null, pagina: number): Promise<Movimento[]>;
  enviarEventos(linhas: LinhaEvento[]): Promise<void>; // insert-only: id repetido é ignorado
  // página `pagina` (0, 1, ...) de até `tamanho` eventos da loja, em ordem de criado_em, seq; página curta é a última
  baixarEventos(lojaId: string, pagina: number, tamanho: number): Promise<LinhaEvento[]>;
}

export const PAGINA_MOVIMENTOS = 1000;
export const PAGINA_EVENTOS = 1000;
