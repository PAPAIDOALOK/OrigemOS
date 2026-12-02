// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Saldo } from '@origem/core';
import { AVISO_MUDANCA } from '../src/renderer/src/telas/Insumos';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'fardo', fator: 12 }] };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const gelo: Insumo = { ...base, id: 'gelo', nome: 'Gelo', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 10 };

function fakeApi(insumos: Insumo[], saldos: Saldo[]) {
  const api = {
    listarInsumos: vi.fn(async () => insumos),
    saldos: vi.fn(async () => saldos),
    salvarInsumo: vi.fn(async (_i: Insumo) => undefined),
    listarMovimentos: vi.fn(async (_f?: unknown): Promise<unknown[]> => []),
    custosBase: vi.fn(async () => ({})),
    listarProdutos: vi.fn(async () => []),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => vi.restoreAllMocks());

/** o cadastro de insumos fica na aba Insumos do Estoque (cartões com o saldo; tocar abre o cadastro como subpágina) */
async function abrirInsumos(user: ReturnType<typeof userEvent.setup>) {
  render(<Estoque restaurando={false} />);
  await user.click(await screen.findByRole('tab', { name: 'Insumos' }));
}

/** promessa que só resolve quando o teste mandar: deixa a gravação "em andamento" */
function adiada<T>() {
  let resolver!: (v: T) => void;
  const promessa = new Promise<T>((r) => { resolver = r; });
  return { promessa, resolver };
}
afterEach(() => cleanup());

describe('Insumos', () => {
  it('mostra saldo formatado e destaca item abaixo do mínimo', async () => {
    fakeApi([cerveja, vodka, gelo], [
      { insumoId: 'cerveja', principal: 24, abertaMl: 0 },
      { insumoId: 'vodka', principal: 3, abertaMl: 420 },
      { insumoId: 'gelo', principal: 5, abertaMl: 0 },
    ]);
    await abrirInsumos(userEvent.setup());
    expect(await screen.findByText('3 fechadas + 420 ml')).toBeTruthy();
    expect(screen.getByText('24 un')).toBeTruthy();
    const cartaoGelo = screen.getByRole('button', { name: /^Gelo/ });
    expect(cartaoGelo.className).toContain('abaixo');
    expect(cartaoGelo.textContent).toContain('Abaixo do mínimo');
    expect(screen.getByRole('button', { name: /^Cerveja/ }).textContent).not.toContain('Abaixo do mínimo');
  });

  it('garrafa sem volume não salva e mostra a mensagem', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gin');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'garrafa');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByText('Informe o volume da garrafa em ml')).toBeTruthy();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('estoque mínimo em pt-BR: "1.500" vira 1500', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gelo');
    await user.clear(screen.getByLabelText('Estoque mínimo'));
    await user.type(screen.getByLabelText('Estoque mínimo'), '1.500');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenCalledWith(expect.objectContaining({ estoqueMinimo: 1500 }));
  });

  it('salva garrafa com volume', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gin');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'garrafa');
    await user.type(screen.getByLabelText('Volume (ml)'), '750');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    expect(api.salvarInsumo).toHaveBeenCalledWith(
      expect.objectContaining({ nome: 'Gin', tipo: 'garrafa', unidade: 'un', volumeMl: 750, ativo: true }),
    );
  });
});

