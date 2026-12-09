// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ItemLancadoEntrada, Produto } from '@origem/core';
import { LancarItem, itemSemEscolhas, temEscolhas } from '../src/LancarItem';
import { textoPreco } from '../src/estilo';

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

describe('LancarItem: "Sem" ingrediente e tamanho', () => {
  const tamanho = { id: 'fabrico:tamanho', nome: 'Tamanho', min: 1, max: 1, papel: 'tamanho' as const,
    opcoes: [opcao('tamanho:300 ml', '300 ml'), opcao('tamanho:500 ml', '500 ml')] };
  const suco: Produto = {
    ...agua, id: 'suco', nome: 'Suco', categoria: 'Sucos',
    ficha: { fixos: [{ insumoId: 'laranja', quantidade: 200 }, { insumoId: 'acucar', quantidade: 50 }, { insumoId: 'gelo', quantidade: 1 }],
      grupos: [], removiveis: ['acucar', 'gelo'] },
  };
  const sucoTamanho: Produto = { ...suco, id: 'suco2', nome: 'Suco grande', ficha: { ...suco.ficha, grupos: [tamanho] } };
  const nomes = new Map([['acucar', 'Açúcar'], ['gelo', 'Gelo'], ['laranja', 'Laranja']]);

  it('os botões "Sem" ligam e desligam (aria-pressed) e o item sai com removidos; o carrinho mostra "sem X"', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[suco]} nomesInsumos={nomes} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Suco' }));
    expect(screen.queryByRole('button', { name: 'Sem Laranja' })).toBeNull(); // só o que é removível
    const acucar = screen.getByRole('button', { name: 'Sem Açúcar' });
    const gelo = screen.getByRole('button', { name: 'Sem Gelo' });
    expect(acucar.getAttribute('aria-pressed')).toBe('false');
    await u.click(acucar);
    await u.click(gelo);
    expect(acucar.getAttribute('aria-pressed')).toBe('true');
    await u.click(gelo); // desliga
    expect(gelo.getAttribute('aria-pressed')).toBe('false');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(screen.getByRole('list', { name: 'Carrinho' }).textContent).toContain('1x Suco (sem Açúcar)');
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({ produtoId: 'suco', removidos: ['acucar'] });
  });

  it('sem tirar nada, o item não leva removidos; ao trocar de produto os "Sem" voltam desligados', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[suco]} nomesInsumos={nomes} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Suco' }));
    await u.click(screen.getByRole('button', { name: 'Sem Gelo' }));
    await u.click(screen.getByRole('button', { name: 'Trocar produto' }));
    await u.click(screen.getByRole('button', { name: 'Suco' }));
    expect(screen.getByRole('button', { name: 'Sem Gelo' }).getAttribute('aria-pressed')).toBe('false');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).not.toHaveProperty('removidos');
  });

  it('sem o nome do insumo, o botão usa o id', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={[suco]} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Suco' }));
    expect(screen.getByRole('button', { name: 'Sem gelo' })).toBeTruthy();
  });

  it('o tamanho é obrigatório: Adicionar só depois de escolher', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[sucoTamanho]} nomesInsumos={nomes} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Suco grande' }));
    const adicionar = screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement;
    expect(adicionar.disabled).toBe(true);
    expect(screen.getByText('Escolha 1 em Tamanho')).toBeTruthy();
    await u.click(screen.getByRole('radio', { name: '500 ml' }));
    await u.click(screen.getByRole('button', { name: 'Sem Gelo' }));
    await u.click(adicionar);
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({ escolhas: { 'fabrico:tamanho': ['tamanho:500 ml'] }, removidos: ['gelo'] });
  });

  it('imediato: produto com tamanho ou com removíveis abre a escolha em vez de lançar direto', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    const soTamanho: Produto = { ...agua, id: 'cafe', nome: 'Café', ficha: { fixos: [], grupos: [tamanho] } };
    render(<LancarItem produtos={[suco, soTamanho]} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Café' }));
    expect(aoLancar).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: '300 ml' })).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Trocar produto' }));
    await u.click(screen.getByRole('button', { name: 'Suco' }));
    expect(aoLancar).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sem gelo' })).toBeTruthy();
    const porId = new Map([suco, soTamanho, agua].map((p) => [p.id, p]));
    expect(temEscolhas(suco, porId)).toBe(true);
    expect(temEscolhas(soTamanho, porId)).toBe(true);
    expect(temEscolhas(agua, porId)).toBe(false);
  });
});

