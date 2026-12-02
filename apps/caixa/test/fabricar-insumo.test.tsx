// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Aviso, Insumo } from '@origem/core';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { diaLocal } from '../src/renderer/src/telas/formato';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', tipo: 'simples' as const, volumeMl: null, embalagens: [] };
const tomate: Insumo = { ...base, id: 'tomate', nome: 'Tomate', unidade: 'g' };
const cebola: Insumo = { ...base, id: 'cebola', nome: 'Cebola', unidade: 'g' };
const sal: Insumo = { ...base, id: 'sal', nome: 'Sal', unidade: 'g' };
const velho: Insumo = { ...base, id: 'velho', nome: 'Xarope velho', unidade: 'ml', ativo: false };
const molho: Insumo = {
  ...base, id: 'molho', nome: 'Molho da casa', unidade: 'g', estoqueMinimo: 500,
  receita: { componentes: [{ insumoId: 'tomate', quantidade: 1000 }, { insumoId: 'cebola', quantidade: 200 }], rendimento: 1500 }, tarjas: [],
};
// R$ 5/kg e R$ 4/kg: custo base por grama
const CUSTOS = { tomate: 0.5, cebola: 0.4, molho: 0 };

type Resultado = { movimentos: unknown[]; avisos: Aviso[]; semCusto: string[]; jaExecutado: boolean };
const ok = (avisos: Aviso[] = []): Resultado => ({ movimentos: [], avisos, semCusto: [], jaExecutado: false });

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => []),
    listarInsumos: vi.fn(async () => [tomate, cebola, sal, velho, molho]),
    salvarInsumo: vi.fn(async (_i: Insumo) => undefined),
    produzir: vi.fn(async (_p: unknown): Promise<Resultado> => ok()),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => CUSTOS),
    listarMovimentos: vi.fn(async () => []),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

afterEach(() => cleanup());

const botao = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
/** o "‹" do topo e o Voltar do rodapé têm o mesmo nome */
const voltarTopo = () => screen.getAllByRole('button', { name: 'Voltar' }).find((b) => b.textContent === '‹')!;
const voltarRodape = () => screen.getAllByRole('button', { name: 'Voltar' }).find((b) => b.textContent === 'Voltar')!;

async function abrirFabricar(user: ReturnType<typeof userEvent.setup>, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  render(comTopo(<Estoque restaurando={false} {...props} />));
  await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
  await user.click(await screen.findByRole('button', { name: 'Fabricar insumo' }));
}

async function adicionar(user: ReturnType<typeof userEvent.setup>, nome: string, quantidade: string) {
  await user.click(botao('Adicionar ingrediente · clique para escolher'));
  await user.click(within(await screen.findByRole('list', { name: 'Escolher ingrediente' })).getByRole('button', { name: nome }));
  await user.type(screen.getByLabelText(`Quantidade de ${nome}`), quantidade);
}

/** passo 1 do molho: 1500 g com 1000 g de tomate e 200 g de cebola */
async function preencherMolho(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByPlaceholderText('Ex.: Massa base'), 'Molho da casa');
  await user.selectOptions(screen.getByLabelText('Unidade do rendimento'), 'g');
  await user.type(screen.getByLabelText('Quanto esta produção rende'), '1500');
  await adicionar(user, 'Tomate', '1000');
  await adicionar(user, 'Cebola', '200');
}

