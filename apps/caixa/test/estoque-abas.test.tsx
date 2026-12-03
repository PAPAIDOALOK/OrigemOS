// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Produto, Saldo } from '@origem/core';
import { App } from '../src/renderer/src/App';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { csvProdutos } from '../src/renderer/src/telas/estoque/AbaProdutos';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [], estoqueMinimo: 2 };
const limao: Insumo = { ...base, id: 'limao', nome: 'Limão', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };
const saldos: Saldo[] = [
  { insumoId: 'cerveja', principal: 24, abertaMl: 0 },
  { insumoId: 'vodka', principal: 3, abertaMl: 420 },
  { insumoId: 'limao', principal: 10, abertaMl: 0 },
];
const prod = (id: string, nome: string, categoria: string, precoCentavos: number, fixos: Produto['ficha']['fixos']): Produto => ({
  id, lojaId: 'origem', nome, categoria, precoCentavos, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos, grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
const longNeck = prod('ln', 'Long neck', 'Bar', 800, [{ insumoId: 'cerveja', quantidade: 1 }]);
// 3.420 ml de vodka ÷ 50 = 68; 10 limões ÷ 1 = 10 → dá para fazer 10
const caipirinha = prod('cp', 'Caipirinha', 'Drinks', 1800, [{ insumoId: 'vodka', quantidade: 50 }, { insumoId: 'limao', quantidade: 1 }]);

function fakeApi() {
  const api = {
    listarProdutos: vi.fn(async () => [longNeck, caipirinha]),
    listarInsumos: vi.fn(async () => [cerveja, vodka, limao]),
    saldos: vi.fn(async () => saldos),
    custosBase: vi.fn(async () => ({ cerveja: 400, vodka: 5, limao: 50 })),
    registrarContagem: vi.fn(async () => []),
    salvarInsumo: vi.fn(async () => undefined),
    listarMovimentos: vi.fn(async () => []),
    metricasEstoque: vi.fn(async () => ({ porCategoria: [], produtos: [], classes: [] })),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

afterEach(() => cleanup());

const ABAS = ['Produtos', 'Insumos', 'Fabricação própria', 'Balança', 'Precisa de atenção', 'Trocas e devoluções', 'Métricas', 'Histórico'];

describe('Estoque — abas do 360giro', () => {
  it('mostra as abas na ordem literal, com Produtos aberta', async () => {
    fakeApi();
    render(<Estoque restaurando={false} />);
    const abas = await screen.findAllByRole('tab');
    expect(abas.map((a) => a.textContent)).toEqual(ABAS);
    expect(screen.getByRole('tab', { name: 'Produtos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('o botão do topo muda na aba Insumos', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    expect(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Insumos' }));
    expect(screen.getByRole('button', { name: 'Cadastrar insumo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fabricar insumo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cadastrar / Lançar produto' })).toBeNull();
  });

  it('o botão do canto só existe em Produtos e Insumos', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' });
    for (const aba of ['Fabricação própria', 'Balança', 'Precisa de atenção', 'Trocas e devoluções', 'Métricas', 'Histórico']) {
      await user.click(screen.getByRole('tab', { name: aba }));
      expect(screen.queryByRole('button', { name: 'Cadastrar / Lançar produto' }), aba).toBeNull();
      expect(screen.queryByRole('button', { name: 'Cadastrar insumo' }), aba).toBeNull();
      expect(screen.queryByRole('button', { name: 'Fabricar insumo' }), aba).toBeNull();
    }
    await user.click(screen.getByRole('tab', { name: 'Produtos' }));
    expect(screen.getByRole('button', { name: 'Cadastrar / Lançar produto' })).toBeTruthy();
  });

  it('produto inativo não aparece em Produtos nem em Fabricação própria, e o contador só conta os ativos', async () => {
    const api = fakeApi();
    api.listarProdutos.mockImplementation(async () => [longNeck, caipirinha, { ...caipirinha, id: 'velho', nome: 'Caipirinha velha', ativo: false }]);
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: /Long neck/ });
    expect(screen.queryByRole('button', { name: /Caipirinha velha/ })).toBeNull();
    expect(screen.getByText('2 de 2 produtos')).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Fabricação própria' }));
    await screen.findByRole('button', { name: /Caipirinha/ });
    expect(screen.queryByRole('button', { name: /Caipirinha velha/ })).toBeNull();
    expect(screen.getByText('1 de 1 fabricados')).toBeTruthy();
  });

  it('Insumos: o saldo negativo vale zero no Valor em estoque e a busca procura nome do insumo ou da embalagem', async () => {
    const api = fakeApi();
    api.saldos.mockImplementation(async () => [{ insumoId: 'cerveja', principal: -5, abertaMl: 0 }, { insumoId: 'limao', principal: 10, abertaMl: 0 }]);
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    // só o limão: 10 x 50 = 500 centavos (a cerveja em −5 não desconta)
    expect(await screen.findByText(/^3 de 3 insumos · Valor em estoque R\$\s5,00$/)).toBeTruthy();
    expect(screen.getByPlaceholderText('Nome do insumo ou da embalagem')).toBeTruthy();
  });

  it('o cartão de produto mostra categoria, preço, custo e "dá para fazer N" pelo saldo da ficha', async () => {
    fakeApi();
    render(<Estoque restaurando={false} />);
    const ln = await screen.findByRole('button', { name: /Long neck/ });
    expect(ln.textContent).toContain('Bar');
    expect(ln.textContent).toMatch(/R\$\s8,00/);
    expect(ln.textContent).toMatch(/Custo R\$\s4,00/);
    expect(ln.textContent).toContain('dá para fazer 24');
    expect(screen.getByRole('button', { name: /Caipirinha/ }).textContent).toContain('dá para fazer 10');
    expect(screen.getByText('2 de 2 produtos')).toBeTruthy();
  });

  it('a combinação mostra "a partir de" no cartão e na lista (nunca R$ 0,00)', async () => {
    const api = fakeApi();
    const meio: Produto = { ...prod('meio', 'Meio a meio', 'Combinações', 0, []),
      ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Bar', 'Drinks'], partes: 2, preco: 'mais_cara', utensilios: [] } } };
    api.listarProdutos.mockResolvedValue([longNeck, caipirinha, meio]);
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    const cartao = await screen.findByRole('button', { name: /Meio a meio/ });
    expect(cartao.textContent).toMatch(/a partir de R\$\s18,00/);
    expect(cartao.textContent).not.toMatch(/R\$\s0,00Custo/);
    await user.click(screen.getByRole('button', { name: 'Lista' }));
    const linha = (await screen.findByRole('button', { name: 'Meio a meio' })).closest('tr')!;
    expect(linha.textContent).toMatch(/a partir de R\$\s18,00/);
  });

  it('a busca que esconde os sabores não muda o "a partir de" da combinação', async () => {
    const api = fakeApi();
    const meio: Produto = { ...prod('meio', 'Meio a meio', 'Combinações', 0, []),
      ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Bar', 'Drinks'], partes: 2, preco: 'mais_cara', utensilios: [] } } };
    api.listarProdutos.mockResolvedValue([longNeck, caipirinha, meio]);
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: /Meio a meio/ });
    await user.type(screen.getByPlaceholderText('Nome, código da unidade ou do pacote'), 'meio');
    expect(screen.queryByRole('button', { name: /Long neck/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Meio a meio/ }).textContent).toMatch(/a partir de R\$\s18,00/);
  });

  it('a busca filtra e o contador acompanha', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: /Long neck/ });
    await user.type(screen.getByPlaceholderText('Nome, código da unidade ou do pacote'), 'caipi');
    expect(screen.getByText('1 de 2 produtos')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Long neck/ })).toBeNull();
  });

  it('o cartão de insumo mostra o saldo (o que vinha de Posição) e o mínimo', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    const vd = await screen.findByRole('button', { name: /Vodka/ });
    expect(vd.textContent).toContain('3 fechadas + 420 ml');
    expect(vd.textContent).toContain('Mínimo 2');
    expect(screen.getByRole('button', { name: /Cerveja/ }).textContent).toContain('24 un');
    // 24x400 + (3x1000+420)x5 + 10x50 = 27.200 centavos
    expect(screen.getByText(/^3 de 3 insumos · Valor em estoque R\$\s272,00$/)).toBeTruthy();
  });

  it('Fabricação própria lista só produtos com 2 ou mais componentes na ficha', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await user.click(await screen.findByRole('tab', { name: 'Fabricação própria' }));
    expect(await screen.findByRole('button', { name: /Caipirinha/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Long neck/ })).toBeNull();
    expect(screen.getByText('1 de 1 fabricados')).toBeTruthy();
  });

  it('Contagem abre como subpágina: some as abas, o topo diz Contagem e o "‹" volta para a aba', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.click(screen.getByRole('button', { name: 'Contagem' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Contagem');
    expect(screen.queryAllByRole('tab')).toEqual([]);
    expect(await screen.findByRole('button', { name: 'Confirmar contagem' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    // de volta à aba Insumos, que dá o título do topo (como no print), sem "‹"
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Insumos');
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Insumos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('restaurando: o registrar da contagem fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando />));
    await user.click(await screen.findByRole('button', { name: 'Contagem' }));
    const botao = await screen.findByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(api.registrarContagem).not.toHaveBeenCalled();
  });

  it('Cartões / Lista alterna a apresentação', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: /Long neck/ });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByRole('button', { name: 'Cartões' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Lista' }));
    const tabela = screen.getByRole('table');
    expect(within(tabela).getByText('Long neck')).toBeTruthy();
    expect(within(tabela).getByText('dá para fazer 24')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cartões' }));
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('tocar no cartão abre o produto como subpágina com o nome no topo', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: /Long neck/ }));
    expect(await screen.findByRole('button', { name: 'Salvar ficha' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Long neck');
    expect(screen.queryAllByRole('tab')).toEqual([]);
  });

  it('Cadastrar insumo abre "Novo insumo"; tocar num insumo abre o cadastro dele', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.click(screen.getByRole('button', { name: 'Cadastrar insumo' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Novo insumo');
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    await user.click(await screen.findByRole('button', { name: /Vodka/ }));
    expect(await screen.findByDisplayValue('Vodka')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Vodka');
  });

  it('uma linha só: abas e botão no mesmo topo; busca, filtros, ações e engrenagem na mesma barra', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: /Long neck/ });
    const topo = screen.getByRole('tablist').parentElement!;
    expect(topo.contains(screen.getByRole('button', { name: 'Cadastrar / Lançar produto' }))).toBe(true);
    const barra = screen.getByLabelText('Buscar').closest('label')!.parentElement!;
    const filhos = [...barra.children];
    for (const el of [
      screen.getByLabelText('Categoria').closest('label')!, screen.getByLabelText('Custo').closest('label')!,
      screen.getByRole('button', { name: 'Exportar' }), screen.getByRole('button', { name: 'Contagem' }),
      screen.getByRole('button', { name: 'Etiquetas de preço' }), screen.getByRole('button', { name: 'Configurações do Estoque' }),
    ]) expect(filhos).toContain(el);
    // Insumos não tem categoria: o chip some (como o Custo some em Fabricação própria)
    await user.click(screen.getByRole('tab', { name: 'Insumos' }));
    await screen.findByRole('button', { name: /Vodka/ });
    expect(screen.queryByLabelText('Categoria')).toBeNull();
    expect(screen.getByLabelText('Custo')).toBeTruthy();
  });

  it('Exportar baixa o CSV por um link no documento e só revoga a URL depois', async () => {
    fakeApi();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const criar = vi.fn(() => 'blob:csv');
    const revogar = vi.fn();
    Object.assign(URL, { createObjectURL: criar, revokeObjectURL: revogar });
    let noDocumento = false;
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      noDocumento = document.body.contains(this);
    });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<Estoque restaurando={false} />);
      await screen.findByRole('button', { name: /Long neck/ });
      await user.click(screen.getByRole('button', { name: 'Exportar' }));
      expect(criar).toHaveBeenCalledTimes(1);
      expect(clique).toHaveBeenCalledTimes(1);
      expect(noDocumento).toBe(true);
      expect(revogar).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revogar).toHaveBeenCalledWith('blob:csv');
    } finally {
      clique.mockRestore();
      vi.useRealTimers();
    }
  });

  it('Balança não está mais em construção: abre o guia (o resto em balanca-tela.test)', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await user.click(await screen.findByRole('tab', { name: 'Balança' }));
    expect(screen.getByText('Já tem balança na loja? São quatro passos.')).toBeTruthy();
    expect(screen.queryByText(/está sendo construído/)).toBeNull();
  });

  it('a engrenagem abre Configurações do Estoque', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Configurações do Estoque' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Configurações do Estoque');
  });
});

