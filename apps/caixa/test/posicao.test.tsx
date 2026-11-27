// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Insumo, Movimento } from '@origem/core';
import { Posicao } from '../src/renderer/src/telas/Posicao';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };

afterEach(() => cleanup());

describe('Posicao', () => {
  it('calcula valor em estoque e mostra histórico com motivo da perda', async () => {
    const perda: Movimento = {
      id: 'm1', lojaId: 'origem', insumoId: 'cerveja', parte: 'principal', quantidade: -2, tipo: 'perda',
      custoUnitarioCentavos: null, referencia: 'perda:quebrou', aparelho: 'caixa', criadoEm: '2026-03-01T15:00:00.000Z',
    };
    (window as unknown as { api: unknown }).api = {
      listarInsumos: vi.fn(async () => [vodka, cerveja]),
      saldos: vi.fn(async () => [
        { insumoId: 'vodka', principal: 3, abertaMl: 500 },
        { insumoId: 'cerveja', principal: 24, abertaMl: 0 },
      ]),
      custosBase: vi.fn(async () => ({ vodka: 5, cerveja: 400 })), // vodka 5 c/ml
      listarMovimentos: vi.fn(async () => [perda]),
    };
    render(<Posicao />);
    // vodka: 3.500 ml x 5 = 17.500 c = R$ 175,00; cerveja: 24 x 400 = R$ 96,00; total R$ 271,00
    expect(await screen.findByText('R$ 175,00')).toBeTruthy();
    expect(screen.getByText('R$ 96,00')).toBeTruthy();
    expect(screen.getByText('Valor total em estoque: R$ 271,00')).toBeTruthy();
    const linha = (await screen.findByText('quebrou')).closest('tr')!;
    expect(linha.textContent).toContain('Perda');
    expect(linha.textContent).toContain('−2 un');
  });
});