describe('Insumos: embalagens e lista', () => {
  it('adiciona e remove embalagens; salva só as restantes', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Água');
    await user.click(screen.getByRole('button', { name: 'Adicionar embalagem' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar embalagem' }));
    await user.type(screen.getByLabelText('Nome da embalagem 1'), 'fardo');
    await user.type(screen.getByLabelText('Fator da embalagem 1'), '12');
    await user.type(screen.getByLabelText('Nome da embalagem 2'), 'caixa');
    await user.type(screen.getByLabelText('Fator da embalagem 2'), '24');
    await user.click(screen.getAllByRole('button', { name: 'Remover' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenCalledWith(
      expect.objectContaining({ embalagens: [{ nome: 'caixa', fator: 24 }] }),
    );
  });

  it('rejeita embalagem repetida', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Água');
    for (let k = 1; k <= 2; k++) {
      await user.click(screen.getByRole('button', { name: 'Adicionar embalagem' }));
      await user.type(screen.getByLabelText(`Nome da embalagem ${k}`), 'fardo');
      await user.type(screen.getByLabelText(`Fator da embalagem ${k}`), '12');
    }
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getAllByText('Embalagem repetida')).toHaveLength(1);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('mostra o novo item na lista depois de salvar', async () => {
    const api = fakeApi([], []);
    const gin: Insumo = { ...base, id: 'gin', nome: 'Gin', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };
    api.listarInsumos.mockResolvedValueOnce([]).mockResolvedValue([gin]);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gin');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('button', { name: /^Gin/ })).toBeTruthy(); // de volta na aba, já com o novo
  });
});

describe('cliques duplos', () => {
  it('Novo insumo: dois cliques em Salvar gravam uma vez só', async () => {
    const api = fakeApi([], []);
    const g = adiada<undefined>();
    api.salvarInsumo.mockImplementation(() => g.promessa);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gin');
    const botao = screen.getByRole('button', { name: 'Salvar' });
    await user.dblClick(botao);
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    expect((botao as HTMLButtonElement).disabled).toBe(true);
    g.resolver(undefined);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvar' })).toBeNull());
  });
});

describe('Insumos: editar e desativar', () => {
  it('clicar no insumo abre o formulário preenchido; salvar mantém o id e atualiza atualizadoEm', async () => {
    const api = fakeApi([cerveja], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: /^Cerveja/ }));
    expect(await screen.findByText('Editar Cerveja')).toBeTruthy();
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Cerveja');
    expect((screen.getByLabelText('Nome da embalagem 1') as HTMLInputElement).value).toBe('fardo');
    expect((screen.getByLabelText('Fator da embalagem 1') as HTMLInputElement).value).toBe('12');
    expect((screen.getByLabelText('Ativo') as HTMLInputElement).checked).toBe(true);
    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Cerveja lata');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    const salvo = api.salvarInsumo.mock.calls[0]![0];
    expect(salvo).toMatchObject({ id: 'cerveja', nome: 'Cerveja lata', embalagens: [{ nome: 'fardo', fator: 12 }], ativo: true });
    expect(salvo.atualizadoEm > cerveja.atualizadoEm).toBe(true);
    expect(api.listarMovimentos).not.toHaveBeenCalled(); // tipo e volume iguais: nada a confirmar
  });

  it('editar insumo fabricado mantém a receita e as tarjas', async () => {
    const molho: Insumo = {
      ...base, id: 'molho', nome: 'Molho', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [],
      receita: { componentes: [{ insumoId: 'gelo', quantidade: 100 }], rendimento: 500 }, tarjas: ['zero_gluten'],
    };
    const api = fakeApi([molho, gelo], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: /^Molho/ }));
    await user.clear(await screen.findByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Molho da casa');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    expect(api.salvarInsumo.mock.calls[0]![0]).toMatchObject({ nome: 'Molho da casa', receita: molho.receita, tarjas: ['zero_gluten'] });
  });

  it('editar insumo comum não inventa receita nem tarjas', async () => {
    const api = fakeApi([cerveja], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: /^Cerveja/ }));
    await user.click(await screen.findByRole('button', { name: 'Salvar' }));
    const salvo = api.salvarInsumo.mock.calls[0]![0];
    expect(salvo).not.toHaveProperty('receita');
    expect(salvo).not.toHaveProperty('tarjas');
  });

  it('desmarcar "Ativo" desativa; inativo aparece marcado e pode ser reativado', async () => {
    const api = fakeApi([cerveja, { ...gelo, ativo: false }], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: /^Cerveja/ }));
    await user.click(await screen.findByLabelText('Ativo'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'cerveja', ativo: false }));

    const cartaoGelo = await screen.findByRole('button', { name: /^Gelo/ }); // salvar volta para a aba
    expect(cartaoGelo.textContent).toContain('Inativo');
    expect(cartaoGelo.textContent).not.toContain('Abaixo do mínimo');
    await user.click(screen.getByRole('button', { name: /^Gelo/ }));
    expect((await screen.findByLabelText('Ativo') as HTMLInputElement).checked).toBe(false);
    await user.click(screen.getByLabelText('Ativo'));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'gelo', ativo: true }));
  });

  it('mudar o volume de insumo com movimentos pede confirmação no formulário', async () => {
    const api = fakeApi([vodka], []);
    api.listarMovimentos.mockResolvedValue([{ id: 'm1' }]);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: /^Vodka/ }));
    expect((await screen.findByLabelText('Volume (ml)') as HTMLInputElement).value).toBe('1000');
    await user.clear(screen.getByLabelText('Volume (ml)'));
    await user.type(screen.getByLabelText('Volume (ml)'), '750');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(AVISO_MUDANCA)).toBeTruthy();
    expect(api.listarMovimentos).toHaveBeenCalledWith(expect.objectContaining({ insumoId: 'vodka' }));
    expect(api.salvarInsumo).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cancelar' })); // cancela só o aviso
    expect(screen.queryByText(AVISO_MUDANCA)).toBeNull();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect(screen.getByText('Editar Vodka')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }));
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    expect(api.salvarInsumo).toHaveBeenCalledWith(expect.objectContaining({ id: 'vodka', volumeMl: 750 }));
  });

  it('mudar o tipo de insumo sem movimentos salva direto', async () => {
    const api = fakeApi([cerveja], []);
    const user = userEvent.setup();
    await abrirInsumos(user);
    await user.click(await screen.findByRole('button', { name: /^Cerveja/ }));
    await user.selectOptions(await screen.findByLabelText('Tipo'), 'garrafa');
    await user.type(screen.getByLabelText('Volume (ml)'), '600');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.salvarInsumo).toHaveBeenCalledWith(expect.objectContaining({ id: 'cerveja', tipo: 'garrafa', volumeMl: 600 })));
    expect(screen.queryByText(AVISO_MUDANCA)).toBeNull();
  });
});
