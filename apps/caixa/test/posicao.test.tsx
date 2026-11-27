// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Insumo, Movimento } from '@origem/core';
import { diaLocal, Posicao } from '../src/renderer/src/telas/Posicao';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [] };

afterEach(() => cleanup());

describe('Posicao', () => {
  it('calcula valor em estoque e mostra histórico com motivo da perda', async () => {
    const perda: Movimento = {
      id: 'm1', lojaId: 'origem', insumoId: 'cerveja', parte: 'principal', quantidade: -2, tipo: 'perda',
      custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 'perda:quebrou', aparelho: 'caixa', criadoEm: '2026-03-01T15:00:00.000Z',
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

  it('filtros enviam insumo, tipo e limites do dia local em ISO; período invertido é rejeitado', async () => {
    const listarMovimentos = vi.fn(async () => []);
    (window as unknown as { api: unknown }).api = {
      listarInsumos: vi.fn(async () => [vodka, cerveja]),
      saldos: vi.fn(async () => []),
      custosBase: vi.fn(async () => ({})),
      listarMovimentos,
    };
    const user = userEvent.setup();
    render(<Posicao />);
    await screen.findAllByText('Vodka');
    await user.selectOptions(screen.getByLabelText('Insumo'), 'cerveja');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'perda');
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-03-02' } });
    await waitFor(() => expect(listarMovimentos).toHaveBeenLastCalledWith({
      insumoId: 'cerveja',
      tipo: 'perda',
      de: new Date('2026-03-01T00:00:00').toISOString(),
      ate: new Date('2026-03-02T23:59:59.999').toISOString(),
      limite: 200,
      offset: 0,
    }));
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-03-05' } });
    expect(await screen.findByText('Período inválido')).toBeTruthy();
  });

  it('abre nos últimos 7 dias (data local), 200 por página, e "Carregar mais" busca a próxima', async () => {
    const m = (k: number): Movimento => ({
      id: `m${k}`, lojaId: 'origem', insumoId: 'cerveja', parte: 'principal', quantidade: -1, tipo: 'venda',
      custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: `v${k}`, aparelho: 'caixa',
      criadoEm: new Date(Date.UTC(2026, 2, 1) - k * 1000).toISOString(),
    });
    const pagina1 = Array.from({ length: 200 }, (_, k) => m(k));
    const pagina2 = [m(200), m(201)];
    const listarMovimentos = vi.fn(async (f: { offset?: number }) => (f.offset === 0 ? pagina1 : pagina2));
    (window as unknown as { api: unknown }).api = {
      listarInsumos: vi.fn(async () => [cerveja]),
      saldos: vi.fn(async () => []),
      custosBase: vi.fn(async () => ({})),
      listarMovimentos,
    };
    const user = userEvent.setup();
    render(<Posicao />);
    expect((screen.getByLabelText('De') as HTMLInputElement).value).toBe(diaLocal(6));
    await waitFor(() => expect(listarMovimentos).toHaveBeenCalledWith({
      de: new Date(`${diaLocal(6)}T00:00:00`).toISOString(), limite: 200, offset: 0,
    }));
    const botao = await screen.findByRole('button', { name: 'Carregar mais' });
    expect(screen.getAllByText('−1 un')).toHaveLength(200);
    await user.click(botao);
    await waitFor(() => expect(screen.getAllByText('−1 un')).toHaveLength(202));
    expect(listarMovimentos).toHaveBeenLastCalledWith(expect.objectContaining({ limite: 200, offset: 200 }));
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull(); // página curta: acabou
  });

  it('diaLocal conta dias no calendário local', () => {
    expect(diaLocal(6, new Date(2026, 2, 3, 23, 30))).toBe('2026-02-25');
    expect(diaLocal(0, new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('venda com referência teste:<uuid> aparece como "Venda de teste"', async () => {
    const mk = (id: string, tipo: Movimento['tipo'], referencia: string, parte: Movimento['parte'] = 'principal'): Movimento => ({
      id, lojaId: 'origem', insumoId: 'cerveja', parte, quantidade: -1, tipo, custoUnitarioCentavos: null,
      custoTotalCentavos: null, referencia, aparelho: 'caixa', criadoEm: '2026-03-01T15:00:00.000Z',
    });
    (window as unknown as { api: unknown }).api = {
      listarInsumos: vi.fn(async () => [cerveja]),
      saldos: vi.fn(async () => []),
      custosBase: vi.fn(async () => ({})),
      listarMovimentos: vi.fn(async () => [
        mk('t1', 'venda', 'teste:6b0e2f7a-0000-4000-8000-000000000001'),
        mk('t2', 'abertura_garrafa', 'teste:6b0e2f7a-0000-4000-8000-000000000001'),
        mk('v1', 'venda', 'a1b2c3'),
      ]),
    };
    render(<Posicao />);
    expect(await screen.findByText('Venda de teste')).toBeTruthy();
    expect(screen.getByText('Abertura de garrafa (venda de teste)')).toBeTruthy();
    expect(screen.getAllByRole('cell', { name: 'Venda' })).toHaveLength(1);
  });
});
