// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Produto } from '@origem/core';
import { App } from '../src/renderer/src/App';
import { Contagem } from '../src/renderer/src/telas/Contagem';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { NovaCompra } from '../src/renderer/src/telas/compras/NovaCompra';
import { Perdas } from '../src/renderer/src/telas/Perdas';
import { SimularVenda } from '../src/renderer/src/telas/SimularVenda';
import { MSG_RESTAURANDO } from '../src/shared/api';

const cerveja: Insumo = {
  id: 'cerveja', lojaId: 'origem', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
};
const produto: Produto = {
  id: 'p1', lojaId: 'origem', nome: 'Long neck', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
};

function fakeApi(restaurando: boolean) {
  const api = {
    listarInsumos: vi.fn(async () => [cerveja]),
    listarProdutos: vi.fn(async () => [produto]),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => ({})),
    simularVenda: vi.fn(async () => ({ movimentos: [], avisos: [], custoTeoricoCentavos: 0 })),
    listarFornecedores: vi.fn(async () => []),
    sessaoAberta: vi.fn(async () => null),
    registrarPerda: vi.fn(async () => ({})),
    registrarContagem: vi.fn(async () => []),
    registrarVenda: vi.fn(async () => ({ avisos: [], jaRegistrada: false })),
    estadoSync: vi.fn(async () => ({ ativo: true, ultimo: null, erro: null, restaurando })),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const botao = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;

afterEach(() => cleanup());

describe('restaurando dados da nuvem', () => {
  it('Compra sem nota, Perdas, Contagem e Simular venda desabilitam o registrar com o aviso', async () => {
    fakeApi(true);
    const user = userEvent.setup();

    render(<NovaCompra restaurando aoLancar={() => {}} aoVoltar={() => {}} />);
    // compra válida (linha com custo e forma escolhida): só a restauração segura o botão
    await user.type(await screen.findByPlaceholderText('Bipe o produto ou pesquise pelo nome'), 'Cerveja{Enter}');
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    expect(screen.queryByText('Escolha como pagou.')).toBeNull();
    expect(screen.queryByText('Informe o custo total')).toBeNull();
    expect(botao(MSG_RESTAURANDO).disabled).toBe(true);
    cleanup();

    render(<Perdas restaurando />);
    expect((await screen.findByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    render(<Contagem restaurando />);
    expect((await screen.findByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    render(<SimularVenda restaurando />);
    await user.click(await screen.findByRole('button', { name: /Long neck/ }));
    expect(botao(MSG_RESTAURANDO).disabled).toBe(true);
  });

  it('App passa o estado da sincronização para as telas e mostra no rodapé', async () => {
    const api = fakeApi(true);
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText(/Sincronização: restaurando dados da nuvem/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Estoque' }));
    await user.click(await screen.findByRole('tab', { name: 'Trocas e devoluções' }));
    await user.click(screen.getByRole('button', { name: 'Registrar perda' })); // Perdas fica aqui, na subpágina
    expect((await screen.findByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement).disabled).toBe(true);
    expect(api.registrarPerda).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    // Simular venda (teste) fica no fim das Configurações do Estoque (engrenagem)
    await user.click(screen.getByRole('tab', { name: 'Produtos' }));
    await user.click(await screen.findByRole('button', { name: 'Configurações do Estoque' }));
    await user.click(await screen.findByRole('button', { name: /Long neck/ }));
    // dois bloqueados: o Aplicar do Estoque mínimo e o registrar do Simular venda
    const bloqueados = screen.getAllByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement[];
    expect(bloqueados).toHaveLength(2);
    expect(bloqueados.every((b) => b.disabled)).toBe(true);
    expect(api.registrarVenda).not.toHaveBeenCalled();
  });

  it('Lançar compra sem nota (Cadastrar / Lançar produto) fica bloqueada durante a restauração', async () => {
    const api = Object.assign(fakeApi(true), { acharCodigoBarras: vi.fn(async () => null), lancarCompra: vi.fn() });
    const user = userEvent.setup();
    render(<Estoque restaurando />);
    await user.click(await screen.findByRole('button', { name: 'Cadastrar / Lançar produto' }));
    await user.click(screen.getByRole('button', { name: 'Lançar compra sem nota' }));
    await user.type(await screen.findByPlaceholderText('Bipe o produto ou pesquise pelo nome'), 'Cerveja{Enter}');
    await user.type(screen.getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    expect(botao(MSG_RESTAURANDO).disabled).toBe(true);
    expect(api.lancarCompra).not.toHaveBeenCalled();
  });

  it('sem restauração os botões seguem normais', async () => {
    fakeApi(false);
    render(<Perdas />);
    expect((await screen.findByRole('button', { name: 'Registrar perda' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('fronteira do renderer', () => {
  it('nenhum arquivo do renderer importa de src/main', () => {
    const raiz = join(import.meta.dirname, '..', 'src', 'renderer');
    const arquivos: string[] = [];
    const andar = (d: string) => {
      for (const n of readdirSync(d)) {
        const c = join(d, n);
        if (statSync(c).isDirectory()) andar(c);
        else if (/\.(ts|tsx)$/.test(n)) arquivos.push(c);
      }
    };
    andar(raiz);
    expect(arquivos.length).toBeGreaterThan(5);
    const ruins = arquivos.filter((a) => /from\s+['"][^'"]*\/main\//.test(readFileSync(a, 'utf8')));
    expect(ruins).toEqual([]);
  });
});
