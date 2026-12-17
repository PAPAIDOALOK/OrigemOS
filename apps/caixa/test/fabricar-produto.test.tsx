// @vitest-environment node
import './dom-no-node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Aviso, Insumo, Pessoa, Produto } from '@origem/core';
import { driverNodeSqlite, migrar } from '@origem/db';
import { criarApi } from '../src/main/api';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { recadoDaProducao } from '../src/renderer/src/telas/estoque/fabricacao/Produzir';
import { diaLocal } from '../src/renderer/src/telas/formato';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

// o `screen` do Testing Library foi montado antes deste jsdom (no tests/tempos.ts): as mesmas buscas, no body daqui
const screen = within(document.body);

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', tipo: 'simples' as const, volumeMl: null, embalagens: [] };
const tomate: Insumo = { ...base, id: 'tomate', nome: 'Tomate', unidade: 'g' };
const pao: Insumo = { ...base, id: 'pao', nome: 'Pão', unidade: 'un' };
const limao: Insumo = { ...base, id: 'limao', nome: 'Limão', unidade: 'un' };
const cachaca: Insumo = { ...base, id: 'cachaca', nome: 'Cachaça', unidade: 'ml' };
const burgerPronto: Insumo = {
  ...base, id: 'burger-pronto', nome: 'Burger da casa', unidade: 'un',
  receita: { componentes: [{ insumoId: 'pao', quantidade: 1 }, { insumoId: 'tomate', quantidade: 50 }], rendimento: 1 }, tarjas: [],
};
const molho: Insumo = {
  ...base, id: 'molho', nome: 'Molho da casa', unidade: 'g',
  receita: { componentes: [{ insumoId: 'tomate', quantidade: 1000 }], rendimento: 1500 }, tarjas: [],
};
const prod = { lojaId: 'origem', codigo: null, faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const burger: Produto = { ...prod, id: 'burger', nome: 'Burger da casa', categoria: 'Lanches', precoCentavos: 2500, ficha: { fixos: [{ insumoId: 'burger-pronto', quantidade: 1 }], grupos: [] } };
const caipirinha: Produto = {
  ...prod, id: 'caipi', nome: 'Caipirinha', categoria: 'Drinks', precoCentavos: 1800,
  ficha: { fixos: [{ insumoId: 'limao', quantidade: 1 }, { insumoId: 'cachaca', quantidade: 50 }], grupos: [] },
};
// tomate R$ 5/kg (0,5 c/g), pão R$ 1,00
const CUSTOS = { tomate: 0.5, pao: 100 };

const ana: Pessoa = { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const beto: Pessoa = { ...ana, id: 'beto', nome: 'Beto', gerente: false };

type Resultado = { movimentos: unknown[]; avisos: Aviso[]; semCusto: string[]; jaExecutado: boolean };
const ok = (avisos: Aviso[] = []): Resultado => ({ movimentos: [], avisos, semCusto: [], jaExecutado: false });

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [burger, caipirinha]),
    listarInsumos: vi.fn(async () => [tomate, pao, limao, cachaca, burgerPronto, molho]),
    salvarInsumo: vi.fn(async (_i: Insumo) => undefined),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    produzir: vi.fn(async (_p: unknown): Promise<Resultado> => ok()),
    saldos: vi.fn(async () => [
      { insumoId: 'pao', principal: 10, abertaMl: 0 }, { insumoId: 'tomate', principal: 1000, abertaMl: 0 },
      { insumoId: 'burger-pronto', principal: 4, abertaMl: 0 },
    ]),
    custosBase: vi.fn(async () => CUSTOS),
    listarMovimentos: vi.fn(async () => []),
    // o operador é gerente: cadastrar o produto passa direto
    operadorAtual: vi.fn(async (): Promise<Pessoa | null> => ana),
    listarPessoas: vi.fn(async () => [ana, beto]),
    entrarOperador: vi.fn(async (_pin: string, _o?: { exigirGerente?: boolean }): Promise<Pessoa> => ana),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

afterEach(() => cleanup());

const botao = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const voltarTopo = () => screen.getAllByRole('button', { name: 'Voltar' }).find((b) => b.textContent === '‹')!;
const voltarRodape = () => screen.getAllByRole('button', { name: 'Voltar' }).find((b) => b.textContent === 'Voltar')!;

async function abrirAba(user: ReturnType<typeof userEvent.setup>, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  render(comTopo(<Estoque restaurando={false} {...props} />));
  await user.click(await screen.findByRole('tab', { name: 'Fabricação própria' }));
}
async function abrirProdutoPronto(user: ReturnType<typeof userEvent.setup>, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  await abrirAba(user, props);
  await user.click(await screen.findByRole('button', { name: 'Fabricar produto' }));
  await user.click(await screen.findByRole('button', { name: /^Produto pronto/ }));
}
async function adicionar(user: ReturnType<typeof userEvent.setup>, nome: string, quantidade: string) {
  await user.click(botao('Adicionar ingrediente · clique para escolher'));
  await user.click(within(await screen.findByRole('list', { name: 'Escolher ingrediente' })).getByRole('button', { name: nome }));
  await user.type(screen.getByLabelText(`Quantidade de ${nome}`), quantidade);
}
/** passos 1 a 3: Hambúrguer, 1 unidade de 200 g, com 1 pão e 80 g de tomate */
async function ateProducao(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByPlaceholderText('Ex.: Produto pronto'), 'Hambúrguer');
  await user.selectOptions(screen.getByLabelText('Categoria'), 'Lanches');
  await user.click(botao('Avançar'));
  await user.selectOptions(screen.getByLabelText('Unidade do tamanho'), 'g');
  await user.type(screen.getByLabelText('Quanto tem uma unidade'), '200');
  await user.click(botao('Avançar'));
  await adicionar(user, 'Pão', '1');
  await adicionar(user, 'Tomate', '80');
  await user.click(screen.getByRole('checkbox', { name: 'ZERO LACTOSE' }));
  await user.click(botao('Avançar'));
}

