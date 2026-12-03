export type Unidade = 'un' | 'ml' | 'g';
export interface Embalagem { nome: string; fator: number }          // "fardo" = 12 (na unidade principal)
export interface Insumo {
  id: string; lojaId: string; nome: string; unidade: Unidade;
  tipo: 'simples' | 'garrafa'; volumeMl: number | null;               // garrafa: unidade = 'un' e volumeMl > 0
  embalagens: Embalagem[]; estoqueMinimo: number; ativo: boolean; atualizadoEm: string;
  /** insumo fabricado pela loja; ausente ou null = comprado pronto */
  receita?: ReceitaInsumo | null;
  /** ausente = nenhuma tarja */
  tarjas?: Tarja[];
}
export interface ComponenteFicha { insumoId: string; quantidade: number } // garrafa: quantidade em ml
export type Tarja = 'zero_acucar' | 'zero_gluten' | 'zero_lactose';
/** Ingredientes de um lote e quanto o lote rende, na unidade do insumo fabricado. */
export interface ReceitaInsumo { componentes: ComponenteFicha[]; rendimento: number }
export interface OpcaoEscolha { id: string; nome: string; componentes: ComponenteFicha[]; acrescimoCentavos: number }
export interface GrupoEscolha {
  id: string; nome: string; min: number; max: number; opcoes: OpcaoEscolha[];
  /** grupo montado pelo assistente Fabrico na hora; ausente nos grupos antigos */
  papel?: 'tamanho' | 'adicionais';
}
export interface FichaTecnica {
  fixos: ComponenteFicha[]; grupos: GrupoEscolha[];
  /** insumoIds da receita que o cliente pode pedir "sem"; ausente nas fichas antigas (= nenhum) */
  removiveis?: string[];
  /** medidas do assistente Fabrico na hora (só para reabrir o assistente; a baixa usa fixos e grupos); ausente nas outras */
  fabrico?: MedidasFabrico;
  /** produto feito de outros (meio a meio): na venda, um sabor por parte; ausente nas fichas comuns */
  combinacao?: Combinacao;
  /**
   * produto vendido por quilo: `Produto.precoCentavos` é o preço do quilo e a ficha vale para 1 kg (a baixa é a ficha ×
   * gramas ÷ 1000). `codigoBalanca` é o código do produto na balança (único entre os por quilo ativos da loja);
   * `balancaId` = a balança deste item (null = nenhuma escolhida). Ausente nas fichas comuns.
   */
  porQuilo?: PorQuilo;
}
export interface PorQuilo { codigoBalanca: number; balancaId: string | null }
/**
 * Uma combinação: o cliente escolhe `partes` sabores diferentes (produtos ativos das `categorias`) por unidade, e cada
 * sabor baixa a receita dele × 1/partes. Na ficha da combinação, `fixos` = a embalagem e os utensílios (`utensilios`
 * lista os insumoIds dos fixos que são utensílios, só para a tela separar) e `grupos` = os opcionais, cobrados por fora.
 * O preço da unidade é o maior `precoCentavos` (balcão) dos sabores dela ou a média deles.
 */
export interface Combinacao {
  categorias: string[]; partes: 2 | 3 | 4; preco: 'mais_cara' | 'media'; utensilios: string[];
  /** "Uma linha de explicação" da tela Nova combinação (o Produto não tem campo de descrição); ausente = nenhuma */
  explicacao?: string;
}
/**
 * Tamanhos na ordem das opções do grupo `tamanho` (o primeiro é a unidade; sem tamanhos extras não há grupo e o único
 * tamanho fica só aqui); `embalagem` é a de cada tamanho.
 */
export interface MedidasFabrico {
  unidade: Unidade; quantidadeUnidade: number;
  tamanhos: { nome: string; quantidade: number; embalagem: ComponenteFicha | null }[];
  /** as tarjas do produto marcadas no assistente (o produto não tem campo de tarjas); ausente = nenhuma */
  tarjas?: Tarja[];
}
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
/** Vale para a unidade se o produto está em `produtos` ou a categoria em `categorias`. */
export interface RegraLeveN {
  id: string; lojaId: string; nome: string; categorias: string[]; produtos: string[]; n: number; precoGrupoCentavos: number;
  /** produto que vai junto, sem preço (a baixa usa a ficha dele) */
  acompanha: { produtoId: string; quantidade: number } | null; inicio: string | null; fim: string | null;
  ativa: boolean; atualizadoEm: string;
}
/** Quando a faixa de atacado vale: sempre, ou só na janela HH:MM (no fuso da loja; pode virar a noite). */
export interface ConfigAtacado { modo: 'sempre' | 'horario'; inicio: string; fim: string; fuso: string }
export type TipoMovimento = 'entrada' | 'venda' | 'perda' | 'ajuste_contagem' | 'abertura_garrafa' | 'producao';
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
