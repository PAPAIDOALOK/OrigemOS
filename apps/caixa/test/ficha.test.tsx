// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Produto } from '@origem/core';
import { FichaEditor } from '../src/renderer/src/telas/FichaEditor';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { SimularVenda } from '../src/renderer/src/telas/SimularVenda';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const simples = (id: string, nome: string): Insumo => ({ ...base, id, nome, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] });
const insumos: Insumo[] = [
  simples('copo', 'Copo'),
  { ...simples('vodka', 'Vodka'), tipo: 'garrafa', volumeMl: 1000 },
  simples('redbull', 'Red Bull lata'),
  simples('gelo', 'Gelo de coco'),
];
const custos = { copo: 50, vodka: 3, redbull: 600, gelo: 150 };

const prodBase: Produto = {
  id: 'copao', lojaId: 'origem', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2500, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
};
const grupo = (id: string, nome: string, opcoes: Produto['ficha']['grupos'][number]['opcoes'], min = 1, max = 1) => ({ id, nome, min, max, opcoes });
const copaoPronto: Produto = {
  ...prodBase,
  ficha: {
    fixos: [{ insumoId: 'copo', quantidade: 1 }],
    grupos: [
      grupo('g1', 'Álcool', [{ id: 'o1', nome: 'Vodka', componentes: [{ insumoId: 'vodka', quantidade: 50 }], acrescimoCentavos: 0 }]),
      grupo('g2', 'Energético', [
        { id: 'o2', nome: 'Lata', componentes: [{ insumoId: 'redbull', quantidade: 1 }], acrescimoCentavos: 0 },
        { id: 'o3', nome: 'Outro', componentes: [], acrescimoCentavos: 0 },
      ]),
      grupo('g3', 'Gelo', [{ id: 'o4', nome: 'Coco', componentes: [{ insumoId: 'gelo', quantidade: 1 }], acrescimoCentavos: 0 }]),
    ],
  },
};

function fakeApi(extra: Record<string, unknown> = {}) {
  const api = {
    listarInsumos: vi.fn(async () => insumos),
    custosBase: vi.fn(async () => custos),
    listarProdutos: vi.fn(async () => [copaoPronto]),
    saldos: vi.fn(async () => []),
    salvarProduto: vi.fn(async () => undefined),
    simularVenda: vi.fn(async () => ({ movimentos: [], avisos: [], custoTeoricoCentavos: 0 })),
    registrarVenda: vi.fn(async () => ({ avisos: [], jaRegistrada: false })),
    ...extra,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
afterEach(() => cleanup());

describe('FichaEditor', () => {
  it('monta o copão com 3 grupos e salva a ficha esperada', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<FichaEditor produto={prodBase} aoFechar={() => undefined} />);
    await screen.findByText('Copão');
    await waitFor(() => expect(api.custosBase).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: 'Adicionar componente fixo' }));
    await user.selectOptions(await screen.findByLabelText('Insumo fixo 1'), 'Copo');
    await user.type(screen.getByLabelText('Quantidade fixo 1'), '1');

    const dados: [string, string, string, number][] = [
      ['Álcool', 'Vodka', 'vodka', 50], ['Energético', 'Lata', 'redbull', 1], ['Gelo', 'Coco', 'gelo', 1],
    ];
    for (const [i, [gNome, oNome, insumoId, qtd]] of dados.entries()) {
      const g = i + 1;
      await user.click(screen.getByRole('button', { name: 'Adicionar grupo' }));
      await user.type(screen.getByLabelText(`Nome do grupo ${g}`), gNome);
      await user.clear(screen.getByLabelText(`Mínimo do grupo ${g}`));
      await user.type(screen.getByLabelText(`Mínimo do grupo ${g}`), '1');
      await user.clear(screen.getByLabelText(`Máximo do grupo ${g}`));
      await user.type(screen.getByLabelText(`Máximo do grupo ${g}`), '1');
      await user.click(screen.getByRole('button', { name: `Adicionar opção ao grupo ${g}` }));
      await user.type(screen.getByLabelText(`Nome da opção ${g}.1`), oNome);
      await user.click(screen.getByRole('button', { name: `Adicionar componente à opção ${g}.1` }));
      await user.selectOptions(screen.getByLabelText(`Insumo da opção ${g}.1.1`), insumos.find((x) => x.id === insumoId)!.nome);
      await user.type(screen.getByLabelText(`Quantidade da opção ${g}.1.1`), String(qtd));
    }
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));

    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    const op = (nome: string, insumoId: string, quantidade: number) => ({
      id: expect.any(String), nome, acrescimoCentavos: 0, componentes: [{ insumoId, quantidade }],
    });
    expect(api.salvarProduto).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'copao',
        atualizadoEm: expect.any(String),
        ficha: {
          fixos: [{ insumoId: 'copo', quantidade: 1 }],
          grupos: [
            { id: expect.any(String), nome: 'Álcool', min: 1, max: 1, opcoes: [op('Vodka', 'vodka', 50)] },
            { id: expect.any(String), nome: 'Energético', min: 1, max: 1, opcoes: [op('Lata', 'redbull', 1)] },
            { id: expect.any(String), nome: 'Gelo', min: 1, max: 1, opcoes: [op('Coco', 'gelo', 1)] },
          ],
        },
      }),
    );
  }, 15_000); // muitos cliques do userEvent: passa de 5 s com a suíte inteira rodando em paralelo

  it('mostra custo teórico R$ 9,50 (primeira opção de cada grupo) e a margem', async () => {
    fakeApi();
    render(<FichaEditor produto={copaoPronto} aoFechar={() => undefined} />);
    expect(await screen.findByText(/Custo teórico: R\$\s9,50/)).toBeTruthy();
    expect(screen.getByText(/Margem: R\$\s15,50 \(62%\)/)).toBeTruthy();
  });
});

