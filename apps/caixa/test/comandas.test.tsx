// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import type { Conta, EstadoComanda, Mesa, Pessoa, Produto } from '@origem/core';
import { Comandas } from '../src/renderer/src/telas/Comandas';
import { Balcao } from '../src/renderer/src/telas/Balcao';

const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const lata: Produto = { ...base, id: 'lata', nome: 'Lata', categoria: 'Bar', precoCentavos: 500, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] } };
const mesa = (id: string, numero: number): Mesa => ({ ...base, id, numero, nome: null });
const pessoa: Pessoa = { ...base, id: 'g1', nome: 'Ana', gerente: false };
const item = (id: string, quantidade: number) => ({
  id, produtoId: 'lata', quantidade, escolhas: {}, observacao: '', pessoaId: 'g1', lancadoEm: '2026-01-01T10:00:00Z',
  cancelado: false, origemIds: [], pagas: [],
});
const aberta = (id: string, mesaId: string | null, cartao: number | null, itens = [item(`${id}-i`, 2)]): EstadoComanda => ({
  id, mesaId, cartao, balcao: false, situacao: 'aberta', abertaEm: new Date().toISOString(), abertaPor: 'g1', fechadaNaSessao: null, itens, pagamentos: [],
});
const contaDe = (c: EstadoComanda): Conta => {
  const total = c.itens.reduce((t, i) => t + i.quantidade * 500, 0);
  const pago = c.pagamentos.filter((p) => !p.estornado).reduce((t, p) => t + p.valorCentavos, 0);
  return {
    linhas: c.itens.map((i) => ({ itemId: i.id, quantidadeAberta: i.quantidade, precoUnitarioCentavos: 500, totalAbertoCentavos: i.quantidade * 500, totalPagoPorItemCentavos: 0 })),
    totalCentavos: total, pagoCentavos: pago, restanteCentavos: Math.max(0, total - pago), creditoCentavos: Math.max(0, pago - total),
  };
};
const ok = { eventos: [], avisos: [], jaExecutado: false, comandasAlteradas: [] };

let comandas: EstadoComanda[];
let executarComando: ReturnType<typeof vi.fn>;
function instalar(extra: Record<string, unknown> = {}) {
  executarComando = vi.fn(async () => ok);
  (window as unknown as { api: unknown }).api = {
    operadorAtual: vi.fn(async () => pessoa),
    comandasAbertas: vi.fn(async () => comandas),
    lerComanda: vi.fn(async (id: string) => comandas.find((c) => c.id === id)),
    contaDe: vi.fn(async (id: string) => contaDe(comandas.find((c) => c.id === id)!)),
    listarProdutos: vi.fn(async () => [lata]),
    listarMesas: vi.fn(async () => [mesa('m1', 1), mesa('m2', 2), mesa('m3', 3)]),
    listarPessoas: vi.fn(async () => [pessoa]),
    listarImpressoras: vi.fn(async () => []),
    sessaoAberta: vi.fn(async () => ({ sessaoId: 's1' })),
    pedirConferencia: vi.fn(async () => {}),
    executarComando,
    ...extra,
  };
}
beforeEach(() => {
  comandas = [aberta('c1', 'm1', null), aberta('c2', 'm2', null), aberta('c3', null, 7)];
  instalar();
});
afterEach(() => cleanup());

const cmds = () => executarComando.mock.calls.map((c) => c[0] as Record<string, unknown>);

