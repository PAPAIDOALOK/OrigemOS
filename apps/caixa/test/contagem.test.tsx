// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Saldo } from '@origem/core';
import { Contagem } from '../src/renderer/src/telas/Contagem';
import { Perdas } from '../src/renderer/src/telas/Perdas';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const saldos: Saldo[] = [
  { insumoId: 'cerveja', principal: 24, abertaMl: 0 },
  { insumoId: 'vodka', principal: 3, abertaMl: 420 },
];

function fakeApi(extra: Record<string, unknown> = {}) {
  const api = {
    listarInsumos: vi.fn(async () => [vodka, cerveja]),
    saldos: vi.fn(async () => saldos),
    registrarContagem: vi.fn(async () => []),
    registrarPerda: vi.fn(async () => ({})),
    ...extra,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => cleanup());

describe('Contagem', () => {
  it('garrafa com 1/2 envia fracao 0.5 e só as linhas preenchidas', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Contagem />);
    const linha = (await screen.findByText('Vodka')).closest('tr')!;
    await user.type(linha.querySelector('input[aria-label="Fechadas"]')!, '2');
    await user.click(linha.querySelector('button[data-fracao="0.5"]')!);
    await user.click(screen.getByRole('button', { name: 'Confirmar contagem' }));
    expect(api.registrarContagem).toHaveBeenCalledWith([
      { insumoId: 'vodka', contado: { principal: 2, aberta: { fracao: 0.5 } } },
    ]);
  });

  it('escolher ml limpa a fração e simples envia a quantidade', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Contagem />);
    const linha = (await screen.findByText('Vodka')).closest('tr')!;
    await user.type(linha.querySelector('input[aria-label="Fechadas"]')!, '1');
    await user.click(linha.querySelector('button[data-fracao="0.75"]')!);
    await user.type(linha.querySelector('input[aria-label="ml"]')!, '300');
    expect(linha.querySelector('button[data-fracao="0.75"]')!.getAttribute('aria-pressed')).toBe('false');
    await user.type(screen.getByLabelText('Quantidade de Cerveja'), '20');
    await user.click(screen.getByRole('button', { name: 'Confirmar contagem' }));
    expect(api.registrarContagem).toHaveBeenCalledWith([
      { insumoId: 'vodka', contado: { principal: 1, aberta: { ml: 300 } } },
      { insumoId: 'cerveja', contado: { principal: 20 } },
    ]);
  });

  it('mostra divergências: falta em vermelho com "−1.400 ml", sobra e total', async () => {
    fakeApi({
      registrarContagem: vi.fn(async () => [
        { insumoId: 'vodka', quantidadeBase: -1400, valorCentavos: -7000 },
        { insumoId: 'cerveja', quantidadeBase: 2, valorCentavos: 600 },
      ]),
    });
    const user = userEvent.setup();
    render(<Contagem />);
    await user.type(await screen.findByLabelText('Quantidade de Cerveja'), '26');
    await user.click(screen.getByRole('button', { name: 'Confirmar contagem' }));
    const falta = (await screen.findByText('−1.400 ml')).closest('tr')!;
    expect(falta.className).toContain('falta');
    expect(falta.textContent).toContain('Falta');
    expect(falta.textContent).toContain('R$ 70,00');
    const sobra = screen.getByText('2 un').closest('tr')!;
    expect(sobra.className).toContain('sobra');
    expect(sobra.textContent).toContain('Sobra');
    expect(screen.getByText(/^Total: /).textContent).toContain('64,00');
  });

  it('mostra o erro da API', async () => {
    fakeApi({ registrarContagem: vi.fn(async () => { throw new Error('Insumo não encontrado'); }) });
    const user = userEvent.setup();
    render(<Contagem />);
    await user.type(await screen.findByLabelText('Quantidade de Cerveja'), '1');
    await user.click(screen.getByRole('button', { name: 'Confirmar contagem' }));
    expect(await screen.findByText('Insumo não encontrado')).toBeTruthy();
  });
});

describe('travas', () => {
  it('Contagem: clique duplo registra uma vez', async () => {
    const api = fakeApi({ registrarContagem: vi.fn(() => new Promise((r) => setTimeout(() => r([]), 30))) });
    const user = userEvent.setup();
    render(<Contagem />);
    await user.type(await screen.findByLabelText('Quantidade de Cerveja'), '5');
    await user.dblClick(screen.getByRole('button', { name: 'Confirmar contagem' }));
    expect(api.registrarContagem).toHaveBeenCalledTimes(1);
  });

  it('Contagem: fração sem fechadas pede as garrafas e não envia', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Contagem />);
    const linha = (await screen.findByText('Vodka')).closest('tr')!;
    await user.click(linha.querySelector('button[data-fracao="0.5"]')!);
    await user.click(screen.getByRole('button', { name: 'Confirmar contagem' }));
    expect(screen.getByText('Informe as garrafas fechadas de Vodka')).toBeTruthy();
    expect(api.registrarContagem).not.toHaveBeenCalled();
  });

  it('Perdas: clique duplo registra uma vez', async () => {
    const api = fakeApi({ registrarPerda: vi.fn(() => new Promise((r) => setTimeout(() => r({}), 30))) });
    const user = userEvent.setup();
    render(<Perdas />);
    await user.selectOptions(await screen.findByLabelText('Insumo'), 'cerveja');
    await user.type(screen.getByLabelText('Quantidade'), '2');
    await user.type(screen.getByLabelText('Motivo'), 'quebrou');
    await user.dblClick(screen.getByRole('button', { name: 'Registrar perda' }));
    expect(api.registrarPerda).toHaveBeenCalledTimes(1);
  });
});

describe('Perdas', () => {
  it('exige motivo', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Perdas />);
    await user.selectOptions(await screen.findByLabelText('Insumo'), 'cerveja');
    await user.type(screen.getByLabelText('Quantidade'), '2');
    await user.click(screen.getByRole('button', { name: 'Registrar perda' }));
    expect(screen.getByText('Informe o motivo')).toBeTruthy();
    expect(api.registrarPerda).not.toHaveBeenCalled();
  });

  it('garrafa aberta em ml envia parte aberta', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Perdas />);
    await user.selectOptions(await screen.findByLabelText('Insumo'), 'vodka');
    await user.selectOptions(screen.getByLabelText('Parte'), 'aberta');
    await user.type(screen.getByLabelText('Quantidade'), '150');
    await user.type(screen.getByLabelText('Motivo'), 'derramou');
    await user.click(screen.getByRole('button', { name: 'Registrar perda' }));
    expect(api.registrarPerda).toHaveBeenCalledWith({ insumoId: 'vodka', parte: 'aberta', quantidade: 150, motivo: 'derramou' });
    expect(await screen.findByText('Perda registrada')).toBeTruthy();
  });
});