describe('FichaEditor: o que a tela não edita', () => {
  it('salvar mantém removíveis, medidas do fabrico e o papel dos grupos', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    const ficha: Produto['ficha'] = {
      fixos: [{ insumoId: 'gelo', quantidade: 1 }],
      grupos: [{ ...grupo('fabrico:tamanho', 'Tamanho', [
        { id: 'tamanho:P', nome: 'P', componentes: [{ insumoId: 'copo', quantidade: 1 }], acrescimoCentavos: 0 },
        { id: 'tamanho:G', nome: 'G', componentes: [{ insumoId: 'gelo', quantidade: 1 }], acrescimoCentavos: 200 },
      ]), papel: 'tamanho' as const }],
      removiveis: ['gelo'],
      fabrico: { unidade: 'un', quantidadeUnidade: 1, tamanhos: [
        { nome: 'P', quantidade: 1, embalagem: { insumoId: 'copo', quantidade: 1 } }, { nome: 'G', quantidade: 2, embalagem: null },
      ] },
    };
    render(<FichaEditor produto={{ ...prodBase, ficha }} aoFechar={() => undefined} />);
    await screen.findByText('Copão');
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect((api.salvarProduto.mock.calls[0] as unknown as [Produto])[0].ficha).toEqual(ficha);
  });
});

describe('FichaEditor: ajustes', () => {
  it('bloqueia grupo sem opções, mínimo maior que opções e máximo menor que o mínimo', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<FichaEditor produto={prodBase} aoFechar={() => undefined} />);
    await screen.findByText('Copão');
    await user.click(screen.getByRole('button', { name: 'Adicionar grupo' }));
    await user.type(screen.getByLabelText('Nome do grupo 1'), 'Sabor');
    await user.clear(screen.getByLabelText('Mínimo do grupo 1'));
    await user.type(screen.getByLabelText('Mínimo do grupo 1'), '1');
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
    expect(screen.getByText('Adicione opções neste grupo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Adicionar opção ao grupo 1' }));
    await user.type(screen.getByLabelText('Nome da opção 1.1'), 'A');
    await user.clear(screen.getByLabelText('Mínimo do grupo 1'));
    await user.type(screen.getByLabelText('Mínimo do grupo 1'), '2');
    await user.clear(screen.getByLabelText('Máximo do grupo 1'));
    await user.type(screen.getByLabelText('Máximo do grupo 1'), '3');
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
    expect(screen.getByText('Mínimo maior que o número de opções')).toBeTruthy();
    await user.clear(screen.getByLabelText('Máximo do grupo 1'));
    await user.type(screen.getByLabelText('Máximo do grupo 1'), '1');
    await user.click(screen.getByRole('button', { name: 'Salvar ficha' }));
    expect(screen.getByText('Máximo menor que o mínimo')).toBeTruthy();
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });

  it('componente de insumo inativo continua selecionado, marcado (inativo)', async () => {
    fakeApi({ listarInsumos: vi.fn(async () => insumos.map((i) => (i.id === 'copo' ? { ...i, ativo: false } : i))) });
    render(<FichaEditor produto={copaoPronto} aoFechar={() => undefined} />);
    const sel = (await screen.findByLabelText('Insumo fixo 1')) as HTMLSelectElement;
    await waitFor(() => expect(sel.selectedOptions[0]?.textContent).toBe('Copo (inativo)'));
  });

  it('editar ficha importada não altera o produto carregado e atualiza custo e margem', async () => {
    fakeApi();
    const user = userEvent.setup();
    const copia: Produto = structuredClone(copaoPronto);
    render(<FichaEditor produto={copia} aoFechar={() => undefined} />);
    await screen.findByText(/Custo teórico: R\$\s9,50/);
    await user.clear(screen.getByLabelText('Quantidade fixo 1'));
    await user.type(screen.getByLabelText('Quantidade fixo 1'), '2');
    expect(await screen.findByText(/Custo teórico: R\$\s10,00/)).toBeTruthy();
    expect(screen.getByText(/Margem: R\$\s15,00 \(60%\)/)).toBeTruthy();
    expect(copia).toEqual(copaoPronto);
  });
});

describe('Produtos (aba do Estoque)', () => {
  it('busca tolerante a acento e abre o editor', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await screen.findByRole('button', { name: /Copão/ });
    await user.type(screen.getByLabelText('Buscar'), 'copao');
    expect(screen.getByText('1 de 1 produtos')).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /Copão/ }));
    expect(await screen.findByRole('button', { name: 'Salvar ficha' })).toBeTruthy();
  });
});