describe('Fabricar produto — a escolha', () => {
  it('tem os dois cartões do print; Fabrico na hora abre o assistente dele', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirAba(user);
    await user.click(await screen.findByRole('button', { name: 'Fabricar produto' }));
    expect(titulo()).toBe('Fabricar produto');
    expect(screen.queryByRole('tab', { name: 'Insumos' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Fabricar produto', level: 3 })).toBeTruthy();
    expect(screen.getByText('Como este produto é vendido?')).toBeTruthy();
    const pronto = screen.getByRole('button', { name: /^Produto pronto/ });
    expect(pronto.textContent).toContain('Produzi em lote. O que fabriquei entra no estoque pronto para vender.');
    expect(pronto.textContent).toContain('Estoque: Os insumos da receita saem AGORA, na fabricação. As unidades prontas entram no estoque, com validade, e cada venda tira 1.');
    expect(pronto.textContent).toContain('Ex.: Fiz 20 unidades: os insumos saem hoje, entram 20 no estoque, e cada venda tira 1.');
    const naHora = screen.getByRole('button', { name: /^Fabrico na hora da venda/ });
    expect(naHora.textContent).toContain('Monto quando o cliente pede. Ele escolhe o que vem antes de entrar no carrinho: o tamanho, o que tira, o que acrescenta.');
    expect(naHora.textContent).toContain('Estoque: Nada sai agora. A cada venda desconta a receita do tamanho escolhido, mais o que ele acrescentou, menos o que tirou. Em ml, a unidade abre na primeira venda.');
    expect(naHora.textContent).toContain('Ex.: Produto em 3 tamanhos com um adicional opcional: o cliente escolheu o maior com o adicional; saiu a receita desse tamanho e o adicional. A vitrine mostra quantos dá para montar.');
    await user.click(naHora);
    expect(screen.getByText('Montado na hora. O cliente escolhe o que vem, e o insumo sai a cada venda.')).toBeTruthy();
    // o "‹" do primeiro passo volta para a escolha, e o da escolha volta para a aba
    await user.click(voltarTopo());
    expect(screen.getByText('Como este produto é vendido?')).toBeTruthy();
    await user.click(voltarTopo());
    expect(screen.getByRole('tab', { name: 'Fabricação própria' }).getAttribute('aria-selected')).toBe('true');
  });

  it('sem operador, pede o PIN antes de abrir', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirAba(user, { exigirOperador: () => <p>Entre com seu PIN</p> });
    await user.click(await screen.findByRole('button', { name: 'Fabricar produto' }));
    expect(titulo()).toBe('Fabricar produto');
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Produto pronto/ })).toBeNull();
  });
});

