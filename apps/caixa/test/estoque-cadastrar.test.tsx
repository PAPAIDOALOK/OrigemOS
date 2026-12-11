// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lerNfe, type CompraResumo, type Insumo, type Produto } from '@origem/core';
import { App } from '../src/renderer/src/App';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const XML = readFileSync(resolve(__dirname, '../../../packages/core/test/fixtures/nfe-exemplo.xml'), 'utf-8');
const NOTA = lerNfe(XML);

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'fardo', fator: 12 }, { nome: 'caixa', fator: 24 }] };
const gelo: Insumo = { ...base, id: 'gelo', nome: 'Gelo', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'saco', fator: 5000 }], estoqueMinimo: 1000 };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [], estoqueMinimo: 2 };
const velho: Insumo = { ...base, id: 'velho', nome: 'Xarope velho', unidade: 'ml', tipo: 'simples', volumeMl: null, embalagens: [], ativo: false, estoqueMinimo: 7 };
const longNeck: Produto = {
  id: 'ln', lojaId: 'origem', nome: 'Long neck', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
};
const compraNota: CompraResumo = {
  compraId: 'k1', fornecedorId: null, numeroPedido: null, nota: { chave: 'x', numero: '1234', serie: '1', emitidaEm: '2026-11-01' },
  dataEntrada: '2026-11-01', criadoEm: '2026-11-01T12:00:00Z', totalCentavos: 132000, situacao: 'a_prazo',
  itens: [{ insumoId: 'cerveja', embalagem: 'fardo', quantidade: 10, custoTotalCentavos: 132000, descricao: 'Cerveja Brahma 350ml', codigoNota: '77', ean: null }],
};

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [longNeck]),
    listarInsumos: vi.fn(async () => [cerveja, gelo, vodka, velho]),
    salvarInsumo: vi.fn(async (_i: Insumo) => undefined),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => ({})),
    listarMovimentos: vi.fn(async () => []),
    listarCompras: vi.fn(async (): Promise<CompraResumo[]> => []),
    listarFornecedores: vi.fn(async () => []),
    estornarCompra: vi.fn(async () => ({ avisos: [] })),
    conferirNota: vi.fn(async (_xml: string) => ({ nota: NOTA, fornecedor: null, ligacoes: [null, null, null], jaLancadaEm: null })),
    lancarCompra: vi.fn(async () => ({ compra: compraNota, avisos: [] })),
    acharCodigoBarras: vi.fn(async () => null),
    sessaoAberta: vi.fn(async () => null),
    simularVenda: vi.fn(async () => ({ movimentos: [], avisos: [], custoTeoricoCentavos: 0 })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

afterEach(() => cleanup());

const botao = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;

async function abrirCadastrar(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
}

describe('Cadastrar / Lançar produto', () => {
  it('tem o título, o subtítulo e os 3 cartões do print, com as opções de cada um', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    expect(titulo()).toBe('Cadastrar / Lançar produto');
    expect(screen.queryByRole('tab', { name: 'Produtos' })).toBeNull(); // as abas somem na subpágina
    expect(screen.getByRole('heading', { name: 'Cadastrar ou lançar produto' })).toBeTruthy();
    expect(screen.getByText('O que você tem na mão?')).toBeTruthy();

    const cartoes = [
      ['Tenho a nota ou a lista', 'Vários produtos de uma vez: cadastra o que é novo e já dá entrada no estoque.', ['Lançar nota fiscal', 'Importar lista de outro sistema']],
      ['Um produto por vez', 'Sem documento: você escolhe no catálogo ou preenche na mão.', ['Do catálogo Origem', 'Cadastro manual']],
      ['Comprei sem nota', 'Repor o estoque com cupom ou pedido do fornecedor.', ['Lançar compra sem nota']],
    ] as const;
    for (const [nome, texto, opcoes] of cartoes) {
      const cartao = within(screen.getByRole('region', { name: nome }));
      expect(cartao.getByText(texto)).toBeTruthy();
      expect(cartao.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(opcoes);
    }
    expect(screen.getByText(/Produtos que o Origem já conhece/)).toBeTruthy();
    expect(screen.queryByText(/360giro/)).toBeNull();
  });

  it('o "‹" desce e sobe: Cadastrar → Lançar nota → Conferir a nota e de volta', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    await user.click(botao('Lançar nota fiscal'));
    expect(titulo()).toBe('Lançar nota');
    await user.upload(screen.getByLabelText('Arquivo da nota'), new File([XML], 'nota.xml', { type: 'text/xml' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Conferir a nota' })).toBeTruthy();

    await user.click(botao('Voltar'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Lançar nota' })).toBeTruthy();
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Cadastrar / Lançar produto');
    // e desce de novo pelo mesmo caminho
    await user.click(botao('Lançar nota fiscal'));
    expect(titulo()).toBe('Lançar nota');
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Cadastrar / Lançar produto');
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Página principal');
    expect(screen.getByRole('tab', { name: 'Produtos' })).toBeTruthy();
  });

  it('o histórico de compras fica em Lançar nota, embaixo de Enviar a nota; Estornar pede motivo e PIN', async () => {
    const api = fakeApi({ listarCompras: vi.fn(async () => [compraNota]) });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    await user.click(botao('Lançar nota fiscal'));
    expect(screen.getByRole('heading', { name: 'Enviar a nota' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Histórico' })).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /NF 1234/ }));
    await user.click(botao('Estornar compra'));
    await user.type(screen.getByLabelText('Motivo'), 'Nota errada');
    await user.type(screen.getByLabelText('PIN do gerente'), '1234');
    await user.click(botao('Confirmar'));
    expect(api.estornarCompra).toHaveBeenCalledWith('k1', 'Nota errada', '1234');
  });

  it('o histórico vazio mostra o texto do print', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Estoque restaurando={false} />);
    await abrirCadastrar(user);
    await user.click(botao('Lançar nota fiscal'));
    expect(await screen.findByText('As notas que você enviar aparecem aqui, com o fornecedor, os produtos e o que entrou no estoque.')).toBeTruthy();
  });

  it('compra sem nota durante a restauração fica bloqueada', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando />));
    await abrirCadastrar(user);
    await user.click(botao('Lançar compra sem nota'));
    expect(titulo()).toBe('Nova compra sem nota');
    await user.type(await screen.findByPlaceholderText('Bipe o produto ou pesquise pelo nome'), 'Gelo{Enter}');
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    expect(botao(MSG_RESTAURANDO).disabled).toBe(true);
    await user.click(botao(MSG_RESTAURANDO));
    expect(api.lancarCompra).not.toHaveBeenCalled();
  });

  it('compra sem nota lançada vai para o histórico, em Lançar nota', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    await user.click(botao('Lançar compra sem nota'));
    await user.type(await screen.findByPlaceholderText('Bipe o produto ou pesquise pelo nome'), 'Gelo{Enter}');
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    await user.click(botao('Lançar a compra'));
    expect(api.lancarCompra).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('heading', { name: 'Histórico' })).toBeTruthy();
    expect(titulo()).toBe('Lançar nota');
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Cadastrar / Lançar produto');
  });

  it('sem operador, Lançar nota e Lançar compra sem nota mostram o pedido de PIN', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} exigirOperador={() => <p>Entre com seu PIN</p>} />));
    await abrirCadastrar(user);
    await user.click(botao('Lançar compra sem nota'));
    expect(titulo()).toBe('Nova compra sem nota');
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Bipe o produto ou pesquise pelo nome')).toBeNull();
    await user.click(botao('Voltar'));
    await user.click(botao('Lançar nota fiscal'));
    expect(titulo()).toBe('Lançar nota');
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar a nota' })).toBeNull();
    expect(api.listarCompras).not.toHaveBeenCalled();
  });

  it('Importar lista de outro sistema abre a tela Importar de hoje', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    await user.click(botao('Importar lista de outro sistema'));
    expect(titulo()).toBe('Importar lista de outro sistema');
    expect(screen.getByLabelText('Planilha do cardápio')).toBeTruthy();
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Cadastrar / Lançar produto');
  });

  it('Do catálogo Origem abre a página do catálogo e o Voltar leva de volta', async () => {
    fakeApi({ catalogo: vi.fn(async () => null) });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    await user.click(botao('Do catálogo Origem'));
    expect(titulo()).toBe('Do catálogo Origem');
    expect(await screen.findByText('Catálogo indisponível nesta instalação')).toBeTruthy();
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Cadastrar / Lançar produto');
  });

  it('Cadastro manual abre o produto em branco, salva com id novo e segue no editor da ficha', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await abrirCadastrar(user);
    await user.click(botao('Cadastro manual'));
    expect(titulo()).toBe('Novo produto');
    await user.click(botao('Cadastrar produto'));
    expect(screen.getByText('Informe o nome')).toBeTruthy();
    expect(api.salvarProduto).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Nome'), 'Porção de fritas');
    await user.type(screen.getByLabelText('Categoria'), 'Porções');
    await user.type(screen.getByLabelText('Preço (R$)'), '32,50');
    await user.click(botao('Cadastrar produto'));
    expect(api.salvarProduto).toHaveBeenCalledTimes(1);
    const p = api.salvarProduto.mock.calls[0]![0];
    expect(p).toEqual({
      id: p.id, lojaId: 'origem', nome: 'Porção de fritas', categoria: 'Porções', precoCentavos: 3250, codigo: null, faixasPreco: [],
      ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: p.atualizadoEm,
    });
    expect(p.id).not.toBe('ln');
    expect(p.id.length).toBeGreaterThan(8);
    // segue no editor de hoje, com o título do produto
    expect(await screen.findByRole('button', { name: 'Salvar ficha' })).toBeTruthy();
    expect(titulo()).toBe('Porção de fritas');
    await user.click(screen.getAllByRole('button', { name: 'Voltar' })[0]!); // o "‹" do topo (a ficha tem o próprio Voltar)
    expect(titulo()).toBe('Cadastrar / Lançar produto');
  });
});