describe('LancarItem: combinação (Parte 1, Parte 2…)', () => {
  const porcao = (id: string, nome: string, precoCentavos: number, extra: Partial<Produto> = {}): Produto =>
    ({ ...agua, id, nome, categoria: 'Porções', precoCentavos, ...extra });
  const batata = porcao('batata', 'Batata', 3000);
  const calabresa = porcao('calabresa', 'Calabresa', 3500);
  const frango = porcao('frango', 'Frango', 3200);
  const inativa = porcao('inativa', 'Inativa', 100, { ativo: false });
  const comboPorcao = porcao('combo', 'Combo de porção', 100, { combo: { componentes: [{ produtoId: 'batata', quantidade: 2 }], utensilios: [] } });
  const meio: Produto = {
    ...agua, id: 'meio', nome: 'Meio a meio', categoria: 'Combinações', precoCentavos: 0,
    ficha: {
      fixos: [],
      grupos: [{ id: 'op', nome: 'Opcionais', min: 0, max: 1, opcoes: [{ id: 'ch', nome: 'Cheddar', componentes: [], acrescimoCentavos: 500 }] }],
      combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] },
    },
  };
  const outra: Produto = { ...meio, id: 'outra', nome: 'Outra combinação', categoria: 'Porções' };
  const todos = [meio, batata, calabresa, frango, inativa, comboPorcao, outra, agua];
  const parte = (n: number) => screen.getByRole('group', { name: `Parte ${n}` });
  const opcoesDa = (n: number) => within(parte(n)).getAllByRole('radio').map((r) => r.parentElement?.textContent);

  it('uma lista por parte com os sabores ativos das categorias (sem combo nem combinação); o escolhido some das seguintes', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={todos} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    expect(opcoesDa(1)).toEqual(['Batata', 'Calabresa', 'Frango']);
    expect(opcoesDa(2)).toEqual(['Batata', 'Calabresa', 'Frango']);
    await u.click(within(parte(1)).getByRole('radio', { name: 'Batata' }));
    expect(opcoesDa(2)).toEqual(['Calabresa', 'Frango']);
  });

  it('a linha de explicação da combinação aparece embaixo do nome; sem ela, nada', async () => {
    const u = userEvent.setup();
    const explicada: Produto = { ...meio, ficha: { ...meio.ficha, combinacao: { ...meio.ficha.combinacao!, explicacao: 'Metade de um, metade de outro' } } };
    const { unmount } = render(<LancarItem produtos={[explicada, batata, calabresa]} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    const h = screen.getByRole('heading', { name: 'Meio a meio' });
    expect(h.nextElementSibling?.textContent).toBe('Metade de um, metade de outro');
    unmount();
    render(<LancarItem produtos={todos} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    expect(screen.queryByText('Metade de um, metade de outro')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Meio a meio' }).nextElementSibling?.tagName).not.toBe('P');
  });

  it('não adiciona sem todas as partes; trocar a parte 1 pelo sabor da parte 2 limpa a parte 2', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={todos} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    const adicionar = screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement;
    expect(adicionar.disabled).toBe(true);
    expect(screen.getByText('Escolha o sabor da Parte 1')).toBeTruthy();
    await u.click(within(parte(1)).getByRole('radio', { name: 'Batata' }));
    expect(screen.getByText('Escolha o sabor da Parte 2')).toBeTruthy();
    await u.click(within(parte(2)).getByRole('radio', { name: 'Calabresa' }));
    expect(adicionar.disabled).toBe(false);
    await u.click(within(parte(1)).getByRole('radio', { name: 'Calabresa' }));
    expect(within(parte(2)).getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    expect(opcoesDa(2)).toEqual(['Batata', 'Frango']);
    expect(adicionar.disabled).toBe(true);
  });

  it('o preço mostrado acompanha os sabores (mais cara) e os opcionais', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={todos} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('a partir de R$ 32,00');
    await u.click(within(parte(1)).getByRole('radio', { name: 'Batata' }));
    await u.click(within(parte(2)).getByRole('radio', { name: 'Calabresa' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 35,00');
    await u.click(screen.getByRole('radio', { name: 'Cheddar' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 40,00');
  });

  it('média das partes', async () => {
    const u = userEvent.setup();
    const media: Produto = { ...meio, ficha: { ...meio.ficha, combinacao: { ...meio.ficha.combinacao!, preco: 'media' } } };
    render(<LancarItem produtos={[media, batata, calabresa, frango]} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('a partir de R$ 31,00');
    await u.click(within(parte(1)).getByRole('radio', { name: 'Batata' }));
    await u.click(within(parte(2)).getByRole('radio', { name: 'Calabresa' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 32,50');
  });

  it('o item sai com os sabores (repetidos por unidade na quantidade) e o carrinho mostra "½ Batata + ½ Calabresa"', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={todos} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    await u.click(within(parte(1)).getByRole('radio', { name: 'Batata' }));
    await u.click(within(parte(2)).getByRole('radio', { name: 'Calabresa' }));
    await u.click(screen.getByRole('button', { name: 'Mais' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(screen.getByRole('list', { name: 'Carrinho' }).textContent).toContain('2x Meio a meio (½ Batata + ½ Calabresa)');
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({ produtoId: 'meio', quantidade: 2, sabores: ['batata', 'calabresa', 'batata', 'calabresa'] });
  });

  it('produto comum não leva sabores', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={todos} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Água' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).not.toHaveProperty('sabores');
  });

  it('imediato: tocar na combinação sempre abre a escolha; temEscolhas é verdadeiro', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    const semOpcionais: Produto = { ...meio, ficha: { ...meio.ficha, grupos: [] } };
    render(<LancarItem produtos={[semOpcionais, batata, calabresa]} imediato aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Meio a meio' }));
    expect(aoLancar).not.toHaveBeenCalled();
    expect(parte(1)).toBeTruthy();
    await u.click(within(parte(1)).getByRole('radio', { name: 'Batata' }));
    await u.click(within(parte(2)).getByRole('radio', { name: 'Calabresa' }));
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0][0]).toMatchObject({ produtoId: 'meio', quantidade: 1, sabores: ['batata', 'calabresa'] });
    expect(temEscolhas(semOpcionais, new Map())).toBe(true);
  });

  it('duas escolhas na mesma página não dividem os radios das partes', async () => {
    const u = userEvent.setup();
    render(<><div data-testid="a"><LancarItem produtos={todos} produtoInicial={meio} aoLancar={async () => {}} /></div>
      <div data-testid="b"><LancarItem produtos={todos} produtoInicial={meio} aoLancar={async () => {}} /></div></>);
    const parteEm = (t: string) => within(within(screen.getByTestId(t)).getByRole('group', { name: 'Parte 1' }));
    await u.click(parteEm('a').getByRole('radio', { name: 'Batata' }));
    await u.click(parteEm('b').getByRole('radio', { name: 'Calabresa' }));
    expect((parteEm('a').getByRole('radio', { name: 'Batata' }) as HTMLInputElement).checked).toBe(true);
  });

  it('textoPreco: a combinação mostra "a partir de" ou nada, nunca R$ 0,00', () => {
    expect(textoPreco(meio, todos)).toBe('a partir de R$ 32,00');
    expect(textoPreco(meio, [meio, batata])).toBe('');
    expect(textoPreco(agua, todos)).toBe('R$ 5,00');
  });
});

describe('LancarItem: por quilo (Quanto pesou?)', () => {
  const picanha: Produto = {
    ...agua, id: 'picanha', nome: 'Picanha', categoria: 'Açougue', precoCentavos: 5990,
    ficha: { fixos: [{ insumoId: 'pic-g', quantidade: 1000 }], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } },
  };
  const peso = () => screen.getByRole('textbox', { name: 'Peso' }) as HTMLInputElement;

  it('temEscolhas: o produto por quilo sempre pede o peso', () => {
    expect(temEscolhas(picanha, new Map())).toBe(true);
  });

  it('abre "Quanto pesou?" em kg (aceita "0,679"), mostra R$ 59,90/kg e o preço ao vivo; sem quantidade; não adiciona com 0', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[picanha, agua]} aoLancar={aoLancar} />);
    await u.click(screen.getByRole('button', { name: 'Picanha' }));
    expect(screen.getByRole('group', { name: 'Quanto pesou?' })).toBeTruthy();
    expect(screen.getByText('R$ 59,90/kg')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'kg' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByLabelText('Quantidade')).toBeNull();
    const adicionar = screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement;
    expect(adicionar.disabled).toBe(true);
    expect(screen.getByText('Informe quanto pesou')).toBeTruthy();
    await u.type(peso(), '0');
    expect(adicionar.disabled).toBe(true);
    await u.clear(peso());
    await u.type(peso(), '0,679');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 40,67');
    expect(adicionar.disabled).toBe(false);
    await u.click(adicionar);
    expect(screen.getByRole('list', { name: 'Carrinho' }).textContent).toContain('1x Picanha (0,679 kg × R$ 59,90/kg)');
    await u.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(aoLancar.mock.calls[0]![0]).toEqual([expect.objectContaining({ produtoId: 'picanha', quantidade: 1, pesoGramas: 679 })]);
  });

  it('em gramas: "679" g dá o mesmo; trocar a unidade converte o número', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[picanha]} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Picanha' }));
    expect(aoLancar).not.toHaveBeenCalled(); // por quilo nunca lança direto
    await u.click(screen.getByRole('button', { name: 'g' }));
    await u.type(peso(), '679');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 40,67');
    await u.click(screen.getByRole('button', { name: 'kg' }));
    expect(peso().value).toBe('0,679');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0]).toEqual([expect.objectContaining({ produtoId: 'picanha', quantidade: 1, pesoGramas: 679 })]);
  });

  it('promoção vigente: o preço do quilo é o da promoção', async () => {
    const u = userEvent.setup();
    const promo: Produto = { ...picanha, promocao: { precoCentavos: 4990, inicio: '2026-01-01T00:00:00Z', fim: '2099-01-01T00:00:00Z' } };
    render(<LancarItem produtos={[promo]} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Picanha' }));
    expect(screen.getByText('R$ 49,90/kg')).toBeTruthy();
    await u.type(peso(), '1');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 49,90');
  });

  it('textoPreco: por quilo mostra "R$ 59,90/kg"', () => {
    expect(textoPreco(picanha, [picanha])).toBe('R$ 59,90/kg');
  });
});

describe('LancarItem: por quilo — revisão final', () => {
  const picanha: Produto = {
    ...agua, id: 'picanha', nome: 'Picanha', categoria: 'Açougue', precoCentavos: 5990,
    ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } },
  };
  const peso = () => screen.getByRole('textbox', { name: 'Peso' }) as HTMLInputElement;

  it('kg com ponto: "0.679" e "1.500" são 679 g e 1500 g', async () => {
    const u = userEvent.setup();
    render(<LancarItem produtos={[picanha]} aoLancar={async () => {}} />);
    await u.click(screen.getByRole('button', { name: 'Picanha' }));
    await u.type(peso(), '0.679');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 40,67');
    await u.clear(peso());
    await u.type(peso(), '1.500');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 89,85');
  });

  it('acima de 50 kg pede "Confirmar 60 kg?" antes de adicionar', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[picanha]} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Picanha' }));
    await u.type(peso(), '60');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(aoLancar).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: 'Confirmar 60 kg?' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
    expect(aoLancar.mock.calls[0]![0]).toEqual([expect.objectContaining({ pesoGramas: 60000 })]);
  });

  it('50 kg exatos não pedem confirmação; mudar o peso tira o pedido', async () => {
    const u = userEvent.setup();
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[picanha]} aoLancar={aoLancar} imediato />);
    await u.click(screen.getByRole('button', { name: 'Picanha' }));
    await u.type(peso(), '70');
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(screen.getByRole('button', { name: 'Confirmar 70 kg?' })).toBeTruthy();
    await u.clear(peso());
    await u.type(peso(), '50');
    expect(screen.queryByRole('button', { name: /^Confirmar/ })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(aoLancar).toHaveBeenCalledTimes(1));
  });

  it('permitirTrocar=false esconde o "Trocar produto"; por padrão ele aparece', async () => {
    const aoLancar = vi.fn(async (_: ItemLancadoEntrada[]) => {});
    render(<LancarItem produtos={[agua]} produtoInicial={agua} permitirTrocar={false} aoLancar={aoLancar} />);
    expect(screen.queryByRole('button', { name: 'Trocar produto' })).toBeNull();
    cleanup();
    render(<LancarItem produtos={[agua]} produtoInicial={agua} aoLancar={aoLancar} />);
    expect(screen.getByRole('button', { name: 'Trocar produto' })).toBeTruthy();
  });
});