describe('Fabricar produto — Produto pronto, passos 1 a 3', () => {
  it('tem os textos do print e cada passo só avança com o que precisa', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    expect(screen.getByText('Vai para a vitrine assim que for criado.')).toBeTruthy();
    const passos = within(screen.getByRole('list', { name: 'Passos' })).getAllByRole('listitem');
    expect(passos.map((p) => p.textContent)).toEqual(['1O produto', '2Tamanho e embalagem', '3A receita', '4Produção']);
    expect(passos[0]!.getAttribute('aria-current')).toBe('step');
    // passo 1
    for (const t of ['Informações do produto', 'O que você está fabricando.', 'Nome', 'Categoria', 'Fabricante']) expect(screen.getByText(t), t).toBeTruthy();
    const fabricante = screen.getByLabelText('Fabricante') as HTMLInputElement;
    expect(fabricante.value).toBe('Origem');
    expect(fabricante.readOnly).toBe(true);
    expect(botao('Cancelar')).toBeTruthy();
    expect(screen.getByText('Dê um nome ao produto')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    // a categoria escolhe entre as dos produtos, e "+ novo" deixa digitar outra
    expect(within(screen.getByLabelText('Categoria')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Selecionar', 'Drinks', 'Lanches']);
    await user.click(botao('+ novo'));
    await user.type(screen.getByLabelText('Categoria'), 'Porções');
    await user.type(screen.getByPlaceholderText('Ex.: Produto pronto'), 'Hambúrguer');
    expect(botao('Avançar').disabled).toBe(false);
    await user.click(botao('Avançar'));

    // passo 2
    expect(within(screen.getByRole('list', { name: 'Passos' })).getAllByRole('listitem')[1]!.getAttribute('aria-current')).toBe('step');
    for (const t of [
      'Tamanhos', 'Quanto tem uma unidade: é a referência da receita e o primeiro tamanho à venda. Os outros saem dela. A embalagem mora aqui; os preços, na última etapa.',
      'Quanto tem uma unidade', 'O número abre a embalagem e os outros tamanhos.',
    ]) expect(screen.getByText(t), t).toBeTruthy();
    expect((screen.getByLabelText('Unidade do tamanho') as HTMLSelectElement).value).toBe('ml');
    expect(voltarRodape()).toBeTruthy();
    await user.click(botao('Avançar'));

    // passo 3 sem o tamanho: a receita fica bloqueada, com a pílula do print
    expect(screen.getByText('Informe o tamanho de uma unidade para começar a receita')).toBeTruthy();
    expect(botao('Adicionar ingrediente · clique para escolher').disabled).toBe(true);
    for (const t of ['O que foi usado para fabricar', 'Tarjas do produto', 'O que a receita garante. Marcada fica verde e aparece no card.']) {
      expect(screen.getByText(t), t).toBeTruthy();
    }
    for (const t of ['ZERO AÇÚCAR', 'ZERO GLÚTEN', 'ZERO LACTOSE']) expect(screen.getByRole('checkbox', { name: t })).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    // o "‹" volta um passo e guarda o que foi digitado
    await user.click(voltarTopo());
    await user.type(screen.getByLabelText('Quanto tem uma unidade'), '200');
    await user.click(botao('Avançar'));
    expect(screen.queryByText('Informe o tamanho de uma unidade para começar a receita')).toBeNull();
    expect(screen.getByText('Adicione um ingrediente')).toBeTruthy();
    await user.click(botao('Adicionar ingrediente · clique para escolher'));
    await user.click(within(screen.getByRole('list', { name: 'Escolher ingrediente' })).getByRole('button', { name: 'Pão' }));
    expect(screen.getByText('Informe a quantidade de cada ingrediente')).toBeTruthy();
    await user.type(screen.getByLabelText('Quantidade de Pão'), '1');
    await adicionar(user, 'Tomate', '80');
    // custo de uma unidade: R$ 1,00 + 80 g × R$ 5/kg = R$ 1,40
    expect(screen.getByText('Custo de cada unidade').parentElement!.textContent).toContain('R$ 1,40 / un');
    expect(botao('Avançar').disabled).toBe(false);
    await user.click(voltarTopo());
    await user.click(voltarTopo());
    expect((screen.getByPlaceholderText('Ex.: Produto pronto') as HTMLInputElement).value).toBe('Hambúrguer');
  });
});

describe('Fabricar produto — passo 4 (Produção) e Fabricar', () => {
  it('tem os textos do print; sem preço de balcão não fabrica', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    for (const t of [
      'Produção', 'Quanto saiu e até quando vale.', 'Esta quantidade', 'Quantidade produzida', 'Data de fabricação',
      'Preço de venda', 'Uma linha por tamanho: o custo, o balcão, a loja online e o atacado.',
      'Balcão é o caixa. A loja online em branco vale o balcão; um valor diferente é o preço de lá. O atacado liga na própria linha: a partir de tantas unidades, outro preço.',
      'Assim o seu cliente vê', 'Escolher foto', 'Fora do ar', 'Dê um nome ao produto e os dois caminhos abrem.', 'O aviso de reposição', 'Me avise quando restarem', 'un ou menos',
      'Deixe vazio para não ser avisado deste produto.',
    ]) expect(screen.getAllByText(t).length, t).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['TAMANHO', 'CUSTO', 'BALCÃO', 'LOJA ONLINE', 'ATACADO']);
    const linha = screen.getAllByRole('row')[1]!;
    expect(linha.textContent).toContain('200 g');
    expect(linha.textContent).toMatch(/R\$\s1,40/);
    expect((screen.getByLabelText('Loja online') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('radio', { name: 'Produzi agora Baixa os insumos' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Data de fabricação') as HTMLInputElement).value).toBe(diaLocal());
    // a prévia mostra o nome do produto
    expect(screen.getByText('Hambúrguer', { selector: '.fab-previa-nome' })).toBeTruthy();

    expect(screen.getByText('Informe o preço de balcão')).toBeTruthy();
    expect(botao('Fabricar').disabled).toBe(true);
    await user.click(botao('Fabricar'));
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    expect(screen.getByText('Informe a quantidade produzida')).toBeTruthy();
    await user.type(screen.getByLabelText('Quantidade produzida'), '20');
    expect(botao('Fabricar').disabled).toBe(false);
  });

  it('grava o insumo pronto e o produto ligados, e produz com o modo escolhido', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    await user.click(screen.getByRole('radio', { name: 'Já tinha pronto Não baixa nada' }));
    await user.type(screen.getByLabelText('Quantidade produzida'), '20');
    await user.type(screen.getByLabelText('Preço de balcão'), '25,00');
    await user.click(screen.getByRole('checkbox', { name: 'Atacado' }));
    expect(screen.getByText('A quantidade do atacado deve ser um número inteiro a partir de 2')).toBeTruthy();
    await user.type(screen.getByLabelText('Atacado a partir de'), '10');
    expect(screen.getByText('Informe o preço do atacado')).toBeTruthy();
    await user.type(screen.getByLabelText('Preço do atacado'), '26');
    expect(screen.getByText('O preço do atacado deve ser menor que o de balcão')).toBeTruthy();
    await user.clear(screen.getByLabelText('Preço do atacado'));
    await user.type(screen.getByLabelText('Preço do atacado'), '22');
    await user.type(screen.getByLabelText('Me avise quando restarem'), '5');
    await user.click(botao('Fabricar'));

    await waitFor(() => expect(api.produzir).toHaveBeenCalledTimes(1));
    const insumo = api.salvarInsumo.mock.calls[0]![0];
    expect(insumo).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Hambúrguer', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: 5, ativo: true, atualizadoEm: expect.any(String),
      receita: { componentes: [{ insumoId: 'pao', quantidade: 1 }, { insumoId: 'tomate', quantidade: 80 }], rendimento: 1 },
      tarjas: ['zero_lactose'],
    });
    const produto = api.salvarProduto.mock.calls[0]![0];
    expect(produto).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Hambúrguer', categoria: 'Lanches', precoCentavos: 2500, codigo: null,
      faixasPreco: [{ aPartirDe: 10, precoUnitarioCentavos: 2200 }], ficha: { fixos: [{ insumoId: insumo.id, quantidade: 1 }], grupos: [] },
      combo: null, promocao: null, ativo: true, atualizadoEm: expect.any(String),
    });
    expect(produto.id).not.toBe(insumo.id);
    expect(api.produzir).toHaveBeenCalledWith({ producaoId: expect.any(String), insumoId: insumo.id, quantidade: 20, modo: 'ja_tinha', fabricadoEm: diaLocal() });
    // a ordem: insumo, produto, produção
    expect(api.salvarInsumo.mock.invocationCallOrder[0]!).toBeLessThan(api.salvarProduto.mock.invocationCallOrder[0]!);
    expect(api.salvarProduto.mock.invocationCallOrder[0]!).toBeLessThan(api.produzir.mock.invocationCallOrder[0]!);
    // de volta à aba Fabricação própria, com o recado
    expect((await screen.findByRole('status')).textContent).toBe('Hambúrguer: produção registrada.');
    expect(screen.getByRole('tab', { name: 'Fabricação própria' }).getAttribute('aria-selected')).toBe('true');
  });

  it('sem atacado, faixas vazias e mínimo 0; Produzi agora é o padrão', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    await user.type(screen.getByLabelText('Quantidade produzida'), '12');
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    await user.click(botao('Fabricar'));
    await waitFor(() => expect(api.produzir).toHaveBeenCalled());
    expect(api.salvarInsumo.mock.calls[0]![0]).toMatchObject({ estoqueMinimo: 0 });
    expect(api.salvarProduto.mock.calls[0]![0]).toMatchObject({ faixasPreco: [], precoCentavos: 2500 });
    expect(api.produzir.mock.calls[0]![0]).toMatchObject({ quantidade: 12, modo: 'agora' });
  });

  it('operador sem gerente: pede o PIN do gerente antes de gravar qualquer coisa', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto) });
    api.entrarOperador.mockImplementationOnce(async () => { throw new Error('Este PIN não é de gerente'); });
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    await user.type(screen.getByLabelText('Quantidade produzida'), '12');
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    await user.click(botao('Fabricar'));
    // sem o PIN, nada é gravado (o insumo pronto não fica órfão)
    expect(await screen.findByText('Cadastrar o produto precisa do PIN de um gerente.')).toBeTruthy();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect(api.salvarProduto).not.toHaveBeenCalled();
    expect(api.produzir).not.toHaveBeenCalled();
    // PIN que não é de gerente: recusa, e continua sem gravar
    await user.type(screen.getByLabelText('PIN do gerente'), '1111');
    await user.click(botao('Confirmar e fabricar'));
    expect((await screen.findByRole('alert')).textContent).toBe('Este PIN não é de gerente');
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    // com o PIN do gerente: grava os dois e produz
    await user.type(screen.getByLabelText('PIN do gerente'), '1234');
    await user.click(botao('Confirmar e fabricar'));
    await waitFor(() => expect(api.produzir).toHaveBeenCalledTimes(1));
    expect(api.entrarOperador).toHaveBeenLastCalledWith('1234', { exigirGerente: true });
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    expect(api.salvarProduto).toHaveBeenCalledTimes(1);
    expect(api.entrarOperador.mock.invocationCallOrder.at(-1)!).toBeLessThan(api.salvarInsumo.mock.invocationCallOrder[0]!);
    expect((await screen.findByRole('status')).textContent).toBe('Hambúrguer: produção registrada.');
  });

  it('operador gerente que foi desativado não vale: pede o PIN de um gerente ativo', async () => {
    const ze: Pessoa = { ...ana, id: 'ze', nome: 'Zé' };
    const api = fakeApi({ listarPessoas: vi.fn(async () => [{ ...ana, ativo: false }, ze, beto]) });
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    await user.type(screen.getByLabelText('Quantidade produzida'), '12');
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    await user.click(botao('Fabricar'));
    expect(await screen.findByLabelText('PIN do gerente')).toBeTruthy();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('loja sem gerente ativo: grava direto, sem pedir PIN', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto), listarPessoas: vi.fn(async () => [beto, { ...ana, ativo: false }]) });
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    await user.type(screen.getByLabelText('Quantidade produzida'), '12');
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    await user.click(botao('Fabricar'));
    await waitFor(() => expect(api.produzir).toHaveBeenCalledTimes(1));
    expect(api.entrarOperador).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('PIN do gerente')).toBeNull();
  });

  it('se produzir falhar, tentar de novo repete a mesma produção', async () => {
    const produzir = vi.fn(async (): Promise<Resultado> => { throw new Error('Entre com seu PIN'); });
    const api = fakeApi({ produzir });
    const user = userEvent.setup();
    await abrirProdutoPronto(user);
    await ateProducao(user);
    await user.type(screen.getByLabelText('Quantidade produzida'), '12');
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    await user.click(botao('Fabricar'));
    expect((await screen.findByRole('alert')).textContent).toBe('Entre com seu PIN');
    produzir.mockImplementation(async () => ok([{ tipo: 'estoque_negativo', insumoId: 'tomate' }]));
    await user.click(botao('Fabricar'));
    await waitFor(() => expect(produzir).toHaveBeenCalledTimes(2));
    const [a, b] = produzir.mock.calls as unknown as [[{ producaoId: string }], [{ producaoId: string }]];
    expect(b[0].producaoId).toBe(a[0].producaoId);
    // tentar de novo regrava o mesmo insumo e o mesmo produto
    const [i1, i2] = api.salvarInsumo.mock.calls.map((c) => c[0].id);
    expect(i2).toBe(i1);
    const [p1, p2] = api.salvarProduto.mock.calls.map((c) => c[0].id);
    expect(p2).toBe(p1);
    expect((await screen.findByRole('status')).textContent).toBe('Hambúrguer: produção registrada. Estoque de Tomate ficou negativo.');
  });

  it('restaurando da nuvem: o Fabricar fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirProdutoPronto(user, { restaurando: true });
    await ateProducao(user);
    await user.type(screen.getByLabelText('Quantidade produzida'), '12');
    await user.type(screen.getByLabelText('Preço de balcão'), '25');
    const b = botao(MSG_RESTAURANDO);
    expect(b.disabled).toBe(true);
    await user.click(b);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect(api.salvarProduto).not.toHaveBeenCalled();
    expect(api.produzir).not.toHaveBeenCalled();
  });
});

