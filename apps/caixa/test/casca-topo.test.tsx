// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Cliente } from '@origem/core';
import { App } from '../src/renderer/src/App';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana Paula', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const maria: Cliente = {
  id: 'c1', lojaId: 'origem', nome: 'Maria Souza', telefone: '11987654321', email: null, aniversarioDia: null, aniversarioMes: null,
  tipoDocumento: null, documento: null, razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '',
  atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: '2026-01-01T00:00:00Z',
};
const perfilMaria = {
  cliente: maria,
  numeros: { totalGastoCentavos: 0, ticketMedioCentavos: 0, ultimaCompra: null, frequenciaDias: null, topProdutos: [], itemFavorito: null },
  compras: [], fiado: { devidoCentavos: 0, recebidoCentavos: 0, comprasAPrazo: [], recebimentos: [] },
};

beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } });
afterEach(() => cleanup());

function instalar(over: Record<string, unknown> = {}) {
  (window as unknown as { api: unknown }).api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), entrarOperador: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []),
    comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
    listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), listarPessoas: vi.fn(async () => []),
    listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), enderecoServidor: vi.fn(async () => ({ endereco: '', qrDataUrl: '' })),
    listarClientes: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? [] : [maria])),
    perfilCliente: vi.fn(async () => perfilMaria),
    listarFornecedores: vi.fn(async () => []), aPagarPorFornecedor: vi.fn(async () => []),
    ...over,
  };
}

const titulo = (): string => screen.getByRole('heading', { level: 1 }).textContent ?? '';
const voltar = () => screen.getByRole('button', { name: 'Voltar' });

describe('barra do topo e navegação por páginas', () => {
  it('na primeira página o "‹" fica escondido e o título é o módulo', async () => {
    instalar();
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Caixa' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('abrir o perfil de um cliente põe o nome no título, e o "‹" volta para a lista com o título Clientes', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Clientes' }));
    await user.click(await screen.findByRole('button', { name: /^Maria Souza/ }));
    await screen.findByRole('heading', { level: 3, name: 'Maria Souza' });
    expect(titulo()).toBe('Maria Souza');
    expect(document.querySelector('.cli-voltar')).toBeNull(); // o "‹" de dentro do conteúdo some
    await user.click(voltar());
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    expect(titulo()).toBe('Clientes');
  });

  it('Novo cliente aparece no título e o "‹" volta para a lista', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Clientes' }));
    await user.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    expect(titulo()).toBe('Novo cliente');
    await user.click(voltar());
    expect(titulo()).toBe('Clientes');
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
  });

  it('abrir Fornecedores e depois Clientes, e clicar "‹", volta para Fornecedores', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Fornecedores' }));
    await user.click(screen.getByRole('button', { name: 'Clientes' }));
    expect(titulo()).toBe('Clientes');
    await user.click(voltar());
    expect(titulo()).toBe('Fornecedores');
    await user.click(voltar());
    expect(titulo()).toBe('Caixa');
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('o histórico guarda cada módulo uma vez só: ir e voltar entre dois não repete no "‹"', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    const menu = (nome: string) => within(screen.getByRole('navigation', { name: 'Módulos' })).getByRole('button', { name: nome });
    await screen.findByRole('heading', { level: 1, name: 'Caixa' });
    await user.click(menu('Fornecedores'));
    await user.click(menu('Clientes'));
    await user.click(menu('Fornecedores'));
    await user.click(menu('Clientes'));
    await user.click(voltar());
    expect(titulo()).toBe('Fornecedores');
    await user.click(voltar());
    expect(titulo()).toBe('Caixa');
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });

  it('depois de Trocar operador, o "‹" volta ao módulo anterior sem mostrar o PIN de novo', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Clientes' }));
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ana Paula' }));
    await user.click(screen.getByRole('menuitem', { name: 'Trocar operador' }));
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    expect(titulo()).toBe('Caixa');
    await user.click(voltar());
    expect(titulo()).toBe('Clientes');
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    expect(screen.queryByText('Entre com seu PIN')).toBeNull();
    // e abrir Caixa pelo menu também não traz o PIN de volta
    await user.click(within(screen.getByRole('navigation', { name: 'Módulos' })).getByRole('button', { name: 'Caixa' }));
    expect(titulo()).toBe('Caixa');
    expect(screen.queryByText('Entre com seu PIN')).toBeNull();
  });

  it('trocar de módulo com o perfil aberto deixa o título com o módulo novo', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Clientes' }));
    await user.click(await screen.findByRole('button', { name: /^Maria Souza/ }));
    await screen.findByRole('heading', { level: 3, name: 'Maria Souza' });
    await user.click(screen.getByRole('button', { name: 'Fornecedores' }));
    expect(titulo()).toBe('Fornecedores');
    // e o "‹" volta para Clientes na página principal, não para o perfil
    await user.click(voltar());
    expect(titulo()).toBe('Clientes');
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
  });

  it('clicar no módulo aberto pelo menu volta à página principal dele', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Clientes' }));
    await user.click(await screen.findByRole('button', { name: /^Maria Souza/ }));
    await screen.findByRole('heading', { level: 3, name: 'Maria Souza' });
    await user.click(within(screen.getByRole('navigation', { name: 'Módulos' })).getByRole('button', { name: 'Clientes' }));
    expect(titulo()).toBe('Clientes');
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
  });

  it('sem operador não há avatar', async () => {
    instalar({ operadorAtual: vi.fn(async () => null) });
    render(<App />);
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    expect(document.querySelector('.topo-avatar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ana Paula' })).toBeNull();
  });

  it('o avatar mostra as iniciais e o nome, e o menu dele com Trocar operador abre o PIN', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    const quem = await screen.findByRole('button', { name: 'Ana Paula' });
    expect(within(quem).getByText('AP')).toBeTruthy();
    expect(screen.queryByText(/Operador:/)).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Trocar operador' })).toBeNull();
    await user.click(quem);
    await user.click(screen.getByRole('menuitem', { name: 'Trocar operador' }));
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('o sino mostra Sem notificações', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    expect(screen.queryByText('Sem notificações')).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Notificações' }));
    expect(screen.getByText('Sem notificações')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByText('Sem notificações')).toBeNull();
  });

  it('o selo mostra o texto de sincronização, e o erro em vermelho', async () => {
    instalar({ estadoSync: vi.fn(async () => ({ ativo: true, ultimo: null, erro: 'sem rede', restaurando: false })) });
    render(<App />);
    const selo = await screen.findByText('Sincronização: erro: sem rede');
    expect(selo.classList.contains('erro')).toBe(true);
  });

  it('tela cheia liga e desliga', async () => {
    const user = userEvent.setup();
    const pedir = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: document.documentElement });
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const sair = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    document.documentElement.requestFullscreen = pedir;
    document.exitFullscreen = sair;
    try {
      instalar();
      render(<App />);
      await user.click(await screen.findByRole('button', { name: 'Tela cheia' }));
      expect(pedir).toHaveBeenCalled();
      await user.click(await screen.findByRole('button', { name: 'Sair da tela cheia' }));
      expect(sair).toHaveBeenCalled();
      expect(await screen.findByRole('button', { name: 'Tela cheia' })).toBeTruthy();
    } finally {
      delete (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen;
      delete (document as { exitFullscreen?: unknown }).exitFullscreen;
      delete (document as { fullscreenElement?: unknown }).fullscreenElement;
    }
  });
});