describe('SimularVenda', () => {
  it('sem escolher o álcool: botão desabilitado e texto de mínimo', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<SimularVenda />);
    await user.click(await screen.findByRole('button', { name: /Copão/ }));
    expect(screen.getByText('Escolha 1 em Álcool')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Registrar venda de teste' }) as HTMLButtonElement).disabled).toBe(true);
    expect(api.simularVenda).not.toHaveBeenCalled();
  });

  it('lista baixas e avisos em pt-BR e registra a venda de teste', async () => {
    const api = fakeApi({
      simularVenda: vi.fn(async () => ({
        movimentos: [
          { insumoId: 'vodka', parte: 'principal', quantidade: -1, tipo: 'abertura_garrafa' },
          { insumoId: 'vodka', parte: 'aberta', quantidade: 1000, tipo: 'abertura_garrafa' },
          { insumoId: 'vodka', parte: 'aberta', quantidade: -50, tipo: 'venda' },
          { insumoId: 'copo', parte: 'principal', quantidade: -1, tipo: 'venda' },
        ],
        avisos: [{ tipo: 'estoque_negativo', insumoId: 'copo' }, { tipo: 'insumo_inexistente', insumoId: 'x' }],
        custoTeoricoCentavos: 950,
      })),
    });
    const user = userEvent.setup();
    render(<SimularVenda />);
    await user.click(await screen.findByRole('button', { name: /Copão/ }));
    await user.click(screen.getByLabelText('Vodka'));
    await user.click(screen.getByLabelText('Lata'));
    await user.click(screen.getByLabelText('Coco'));
    expect(await screen.findByText('Vodka: abre 1 garrafa fechada, −50 ml')).toBeTruthy();
    expect(screen.getByText('Copo: −1 un')).toBeTruthy();
    expect(screen.getByText('Sem estoque de Copo')).toBeTruthy();
    expect(screen.getByText('Item da ficha não encontrado')).toBeTruthy();
    expect(screen.getByText(/Custo da venda: R\$\s9,50/)).toBeTruthy();
    expect(screen.getByText('Vendas de teste baixam o estoque de verdade. Para corrigir, faça uma contagem.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Registrar venda de teste' }));
    await waitFor(() => expect(api.registrarVenda).toHaveBeenCalledTimes(1));
    expect(api.registrarVenda).toHaveBeenCalledWith({
      id: expect.stringMatching(/^teste:[0-9a-f-]{36}$/), produtoId: 'copao', quantidade: 1,
      escolhas: { g1: ['o1'], g2: ['o2'], g3: ['o4'] },
    });
    expect(await screen.findByText('Venda de teste registrada')).toBeTruthy();
  });

  it('grupo opcional (min 0) pode voltar a Nenhum', async () => {
    const opc: Produto = { ...prodBase, ficha: { fixos: [], grupos: [grupo('g1', 'Extra', [{ id: 'o1', nome: 'Bacon', componentes: [], acrescimoCentavos: 0 }], 0, 1)] } };
    const api = fakeApi({ listarProdutos: vi.fn(async () => [opc]) });
    const user = userEvent.setup();
    render(<SimularVenda />);
    await user.click(await screen.findByRole('button', { name: /Copão/ }));
    await user.click(screen.getByLabelText('Bacon'));
    await waitFor(() => expect(api.simularVenda).toHaveBeenLastCalledWith({ produtoId: 'copao', quantidade: 1, escolhas: { g1: ['o1'] } }));
    await user.click(screen.getByLabelText('Nenhum'));
    await waitFor(() => expect(api.simularVenda).toHaveBeenLastCalledWith({ produtoId: 'copao', quantidade: 1, escolhas: { g1: [] } }));
    expect((screen.getByLabelText('Nenhum') as HTMLInputElement).checked).toBe(true);
  });

  it('duplo clique registra uma vez só e a simulação é refeita depois', async () => {
    let liberar: () => void = () => undefined;
    const api = fakeApi({
      registrarVenda: vi.fn(() => new Promise((res) => { liberar = () => res({ avisos: [], jaRegistrada: false }); })),
    });
    const user = userEvent.setup();
    render(<SimularVenda />);
    await user.click(await screen.findByRole('button', { name: /Copão/ }));
    await user.click(screen.getByLabelText('Vodka'));
    await user.click(screen.getByLabelText('Lata'));
    await user.click(screen.getByLabelText('Coco'));
    await waitFor(() => expect(api.simularVenda).toHaveBeenCalledTimes(1));
    const botao = screen.getByRole('button', { name: 'Registrar venda de teste' });
    await user.dblClick(botao);
    expect(api.registrarVenda).toHaveBeenCalledTimes(1);
    expect((botao as HTMLButtonElement).disabled).toBe(true);
    liberar();
    expect(await screen.findByText('Venda de teste registrada')).toBeTruthy();
    await waitFor(() => expect(api.simularVenda).toHaveBeenCalledTimes(2));
  });
});