describe('recado da produção', () => {
  const insumos = new Map([tomate, pao].map((i) => [i.id, i]));
  it('diz quando a produção já estava registrada', () => {
    expect(recadoDaProducao('Molho', { avisos: [], semCusto: [], jaExecutado: true }, insumos)).toBe('Molho: esta produção já estava registrada.');
  });
  it('lista os ingredientes que entraram sem custo', () => {
    expect(recadoDaProducao('Molho', { avisos: [], semCusto: ['tomate'], jaExecutado: false }, insumos))
      .toBe('Molho: produção registrada. Sem custo ainda: Tomate. O custo entrou sem ele.');
    expect(recadoDaProducao('Molho', { avisos: [{ tipo: 'estoque_negativo', insumoId: 'pao' }], semCusto: ['tomate', 'pao'], jaExecutado: false }, insumos))
      .toBe('Molho: produção registrada. Estoque de Pão ficou negativo. Sem custo ainda: Tomate, Pão. O custo entrou sem eles.');
  });
});

describe('aba Fabricação própria', () => {
  it('lista os fabricados com saldo, custo, "dá para fazer" e Produzir; os montados na hora ficam abaixo', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirAba(user);
    const fabricados = within(await screen.findByRole('list', { name: 'Fabricados' }));
    const itens = fabricados.getAllByRole('listitem');
    // o produto pronto aparece uma vez só, com o nome do produto; o insumo com receita também
    expect(itens.map((li) => li.querySelector('.est-cartao-nome')!.textContent)).toEqual(['Burger da casa', 'Molho da casa']);
    const b = itens[0]!;
    expect(b.textContent).toContain('4 un');
    // R$ 1,00 do pão + 50 g × R$ 5/kg
    expect(b.textContent).toMatch(/Custo R\$\s1,25 \/ un/);
    // pão 10 ÷ 1 e tomate 1000 ÷ 50: dá para fazer 10
    expect(b.textContent).toContain('dá para fazer 10');
    expect(b.textContent).toMatch(/R\$\s25,00/);
    // molho: 1 lote (1000 g de tomate) rende 1.500 g
    expect(itens[1]!.textContent).toContain('dá para fazer 1.500 g');
    expect(screen.getByRole('heading', { name: 'Montados na hora' })).toBeTruthy();
    const montados = within(screen.getByRole('list', { name: 'Montados na hora' }));
    expect(montados.getByRole('button', { name: /Caipirinha/ })).toBeTruthy();
    expect(screen.getByText('3 de 3 fabricados')).toBeTruthy();

    await user.click(within(b).getByRole('button', { name: 'Produzir' }));
    expect(titulo()).toBe('Produzir');
    expect(screen.getByText('Burger da casa · rende 1 un')).toBeTruthy();
    await user.click(botao('Produzir'));
    await waitFor(() => expect(api.produzir).toHaveBeenCalledWith(expect.objectContaining({ insumoId: 'burger-pronto', quantidade: 1 })));
    expect((await screen.findByRole('status')).textContent).toBe('Burger da casa: produção registrada.');
    expect(screen.getByRole('tab', { name: 'Fabricação própria' }).getAttribute('aria-selected')).toBe('true');
  });

  it('na lista também tem Produzir; Combinar abre a vista Combinar', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirAba(user);
    await user.click(await screen.findByRole('button', { name: 'Combinar' }));
    expect(await screen.findByText('O que é Combinar')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar para fabricados' }));
    await user.click(screen.getByRole('button', { name: 'Lista' }));
    const linha = (await screen.findByRole('button', { name: 'Burger da casa' })).closest('tr')!;
    expect(linha.textContent).toContain('dá para fazer 10');
    await user.click(within(linha).getByRole('button', { name: 'Produzir' }));
    expect(titulo()).toBe('Produzir');
  });

  it('as Configurações contam a Fabricação própria pela mesma regra da aba (pronto uma vez, mais os montados)', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirAba(user);
    await user.click(await screen.findByRole('button', { name: 'Configurações do Estoque' }));
    await user.click(await screen.findByRole('tab', { name: 'Fabricação própria' }));
    await user.type(screen.getByLabelText('Valor do mínimo'), '5');
    expect(await screen.findByRole('button', { name: 'Aplicar aos 3 itens de fabricação própria' })).toBeTruthy();
  });

  it('produto pronto cujo insumo foi desativado continua na lista, marcado Inativo', async () => {
    fakeApi({ listarInsumos: vi.fn(async () => [tomate, pao, limao, cachaca, { ...burgerPronto, ativo: false }, { ...molho, ativo: false }]) });
    const user = userEvent.setup();
    await abrirAba(user);
    const itens = within(await screen.findByRole('list', { name: 'Fabricados' })).getAllByRole('listitem');
    // o molho inativo, sem produto, sai; o burger, que ainda é vendido, fica com o selo
    expect(itens.map((li) => li.querySelector('.est-cartao-nome')!.textContent)).toEqual(['Burger da casaInativo']);
  });

  it('vazia: o texto do print', async () => {
    fakeApi({ listarProdutos: vi.fn(async () => []), listarInsumos: vi.fn(async () => [tomate]) });
    const user = userEvent.setup();
    await abrirAba(user);
    expect(await screen.findByText('Nenhum item em fabricação própria ainda.')).toBeTruthy();
    expect(screen.getByText('0 de 0 fabricados')).toBeTruthy();
  });
});

