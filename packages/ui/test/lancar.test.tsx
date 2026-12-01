// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ItemLancadoEntrada, Produto } from '@origem/core';
import { LancarItem, itemSemEscolhas, temEscolhas } from '../src/LancarItem';

afterEach(cleanup);

const opcao = (id: string, nome: string) => ({ id, nome, componentes: [], acrescimoCentavos: 0 });
const copao: Produto = {
  id: 'copao', lojaId: 'origem', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2500, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: {
    fixos: [],
    grupos: [
      { id: 'g1', nome: 'Álcool', min: 1, max: 1, opcoes: [opcao('o1', 'Vodka'), opcao('o2', 'Gin')] },
      { id: 'g2', nome: 'Energético', min: 1, max: 1, opcoes: [opcao('e1', 'Red Bull'), opcao('e2', 'Monster')] },
    ],
  },
  ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
};
const agua: Produto = { ...copao, id: 'agua', nome: 'Água', categoria: 'Bebidas', precoCentavos: 500, ficha: { fixos: [], grupos: [] } };

describe('LancarItem', () => {
  it('não habilita Adicionar até escolher o grupo obrigatório', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={[copao, agua]} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Copão' }));
    const adicionar = screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement;
    expect(adicionar.disabled).toBe(true);
    await u.click(screen.getByRole('radio', { name: 'Vodka' }));
    expect(adicionar.disabled).toBe(true);
    await u.click(screen.getByRole('radio', { name: 'Red Bull' }));
    expect(adicionar.disabled).toBe(false);
  });

  it('copão em no máximo 4 toques a partir do resultado da busca', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[copao]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Copão' })); // 1
    await u.click(screen.getByRole('radio', { name: 'Vodka' })); // 2
    await u.click(screen.getByRole('radio', { name: 'Red Bull' })); // 3
    await u.click(screen.getByRole('button', { name: 'Adicionar' })); // 4
    expect(screen.getByRole('list', { name: 'Carrinho' }).textContent).toContain('Copão');
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    const itens = aoLancar.mock.calls[0]![0];
    expect(itens).toHaveLength(1);
    expect(itens[0]).toMatchObject({ produtoId: 'copao', quantidade: 1, escolhas: { g1: ['o1'], g2: ['e1'] }, observacao: '' });
    expect(itens[0]!.id).toMatch(/[0-9a-f-]{36}/);
  });

  it('produto sem escolhas, quantidade e observação', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[agua]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Água' }));
    await u.click(screen.getByRole('button', { name: 'Mais' }));
    await u.type(screen.getByLabelText('Observação'), 'sem gelo');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({ produtoId: 'agua', quantidade: 2, observacao: 'sem gelo' });
  });

  it('Enviar duas vezes rápido chama aoLancar uma vez e limpa o carrinho', async () => {
    const u = userEvent.setup();
    let fim!: () => void;
    const aoLancar = vi.fn(() => new Promise<void>((r) => { fim = r; }));
    render(<LancarItem produtos={[agua]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Água' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await u.dblClick(screen.getByRole('button', { name: 'Enviar' }));
    expect(aoLancar).toHaveBeenCalledTimes(1);
    fim();
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Carrinho' })).toBeNull());
    expect(aoLancar).toHaveBeenCalledTimes(1);
  });

  it('se o envio falha, mantém o carrinho e mostra o erro', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async () => { throw new Error('Sem conexão com a loja'); });
    render(<LancarItem produtos={[agua]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Água' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Sem conexão com a loja');
    expect(screen.getByRole('list', { name: 'Carrinho' }).textContent).toContain('Água');
    expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('LancarItem (alvos de toque e envio)', () => {
  it('opções e botões têm 44 px de altura mínima (label em flex)', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={[copao]} aoLancar={async () => {}} />);
    const produto = screen.getByRole('button', { name: 'Copão' });
    expect(produto.style.minHeight).toBe('44px');
    expect(screen.getByLabelText('Buscar produto').style.minHeight).toBe('44px');
    await u.click(produto);
    const label = screen.getByRole('radio', { name: 'Vodka' }).closest('label')!;
    expect(label.style.display).toBe('flex');
    expect(label.style.minHeight).toBe('44px');
  });

  it('item adicionado durante o envio continua no carrinho após o sucesso', async () => {
    const u = userEvent.setup();
    let fim!: () => void;
    const aoLancar = vi.fn(() => new Promise<void>((r) => { fim = r; }));
    render(<LancarItem produtos={[agua, { ...agua, id: 'suco', nome: 'Suco' }]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Água' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(true);
    await u.click(screen.getByRole('button', { name: 'Suco' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    fim();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Enviar' }) as HTMLButtonElement).disabled).toBe(false));
    const carrinho = screen.getByRole('list', { name: 'Carrinho' });
    expect(carrinho.textContent).toContain('Suco');
    expect(carrinho.textContent).not.toContain('Água');
  });
});

const batata: Produto = { ...agua, id: 'batata', nome: 'Batata 500g', categoria: 'Cozinha', precoCentavos: 2000 };
const combo: Produto = {
  ...agua, id: 'combo', nome: 'Combo Copão', categoria: 'Combos', precoCentavos: 6000,
  combo: { componentes: [{ produtoId: 'copao', quantidade: 2 }, { produtoId: 'batata', quantidade: 1 }], utensilios: [] },
};
const kit: Produto = {
  ...agua, id: 'kit', nome: 'Kit Água', categoria: 'Combos', precoCentavos: 900,
  combo: { componentes: [{ produtoId: 'agua', quantidade: 2 }], utensilios: [] },
};

describe('LancarItem: combo', () => {
  it('uma seção por unidade de componente; 2 copões exigem 2 escolhas e saem em escolhasCombo', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[combo, copao, batata]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Combo Copão' }));
    const copao1 = screen.getByRole('group', { name: 'Copão 1' });
    const copao2 = screen.getByRole('group', { name: 'Copão 2' });
    // sem nada a escolher: só o nome, sem seção vazia
    expect(screen.queryByRole('group', { name: 'Batata 500g' })).toBeNull();
    expect(screen.getByText('Batata 500g')).toBeTruthy();
    const adicionar = screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement;
    expect(adicionar.disabled).toBe(true);
    await u.click(within(copao1).getByRole('radio', { name: 'Vodka' }));
    await u.click(within(copao1).getByRole('radio', { name: 'Red Bull' }));
    expect(adicionar.disabled).toBe(true);
    expect(screen.getByText('Escolha 1 em Álcool (Copão 2)')).toBeTruthy();
    await u.click(within(copao2).getByRole('radio', { name: 'Gin' }));
    // a escolha de um copão não muda a do outro
    expect((within(copao1).getByRole('radio', { name: 'Vodka' }) as HTMLInputElement).checked).toBe(true);
    await u.click(within(copao2).getByRole('radio', { name: 'Monster' }));
    expect(adicionar.disabled).toBe(false);
    await u.click(adicionar);
    expect(screen.getByRole('list', { name: 'Carrinho' }).textContent).toContain('Copão (Vodka, Red Bull) · Copão (Gin, Monster)');
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({
      produtoId: 'combo', quantidade: 1, escolhas: {},
      escolhasCombo: [
        { produtoId: 'copao', escolhas: { g1: ['o1'], g2: ['e1'] } },
        { produtoId: 'copao', escolhas: { g1: ['o2'], g2: ['e2'] } },
        { produtoId: 'batata', escolhas: {} },
      ],
    });
  });

  it('a quantidade do combo repete as escolhas de cada unidade', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[combo, copao, batata]} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Combo Copão' }));
    for (const nome of ['Copão 1', 'Copão 2']) {
      await u.click(within(screen.getByRole('group', { name: nome })).getByRole('radio', { name: 'Vodka' }));
      await u.click(within(screen.getByRole('group', { name: nome })).getByRole('radio', { name: 'Red Bull' }));
    }
    await u.click(screen.getByRole('button', { name: 'Mais' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    const item = aoLancar.mock.calls[0]![0][0]!;
    expect(item.quantidade).toBe(2);
    expect(item.escolhasCombo!.map((e) => e.produtoId)).toEqual(['copao', 'copao', 'batata', 'copao', 'copao', 'batata']);
  });

  it('imediato: combo com escolhas abre a escolha; combo sem escolhas lança direto com escolhasCombo', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[combo, kit, copao, batata, agua]} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Kit Água' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({
      produtoId: 'kit', quantidade: 1, escolhasCombo: [{ produtoId: 'agua', escolhas: {} }, { produtoId: 'agua', escolhas: {} }],
    });
    await u.click(screen.getByRole('button', { name: 'Combo Copão' }));
    expect(aoLancar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('group', { name: 'Copão 1' })).toBeTruthy();
  });

  it('componente inativo (fora do cardápio) vem de `componentes` e pede as escolhas dele', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    const inativo = { ...copao, ativo: false };
    const todos = new Map([combo, inativo, batata].map((p) => [p.id, p]));
    render(<LancarItem produtos={[combo, batata]} componentes={todos} aoLancar={aoLancar} imediato />);
    expect(screen.queryByRole('button', { name: 'Copão' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Combo Copão' }));
    expect(aoLancar).not.toHaveBeenCalled();
    const adicionar = screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement;
    expect(adicionar.disabled).toBe(true);
    for (const nome of ['Copão 1', 'Copão 2']) {
      await u.click(within(screen.getByRole('group', { name: nome })).getByRole('radio', { name: 'Gin' }));
      await u.click(within(screen.getByRole('group', { name: nome })).getByRole('radio', { name: 'Monster' }));
    }
    await u.click(adicionar);
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]!.escolhasCombo).toEqual([
      { produtoId: 'copao', escolhas: { g1: ['o2'], g2: ['e2'] } }, { produtoId: 'copao', escolhas: { g1: ['o2'], g2: ['e2'] } },
      { produtoId: 'batata', escolhas: {} },
    ]);
  });

  it('temEscolhas e itemSemEscolhas olham dentro do combo', () => {
    const porId = new Map([combo, kit, copao, batata, agua].map((p) => [p.id, p]));
    expect(temEscolhas(combo, porId)).toBe(true);
    expect(temEscolhas(kit, porId)).toBe(false);
    expect(temEscolhas(agua, porId)).toBe(false);
    expect(temEscolhas(copao, porId)).toBe(true);
    expect(itemSemEscolhas(agua, porId)).toMatchObject({ produtoId: 'agua', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null });
    expect(itemSemEscolhas(kit, porId).escolhasCombo).toEqual([{ produtoId: 'agua', escolhas: {} }, { produtoId: 'agua', escolhas: {} }]);
  });
});
