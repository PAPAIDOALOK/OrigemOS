// Contrato da ponte main <-> preload <-> renderer. Só tipos e constantes: nada de Node aqui.
import type { Contado, Insumo, Produto, Saldo } from '@origem/core';
import type {
  FiltroMovimentos, registrarContagem, registrarEntrada, registrarPerda, registrarVenda, repo, simularVenda,
} from '@origem/db';

export interface EstadoSync {
  ativo: boolean;
  ultimo: string | null;
  erro: string | null;
  /** reinstalação: puxando cadastros e movimentos da nuvem; registros de estoque ficam bloqueados */
  restaurando: boolean;
}

export const ESTADO_SYNC_DESLIGADO: EstadoSync = { ativo: false, ultimo: null, erro: null, restaurando: false };
export const MSG_RESTAURANDO = 'Restaurando dados da nuvem…';

type Venda = { produtoId: string; quantidade: number; escolhas: Record<string, string[]> };

export interface ApiCaixa {
  listarInsumos(): Promise<Insumo[]>;
  salvarInsumo(i: Insumo): Promise<void>;
  listarProdutos(): Promise<Produto[]>;
  salvarProduto(p: Produto): Promise<void>;
  buscarProduto(id: string): Promise<Produto | undefined>;
  saldos(insumoIds?: string[]): Promise<Saldo[]>; // só dados simples (JSON): nada de Map/Set/Date
  listarMovimentos(filtro?: FiltroMovimentos): Promise<ReturnType<typeof repo.listarMovimentos>>;
  registrarVenda(venda: Venda & { id: string }): Promise<ReturnType<typeof registrarVenda>>;
  simularVenda(venda: Venda): Promise<ReturnType<typeof simularVenda>>;
  registrarEntrada(e: Parameters<typeof registrarEntrada>[1]): Promise<ReturnType<typeof registrarEntrada>>;
  registrarPerda(p: Parameters<typeof registrarPerda>[1]): Promise<ReturnType<typeof registrarPerda>>;
  registrarContagem(itens: { insumoId: string; contado: Contado }[]): Promise<ReturnType<typeof registrarContagem>>;
  /** custo por unidade base (garrafa: por ml) de cada insumo, em centavos */
  custosBase(): Promise<Record<string, number>>;
  estadoSync(): Promise<EstadoSync>;
}

/** Nomes expostos pelo preload e registrados no main como `api:<nome>`. */
export const NOMES_API = [
  'listarInsumos', 'salvarInsumo', 'listarProdutos', 'salvarProduto', 'buscarProduto', 'saldos', 'listarMovimentos',
  'registrarVenda', 'simularVenda', 'registrarEntrada', 'registrarPerda', 'registrarContagem', 'custosBase', 'estadoSync',
] as const satisfies readonly (keyof ApiCaixa)[];

// falha na compilação se algum método da ApiCaixa ficar fora da lista
type Faltando = Exclude<keyof ApiCaixa, (typeof NOMES_API)[number]>;
const _todos: [Faltando] extends [never] ? true : Faltando = true;
void _todos;
