export type Unidade = 'un' | 'ml' | 'g';
export interface Embalagem { nome: string; fator: number }          // "fardo" = 12 (na unidade principal)
export interface Insumo {
  id: string; lojaId: string; nome: string; unidade: Unidade;
  tipo: 'simples' | 'garrafa'; volumeMl: number | null;               // garrafa: unidade = 'un' e volumeMl > 0
  embalagens: Embalagem[]; estoqueMinimo: number; ativo: boolean; atualizadoEm: string;
}
export interface ComponenteFicha { insumoId: string; quantidade: number } // garrafa: quantidade em ml
export interface OpcaoEscolha { id: string; nome: string; componentes: ComponenteFicha[]; acrescimoCentavos: number }
export interface GrupoEscolha { id: string; nome: string; min: number; max: number; opcoes: OpcaoEscolha[] }
export interface FichaTecnica { fixos: ComponenteFicha[]; grupos: GrupoEscolha[] }
export interface FaixaPreco { aPartirDe: number; precoUnitarioCentavos: number }
export interface Combo {
  componentes: { produtoId: string; quantidade: number }[];
  utensilios: { insumoId: string; quantidade: number }[];
}
export interface PromocaoProduto { precoCentavos: number; inicio: string; fim: string } // ISO com hora; início inclusivo, fim exclusivo
export interface Produto {
  id: string; lojaId: string; nome: string; categoria: string; precoCentavos: number;
  codigo: string | null; faixasPreco: FaixaPreco[]; ficha: FichaTecnica;
  combo: Combo | null; promocao: PromocaoProduto | null; ativo: boolean; atualizadoEm: string;
}
export interface RegraLeveN {
  id: string; lojaId: string; nome: string; categorias: string[]; n: number; precoGrupoCentavos: number;
  acompanha: { insumoId: string; quantidade: number } | null; inicio: string | null; fim: string | null;
  ativa: boolean; atualizadoEm: string;
}
export type TipoMovimento = 'entrada' | 'venda' | 'perda' | 'ajuste_contagem' | 'abertura_garrafa';
export interface Movimento {
  id: string; lojaId: string; insumoId: string;
  parte: 'principal' | 'aberta';      // garrafa: principal = fechadas (un), aberta = ml; simples: sempre principal
  quantidade: number; tipo: TipoMovimento;
  // só em 'entrada': custo total pago (centavos inteiros) e o unitário exato (total / quantidade, sem arredondar)
  custoUnitarioCentavos: number | null; custoTotalCentavos: number | null;
  referencia: string | null; aparelho: string; criadoEm: string;
}
export interface Saldo { insumoId: string; principal: number; abertaMl: number }
export type Aviso =
  | { tipo: 'estoque_negativo'; insumoId: string }
  | { tipo: 'garrafa_sem_estoque'; insumoId: string }
  | { tipo: 'insumo_inexistente'; insumoId: string };
export interface Contexto { lojaId: string; aparelho: string; agora: string; novoId: () => string }