describe('Estoque no App', () => {
  it('é uma tela só (sem as abas antigas); compras pelo Cadastrar / Lançar produto pedem o PIN do operador', async () => {
    const api = Object.assign(fakeApi(), {
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => null),
      sessaoAberta: vi.fn(async () => null),
      listarCompras: vi.fn(async () => []),
      listarFornecedores: vi.fn(async () => []),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Estoque' }));
    const abas = await screen.findAllByRole('tab');
    expect(abas.map((a) => a.textContent)).toEqual(ABAS);
    expect(screen.queryByRole('tab', { name: 'Posição' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Cadastrar / Lançar produto' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Cadastrar / Lançar produto');
    await user.click(screen.getByRole('button', { name: 'Lançar nota fiscal' }));
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(api.listarCompras).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Cadastrar / Lançar produto');
  });
});

describe('Exportar', () => {
  it('gera o CSV com nome, categoria, preço e custo', () => {
    const csv = csvProdutos([
      { nome: 'Long neck', categoria: 'Bar', precoCentavos: 800, custoCentavos: 400 },
      { nome: 'Dose "dupla"; gelo', categoria: 'Drinks', precoCentavos: 1250, custoCentavos: 0 },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Nome;Categoria;Preço;Custo',
      'Long neck;Bar;8,00;4,00',
      '"Dose ""dupla""; gelo";Drinks;12,50;0,00',
    ]);
  });
});
