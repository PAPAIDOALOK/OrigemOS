import { baixarTotais, componentesDaUnidade } from './baixa';
import type { Aviso, Combinacao, ComponenteFicha, Contexto, Insumo, Movimento, Produto, Saldo } from './tipos';

/** Erro de qualquer problema nos sabores de uma combinação (tamanho da lista, sabor repetido, inativo, fora das categorias...). */
export const MSG_SABORES = 'Escolha um sabor diferente para cada parte';

/**
 * A receita de um sabor dentro da combinação: os fixos da ficha dele, no tamanho base ("vem só ela"). Os grupos
 * (tamanhos, adicionais, escolhas) ficam de fora. Sabor do Fabrico na hora com um tamanho só e embalagem: a embalagem
 * é o último fixo e também fica de fora (com vários tamanhos ela está na opção do grupo, que já não entra).
 */
export function receitaDoSabor(p: Produto): ComponenteFicha[] {
  const { fixos, fabrico } = p.ficha;
  const embalagem = fabrico?.tamanhos.length === 1 ? fabrico.tamanhos[0]!.embalagem : null;
  if (embalagem && fixos[fixos.length - 1]?.insumoId === embalagem.insumoId) return fixos.slice(0, -1);
  return fixos;
}

/**
 * Preço de uma unidade (centavos, sem os opcionais) pelos sabores dela: o maior `precoCentavos` de balcão ou a média
 * arredondada ao centavo (meio centavo arredonda para cima). Promoção e atacado dos sabores não entram. Sem sabores: 0.
 */
export function precoDaCombinacao(c: Combinacao, sabores: Produto[]): number {
  if (sabores.length === 0) return 0;
  const precos = sabores.map((s) => s.precoCentavos);
  if (c.preco === 'mais_cara') return Math.max(...precos);
  return Math.round(precos.reduce((t, p) => t + p, 0) / precos.length);
}

/** Os produtos que podem ser sabor da combinação: ativos, das categorias marcadas, sem combo nem outra combinação (na ordem recebida). */
export function saboresPossiveis(c: Combinacao, produtos: Iterable<Produto>): Produto[] {
  return [...produtos].filter((p) => p.ativo && c.categorias.includes(p.categoria) && !p.combo && !p.ficha.combinacao);
}

/**
 * O menor preço de uma unidade (sem os opcionais), o "a partir de": os `partes` sabores possíveis mais baratos.
 * null se não há sabores bastantes para as partes.
 */
export function precoMinimoDaCombinacao(c: Combinacao, produtos: Iterable<Produto>): number | null {
  const baratos = saboresPossiveis(c, produtos).sort((a, b) => a.precoCentavos - b.precoCentavos).slice(0, c.partes);
  return baratos.length < c.partes ? null : precoDaCombinacao(c, baratos);
}

const FRACAO: Record<number, string> = { 2: '½', 3: '⅓', 4: '¼' };

/** "½ Batata + ½ Calabresa" (3 partes: ⅓; 4 partes: ¼). */
export function textoDosSabores(partes: number, nomes: string[]): string {
  const f = FRACAO[partes] ?? `1/${partes}`;
  return nomes.map((n) => `${f} ${n}`).join(' + ');
}

/** Os sabores em blocos, um por unidade (partes = tamanho da lista ÷ quantidade). */
export function saboresPorUnidade(sabores: readonly string[], quantidade: number): string[][] {
  if (quantidade <= 0 || sabores.length === 0) return [];
  const partes = sabores.length / quantidade;
  return Array.from({ length: quantidade }, (_, k) => sabores.slice(k * partes, (k + 1) * partes));
}

/** Um texto por unidade ("½ Batata + ½ Calabresa"), pelos nomes atuais dos produtos (sabor que não existe sai pelo id). */
export function textosDosSabores(sabores: readonly string[] | undefined, quantidade: number, produtos: Map<string, Produto>): string[] {
  return saboresPorUnidade(sabores ?? [], quantidade)
    .map((bloco) => textoDosSabores(bloco.length, bloco.map((id) => produtos.get(id)?.nome ?? id)));
}

/** O preço base de cada unidade pelos sabores dela (os blocos de `c.partes`); sabor que não existe não entra. */
export function precosDasUnidades(c: Combinacao, sabores: readonly string[], produtos: Map<string, Produto>): number[] {
  const precos: number[] = [];
  for (let k = 0; k < sabores.length; k += c.partes) {
    const bloco = sabores.slice(k, k + c.partes).map((id) => produtos.get(id)).filter((p): p is Produto => p !== undefined);
    precos.push(precoDaCombinacao(c, bloco));
  }
  return precos;
}

export interface ItemCombinacao {
  produto: Produto; quantidade: number; escolhas: Record<string, string[]>;
  /** partes × quantidade produtoIds, unidade a unidade */
  sabores: readonly string[];
  removidos?: string[];
}

/**
 * Baixa de uma combinação vendida: por unidade, os fixos da combinação (embalagem e utensílios) e os opcionais
 * escolhidos, mais a receita de cada sabor × 1/partes (partes = sabores ÷ quantidade). Sabor que não existe mais não
 * baixa nada; estoque negativo só avisa.
 */
export function calcularBaixaCombinacao(
  item: ItemCombinacao, produtos: Map<string, Produto>, insumos: Map<string, Insumo>, saldos: Map<string, Saldo>,
  referencia: string, ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[] } {
  const proprios = componentesDaUnidade(item);
  const partes = item.sabores.length / item.quantidade;
  if (!Number.isInteger(partes) || partes < 1) throw new Error(`Sabores da combinação: ${item.sabores.length} para ${item.quantidade}`);
  const totais = new Map<string, number>();
  const somar = (insumoId: string, q: number): void => void totais.set(insumoId, (totais.get(insumoId) ?? 0) + q);
  for (const c of proprios) somar(c.insumoId, c.quantidade * item.quantidade);
  for (const id of item.sabores) {
    const sabor = produtos.get(id);
    if (sabor) for (const c of receitaDoSabor(sabor)) somar(c.insumoId, c.quantidade / partes);
  }
  return baixarTotais(totais, insumos, saldos, 'venda', referencia, ctx);
}
