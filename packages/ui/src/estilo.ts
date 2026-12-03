import { precoMinimoDaCombinacao, textosDosSabores } from '@origem/core';
import type { EscolhaComponente, Produto } from '@origem/core';
import { reais } from './formato';

/** alvo de toque mínimo de 44 px: estes componentes rodam também no celular */
export const BOTAO = { minHeight: 44 } as const;
/** rótulo de opção (radio/checkbox): precisa ser flex para o minHeight valer */
export const OPCAO = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 } as const;

/** nomes das opções escolhidas, na ordem dos grupos da ficha; ex.: "Vodka, Red Bull" */
export function textoEscolhas(p: Produto, escolhas: Record<string, string[]>): string {
  const nomes: string[] = [];
  for (const g of p.ficha.grupos) {
    for (const oId of escolhas[g.id] ?? []) nomes.push(g.opcoes.find((o) => o.id === oId)?.nome ?? oId);
  }
  return nomes.join(', ');
}

/** o que o cliente pediu para tirar: "sem Cebola, sem Gelo" (o id, se não há o nome do insumo) */
export function textoRemovidos(removidos: string[] | undefined, nomesInsumos?: Map<string, string>): string {
  return (removidos ?? []).map((id) => `sem ${nomesInsumos?.get(id) ?? id}`).join(', ');
}

/**
 * Escolhas de dentro do combo, uma por unidade de componente que tem escolha: "Copão (Vodka, Red Bull) · Copão (Gin)".
 * Combo com quantidade > 1 e todas as unidades iguais mostra uma unidade só.
 */
export function textoEscolhasCombo(escolhasCombo: EscolhaComponente[] | null, quantidade: number, produtos: Map<string, Produto>): string {
  if (!escolhasCombo || escolhasCombo.length === 0) return '';
  const textos = escolhasCombo.map((e) => {
    const p = produtos.get(e.produtoId);
    const t = p ? textoEscolhas(p, e.escolhas) : '';
    return t ? `${p!.nome} (${t})` : '';
  });
  const porCombo = quantidade > 0 && textos.length % quantidade === 0 ? textos.length / quantidade : textos.length;
  const primeiro = textos.slice(0, porCombo);
  const iguais = textos.every((t, k) => t === primeiro[k % porCombo]);
  return (iguais ? primeiro : textos).filter((t) => t !== '').join(' · ');
}

/**
 * Os sabores da combinação ("½ Batata + ½ Calabresa"), um por unidade, separados por " · "; todas as unidades iguais
 * mostram uma só. Sem sabores: ''.
 */
export function textoSabores(sabores: readonly string[] | undefined, quantidade: number, produtos: Map<string, Produto>): string {
  const textos = textosDosSabores(sabores, quantidade, produtos);
  return (textos.every((t) => t === textos[0]) ? textos.slice(0, 1) : textos).join(' · ');
}

/**
 * O preço de um produto para mostrar: o de balcão ("R$ 59,90/kg" no por quilo); na combinação (que não tem preço próprio), "a partir de R$ X" pelos
 * sabores mais baratos de `produtos`, ou '' se não há sabores bastantes (nunca "R$ 0,00").
 */
export function textoPreco(p: Produto, produtos: Iterable<Produto>): string {
  if (p.ficha.porQuilo) return `${reais(p.precoCentavos)}/kg`;
  const c = p.ficha.combinacao;
  if (!c) return reais(p.precoCentavos);
  const minimo = precoMinimoDaCombinacao(c, produtos);
  return minimo === null ? '' : `a partir de ${reais(minimo)}`;
}
