// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { EstadoAtualizacao } from '../../../shared/api';
import { App } from '../App';

afterEach(() => { cleanup(); });

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const PRONTA = 'Versão 0.4.1 pronta. Ela entra quando o Origem fechar.';

function instalar(atualizacao: EstadoAtualizacao, over: Record<string, unknown> = {}) {
  let ouvinte: ((e: EstadoAtualizacao) => void) | null = null;
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), sessaoAberta: vi.fn(async () => null), comandasAbertas: vi.fn(async () => []), listarInsumos: vi.fn(async () => []),
    saldos: vi.fn(async () => []), devedores: vi.fn(async () => []), aPagarPorFornecedor: vi.fn(async () => []), pedidosBalcaoAbertos: vi.fn(async () => 0),
    atualizacaoEstado: vi.fn(async () => atualizacao),
    instalarAtualizacaoAgora: vi.fn(async () => {}),
    baixarAtualizacao: vi.fn(async () => {}),
    versaoDoPrograma: vi.fn(async () => '0.4.0'),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  (window as unknown as { eventos: unknown }).eventos = {
    aoMudarComandas: () => () => {},
    aoMudarAtualizacao: (f: (e: EstadoAtualizacao) => void) => { ouvinte = f; return () => { ouvinte = null; }; },
  };
  return { api, emitir: (e: EstadoAtualizacao) => act(() => { ouvinte?.(e); }) };
}

describe('faixa da atualização', () => {
  it('nada ou baixando: nenhuma faixa', async () => {
    instalar({ tipo: 'baixando', versao: '0.4.1' });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Pedidos & Delivery' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/pronta\. Ela entra/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Instalar agora' })).toBeNull();
  });

  it('pronta: texto exato e Instalar agora chama a API uma vez', async () => {
    const { api } = instalar({ tipo: 'pronta', versao: '0.4.1' });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText(PRONTA)).toBeTruthy();
    const botao = await screen.findByRole('button', { name: 'Instalar agora' }) as HTMLButtonElement;
    await vi.waitFor(() => expect(botao.disabled).toBe(false));
    await user.click(botao);
    expect(api.instalarAtualizacaoAgora).toHaveBeenCalledTimes(1);
  });

  it('com o caixa aberto o botão fica desabilitado e pede para fechar', async () => {
    instalar({ tipo: 'pronta', versao: '0.4.1' }, { sessaoAberta: vi.fn(async () => ({ id: 's1' })) });
    render(<App />);
    expect(await screen.findByText('Feche o caixa e as comandas para instalar agora')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Instalar agora' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('com uma comanda aberta também', async () => {
    instalar({ tipo: 'pronta', versao: '0.4.1' }, { comandasAbertas: vi.fn(async () => [{ id: 'c1' }]) });
    render(<App />);
    expect(await screen.findByText('Feche o caixa e as comandas para instalar agora')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Instalar agora' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('o erro do Instalar agora aparece', async () => {
    instalar({ tipo: 'pronta', versao: '0.4.1' }, { instalarAtualizacaoAgora: vi.fn(async () => { throw new Error('Feche o caixa e as comandas para instalar agora'); }) });
    const user = userEvent.setup();
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Instalar agora' }) as HTMLButtonElement;
    await vi.waitFor(() => expect(botao.disabled).toBe(false));
    await user.click(botao);
    expect((await screen.findByRole('alert')).textContent).toContain('Feche o caixa e as comandas para instalar agora');
  });

  it('o aviso do main faz a faixa aparecer sem recarregar', async () => {
    const { emitir } = instalar({ tipo: 'nada' });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Pedidos & Delivery' })).toBeTruthy();
    expect(screen.queryByText(PRONTA)).toBeNull();
    await emitir({ tipo: 'pronta', versao: '0.4.1' });
    expect(await screen.findByText(PRONTA)).toBeTruthy();
  });
});

describe('versão nova no Mac (sem atualização automática)', () => {
  it('disponível: mostra a versão e Baixar abre a página de downloads', async () => {
    const { api } = instalar({ tipo: 'disponivel', versao: '0.5.0' });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText('Versão 0.5.0 disponível. Baixe e instale por cima desta; os dados da loja ficam.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Instalar agora' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Baixar' }));
    expect(api.baixarAtualizacao).toHaveBeenCalledTimes(1);
  });
});

describe('versão do programa', () => {
  it('aparece no rodapé do menu', async () => {
    instalar({ tipo: 'nada' });
    render(<App />);
    const menu = await screen.findByRole('navigation', { name: 'Módulos' });
    expect(await within(menu).findByText('Versão 0.4.0')).toBeTruthy();
  });

  it('o programa não tem mais ativação, selo de plano nem Meu plano', async () => {
    instalar({ tipo: 'nada' });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Pedidos & Delivery' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Ativar o Origem' })).toBeNull();
    expect(screen.queryByText(/^Plano /)).toBeNull();
    expect(screen.queryByText('Meu plano')).toBeNull();
  });
});
