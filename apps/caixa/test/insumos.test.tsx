// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Saldo } from '@origem/core';
import { Insumos } from '../src/renderer/src/telas/Insumos';
import { Entrada } from '../src/renderer/src/telas/Entrada';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'fardo', fator: 12 }] };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const gelo: Insumo = { ...base, id: 'gelo', nome: 'Gelo', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 10 };

function fakeApi(insumos: Insumo[], saldos: Saldo[]) {
  const api = {
    listarInsumos: vi.fn(async () => insumos),
    saldos: vi.fn(async () => saldos),
    salvarInsumo: vi.fn(async () => undefined),
    registrarEntrada: vi.fn(async () => ({})),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => cleanup());

describe('Insumos', () => {
  it('mostra saldo formatado e destaca item abaixo do mínimo', async () => {
    fakeApi([cerveja, vodka, gelo], [
      { insumoId: 'cerveja', principal: 24, abertaMl: 0 },
      { insumoId: 'vodka', principal: 3, abertaMl: 420 },
      { insumoId: 'gelo', principal: 5, abertaMl: 0 },
    ]);
    render(<Insumos />);
    expect(await screen.findByText('3 fechadas + 420 ml')).toBeTruthy();
    expect(screen.getByText('24 un')).toBeTruthy();
    const linhaGelo = screen.getByText('Gelo').closest('tr')!;
    expect(linhaGelo.className).toContain('abaixo-minimo');
    expect(linhaGelo.textContent).toContain('Abaixo do mínimo');
    expect(screen.getByText('Cerveja').closest('tr')!.textContent).not.toContain('Abaixo do mínimo');
  });

  it('garrafa sem volume não salva e mostra a mensagem', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    render(<Insumos />);
    await user.click(await screen.findByRole('button', { name: 'Novo insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gin');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'garrafa');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByText('Informe o volume da garrafa em ml')).toBeTruthy();
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('salva garrafa com volume', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    render(<Insumos />);
    await user.click(await screen.findByRole('button', { name: 'Novo insumo' }));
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

describe('Entrada', () => {
  it('mostra o custo unitário antes de confirmar e registra', async () => {
    const api = fakeApi([cerveja, vodka], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Cerveja' }));
    await user.selectOptions(screen.getByLabelText('Embalagem'), 'fardo');
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '2');
    await user.type(screen.getByLabelText('Custo total'), '60,00');
    expect(screen.getByText('R$ 2,50 por un')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(api.registrarEntrada).toHaveBeenCalledWith({ insumoId: 'cerveja', embalagem: 'fardo', quantidade: 2, custoTotalCentavos: 6000 });
    expect(await screen.findByText('Entrada registrada')).toBeTruthy();
  });

  it('custo inválido mostra Valor inválido', async () => {
    const api = fakeApi([cerveja], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Cerveja' }));
    await user.type(screen.getByLabelText('Custo total'), 'abc');
    expect(screen.getByText('Valor inválido')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(api.registrarEntrada).not.toHaveBeenCalled();
  });

  it('mostra o erro da api', async () => {
    const api = fakeApi([cerveja], []);
    api.registrarEntrada.mockRejectedValueOnce(new Error('falhou'));
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Cerveja' }));
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(await screen.findByText('falhou')).toBeTruthy();
  });
});