describe('Fabricar insumo — passo 1 (O insumo e a receita)', () => {
  it('tem os textos do print e só avança com nome, rendimento e ingredientes', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user);
    expect(titulo()).toBe('Fabricar insumo');
    expect(screen.queryByRole('tab', { name: 'Insumos' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Fabricar insumo', level: 3 })).toBeTruthy();
    expect(screen.getByText('Etapa da produção. Não vai para a vitrine.')).toBeTruthy();
    const passos = within(screen.getByRole('list', { name: 'Passos' })).getAllByRole('listitem');
    expect(passos.map((p) => p.textContent)).toEqual(['1O insumo e a receita', '2Produção']);
    expect(passos[0]!.getAttribute('aria-current')).toBe('step');
    for (const t of [
      'Informações do insumo', 'O que você está fabricando.', 'Nome', 'Categoria', 'Quanto esta produção rende',
      'É este número que divide o custo dos ingredientes e dá o custo de cada unidade.', 'O que foi usado para fabricar',
      'Nenhum insumo ainda. O custo do produto sai da soma do que você usar aqui.', 'Tarjas do insumo', 'O que a receita garante. Marcada fica verde.',
    ]) expect(screen.getByText(t), t).toBeTruthy();
    expect(screen.getByPlaceholderText('Ex.: Massa base')).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ novo' })).toBeTruthy();
    for (const t of ['ZERO AÇÚCAR', 'ZERO GLÚTEN', 'ZERO LACTOSE']) expect(screen.getByRole('checkbox', { name: t })).toBeTruthy();
    expect(botao('Cancelar')).toBeTruthy();

    expect(screen.getByText('Dê um nome ao insumo')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    await user.type(screen.getByPlaceholderText('Ex.: Massa base'), 'Molho da casa');
    expect(screen.getByText('Informe quanto esta produção rende')).toBeTruthy();
    await user.type(screen.getByLabelText('Quanto esta produção rende'), '1500');
    expect(screen.getByText('Adicione um ingrediente')).toBeTruthy();
    await user.click(botao('Adicionar ingrediente · clique para escolher'));
    const lista = within(screen.getByRole('list', { name: 'Escolher ingrediente' }));
    // só os ativos entram na escolha
    expect(lista.queryByRole('button', { name: 'Xarope velho' })).toBeNull();
    await user.click(lista.getByRole('button', { name: 'Tomate' }));
    expect(screen.getByText('Informe a quantidade de cada ingrediente')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    await user.type(screen.getByLabelText('Quantidade de Tomate'), '1000');
    expect(botao('Avançar').disabled).toBe(false);
  });

  it('mostra o custo de cada unidade (R$ 5/kg × 1 kg + R$ 4/kg × 0,2 kg ÷ 1,5 kg = R$ 3,87/kg)', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    expect(screen.getByText('Custo de cada unidade').parentElement!.textContent).toContain('R$ 3,87 / kg');
    expect(screen.queryByText(/Sem custo ainda/)).toBeNull();
    // tirar um ingrediente refaz a conta: só o tomate, R$ 5 ÷ 1,5 kg
    await user.click(botao('Tirar Cebola'));
    expect(screen.getByText('Custo de cada unidade').parentElement!.textContent).toContain('R$ 3,33 / kg');
  });

  it('avisa o ingrediente sem custo', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    await adicionar(user, 'Sal', '10');
    expect(screen.getByText('Sem custo ainda: Sal. O custo de cada unidade sai sem ele.')).toBeTruthy();
  });
});

describe('Fabricar insumo — passo 2 (Produção)', () => {
  it('tem os textos do print, grava o insumo com a receita e produz com o modo e a quantidade', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    await user.click(screen.getByRole('checkbox', { name: 'ZERO GLÚTEN' }));
    await user.click(screen.getByRole('checkbox', { name: 'ZERO AÇÚCAR' }));
    await user.click(botao('Avançar'));

    const passos = within(screen.getByRole('list', { name: 'Passos' })).getAllByRole('listitem');
    expect(passos[1]!.getAttribute('aria-current')).toBe('step');
    for (const t of [
      'O que saiu desta vez', 'Quanto saiu e até quando vale.', 'Esta quantidade', 'Quantidade produzida', 'Data de fabricação',
      'Imagem do insumo', 'sem imagem', 'É assim que ele aparece no card do estoque.', 'O aviso de reposição', 'Quando o sino deve avisar.',
      'Me avise quando restarem', 'g ou menos', 'Deixe vazio para não ser avisado deste produto.',
    ]) expect(screen.getByText(t), t).toBeTruthy();
    const agora = screen.getByRole('radio', { name: 'Produzi agora Baixa os insumos' }) as HTMLInputElement;
    const jaTinha = screen.getByRole('radio', { name: 'Já tinha pronto Não baixa nada' }) as HTMLInputElement;
    expect(agora.checked).toBe(true);
    expect(jaTinha.checked).toBe(false);
    expect(botao('Buscar na internet')).toBeTruthy();
    expect(botao('Criar com IA')).toBeTruthy();
    expect(voltarRodape()).toBeTruthy();
    // a quantidade começa no rendimento e a data em hoje
    expect((screen.getByLabelText('Quantidade produzida') as HTMLInputElement).value).toBe('1500');
    expect((screen.getByLabelText('Data de fabricação') as HTMLInputElement).value).toBe(diaLocal());
    expect(screen.getByText('Custo de cada unidade').parentElement!.textContent).toContain('R$ 3,87 / kg');

    await user.click(jaTinha);
    await user.clear(screen.getByLabelText('Quantidade produzida'));
    await user.type(screen.getByLabelText('Quantidade produzida'), '3000');
    await user.type(screen.getByLabelText('Me avise quando restarem'), '500');
    await user.click(botao('Fabricar'));

    await waitFor(() => expect(api.produzir).toHaveBeenCalledTimes(1));
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    const salvo = api.salvarInsumo.mock.calls[0]![0];
    expect(salvo).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Molho da casa', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: 500, ativo: true, atualizadoEm: expect.any(String),
      receita: { componentes: [{ insumoId: 'tomate', quantidade: 1000 }, { insumoId: 'cebola', quantidade: 200 }], rendimento: 1500 },
      tarjas: ['zero_acucar', 'zero_gluten'],
    });
    expect(api.produzir).toHaveBeenCalledWith({
      producaoId: expect.any(String), insumoId: salvo.id, quantidade: 3000, modo: 'ja_tinha', fabricadoEm: diaLocal(),
    });
    // o insumo é gravado antes de produzir
    expect(api.salvarInsumo.mock.invocationCallOrder[0]!).toBeLessThan(api.produzir.mock.invocationCallOrder[0]!);
    // volta para a aba Insumos com o recado
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Molho da casa: produção registrada.');
    expect(screen.getByRole('tab', { name: 'Insumos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('aviso de reposição vazio vira mínimo 0, e sem tarjas vai lista vazia', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    await user.click(botao('Avançar'));
    await user.click(botao('Fabricar'));
    await waitFor(() => expect(api.produzir).toHaveBeenCalled());
    expect(api.salvarInsumo.mock.calls[0]![0]).toMatchObject({ estoqueMinimo: 0, tarjas: [] });
    expect(api.produzir.mock.calls[0]![0]).toMatchObject({ quantidade: 1500, modo: 'agora' });
  });

  it('mostra os avisos de estoque negativo depois de fabricar', async () => {
    fakeApi({ produzir: vi.fn(async () => ok([{ tipo: 'estoque_negativo', insumoId: 'tomate' }])) });
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    await user.click(botao('Avançar'));
    await user.click(botao('Fabricar'));
    expect((await screen.findByRole('status')).textContent).toBe('Molho da casa: produção registrada. Estoque de Tomate ficou negativo.');
  });

  it('se produzir falhar, mostra o erro e tentar de novo reaproveita o insumo e a produção', async () => {
    const produzir = vi.fn(async (): Promise<Resultado> => { throw new Error('Entre com seu PIN'); });
    const api = fakeApi({ produzir });
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    await user.click(botao('Avançar'));
    await user.click(botao('Fabricar'));
    expect((await screen.findByRole('alert')).textContent).toBe('Entre com seu PIN');
    produzir.mockImplementation(async () => ok());
    await user.click(botao('Fabricar'));
    await waitFor(() => expect(produzir).toHaveBeenCalledTimes(2));
    const [a, b] = produzir.mock.calls as unknown as [[{ producaoId: string; insumoId: string }], [{ producaoId: string; insumoId: string }]];
    expect(b[0].producaoId).toBe(a[0].producaoId);
    expect(b[0].insumoId).toBe(a[0].insumoId);
    expect(api.salvarInsumo.mock.calls.map((c) => c[0].id)).toEqual([a[0].insumoId, a[0].insumoId]);
  });

  it('o "‹" do topo volta passo a passo e o passo 1 guarda o que foi digitado', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user);
    await preencherMolho(user);
    await user.click(botao('Avançar'));
    expect(screen.getByText('O que saiu desta vez')).toBeTruthy();
    await user.click(voltarRodape());
    expect((screen.getByPlaceholderText('Ex.: Massa base') as HTMLInputElement).value).toBe('Molho da casa');
    await user.click(botao('Avançar'));
    await user.click(voltarTopo());
    expect((screen.getByPlaceholderText('Ex.: Massa base') as HTMLInputElement).value).toBe('Molho da casa');
    expect((screen.getByLabelText('Quantidade de Tomate') as HTMLInputElement).value).toBe('1000');
    await user.click(voltarTopo());
    expect(titulo()).toBe('Insumos');
    expect(screen.getByRole('tab', { name: 'Insumos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('restaurando da nuvem: o Fabricar fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user, { restaurando: true });
    await preencherMolho(user);
    await user.click(botao('Avançar'));
    const b = botao(MSG_RESTAURANDO);
    expect(b.disabled).toBe(true);
    await user.click(b);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect(api.produzir).not.toHaveBeenCalled();
  });

  it('sem operador, pede o PIN antes de abrir', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirFabricar(user, { exigirOperador: () => <p>Entre com seu PIN</p> });
    expect(titulo()).toBe('Fabricar insumo');
    expect(screen.getByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Ex.: Massa base')).toBeNull();
  });
});

describe('Produzir (o passo Produção para o próximo lote)', () => {
  it('só o insumo com receita tem Produzir no cartão; produz com o modo e a quantidade', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await screen.findByText('Molho da casa');
    const produzirBotoes = screen.getAllByRole('button', { name: 'Produzir' });
    expect(produzirBotoes).toHaveLength(1);
    expect(produzirBotoes[0]!.closest('li')!.textContent).toContain('Molho da casa');
    await user.click(produzirBotoes[0]!);

    expect(titulo()).toBe('Produzir');
    expect(screen.getByText('Molho da casa · rende 1.500 g')).toBeTruthy();
    expect(screen.getByText('O que saiu desta vez')).toBeTruthy();
    expect(screen.queryByText('Imagem do insumo')).toBeNull();
    expect((screen.getByLabelText('Quantidade produzida') as HTMLInputElement).value).toBe('1500');
    expect(screen.getByText('Custo de cada unidade').parentElement!.textContent).toContain('R$ 3,87 / kg');
    await user.clear(screen.getByLabelText('Quantidade produzida'));
    await user.type(screen.getByLabelText('Quantidade produzida'), '750');
    await user.click(botao('Produzir'));
    await waitFor(() => expect(api.produzir).toHaveBeenCalledWith({
      producaoId: expect.any(String), insumoId: 'molho', quantidade: 750, modo: 'agora', fabricadoEm: diaLocal(),
    }));
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect((await screen.findByRole('status')).textContent).toBe('Molho da casa: produção registrada.');
  });

  it('na lista também tem Produzir; o "‹" volta para a aba', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.click(await screen.findByRole('button', { name: 'Lista' }));
    const linha = (await screen.findByRole('button', { name: 'Molho da casa' })).closest('tr')!;
    await user.click(within(linha).getByRole('button', { name: 'Produzir' }));
    expect(titulo()).toBe('Produzir');
    await user.click(voltarTopo());
    expect(screen.getByRole('tab', { name: 'Insumos' }).getAttribute('aria-selected')).toBe('true');
  });

  it('restaurando da nuvem: Produzir fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando />));
    await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
    await user.click((await screen.findAllByRole('button', { name: 'Produzir' }))[0]!);
    const b = await screen.findByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
    expect(api.produzir).not.toHaveBeenCalled();
  });
});
