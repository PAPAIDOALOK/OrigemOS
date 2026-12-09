import { promocaoVigente, regraVigente } from '../promocao';
import type { Combinacao, Produto, RegraLeveN } from '../tipos';
import { rotuloLeveN } from '../vitrine';
import { listarCategorias, nomeDaCategoria, type Organizacao } from './categorias';

/** Um grupo de escolha como o cliente vê: sem a receita (os componentes) das opções. */
export interface GrupoCardapio {
  id: string; nome: string; min: number; max: number; papel?: 'tamanho' | 'adicionais';
  opcoes: { id: string; nome: string; acrescimoCentavos: number }[];
}

/**
 * O que o `LancarItem` (`@origem/ui`) precisa para rodar a sequência de escolhas no celular: os grupos da ficha, os
 * ingredientes que dá para tirar, o combo (os produtos de dentro) e a combinação (os sabores). Nada de receita, custo,
 * saldo nem insumo além do id e do nome dos que dá para tirar.
 */
export interface EscolhasCardapio {
  grupos: GrupoCardapio[];
  removiveis: { insumoId: string; nome: string }[];
  combo: { componentes: { produtoId: string; quantidade: number }[] } | null;
  combinacao: Pick<Combinacao, 'categorias' | 'partes' | 'preco' | 'explicacao'> | null;
}

export interface ProdutoCardapio {
  id: string; nome: string; categoria: string; precoCentavos: number;
  /** só a promoção valendo agora */
  promocao: { precoCentavos: number } | null;
  /** o rótulo da regra Leve N valendo ("Leve 3 por R$ 20,00"), ou null */
  leveN: string | null;
  esgotado: boolean;
  temFoto: boolean;
  /** null: o produto não tem nada a escolher (entra direto na sacola) */
  escolhas: EscolhasCardapio | null;
}

export type DepartamentoCardapio = { nome: string; categorias: { nome: string; produtos: ProdutoCardapio[] }[] };
export interface CardapioPublico {
  departamentos: DepartamentoCardapio[];
  /**
   * As partes fixas de um combo que o cardápio não lista (inativas ou desligadas no balcão), pelo id: só para a sequência
   * de escolhas ler as opções delas, nunca à venda. Os sabores de uma combinação são escolhas e só vêm em `departamentos`.
   */
  componentes: ProdutoCardapio[];
}

/** O rótulo da primeira regra Leve N valendo agora que alcança o produto, ou null. */
export function leveNDoProduto(p: Produto, regras: readonly RegraLeveN[], agora: string): string | null {
  const r = regras.find((x) => regraVigente(x, agora) && (x.produtos.includes(p.id) || x.categorias.includes(p.categoria)));
  return r ? rotuloLeveN(r) : null;
}

/** As escolhas do produto como o cliente vê, ou null se não tem nenhuma (a mesma conta de `temEscolhas`, sem olhar dentro do combo). */
export function escolhasDoCardapio(p: Produto, nomesInsumos: ReadonlyMap<string, string>): EscolhasCardapio | null {
  const removiveis = (p.ficha.removiveis ?? []).map((insumoId) => ({ insumoId, nome: nomesInsumos.get(insumoId) ?? insumoId }));
  const c = p.ficha.combinacao;
  const e: EscolhasCardapio = {
    grupos: p.ficha.grupos.map((g) => ({
      id: g.id, nome: g.nome, min: g.min, max: g.max, ...(g.papel ? { papel: g.papel } : {}),
      opcoes: g.opcoes.map((o) => ({ id: o.id, nome: o.nome, acrescimoCentavos: o.acrescimoCentavos })),
    })),
    removiveis,
    combo: p.combo ? { componentes: p.combo.componentes.map((x) => ({ produtoId: x.produtoId, quantidade: x.quantidade })) } : null,
    combinacao: c ? { categorias: [...c.categorias], partes: c.partes, preco: c.preco, ...(c.explicacao ? { explicacao: c.explicacao } : {}) } : null,
  };
  return e.grupos.length > 0 || e.removiveis.length > 0 || e.combo !== null || e.combinacao !== null ? e : null;
}

/** O produto do cardápio sem esgotado nem foto (para o que só serve à sequência de escolhas). */
export function produtoCardapio(
  p: Produto, nomesInsumos: ReadonlyMap<string, string>, regras: readonly RegraLeveN[], agora: string,
  extra: { esgotado: boolean; temFoto: boolean },
): ProdutoCardapio {
  return {
    id: p.id, nome: p.nome, categoria: p.categoria, precoCentavos: p.precoCentavos,
    promocao: promocaoVigente(p.promocao, agora) ? { precoCentavos: p.promocao!.precoCentavos } : null,
    leveN: leveNDoProduto(p, regras, agora), esgotado: extra.esgotado, temFoto: extra.temFoto,
    escolhas: escolhasDoCardapio(p, nomesInsumos),
  };
}

/**
 * Um `Produto` para o `LancarItem`: só o que a sequência de escolhas usa (grupos sem receita, removíveis, combo e combinação),
 * com a ficha, o código e as faixas vazios. O preço do celular é só para mostrar; o caixa recalcula tudo.
 */
export function produtoDoCardapio(p: ProdutoCardapio, lojaId = ''): Produto {
  const e = p.escolhas;
  return {
    id: p.id, lojaId, nome: p.nome, categoria: p.categoria, precoCentavos: p.promocao?.precoCentavos ?? p.precoCentavos,
    codigo: null, faixasPreco: [],
    ficha: {
      fixos: [],
      grupos: (e?.grupos ?? []).map((g) => ({ ...g, opcoes: g.opcoes.map((o) => ({ ...o, componentes: [] })) })),
      ...(e && e.removiveis.length > 0 ? { removiveis: e.removiveis.map((r) => r.insumoId) } : {}),
      ...(e?.combinacao ? { combinacao: { ...e.combinacao, utensilios: [] } } : {}),
    },
    combo: e?.combo ? { componentes: e.combo.componentes, utensilios: [] } : null,
    promocao: null, ativo: true, atualizadoEm: '',
  };
}

/** Os departamentos e as categorias na ordem da lista de Categorias, só com o que tem produto no cardápio. */
export function montarCardapio(produtos: readonly ProdutoCardapio[], org: Organizacao | null): DepartamentoCardapio[] {
  const { departamentos } = listarCategorias(produtos.map((p) => p.categoria), org);
  const porCategoria = new Map<string, ProdutoCardapio[]>();
  for (const p of produtos) {
    const c = nomeDaCategoria(p.categoria);
    porCategoria.set(c, [...(porCategoria.get(c) ?? []), p]);
  }
  return departamentos
    .map((d) => ({ nome: d.nome, categorias: d.categorias.map((c) => ({ nome: c.nome, produtos: porCategoria.get(c.nome) ?? [] })).filter((c) => c.produtos.length > 0) }))
    .filter((d) => d.categorias.length > 0);
}