describe('Comandas', () => {
  it('mapa lista mesas e cartões; tocar numa mesa livre abre a comanda', async () => {
    const user = userEvent.setup();
    render(<Comandas />);
    const mesa3 = await screen.findByRole('button', { name: /Mesa 3/ });
    expect(screen.getByRole('button', { name: /Cartão 7/ })).toBeTruthy();
    await user.click(mesa3);
    expect(cmds()).toEqual([expect.objectContaining({ tipo: 'abrir', mesaId: 'm3', cartao: null })]);
    expect(typeof cmds()[0]!['comandaId']).toBe('string');
  });

  it('transferir abre a lista das outras comandas abertas como destino e manda os itens', async () => {
    const user = userEvent.setup();
    render(<Comandas />);
    await user.click(await screen.findByRole('button', { name: /Mesa 1/ }));
    await user.click(await screen.findByRole('button', { name: 'Transferir' }));
    expect(screen.queryByRole('button', { name: /Destino: Mesa 1/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Destino: Mesa 2/ }));
    await user.clear(screen.getByLabelText('Quantidade de Lata'));
    await user.type(screen.getByLabelText('Quantidade de Lata'), '1');
    await user.click(screen.getByRole('button', { name: 'Transferir itens' }));
    expect(cmds()).toEqual([expect.objectContaining({
      tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'c1-i', quantidade: 1, novoItemId: expect.any(String) }],
    })]);
  });

  it('juntar pede confirmação antes de mandar', async () => {
    const user = userEvent.setup();
    render(<Comandas />);
    await user.click(await screen.findByRole('button', { name: /Mesa 1/ }));
    await user.click(await screen.findByRole('button', { name: 'Transferir' }));
    await user.click(screen.getByRole('button', { name: /Destino: Cartão 7/ }));
    await user.click(screen.getByRole('button', { name: 'Juntar' }));
    expect(executarComando).not.toHaveBeenCalled();
    expect(screen.getByText(/Juntar tudo da Mesa 1 em Cartão 7\?/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(cmds()).toEqual([{ tipo: 'juntar', comandaId: 'c1', paraComandaId: 'c3', novosIds: { 'c1-i': expect.any(String) } }]);
  });

  it('cancelar item pede motivo e aceita PIN do gerente', async () => {
    const user = userEvent.setup();
    render(<Comandas />);
    await user.click(await screen.findByRole('button', { name: /Mesa 1/ }));
    await user.click(await screen.findByRole('button', { name: 'Cancelar item' }));
    await user.type(screen.getByLabelText('Motivo'), 'cliente desistiu');
    await user.type(screen.getByLabelText(/PIN do gerente/), '4321');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(cmds()[0]).toEqual({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'c1-i', motivo: 'cliente desistiu' });
    expect(executarComando.mock.calls[0]![1]).toBe('4321');
  });

  it('conferência chama pedirConferencia; trocar mesa lista as mesas', async () => {
    const user = userEvent.setup();
    render(<Comandas />);
    await user.click(await screen.findByRole('button', { name: /Mesa 1/ }));
    await user.click(await screen.findByRole('button', { name: 'Conferência' }));
    expect(window.api.pedirConferencia).toHaveBeenCalledWith('c1');
    await user.click(screen.getByRole('button', { name: 'Trocar mesa' }));
    await user.click(screen.getByRole('button', { name: 'Para Mesa 3' }));
    expect(cmds()).toEqual([expect.objectContaining({ tipo: 'trocar_mesa', comandaId: 'c1', mesaId: 'm3' })]);
  });

  it('lançar item manda lancar com loteId', async () => {
    const user = userEvent.setup();
    render(<Comandas />);
    await user.click(await screen.findByRole('button', { name: /Mesa 1/ }));
    await user.click(await screen.findByRole('button', { name: /Lata/ }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(cmds().some((c) => c['tipo'] === 'lancar')).toBe(true));
    expect(cmds().find((c) => c['tipo'] === 'lancar')).toMatchObject({
      comandaId: 'c1', loteId: expect.any(String), itens: [expect.objectContaining({ produtoId: 'lata', quantidade: 1 })],
    });
  });

  it('atualiza quando o main avisa que comandas mudaram', async () => {
    let aviso: (ids: string[]) => void = () => {};
    (window as unknown as { eventos: unknown }).eventos = {
      aoMudarComandas: (f: (ids: string[]) => void) => { aviso = f; return () => {}; },
    };
    render(<Comandas />);
    await screen.findByRole('button', { name: /Mesa 1/ });
    comandas = [...comandas, aberta('c4', null, 9)];
    aviso(['c4']);
    expect(await screen.findByRole('button', { name: /Cartão 9/ })).toBeTruthy();
  });
});

describe('Balcão', () => {
  it('lança e recebe na mesma tela; a comanda de balcão fecha sem mesa nem cartão', async () => {
    const user = userEvent.setup();
    let atual: EstadoComanda | undefined;
    const executar = vi.fn(async (cmd: Record<string, unknown>) => {
      if (cmd['tipo'] === 'abrir') {
        atual = { ...aberta(cmd['comandaId'] as string, null, null, []), balcao: true };
      } else if (cmd['tipo'] === 'lancar' && atual) {
        const novos = (cmd['itens'] as { id: string; quantidade: number }[]).map((i) => item(i.id, i.quantidade));
        atual = { ...atual, itens: [...atual.itens, ...novos] };
      } else if (cmd['tipo'] === 'pagar' && atual) {
        atual = {
          ...atual,
          pagamentos: [{ id: cmd['pagamentoId'] as string, forma: 'pix', valorCentavos: cmd['valorCentavos'] as number, recebidoCentavos: null, estornado: false, sessaoId: 's1' }],
        };
      } else if (cmd['tipo'] === 'fechar' && atual) {
        atual = { ...atual, situacao: 'fechada', fechadaNaSessao: 's1' };
      }
      return ok;
    });
    instalar({
      executarComando: executar,
      lerComanda: vi.fn(async () => atual),
      contaDe: vi.fn(async () => contaDe(atual!)),
    });
    render(<Balcao />);
    await user.click(await screen.findByRole('button', { name: /Lata/ }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByRole('button', { name: 'Pagar por itens' });
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    await user.click(screen.getByRole('button', { name: 'Receber' }));
    const fechar = await screen.findByRole('button', { name: 'Fechar comanda' });
    await waitFor(() => expect((fechar as HTMLButtonElement).disabled).toBe(false));
    await user.click(fechar);
    await waitFor(() => expect(atual?.situacao).toBe('fechada'));
    expect(atual).toMatchObject({ cartao: null, mesaId: null, balcao: true });
    expect(executar.mock.calls.map((c) => (c[0] as { tipo: string }).tipo)).toEqual(['abrir', 'lancar', 'pagar', 'fechar']);
    expect(executar.mock.calls[0]![0]).toMatchObject({ tipo: 'abrir', mesaId: null, cartao: null, balcao: true });
    expect(await screen.findByText('Venda concluída')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Nova venda' })).toBeTruthy();
  });
});
