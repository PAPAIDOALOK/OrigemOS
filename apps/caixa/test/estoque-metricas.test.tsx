// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
    for (const c of ['A', 'B', 'C']) expect(within(screen.getByRole('group', { name: `Classe ${c}` })).getByText('1 produto')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Classe A' })).getByText(/^R\$\s80,00$/)).toBeTruthy();
    const categorias = within(screen.getByRole('list', { name: 'Faturamento por categoria' })).getAllByRole('listitem');
    expect(categorias.map((l) => l.textContent?.replace(/\s/g, ' '))).toEqual(['PorçõesR$ 80,00', 'BarR$ 20,00']);
    const un = within(screen.getByRole('list', { name: 'Unidades vendidas' })).getAllByRole('listitem').map((l) => l.textContent);
    expect(un).toEqual(['Cerveja30 un', 'Balinha5 un', 'Picanha2 un']);
  });

  it('sem operador, a aba mostra o pedido de PIN e não consulta as métricas', async () => {
    const api = fakeApi(cheias);
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} exigirOperador={() => <p>Entre com seu PIN</p>} />));
    await user.click(await screen.findByRole('tab', { name: 'Métricas' }));
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Classe A' })).toBeNull();
    expect(api.metricasEstoque).not.toHaveBeenCalled();
  });

  it('Mês passado consulta [dia 1 do mês passado, dia 1 deste mês)', async () => {
    const api = fakeApi(cheias);
    const user = userEvent.setup();
    await abrir(user);
    await screen.findAllByText('Picanha');
    await user.click(screen.getByRole('button', { name: 'Este mês' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Mês passado' }));
    await waitFor(() => expect(api.metricasEstoque).toHaveBeenCalledTimes(2));
    const h = new Date();
    expect(api.metricasEstoque.mock.calls[1]).toEqual([new Date(h.getFullYear(), h.getMonth() - 1, 1).toISOString(), new Date(h.getFullYear(), h.getMonth(), 1).toISOString()]);
  });

  it('Escolher datas consulta [De, dia seguinte ao Até) só quando as duas datas estão preenchidas', async () => {
    const api = fakeApi(cheias);
    const user = userEvent.setup();
    await abrir(user);
    await screen.findAllByText('Picanha');
    await user.click(screen.getByRole('button', { name: 'Este mês' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Escolher datas' }));
    await user.type(screen.getByLabelText('De'), '2026-10-05');
    expect(api.metricasEstoque).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText('Até'), '2026-10-20');
    await waitFor(() => expect(api.metricasEstoque).toHaveBeenCalledTimes(2));
    expect(api.metricasEstoque.mock.calls[1]).toEqual([new Date(2026, 9, 5).toISOString(), new Date(2026, 9, 21).toISOString()]);
  });

  it('as outras sub-abas mostram Em construção', async () => {
    fakeApi(cheias);
    const user = userEvent.setup();
    await abrir(user);
    await user.click(await screen.findByRole('button', { name: 'Balança' }));
    expect(screen.getByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeTruthy();
  });
});