describe('título do topo nas abas', () => {
  it('na aba Insumos o topo diz Insumos (sem "‹"); nas outras fica o do módulo', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await screen.findByRole('button', { name: /Long neck/ });
    expect(titulo()).toBe('Página principal');
    await user.click(screen.getByRole('tab', { name: 'Insumos' }));
    expect(titulo()).toBe('Insumos');
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
    // a subpágina entra por cima e, ao voltar, a aba Insumos volta a dar o título
    await user.click(botao('Cadastrar insumo'));
    expect(titulo()).toBe('Novo insumo');
    await user.click(botao('Voltar'));
    expect(titulo()).toBe('Insumos');
    await user.click(screen.getByRole('tab', { name: 'Fabricação própria' }));
    expect(titulo()).toBe('Página principal');
  });

  it('no App: Insumos no topo, e o "‹" segue o histórico de módulos', async () => {
    Object.assign(fakeApi(), {
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => null),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Estoque' }));
    expect(titulo()).toBe('Estoque');
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    expect(titulo()).toBe('Insumos');
    await user.click(screen.getByRole('tab', { name: 'Produtos' }));
    expect(titulo()).toBe('Estoque');
  });

  it('no App, sem operador, Lançar compra sem nota pede o PIN', async () => {
    const api = Object.assign(fakeApi(), {
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => null),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Estoque' }));
    await abrirCadastrar(user);
    await user.click(botao('Lançar compra sem nota'));
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(api.acharCodigoBarras).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText('Bipe o produto ou pesquise pelo nome')).toBeNull();
  });
});

