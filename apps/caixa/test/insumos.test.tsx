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

  it('estoque mínimo em pt-BR: "1.500" vira 1500', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    render(<Insumos />);
    await user.click(await screen.findByRole('button', { name: 'Novo insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gelo');
    await user.clear(screen.getByLabelText('Estoque mínimo'));
    await user.type(screen.getByLabelText('Estoque mínimo'), '1.500');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarInsumo).toHaveBeenCalledWith(expect.objectContaining({ estoqueMinimo: 1500 }));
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

describe('Insumos: embalagens e lista', () => {
  it('adiciona e remove embalagens; salva só as restantes', async () => {
    const api = fakeApi([], []);
    const user = userEvent.setup();
    render(<Insumos />);
    await user.click(await screen.findByRole('button', { name: 'Novo insumo' }));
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
    render(<Insumos />);
    await user.click(await screen.findByRole('button', { name: 'Novo insumo' }));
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
    render(<Insumos />);
    await user.click(await screen.findByRole('button', { name: 'Novo insumo' }));
    await user.type(screen.getByLabelText('Nome'), 'Gin');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Gin')).toBeTruthy();
  });
});

describe('Entrada: validações e rótulos', () => {
  it('unitário fracionário não vira zero: 5.000 g por R$ 20,00 = R$ 0,004 por g', async () => {
    const geloKg: Insumo = { ...gelo, embalagens: [{ nome: 'saco', fator: 5000 }] };
    fakeApi([geloKg], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Gelo' }));
    await user.selectOptions(screen.getByLabelText('Embalagem'), 'saco');
    await user.type(screen.getByLabelText('Custo total'), '20,00');
    expect(screen.getByText('R$ 0,004 por g')).toBeTruthy();
  });

  it('quantidade em pt-BR: "1.000" é mil, não 1', async () => {
    const api = fakeApi([gelo], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Gelo' }));
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '1.000');
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(api.registrarEntrada).toHaveBeenCalledWith(expect.objectContaining({ quantidade: 1000 }));
  });

  it('garrafa mostra "por garrafa"', async () => {
    fakeApi([vodka], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Vodka' }));
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '4');
    await user.type(screen.getByLabelText('Custo total'), '200,00');
    expect(screen.getByText('R$ 50,00 por garrafa')).toBeTruthy();
  });

  it('custo vazio bloqueia e mostra a mensagem uma vez', async () => {
    const api = fakeApi([cerveja], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Cerveja' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(api.registrarEntrada).not.toHaveBeenCalled();
    expect(screen.getAllByText('Informe o custo total')).toHaveLength(1);
  });

  it('quantidade inválida bloqueia e mostra a mensagem uma vez', async () => {
    const api = fakeApi([cerveja], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Cerveja' }));
    await user.clear(screen.getByLabelText('Quantidade'));
    await user.type(screen.getByLabelText('Quantidade'), '0');
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(api.registrarEntrada).not.toHaveBeenCalled();
    expect(screen.getAllByText('Quantidade inválida')).toHaveLength(1);
  });

  it('custo inválido mostra "Valor inválido" uma só vez após confirmar', async () => {
    fakeApi([cerveja], []);
    const user = userEvent.setup();
    render(<Entrada />);
    await user.click(await screen.findByRole('button', { name: 'Cerveja' }));
    await user.type(screen.getByLabelText('Custo total'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Confirmar entrada' }));
    expect(screen.getAllByText('Valor inválido')).toHaveLength(1);
  });
});
