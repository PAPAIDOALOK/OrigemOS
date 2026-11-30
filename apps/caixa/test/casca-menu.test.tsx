// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import { App } from '../src/renderer/src/App';
import { Menu } from '../src/renderer/src/casca/Menu';
import { Cadastros } from '../src/renderer/src/telas/Cadastros';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const ORDEM = [
  'Dashboard', 'Caixa', 'Chat', 'Pedidos & Delivery', 'Minha loja', 'Estoque', 'Promoções', 'Clientes', 'Fornecedores',
  'Equipe', 'Financeiro', 'Cupom/Nota fiscal', 'Relatórios',
];
const FIXOS = ['Administração', 'Ajuda e tutorial', 'Suporte ao vivo'];

beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } });
afterEach(() => cleanup());

function instalar() {
  (window as unknown as { api: unknown }).api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []),
    comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
    listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []),
    listarPessoas: vi.fn(async () => [ana]), salvarPessoa: vi.fn(async () => {}),
    aparelhosPendentes: vi.fn(async () => []), aparelhosAprovados: vi.fn(async () => []),
    listarImpressoras: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []),
    filaImpressao: vi.fn(async () => []), enderecoServidor: vi.fn(async () => ({ endereco: '', qrDataUrl: '' })),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', descontoMaximoPercentual: 0, atacado: null, atacadoParaTodos: false, atualizadoEm: null })),
  };
}

const nomes = (el: HTMLElement): string[] => within(el).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? '').filter((n) => n !== '' && !/menu$/.test(n));

describe('menu lateral igual ao 360giro', () => {
  it('mostra os módulos na ordem exata, com os 3 fixos num grupo separado embaixo', () => {
    render(<Menu ativo="caixa" situacao={{}} aoAbrir={() => {}} />);
    const lista = screen.getByRole('group', { name: 'Lista de módulos' });
    const fixos = screen.getByRole('group', { name: 'Fixos' });
    expect(nomes(lista)).toEqual(ORDEM);
    expect(nomes(fixos)).toEqual(FIXOS);
  });

  it('subtítulos: fixos do Dashboard e do Suporte; os outros vêm da situação', () => {
    render(<Menu ativo="caixa" situacao={{ caixa: { texto: 'fechado' }, estoque: { texto: '2 abaixo do mínimo', alerta: true } }} aoAbrir={() => {}} />);
    expect(within(screen.getByRole('button', { name: 'Dashboard' })).getByText('os números de hoje')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Suporte ao vivo' })).getByText('fale com a equipe')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Caixa' })).getByText('fechado')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: 'Estoque' })).getByText('2 abaixo do mínimo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Caixa' }).getAttribute('aria-current')).toBe('page');
  });

  it('recolher e recarregar mantém o menu recolhido; abrir de novo também fica guardado', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Menu ativo="caixa" situacao={{}} aoAbrir={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Recolher menu' }));
    expect(screen.getByRole('navigation', { name: 'Módulos' }).classList.contains('recolhido')).toBe(true);
    expect(localStorage.getItem('origem.caixa.menu')).toBe('1');
    unmount();
    const segundo = render(<Menu ativo="caixa" situacao={{}} aoAbrir={() => {}} />);
    expect(screen.getByRole('navigation', { name: 'Módulos' }).classList.contains('recolhido')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    segundo.unmount();
    render(<Menu ativo="caixa" situacao={{}} aoAbrir={() => {}} />);
    expect(screen.getByRole('navigation', { name: 'Módulos' }).classList.contains('recolhido')).toBe(false);
  });

  it('clicar em Chat abre Em construção com o texto literal', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Chat' }));
    expect(screen.getByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Chat', level: 2 })).toBeTruthy();
    expect(screen.queryByText('Em breve')).toBeNull(); // sem a antiga seção "Em breve" no menu
  });

  it('Equipe abre só Pessoas e Administração abre o resto', async () => {
    const user = userEvent.setup();
    instalar();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Equipe' }));
    expect(await screen.findByText('Pessoas')).toBeTruthy();
    expect(screen.queryByText('Impressoras')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Administração' }));
    expect(await screen.findByText('Impressoras')).toBeTruthy();
    expect(screen.queryByText('Pessoas')).toBeNull();
  });
});

describe('Cadastros por parte', () => {
  it('equipe mostra Pessoas e não mostra Impressoras', async () => {
    instalar();
    render(<Cadastros parte="equipe" />);
    expect(await screen.findByText('Pessoas')).toBeTruthy();
    expect(screen.queryByText('Impressoras')).toBeNull();
    expect(screen.queryByText('Mesas')).toBeNull();
  });

  it('administração mostra Mesas, Aparelhos, Impressoras e categorias, e não mostra Pessoas', async () => {
    instalar();
    render(<Cadastros parte="administracao" />);
    expect(await screen.findByText('Impressoras')).toBeTruthy();
    expect(screen.getByText('Mesas')).toBeTruthy();
    expect(screen.getByText('Aparelhos pendentes')).toBeTruthy();
    expect(screen.getByText('Categorias que vão para a cozinha')).toBeTruthy();
    expect(screen.queryByText('Pessoas')).toBeNull();
  });
});
