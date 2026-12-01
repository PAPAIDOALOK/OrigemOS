// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MetricasEstoque } from '@origem/db';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { comTopo } from './topo-de-teste';

const VAZIO = 'Nenhuma venda no período. Amplie a data acima.';
const vazias: MetricasEstoque = {
  porCategoria: [], produtos: [],
  classes: [{ classe: 'A', produtos: 0, faturamentoCentavos: 0 }, { classe: 'B', produtos: 0, faturamentoCentavos: 0 }, { classe: 'C', produtos: 0, faturamentoCentavos: 0 }],
};
const cheias: MetricasEstoque = {
  porCategoria: [{ categoria: 'Porções', faturamentoCentavos: 8000 }, { categoria: 'Bar', faturamentoCentavos: 2000 }],
  produtos: [
    { produtoId: 'a', nome: 'Picanha', categoria: 'Porções', quantidade: 2, faturamentoCentavos: 8000 },
    { produtoId: 'b', nome: 'Cerveja', categoria: 'Bar', quantidade: 30, faturamentoCentavos: 1500 },
    { produtoId: 'c', nome: 'Balinha', categoria: 'Bar', quantidade: 5, faturamentoCentavos: 500 },
  ],
  classes: [{ classe: 'A', produtos: 1, faturamentoCentavos: 8000 }, { classe: 'B', produtos: 1, faturamentoCentavos: 1500 }, { classe: 'C', produtos: 1, faturamentoCentavos: 500 }],
};

function fakeApi(m: MetricasEstoque) {
  const api = {
    listarProdutos: vi.fn(async () => []), listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => ({})), listarMovimentos: vi.fn(async () => []),
    metricasEstoque: vi.fn(async (_de: string, _ate: string) => m),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
afterEach(() => cleanup());
async function abrir(user: ReturnType<typeof userEvent.setup>) {
  render(comTopo(<Estoque restaurando={false} />));
  await user.click(await screen.findByRole('tab', { name: 'Métricas' }));
}

describe('Métricas', () => {
  it('sem vendas: os três vazios literais, os textos do print e os cartões zerados', async () => {
    const api = fakeApi(vazias);
    await abrir(userEvent.setup());
    expect(await screen.findAllByText(VAZIO)).toHaveLength(3);
    expect(screen.getByText('Quanto entrou no período, em que categoria caiu e quais itens fizeram o número.')).toBeTruthy();
    expect(screen.getByText('Quanto cada produto traz de dinheiro, e quais sustentam a loja.')).toBeTruthy();
    expect(screen.getByText('Quantas unidades saíram no período. É o número que diz quantas caixas pedir.')).toBeTruthy();
    expect(screen.getByText('Este mês')).toBeTruthy();
    const a = screen.getByRole('group', { name: 'Classe A' });
    expect(within(a).getByText('0 produtos')).toBeTruthy();
    expect(within(a).getByText('80% do faturamento')).toBeTruthy();
    expect(within(a).getByText('Não podem faltar. Ajuste o estoque mínimo destes primeiro.')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Classe B' })).getByText('Caso a caso.')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Classe C' })).getByText('Muito item para pouco dinheiro. Candidatos a corte.')).toBeTruthy();
    const [de, ate] = api.metricasEstoque.mock.calls[0]!;
    expect(new Date(de).getDate()).toBe(1);
    expect(new Date(ate).getDate()).toBe(1);
    expect(new Date(ate).getTime()).toBeGreaterThan(Date.now());
  });

  it('com vendas: cartões preenchidos, categorias, ABC e unidades (mais vendido primeiro)', async () => {
    fakeApi(cheias);
    await abrir(userEvent.setup());
    await screen.findAllByText('Picanha');
    expect(screen.queryByText(VAZIO)).toBeNull();
    for (const c of ['A', 'B', 'C']) expect(within(screen.getByRole('group', { name: `Classe ${c}` })).getByText('1 produtos')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Classe A' })).getByText(/^R\$\s80,00$/)).toBeTruthy();
    const categorias = within(screen.getByRole('list', { name: 'Faturamento por categoria' })).getAllByRole('listitem');
    expect(categorias.map((l) => l.textContent?.replace(/\s/g, ' '))).toEqual(['PorçõesR$ 80,00', 'BarR$ 20,00']);
    const un = within(screen.getByRole('list', { name: 'Unidades vendidas' })).getAllByRole('listitem').map((l) => l.textContent);
    expect(un).toEqual(['Cerveja30 un', 'Balinha5 un', 'Picanha2 un']);
  });

  it('as outras sub-abas mostram Em construção', async () => {
    fakeApi(cheias);
    const user = userEvent.setup();
    await abrir(user);
    await user.click(await screen.findByRole('button', { name: 'Balança' }));
    expect(screen.getByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeTruthy();
  });
});