describe('produto pronto no banco (Review Focus 4)', () => {
  it('vender 1 tira 1 do pronto e não mexe nos ingredientes', async () => {
    const db = driverNodeSqlite(':memory:');
    migrar(db);
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo(tomate);
    await api.salvarInsumo(pao);
    await api.registrarEntrada({ insumoId: 'tomate', embalagem: null, quantidade: 2000, custoTotalCentavos: 1000 });
    await api.registrarEntrada({ insumoId: 'pao', embalagem: null, quantidade: 30, custoTotalCentavos: 3000 });
    await api.salvarPessoa({ id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: 'x' }, '1234');
    await api.entrarOperador('1234');
    // o que o Fabricar grava: o insumo pronto (un, rende 1) e o produto com ficha fixa de 1 pronto
    await api.salvarInsumo({ ...burgerPronto, receita: { componentes: [{ insumoId: 'pao', quantidade: 1 }, { insumoId: 'tomate', quantidade: 80 }], rendimento: 1 } });
    await api.salvarProduto(burger);
    await api.produzir({ producaoId: 'lote-1', insumoId: 'burger-pronto', quantidade: 10, modo: 'agora', fabricadoEm: '2026-12-02' });
    const saldo = async () => new Map((await api.saldos()).map((s) => [s.insumoId, s.principal]));
    expect(await saldo()).toEqual(new Map([['tomate', 1200], ['pao', 20], ['burger-pronto', 10]]));
    await api.registrarVenda({ id: 'v1', produtoId: 'burger', quantidade: 1, escolhas: {} });
    expect(await saldo()).toEqual(new Map([['tomate', 1200], ['pao', 20], ['burger-pronto', 9]]));
    // o custo do pronto: R$ 1,00 + 80 g × R$ 0,50/100 g = R$ 1,40 por unidade
    expect((await api.custosBase())['burger-pronto']).toBeCloseTo(140, 6);
  });
});
