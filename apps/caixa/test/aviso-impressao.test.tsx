// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen } from '@testing-library/react';
import { App } from '../src/renderer/src/App';
import { Cozinha, resumoFila } from '../src/renderer/src/telas/Cozinha';
import type { ItemFila } from '../src/shared/api';

afterEach(() => cleanup());

const AGORA = Date.parse('2026-11-28T20:00:00Z');
const linha = (id: string, extra: Partial<ItemFila> = {}): ItemFila => ({
  id, papel: 'cozinha', estado: 'pendente', visto: false, jaImpresso: false, tentativas: 0, erro: null, impressoraId: null,
  criadoEm: new Date(AGORA - 60_000).toISOString(),
  conteudo: { tipo: 'pedido', comanda: 'Mesa 1', garcom: 'Ana', hora: '', itens: [{ produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' }] },
  ...extra,
});

describe('resumoFila', () => {
  it('conta pedidos da cozinha parados (pendente há mais de 10 s ou com erro) e traz o último erro', () => {
    const fila = [
      linha('erro-novo', { estado: 'erro', erro: 'Sem papel', tentativas: 2 }),
      linha('recente', { criadoEm: new Date(AGORA - 2_000).toISOString() }), // a fila ainda vai imprimir
      linha('parado'),
      linha('visto', { visto: true }),
      linha('impresso', { estado: 'impresso', jaImpresso: true }),
      linha('conferencia', { papel: 'caixa', estado: 'erro', erro: 'Impressora desligada' }),
    ];
    expect(resumoFila(fila, AGORA)).toEqual({ semImprimir: 2, erro: 'Sem papel' });
    expect(resumoFila([], AGORA)).toEqual({ semImprimir: 0, erro: null });
    expect(resumoFila([linha('c', { papel: 'caixa', estado: 'erro', erro: 'Impressora desligada' })], AGORA))
      .toEqual({ semImprimir: 0, erro: 'Impressora desligada' });
  });
});

describe('aviso da impressão em todas as telas', () => {
  it('mostra os pedidos sem imprimir e o erro da impressora; fora do PDV, clicar abre a página Caixa (dentro do PDV abre a faixa Pedidos: pdv-faixas)', async () => {
    const user = userEvent.setup();
    const haUmMinuto = () => new Date(Date.now() - 60_000).toISOString(); // o aviso usa o relógio de verdade
    const filaImpressao = vi.fn(async () => [
      linha('a', { estado: 'erro', erro: 'Impressora desligada', tentativas: 1, criadoEm: haUmMinuto() }),
      linha('b', { criadoEm: haUmMinuto() }),
    ]);
    (window as unknown as { api: unknown }).api = {
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => null),
      filaImpressao,
      listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []),
      listarProdutos: vi.fn(async () => []), custosBase: vi.fn(async () => ({})),
    };
    render(<App />);
    const aviso = await screen.findByRole('button', { name: /2 pedidos da cozinha sem imprimir/ });
    expect(aviso.textContent).toContain('Impressora com erro: Impressora desligada');
    await user.click(screen.getByRole('button', { name: 'Estoque' }));
    await user.click(screen.getByRole('tab', { name: 'Insumos' }));
    expect(screen.getByRole('button', { name: /2 pedidos da cozinha sem imprimir/ })).toBeTruthy(); // segue em outra tela
    await user.click(screen.getByRole('button', { name: /pedidos da cozinha sem imprimir/ }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Caixa');
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy(); // sem operador, o PIN antes do caixa
  });

  it('fila em dia: sem aviso', async () => {
    (window as unknown as { api: unknown }).api = {
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => null),
      filaImpressao: vi.fn(async () => [linha('ok', { estado: 'impresso', jaImpresso: true })]),
    };
    render(<App />);
    await screen.findByText('Entre com seu PIN');
    await Promise.resolve();
    expect(screen.queryByRole('button', { name: /sem imprimir|Impressora com erro/ })).toBeNull();
  });
});

describe('tela Cozinha', () => {
  it('o detalhe do pedido mostra "(sem X)" com os removidos do pedido', async () => {
    (window as unknown as { api: unknown }).api = {
      filaImpressao: vi.fn(async () => [linha('p1', { conteudo: { tipo: 'pedido', comanda: 'Mesa 1', garcom: 'Ana', hora: '', itens: [
        { produto: 'Suco', quantidade: 2, escolhas: [], removidos: ['Gelo', 'Açúcar'], observacao: '' },
        { produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' },
      ] } })]),
    };
    render(<Cozinha />);
    expect(await screen.findByText('2x Suco (sem Gelo, sem Açúcar), 1x Pastel')).toBeTruthy();
  });
});

describe('tela Cozinha: combinação', () => {
  it('o detalhe mostra os sabores de cada unidade (iguais uma vez só) junto do "sem X"', async () => {
    (window as unknown as { api: unknown }).api = {
      filaImpressao: vi.fn(async () => [linha('p1', { conteudo: { tipo: 'pedido', comanda: 'Mesa 1', garcom: 'Ana', hora: '', itens: [
        { produto: 'Meio a meio', quantidade: 2, escolhas: [], sabores: ['½ Batata + ½ Calabresa', '½ Frango + ½ Batata'], observacao: '' },
        { produto: 'Meio a meio', quantidade: 2, escolhas: [], removidos: ['Cebola'], sabores: ['½ Batata + ½ Calabresa', '½ Batata + ½ Calabresa'], observacao: '' },
        { produto: 'Meio a meio', quantidade: 3, escolhas: [], sabores: ['½ A + ½ B', '½ C + ½ D', '½ A + ½ B'], observacao: '' },
      ] } })]),
    };
    render(<Cozinha />);
    expect(await screen.findByText(
      '2x Meio a meio (½ Batata + ½ Calabresa · ½ Frango + ½ Batata), 2x Meio a meio (½ Batata + ½ Calabresa, sem Cebola), '
      + '3x Meio a meio (½ A + ½ B · ½ C + ½ D · ½ A + ½ B)')).toBeTruthy();
  });
});

describe('tela Cozinha: por quilo', () => {
  it('o detalhe mostra o peso do item', async () => {
    (window as unknown as { api: unknown }).api = {
      filaImpressao: vi.fn(async () => [linha('p1', { conteudo: { tipo: 'pedido', comanda: 'Mesa 1', garcom: 'Ana', hora: '', itens: [
        { produto: 'Picanha', quantidade: 1, escolhas: [], peso: '0,679 kg × R$ 59,90/kg', observacao: '' },
      ] } })]),
    };
    render(<Cozinha />);
    expect(await screen.findByText('1x Picanha (0,679 kg × R$ 59,90/kg)')).toBeTruthy();
  });
});
