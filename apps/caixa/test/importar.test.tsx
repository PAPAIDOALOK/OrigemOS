// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as XLSX from 'xlsx';
import { Importar } from '../src/renderer/src/telas/Importar';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { comTopo } from './topo-de-teste';

function fakeApi() {
  const api = {
    listarProdutos: vi.fn(async () => []),
    salvarProduto: vi.fn(async () => undefined),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const csv = () => new File([readFileSync(join(import.meta.dirname, 'fixtures', 'cardapio-exemplo.csv'))], 'cardapio.csv', { type: 'text/csv' });

beforeEach(() => vi.restoreAllMocks());
afterEach(() => cleanup());

describe('Importar', () => {
  it('mostra a prévia e só grava ao confirmar', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Importar />);
    await user.upload(screen.getByLabelText('Planilha do cardápio'), csv());
    expect(await screen.findByText('4 novos, 0 atualizados, 1 ignorada')).toBeTruthy();
    expect(screen.getByText(/Linha 6/).textContent).toContain('Preço inválido');
    expect(api.salvarProduto).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByText('Importação concluída')).toBeTruthy();
    expect(api.salvarProduto).toHaveBeenCalledTimes(4);
    const nomes = api.salvarProduto.mock.calls.map((c) => (c as unknown as [{ nome: string }])[0].nome);
    expect(nomes).toContain('Batata Frita (500g)');
  });

  it('clique duplo em Confirmar grava uma vez', async () => {
    const api = fakeApi();
    api.salvarProduto.mockImplementation(() => new Promise((r) => setTimeout(() => r(undefined), 20)));
    const user = userEvent.setup();
    render(<Importar />);
    await user.upload(screen.getByLabelText('Planilha do cardápio'), csv());
    await user.dblClick(await screen.findByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByText('Importação concluída')).toBeTruthy();
    expect(api.salvarProduto).toHaveBeenCalledTimes(4);
  });

  it('CSV com ponto e vírgula (Excel brasileiro)', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<Importar />);
    const txt = 'Produto;Categoria;Preço\nBatata Frita (500g);PORÇÕES;29,90\nChopp Pilsen;BEBIDAS;abc\n';
    await user.upload(screen.getByLabelText('Planilha do cardápio'), new File([txt], 'c.csv', { type: 'text/csv' }));
    expect(await screen.findByText('1 novos, 0 atualizados, 1 ignorada')).toBeTruthy();
  });

  it('xlsx com preço numérico', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(<Importar />);
    const ws = XLSX.utils.aoa_to_sheet([['Produto', 'Categoria', 'Preço'], ['Batata Frita (500g)', 'PORÇÕES', 29.9]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cardapio');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    await user.upload(screen.getByLabelText('Planilha do cardápio'), new File([bytes], 'c.xlsx'));
    expect(await screen.findByText('1 novos, 0 atualizados, 0 ignoradas')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar importação' }));
    await screen.findByText('Importação concluída');
    expect((api.salvarProduto.mock.calls[0] as unknown as [{ precoCentavos: number }])[0].precoCentavos).toBe(2990);
  });

  it('abre pelo Estoque: Cadastrar / Lançar produto → Importar lista de outro sistema, e importa igual', async () => {
    const api = Object.assign(fakeApi(), {
      listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []), custosBase: vi.fn(async () => ({})),
    });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
    await user.click(screen.getByRole('button', { name: 'Importar lista de outro sistema' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Importar lista de outro sistema');
    await user.upload(screen.getByLabelText('Planilha do cardápio'), csv());
    expect(await screen.findByText('4 novos, 0 atualizados, 1 ignorada')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar importação' }));
    expect(await screen.findByText('Importação concluída')).toBeTruthy();
    expect(api.salvarProduto).toHaveBeenCalledTimes(4);
  });
});