describe('Configurações do Estoque', () => {
  async function abrirConfig(user: ReturnType<typeof userEvent.setup>, restaurando = false) {
    render(comTopo(<Estoque restaurando={restaurando} />));
    await user.click(await screen.findByRole('button', { name: 'Configurações do Estoque' }));
  }

  it('mínimo em massa: 3 insumos ativos e 1 inativo → salvarInsumo 3 vezes, só com o mínimo trocado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirConfig(user);
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.type(screen.getByLabelText('Valor do mínimo'), '5');
    await user.click(botao('Aplicar aos 3 itens de insumos'));
    await waitFor(() => expect(api.salvarInsumo).toHaveBeenCalledTimes(3));
    const salvos = api.salvarInsumo.mock.calls.map((c) => c[0]);
    expect(salvos).toEqual([cerveja, gelo, vodka].map((i) => ({ ...i, estoqueMinimo: 5, atualizadoEm: expect.any(String) })));
    expect(salvos.some((i) => i.id === 'velho')).toBe(false);
    expect(await screen.findByText('Mínimo aplicado a 3 insumos.')).toBeTruthy();
  });

  it('pacotes = a maior embalagem de cada insumo (sem embalagem, a unidade)', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirConfig(user);
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.type(screen.getByLabelText('Valor do mínimo'), '2');
    await user.click(botao('pacotes'));
    expect(botao('pacotes').getAttribute('aria-pressed')).toBe('true');
    await user.click(botao('Aplicar aos 3 itens de insumos'));
    await waitFor(() => expect(api.salvarInsumo).toHaveBeenCalledTimes(3));
    expect(api.salvarInsumo.mock.calls.map((c) => [c[0].id, c[0].estoqueMinimo])).toEqual([['cerveja', 48], ['gelo', 10000], ['vodka', 2]]);
  });

  it('nas outras abas o botão fica desligado, com o aviso; valor inválido também desliga', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirConfig(user);
    expect(screen.getByRole('tab', { name: 'Produtos' }).getAttribute('aria-selected')).toBe('true');
    await user.type(screen.getByLabelText('Valor do mínimo'), '5');
    expect(screen.getByText('O mínimo fica nos insumos.')).toBeTruthy();
    expect((await screen.findByRole('button', { name: 'Aplicar aos 1 itens de produtos' }) as HTMLButtonElement).disabled).toBe(true);
    for (const aba of ['Fabricação própria', 'Balança']) {
      await user.click(screen.getByRole('tab', { name: aba }));
      expect(screen.getByText('O mínimo fica nos insumos.')).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Aplicar aos/ }).hasAttribute('disabled')).toBe(true);
    }
    await user.click(screen.getByRole('tab', { name: 'Insumos' }));
    expect(screen.queryByText('O mínimo fica nos insumos.')).toBeNull();
    expect(botao('Aplicar aos 3 itens de insumos').disabled).toBe(false);
    await user.clear(screen.getByLabelText('Valor do mínimo'));
    await user.type(screen.getByLabelText('Valor do mínimo'), '-1');
    expect(botao('Aplicar aos 3 itens de insumos').disabled).toBe(true);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('Controle de validade aparece desligado e em construção; no fim, o Simular venda (teste)', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirConfig(user);
    expect(titulo()).toBe('Configurações do Estoque');
    const validade = within(screen.getByRole('region', { name: 'Controle de validade' }));
    expect(validade.getByText('Em construção')).toBeTruthy();
    const chaves = validade.getAllByRole('switch') as HTMLInputElement[];
    expect(chaves).toHaveLength(4);
    expect(chaves.every((c) => c.disabled && !c.checked)).toBe(true);
    expect(screen.getByRole('heading', { name: 'Simular venda (teste)' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Long neck/ })).toBeTruthy();
    // "← Estoque" do print volta para as abas
    await user.click(botao('Estoque'));
    expect(screen.getByRole('tab', { name: 'Produtos' })).toBeTruthy();
  });

  it('durante a restauração o aplicar fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirConfig(user, true);
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.type(screen.getByLabelText('Valor do mínimo'), '5');
    expect(botao(MSG_RESTAURANDO).disabled).toBe(true);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });
});

