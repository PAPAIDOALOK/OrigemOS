// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Insumo, Produto } from '@origem/core';
import { App } from '../src/renderer/src/App';
import { Promocoes } from '../src/renderer/src/telas/promocoes/Promocoes';
import { comTopo } from './topo-de-teste';

beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } });
afterEach(() => cleanup());

const produto = (id: string, nome: string, categoria: string, precoCentavos: number, extra: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome, categoria, precoCentavos, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const insumo = (id: string, nome: string): Insumo => ({
  id, lojaId: 'origem', nome, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true,
  atualizadoEm: '2026-01-01T00:00:00Z',
});

const cerveja = produto('p1', 'Cerveja Heineken 600ml', 'Bebidas', 1200, { ficha: { fixos: [{ insumoId: 'i1', quantidade: 1 }], grupos: [] } });
const gelo = produto('p2', 'Gelo', 'Outros', 600);
const salgadinho = produto('p3', 'Salgadinho', 'Petiscos', 800);
const comboCerveja = produto('c1', 'Combo Cerveja + Gelo', 'Combos e kits', 2500, {
  combo: { componentes: [{ produtoId: 'p1', quantidade: 2 }, { produtoId: 'p2', quantidade: 1 }], utensilios: [{ insumoId: 'i2', quantidade: 1 }] },
});
const comboPetisco = produto('c2', 'Combo Petisco', 'Combos e kits', 1300, {
  combo: { componentes: [{ produtoId: 'p3', quantidade: 1 }, { produtoId: 'p2', quantidade: 1 }], utensilios: [] },
});
const sacola = insumo('i2', 'Sacola');

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [cerveja, gelo, salgadinho, comboCerveja, comboPetisco]),
    listarInsumos: vi.fn(async () => [insumo('i1', 'Cerveja Heineken'), sacola]),
    saldos: vi.fn(async () => [{ insumoId: 'i1', principal: 7, abertaMl: 0 }, { insumoId: 'i2', principal: 50, abertaMl: 0 }]),
    daParaMontar: vi.fn(async (id: string) => (id === 'c1' ? 3 : null)),
    salvarProduto: vi.fn(async (_p: Produto) => {}),
    buscarProduto: vi.fn(async (_id: string): Promise<Produto | undefined> => undefined),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('Promoções: página e aba Combos e kits', () => {
  it('título, subtítulo e as 4 abas com ícone; só Imagens geradas está em construção', async () => {
    const user = userEvent.setup();
    instalar({ listarRegrasLeveN: vi.fn(async () => []) });
    render(<Promocoes />);
    expect(screen.getByText('Tudo que faz a loja vender mais barato o conjunto: combo, leve N e preço promocional.')).toBeTruthy();
    const abas = within(screen.getByRole('tablist', { name: 'Promoções' })).getAllByRole('tab');
    expect(abas.map((t) => t.textContent)).toEqual(['Combos e kits', 'Leve N por X', 'Preço promocional', 'Imagens geradas']);
    for (const a of abas) expect(a.querySelector('svg.icone')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Combos e kits' }).getAttribute('aria-selected')).toBe('true');
    await user.click(screen.getByRole('tab', { name: 'Leve N por X' }));
    expect(await screen.findByText('Como funciona o Leve N por X')).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Preço promocional' }));
    expect(await screen.findByText('Como funciona o preço promocional')).toBeTruthy();
    expect(screen.queryByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Imagens geradas' }));
    expect(screen.getByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Imagens geradas' })).toBeTruthy();
  });

  it('sem combos: o cartão Como funciona com os 3 exemplos e Criar o primeiro combo; recolher fica guardado', async () => {
    const user = userEvent.setup();
    instalar({ listarProdutos: vi.fn(async () => [cerveja, gelo]) });
    const { unmount } = render(<Promocoes />);
    expect(await screen.findByRole('button', { name: 'Criar o primeiro combo' })).toBeTruthy();
    expect(screen.getByText('Como funciona o combo')).toBeTruthy();
    expect(screen.getByText('Junte o que você já vende e feche um preço')).toBeTruthy();
    for (const t of ['DOIS QUE SEMPRE SAEM JUNTOS', '1 bebida + 1 salgadinho', 'avulso R$ 18,00 · no combo R$ 15,90', 'COM O QUE ACOMPANHA',
      '1 bebida + 2 copos + 1 gelo', 'os copos saem dos insumos e baixam na venda', 'KIT PARA LEVAR', '4 itens diferentes + 1 embalagem',
      'um só preço, uma só linha no caixa', 'O BANNER É FEITO AQUI']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByText(/Em construção/)).toBeTruthy();
    expect(screen.getByText('baixa cada item de dentro dele').closest('p')?.textContent)
      .toBe('Ao vender um combo, o sistema baixa cada item de dentro dele, um por um. O estoque continua certo sem você fazer conta.');
    expect(screen.queryByRole('list', { name: 'Combos' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'recolher' }));
    expect(screen.queryByText('Junte o que você já vende e feche um preço')).toBeNull();
    unmount();
    render(<Promocoes />);
    expect(await screen.findByRole('button', { name: 'mostrar' })).toBeTruthy();
    expect(screen.queryByText('Junte o que você já vende e feche um preço')).toBeNull();
    expect(screen.getByRole('button', { name: 'Criar o primeiro combo' })).toBeTruthy();
  });

  it('lista os combos com itens, avulso → no combo, economia e disp. (null = sem controle)', async () => {
    const api = instalar();
    render(<Promocoes />);
    const lista = await screen.findByRole('list', { name: 'Combos' });
    const linhas = within(lista).getAllByRole('button');
    expect(linhas.map((b) => within(b).getByText(/^Combo/).textContent)).toEqual(['Combo Cerveja + Gelo', 'Combo Petisco']);
    const um = linhas[0]!;
    expect(within(um).getByText('Cerveja Heineken 600ml ×2 · Gelo')).toBeTruthy();
    expect(within(um).getByText('avulso R$ 30,00 → no combo R$ 25,00')).toBeTruthy();
    expect(within(um).getByText('economiza R$ 5,00')).toBeTruthy();
    expect(await within(um).findByText('disp. 3')).toBeTruthy();
    const dois = linhas[1]!;
    expect(within(dois).getByText('Salgadinho · Gelo')).toBeTruthy();
    expect(within(dois).getByText('avulso R$ 14,00 → no combo R$ 13,00')).toBeTruthy();
    expect(within(dois).getByText('economiza R$ 1,00')).toBeTruthy();
    expect(within(dois).getByText('sem controle')).toBeTruthy();
    expect(api.daParaMontar).toHaveBeenCalledWith('c1');
    expect(screen.getByRole('button', { name: 'Novo combo' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('avisa combos repetidos (mesmo nome e preço)', async () => {
    const copia = { ...comboCerveja, id: 'c9', nome: 'combo cerveja + gelo' };
    instalar({ listarProdutos: vi.fn(async () => [cerveja, gelo, comboCerveja, copia]) });
    render(<Promocoes />);
    expect((await screen.findByRole('status')).textContent).toMatch(/^Combo repetido: "combo cerveja \+ gelo" aparece 2 vezes com o mesmo preço\.$/i);
  });
});

describe('Novo combo em 3 passos', () => {
  async function abrirNovo() {
    const user = userEvent.setup();
    const api = instalar({ listarProdutos: vi.fn(async () => [cerveja, gelo, salgadinho]) });
    render(comTopo(<Promocoes />));
    await user.click(await screen.findByRole('button', { name: 'Criar o primeiro combo' }));
    return { user, api };
  }

  /** Passo 1 com 2 cervejas, 1 gelo e a sacola. */
  async function montarPasso1(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: '+ Adicionar item · clique para escolher' }));
    const janela = screen.getByRole('dialog', { name: 'Escolher produto' });
    expect(within(janela).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Todos', 'Bebidas', 'Outros', 'Petiscos']);
    await user.click(within(janela).getByRole('tab', { name: 'Bebidas' }));
    expect(within(janela).queryByText('Gelo')).toBeNull();
    await user.click(within(janela).getByRole('button', { name: /Cerveja Heineken 600ml/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mais Cerveja Heineken 600ml' }));
    await user.click(screen.getByRole('button', { name: '+ Adicionar item · clique para escolher' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'gel');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Gelo/ }));
    await user.click(screen.getByRole('button', { name: '+ Adicionar utensílio' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Escolher utensílio' })).getByRole('button', { name: /Sacola/ }));
  }

  it('passo 1: textos do print, Avançar só com 2 produtos, pré-visualização com Esgotado e disp.', async () => {
    const { user } = await abrirNovo();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Novo combo');
    expect(screen.getAllByRole('listitem').slice(0, 3).map((l) => l.textContent)).toEqual(['1Os produtos', '2Nome e preço', '3Imagem']);
    for (const t of ['O que vai no combo', 'Escolha o item nas abas e adicione. Na venda, cada item sai do estoque dele.',
      'Nenhum item ainda. Um combo precisa de pelo menos 2.', 'UTENSÍLIOS · VÃO JUNTO, SEM PREÇO',
      'A sacola, o guardanapo, a colher: o que acompanha o combo e sai do estoque quando vai.', 'PRÉ-VISUALIZAÇÃO DO CARD',
      'Combo (pré-visualização)', 'Combos e kits', 'Esgotado', 'O "disp." é quanto dá pra montar: o item que menos tem manda.',
      'Escolha pelo menos 2 produtos']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    const avancar = screen.getByRole('button', { name: 'Avançar →' }) as HTMLButtonElement;
    expect(avancar.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: '+ Adicionar item · clique para escolher' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Cerveja Heineken 600ml/ }));
    expect(avancar.disabled).toBe(true); // 1 produto só
    await user.click(screen.getByRole('button', { name: 'Mais Cerveja Heineken 600ml' }));
    expect(avancar.disabled).toBe(false); // 2 unidades
    // 7 cervejas no estoque, 2 por combo: dá para montar 3
    expect(screen.getByText('disp. 3')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Remover Cerveja Heineken 600ml' }));
    expect(avancar.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Página principal');
  });

  it('nome automático, preço com avulso/economia e Salvar combo com o produto exato', async () => {
    const { user, api } = await abrirNovo();
    await montarPasso1(user);
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    expect((screen.getByRole('textbox', { name: 'Nome do combo' }) as HTMLInputElement).value).toBe('Combo 2x Cerveja + Gelo');
    expect((screen.getByRole('textbox', { name: 'Categoria' }) as HTMLInputElement).value).toBe('Combos e kits');
    expect(screen.getByText('Falta o preço do combo')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Avançar →' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByRole('textbox', { name: 'Preço do combo (R$)' }), '25,00');
    expect(screen.getByText('avulso R$ 30,00 · no combo R$ 25,00 · economiza R$ 5,00')).toBeTruthy();
    expect(screen.getByText('R$ 25,00')).toBeTruthy(); // pré-visualização
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    expect(screen.getByText('Imagem do combo')).toBeTruthy();
    expect(screen.getByText(/Em construção/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    expect(api.salvarProduto).toHaveBeenCalledTimes(1);
    const p = api.salvarProduto.mock.calls[0]![0];
    expect(p).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Combo 2x Cerveja + Gelo', categoria: 'Combos e kits', precoCentavos: 2500,
      codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p1', quantidade: 2 }, { produtoId: 'p2', quantidade: 1 }], utensilios: [{ insumoId: 'i2', quantidade: 1 }] },
      promocao: null, ativo: true, atualizadoEm: expect.any(String),
    });
    expect(p.id).not.toBe('novo');
    // volta para a lista
    expect(await screen.findByRole('tablist', { name: 'Promoções' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Página principal');
  });

  it('nome digitado não é trocado pelo automático ao voltar e avançar', async () => {
    const { user } = await abrirNovo();
    await montarPasso1(user);
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    const nome = screen.getByRole('textbox', { name: 'Nome do combo' });
    await user.clear(nome);
    expect(screen.getByText('Falta o nome do combo')).toBeTruthy();
    await user.type(nome, 'Balde da casa');
    await user.click(screen.getByText('Voltar', { selector: 'button' }));
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    expect((screen.getByRole('textbox', { name: 'Nome do combo' }) as HTMLInputElement).value).toBe('Balde da casa');
  });

  it('promoção opcional: valida preço e datas e vai no produto salvo', async () => {
    const { user, api } = await abrirNovo();
    await montarPasso1(user);
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.type(screen.getByRole('textbox', { name: 'Preço do combo (R$)' }), '25');
    await user.click(screen.getByRole('checkbox', { name: 'Preço promocional com data' }));
    const avancar = () => screen.getByRole('button', { name: 'Avançar →' }) as HTMLButtonElement;
    expect(screen.getByText('Preço promocional inválido')).toBeTruthy();
    const promo = screen.getByRole('textbox', { name: 'Preço promocional (R$)' });
    await user.type(promo, '25');
    expect(screen.getByText('O preço promocional precisa ser menor que o do combo')).toBeTruthy();
    await user.clear(promo);
    await user.type(promo, '22,50');
    expect(screen.getByText('Datas da promoção inválidas')).toBeTruthy();
    expect(avancar().disabled).toBe(true);
    const inicio = screen.getByLabelText('Início');
    const fim = screen.getByLabelText('Fim');
    await user.type(inicio, '2026-12-10T18:00');
    await user.type(fim, '2026-12-05T18:00');
    expect(screen.getByText('O fim deve ser depois do início')).toBeTruthy();
    expect(avancar().disabled).toBe(true);
    await user.clear(fim);
    await user.type(fim, '2026-12-20T23:00');
    expect(avancar().disabled).toBe(false);
    await user.click(avancar());
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    expect(api.salvarProduto.mock.calls[0]![0].promocao).toEqual({
      precoCentavos: 2250, inicio: new Date('2026-12-10T18:00').toISOString(), fim: new Date('2026-12-20T23:00').toISOString(),
    });
  });

  it('sem gerente: o erro do main aparece com Entrar como gerente e o editor continua aberto', async () => {
    const { user, api } = await abrirNovo();
    api.salvarProduto.mockRejectedValueOnce(new Error('Precisa do PIN de um gerente'));
    await montarPasso1(user);
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.type(screen.getByRole('textbox', { name: 'Preço do combo (R$)' }), '25');
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Precisa do PIN de um gerente');
    expect(screen.getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Novo combo');
  });
});

describe('Editar combo', () => {
  it('tocar no combo abre Editar combo com o que ele tem e salva no mesmo id', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(comTopo(<Promocoes />));
    const lista = await screen.findByRole('list', { name: 'Combos' });
    await user.click(within(lista).getAllByRole('button')[0]!);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Editar combo');
    const itens = await screen.findByRole('list', { name: 'Itens do combo' });
    expect(within(itens).getByLabelText('Quantidade de Cerveja Heineken 600ml').textContent).toBe('2');
    expect(within(screen.getByRole('list', { name: 'Utensílios' })).getByText('Sacola')).toBeTruthy();
    // o combo sendo editado não aparece para escolher
    await user.click(screen.getByRole('button', { name: '+ Adicionar item · clique para escolher' }));
    expect(within(screen.getByRole('dialog')).queryByText(/^Combo/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    expect((screen.getByRole('textbox', { name: 'Nome do combo' }) as HTMLInputElement).value).toBe('Combo Cerveja + Gelo');
    const preco = screen.getByRole('textbox', { name: 'Preço do combo (R$)' });
    expect((preco as HTMLInputElement).value).toBe('25,00');
    await user.clear(preco);
    await user.type(preco, '24,90');
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    const p = api.salvarProduto.mock.calls[0]![0];
    expect(p).toEqual({ ...comboCerveja, precoCentavos: 2490, atualizadoEm: expect.any(String) });
    expect(p.atualizadoEm).not.toBe(comboCerveja.atualizadoEm);
  });

  it('Editar combo guarda código, faixas, ficha e ativo; só muda o que foi editado', async () => {
    const user = userEvent.setup();
    const completo = {
      ...comboCerveja, codigo: '789100', faixasPreco: [{ aPartirDe: 3, precoUnitarioCentavos: 2300 }], ativo: false,
      ficha: { fixos: [{ insumoId: 'i2', quantidade: 2 }], grupos: [] },
      promocao: { precoCentavos: 2000, inicio: '2026-12-05T21:00:00.000Z', fim: '2026-12-08T03:00:00.000Z' },
    } satisfies Produto;
    const api = instalar({ listarProdutos: vi.fn(async () => [cerveja, gelo, completo]) });
    render(comTopo(<Promocoes />));
    await user.click(within(await screen.findByRole('list', { name: 'Combos' })).getAllByRole('button')[0]!);
    await screen.findByRole('list', { name: 'Itens do combo' });
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.clear(screen.getByRole('textbox', { name: 'Nome do combo' }));
    await user.type(screen.getByRole('textbox', { name: 'Nome do combo' }), 'Balde');
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({ ...completo, nome: 'Balde', atualizadoEm: expect.any(String) });
  });

  it('categoria apagada volta para Combos e kits ao salvar', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(comTopo(<Promocoes />));
    await user.click(within(await screen.findByRole('list', { name: 'Combos' })).getAllByRole('button')[0]!);
    await screen.findByRole('list', { name: 'Itens do combo' });
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.clear(screen.getByRole('textbox', { name: 'Categoria' }));
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    expect(api.salvarProduto.mock.calls[0]![0].categoria).toBe('Combos e kits');
  });

  it('salvar relê o combo e muda só o que o editor edita (o que outra tela mudou fica)', async () => {
    const user = userEvent.setup();
    const mudadoEmOutraTela = { ...comboCerveja, codigo: '789100', ativo: false, ficha: { fixos: [{ insumoId: 'i2', quantidade: 2 }], grupos: [] },
      atualizadoEm: '2026-12-01T10:00:00.000Z' } satisfies Produto;
    const api = instalar({ buscarProduto: vi.fn(async () => mudadoEmOutraTela) });
    render(comTopo(<Promocoes />));
    await user.click(within(await screen.findByRole('list', { name: 'Combos' })).getAllByRole('button')[0]!);
    await screen.findByRole('list', { name: 'Itens do combo' });
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    const preco = screen.getByRole('textbox', { name: 'Preço do combo (R$)' });
    await user.clear(preco);
    await user.type(preco, '24,90');
    await user.click(screen.getByRole('button', { name: 'Avançar →' }));
    await user.click(screen.getByRole('button', { name: 'Salvar combo' }));
    expect(api.buscarProduto).toHaveBeenCalledWith('c1');
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({ ...mudadoEmOutraTela, precoCentavos: 2490, atualizadoEm: expect.any(String) });
  });

  it('o seletor mostra produtos inativos marcados (combos e combinações não)', async () => {
    const user = userEvent.setup();
    const parado = produto('p9', 'Copo antigo', 'Outros', 300, { ativo: false });
    const meia = produto('m1', 'Meia a meia', 'Petiscos', 0, {
      ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Petiscos'], partes: 2, preco: 'mais_cara', utensilios: [] } },
    });
    instalar({ listarProdutos: vi.fn(async () => [cerveja, gelo, parado, meia, comboCerveja, comboPetisco]) });
    render(comTopo(<Promocoes />));
    await user.click(within(await screen.findByRole('list', { name: 'Combos' })).getAllByRole('button')[0]!);
    await screen.findByRole('list', { name: 'Itens do combo' });
    await user.click(screen.getByRole('button', { name: '+ Adicionar item · clique para escolher' }));
    const janela = screen.getByRole('dialog', { name: 'Escolher produto' });
    expect(within(janela).getByRole('button', { name: /Copo antigo/ }).textContent).toBe('Copo antigoR$ 3,00 · inativo');
    expect(within(janela).getByRole('button', { name: /^Gelo/ }).textContent).toBe('GeloR$ 6,00');
    expect(within(janela).queryByText('Combo Petisco')).toBeNull();
    expect(within(janela).queryByText('Meia a meia')).toBeNull();
    await user.click(within(janela).getByRole('button', { name: /Copo antigo/ }));
    expect(within(screen.getByRole('list', { name: 'Itens do combo' })).getByText('Copo antigo')).toBeTruthy();
  });
});

describe('Promoções no menu', () => {
  it('o item do menu abre a página (com operador)', async () => {
    const user = userEvent.setup();
    const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
    instalar({
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => ana), sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []),
      aPagarPorFornecedor: vi.fn(async () => []), filaImpressao: vi.fn(async () => []),
      listarProdutos: vi.fn(async () => []),
    });
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Promoções' }));
    expect(await screen.findByRole('button', { name: 'Criar o primeiro combo' })).toBeTruthy();
    expect(screen.queryByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeNull();
  });
});
