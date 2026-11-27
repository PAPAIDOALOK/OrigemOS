// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Importar } from '../src/renderer/src/telas/Importar';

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
});
