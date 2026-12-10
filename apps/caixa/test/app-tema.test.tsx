// @vitest-environment jsdom
// O tema da loja no caixa: lê ao abrir mesmo sem operador, o sol/lua sem tema grava a escolha local e o padrão é o escuro.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { temaPadrao, variaveisDoTema } from '@origem/core';
import type { TemaDaLoja } from '../src/shared/api';
import { App } from '../src/renderer/src/App';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana Paula', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const CHAVE = 'origem.caixa.tema';
const escolha = { ...temaPadrao(), paleta: 'bandana' as const, modo: 'claro' as const, versao: 'v1', versaoModo: 'm1',
  login: { mostrarLogo: false, mensagem: 'Bem-vindo ao Bar do Zé' } };
const salvo: TemaDaLoja = {
  escolha, aviso: null, logos: { claro: null, escuro: null }, historico: [], cupom: null,
  variaveis: { claro: variaveisDoTema(escolha, 'claro'), escuro: variaveisDoTema(escolha, 'escuro') },
};
const cor = () => document.documentElement.style.getPropertyValue('--cor');

beforeEach(() => {
  try { localStorage.clear(); } catch { /* sem Storage */ }
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset['theme'];
});
afterEach(() => cleanup());

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => null), entrarOperador: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []),
    listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []), aPagarPorFornecedor: vi.fn(async () => []),
    pedidosBalcaoAbertos: vi.fn(async () => 0), filaImpressao: vi.fn(async () => []),
    tema: vi.fn(async () => salvo),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('tema da loja no caixa', () => {
  it('sem operador: o tema salvo vem ao abrir (variáveis, modo salvo e a mensagem da tela de PIN)', async () => {
    const api = instalar();
    render(<App />);
    expect(await screen.findByText('Bem-vindo ao Bar do Zé')).toBeTruthy();
    await waitFor(() => expect(cor()).toBe(salvo.variaveis.claro['--cor']));
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(api.tema).toHaveBeenCalled();
  });

  it('sem tema carregado, o sol/lua troca na hora e grava a escolha local (vale no próximo início)', async () => {
    instalar({ tema: vi.fn(async () => { throw new Error('sem tema'); }) });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Entre com seu PIN');
    expect(document.documentElement.dataset['theme']).toBe('dark'); // o caixa abre no escuro
    await user.click(screen.getByRole('button', { name: 'Usar tema claro' }));
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(JSON.parse(localStorage.getItem(CHAVE)!)).toEqual({ escolha: 'claro', versaoModo: null });
    expect(cor()).toBe('');
    cleanup();
    render(<App />);
    await screen.findByText('Entre com seu PIN');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it("a escolha antiga ('light') vira a escolha local de hoje", async () => {
    localStorage.setItem(CHAVE, 'light');
    instalar({ tema: vi.fn(async () => ({ ...salvo, escolha: { ...escolha, versao: null, versaoModo: null, modo: null } })) });
    render(<App />);
    await screen.findByText('Entre com seu PIN');
    await waitFor(() => expect(JSON.parse(localStorage.getItem(CHAVE)!)).toEqual({ escolha: 'claro', versaoModo: null }));
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(cor()).toBe(''); // sem tema salvo: fica o estilo.css
  });

  it('o tema é lido de novo quando o operador entra', async () => {
    const api = instalar();
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(api.tema).toHaveBeenCalled());
    const antes = api.tema.mock.calls.length;
    await user.type(await screen.findByLabelText('PIN'), '9999');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(api.tema.mock.calls.length).toBeGreaterThan(antes));
  });
});
