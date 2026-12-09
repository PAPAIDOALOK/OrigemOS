import { describe, expect, it } from 'vitest';
import { produtoCardapio, produtoDoCardapio, type Produto } from '@origem/core';
import { temEscolhas } from '../src/LancarItem';

const base = (over: Partial<Produto>): Produto => ({
  id: 'p', lojaId: 'L1', nome: 'P', categoria: 'C', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'i', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '', ...over,
});
const grupo = { id: 'g', nome: 'Ponto', min: 1, max: 1, opcoes: [{ id: 'o', nome: 'Mal', componentes: [{ insumoId: 'i', quantidade: 1 }], acrescimoCentavos: 0 }] };

/** O produto do cardápio do celular tem as mesmas escolhas que o `LancarItem` vê no produto inteiro do caixa. */
describe('ProdutoCardapio no LancarItem', () => {
  const agora = '2026-12-09T20:00:00Z';
  const converte = (p: Produto, todos: Produto[]) => {
    const nomes = new Map<string, string>([['cebola', 'Cebola']]);
    const noCelular = new Map(todos.map((x) => [x.id, produtoDoCardapio(produtoCardapio(x, nomes, [], agora, { esgotado: false, temFoto: false }))]));
    return { celular: noCelular.get(p.id)!, noCelular, caixa: new Map(todos.map((x) => [x.id, x])) };
  };

  it('temEscolhas dá o mesmo para grupos, removíveis, combinação, combo e produto simples', () => {
    const simples = base({ id: 's' });
    const grupos = base({ id: 'g', ficha: { fixos: [], grupos: [grupo] } });
    const removivel = base({ id: 'r', ficha: { fixos: [], grupos: [], removiveis: ['cebola'] } });
    const meio = base({ id: 'm', ficha: { fixos: [], grupos: [], combinacao: { categorias: ['C'], partes: 2, preco: 'media', utensilios: [] } } });
    const combo = base({ id: 'c', combo: { componentes: [{ produtoId: 'g', quantidade: 1 }, { produtoId: 's', quantidade: 1 }], utensilios: [] } });
    const todos = [simples, grupos, removivel, meio, combo];
    for (const p of todos) {
      const { celular, noCelular, caixa } = converte(p, todos);
      expect(temEscolhas(celular, noCelular), p.id).toBe(temEscolhas(p, caixa));
    }
    expect(temEscolhas(converte(simples, todos).celular, new Map())).toBe(false);
  });
});
