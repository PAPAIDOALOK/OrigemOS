// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { Insumo, Movimento } from '@origem/core';
import { AbaHistorico } from '../src/renderer/src/telas/estoque/AbaHistorico';
import { diaLocal } from '../src/renderer/src/telas/formato';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };

afterEach(() => cleanup());

const mk = (id: string, tipo: Movimento['tipo'], referencia: string | null, over: Partial<Movimento> = {}): Movimento => ({
  id, lojaId: 'origem', insumoId: 'cerveja', parte: 'principal', quantidade: -1, tipo, custoUnitarioCentavos: null,
  custoTotalCentavos: null, referencia, aparelho: 'caixa', criadoEm: '2026-03-01T15:00:00.000Z', ...over,
});

function fakeApi(movimentos: (f: { offset?: number }) => Movimento[] = () => []) {
  const api = {
    listarInsumos: vi.fn(async () => [vodka, cerveja]),
    listarMovimentos: vi.fn(async (f: { offset?: number }) => movimentos(f)),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('Histórico de movimentos (antes Posição)', () => {
  it('mostra o histórico com o motivo da perda', async () => {
    fakeApi(() => [mk('m1', 'perda', 'perda:quebrou', { quantidade: -2 })]);
    render(<AbaHistorico />);
    const linha = (await screen.findByText('quebrou')).closest('tr')!;
    expect(linha.textContent).toContain('Perda');
    expect(linha.textContent).toContain('Cerveja');
    expect(linha.textContent).toContain('−2 un');
  });

  it('produção aparece como "Produção" e o filtro Tipo tem Produção', async () => {
    const api = fakeApi(() => [mk('m1', 'producao', 'producao:p1:2026-12-01', { quantidade: -3 })]);
    const user = userEvent.setup();
    render(<AbaHistorico />);
    expect((await screen.findByRole('cell', { name: 'Produção' })).closest('tr')!.textContent).toContain('−3 un');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'Produção');
    await waitFor(() => expect(api.listarMovimentos).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'producao' })));
  });

  it('abre em Este mês (do dia 1 até agora) e o filtro Tipo envia o tipo', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<AbaHistorico />);
    expect(screen.getByText('Este mês')).toBeTruthy();
    await waitFor(() => expect(api.listarMovimentos).toHaveBeenCalled());
    const [filtro] = api.listarMovimentos.mock.calls[0] as unknown as [{ de: string; limite: number; offset: number; tipo?: string }];
    const agora = new Date();
    expect(filtro.de).toBe(new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString());
    expect(filtro).not.toHaveProperty('ate'); // sem limite superior: o que for lançado depois de abrir aparece
    expect(filtro.tipo).toBeUndefined();
    expect(filtro.limite).toBe(200);
    await user.selectOptions(screen.getByLabelText('Tipo'), 'perda');
    await waitFor(() => expect(api.listarMovimentos).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'perda', de: filtro.de, offset: 0 })));
  });

  it('200 por página, e "Carregar mais" busca a próxima', async () => {
    const m = (k: number) => mk(`m${k}`, 'venda', `v${k}`, { criadoEm: new Date(Date.UTC(2026, 2, 1) - k * 1000).toISOString() });
    const pagina1 = Array.from({ length: 200 }, (_, k) => m(k));
    const api = fakeApi((f) => (f.offset === 0 ? pagina1 : [m(200), m(201)]));
    const user = userEvent.setup();
    render(<AbaHistorico />);
    const botao = await screen.findByRole('button', { name: 'Carregar mais' });
    expect(screen.getAllByText('−1 un')).toHaveLength(200);
    await user.click(botao);
    await waitFor(() => expect(screen.getAllByText('−1 un')).toHaveLength(202));
    expect(api.listarMovimentos).toHaveBeenLastCalledWith(expect.objectContaining({ limite: 200, offset: 200 }));
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull(); // página curta: acabou
  });

  it('diaLocal conta dias no calendário local', () => {
    expect(diaLocal(6, new Date(2026, 2, 3, 23, 30))).toBe('2026-02-25');
    expect(diaLocal(0, new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('venda com referência teste:<uuid> aparece como "Venda de teste"', async () => {
    const ref = 'teste:6b0e2f7a-0000-4000-8000-000000000001';
    fakeApi(() => [mk('t1', 'venda', ref), mk('t2', 'abertura_garrafa', ref), mk('v1', 'venda', 'a1b2c3')]);
    render(<AbaHistorico />);
    expect(await screen.findByText('Venda de teste')).toBeTruthy();
    expect(screen.getByText('Abertura de garrafa (venda de teste)')).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: 'Venda' })).toHaveLength(1);
  });
});