describe('Estoque mínimo 0 pede confirmação', () => {
  async function digitar(user: ReturnType<typeof userEvent.setup>, valor: string) {
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Configurações do Estoque' }));
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.type(screen.getByLabelText('Valor do mínimo'), valor);
    await user.click(await screen.findByRole('button', { name: 'Aplicar aos 3 itens de insumos' }));
  }

  it('mínimo 0: mostra o aviso com quantos insumos perdem o mínimo e só aplica depois do "mesmo assim"', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await digitar(user, '0');
    // gelo (1000) e vodka (2) têm mínimo; cerveja já está em 0 e o inativo não conta
    expect(screen.getByText('Isso tira o mínimo de 2 insumos e eles deixam de aparecer em Precisa de atenção. Aplicar mesmo assim?')).toBeTruthy();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Aplicar mesmo assim' }));
    await waitFor(() => expect(api.salvarInsumo).toHaveBeenCalledTimes(3));
    expect(api.salvarInsumo.mock.calls.every((c) => c[0].estoqueMinimo === 0)).toBe(true);
  });

  it('Cancelar fecha o aviso sem aplicar', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await digitar(user, '0');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByText(/Aplicar mesmo assim\?/)).toBeNull();
    expect(botao('Aplicar aos 3 itens de insumos')).toBeTruthy();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('mínimo maior que 0 aplica direto, sem confirmação', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await digitar(user, '5');
    await waitFor(() => expect(api.salvarInsumo).toHaveBeenCalledTimes(3));
    expect(screen.queryByText(/Aplicar mesmo assim\?/)).toBeNull();
  });
});
