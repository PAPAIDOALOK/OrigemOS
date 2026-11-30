// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen } from '@testing-library/react';
import { App } from '../src/renderer/src/App';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
afterEach(() => cleanup());

function instalar(operador: unknown, entrar: unknown = vi.fn(async () => ana)) {
  (window as unknown as { api: unknown }).api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => operador),
    entrarOperador: entrar,
    comandasAbertas: vi.fn(async () => []), listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []),
    listarPessoas: vi.fn(async () => []), listarImpressoras: vi.fn(async () => []),
  };
}

describe('operador do caixa', () => {
  it('sem operador pede o PIN, mostra o erro e depois o nome no avatar com Trocar operador', async () => {
    const user = userEvent.setup();
    const entrar = vi.fn()
      .mockRejectedValueOnce(new Error('Muitas tentativas. Tente de novo em 5 minutos'))
      .mockResolvedValueOnce(ana);
    instalar(null, entrar);
    render(<App />);
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ana' })).toBeNull();
    await user.type(screen.getByLabelText('PIN'), '1111');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Muitas tentativas. Tente de novo em 5 minutos');
    await user.clear(screen.getByLabelText('PIN'));
    await user.type(screen.getByLabelText('PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    const avatar = await screen.findByRole('button', { name: 'Ana' });
    expect(entrar).toHaveBeenLastCalledWith('1234');
    await user.click(avatar);
    expect(screen.getByRole('menuitem', { name: 'Trocar operador' })).toBeTruthy();
    expect(screen.queryByText('Entre com seu PIN')).toBeNull();
  });

  it('com operador já logado mostra o nome direto', async () => {
    instalar(ana);
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Ana' })).toBeTruthy();
  });
});
