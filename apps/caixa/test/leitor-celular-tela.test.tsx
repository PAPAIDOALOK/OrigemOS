// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { FLUXO_PADRAO } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import type { EstadoLeitorCelular } from '../src/shared/api';
import { Pedidos } from '../src/renderer/src/telas/pedidos/Pedidos';
import { ESPERA_LEITOR_MS } from '../src/renderer/src/telas/pedidos/LeitorCelular';

const pronto = (token: string): EstadoLeitorCelular => ({
  estado: 'pronto', url: `https://192.168.0.10:5001/leitor#t=${token}`, qrDataUrl: `data:image/png;base64,${token}`,
});

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarPedidos: vi.fn(async () => [] as PedidoDoQuadro[]),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', fluxoPedidos: FLUXO_PADRAO })),
    leitorCelular: vi.fn(async (): Promise<EstadoLeitorCelular> => pronto('AAA')),
    recarregarLeitorCelular: vi.fn(async (): Promise<EstadoLeitorCelular> => pronto('BBB')),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

async function abrirAba(user = userEvent.setup()) {
  render(<Pedidos />);
  await user.click(await screen.findByRole('button', { name: 'Modo leitor status' }));
  await user.click(screen.getByRole('tab', { name: 'LEITOR NO CELULAR' }));
  return within(screen.getByRole('dialog', { name: 'Modo leitor status' }));
}

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('aba LEITOR NO CELULAR (print Leitor pelo Celular.PNG)', () => {
  it('mostra o QR, o endereço para digitar, os 4 itens do Como funciona, o aviso e FECHAR', async () => {
    const api = instalar();
    const user = userEvent.setup();
    const j = await abrirAba(user);
    expect(j.getByRole('tab', { name: 'LEITOR NO CELULAR', selected: true })).toBeTruthy();
    const img = await j.findByRole('img', { name: 'QR code do leitor no celular' });
    expect(img.getAttribute('src')).toBe('data:image/png;base64,AAA');
    expect(j.getByText('https://192.168.0.10:5001/leitor#t=AAA')).toBeTruthy();
    expect(api.leitorCelular).toHaveBeenCalledTimes(1);
    expect(j.getByText('Como funciona')).toBeTruthy();
    expect(j.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Aponte a câmera do celular para o QR code.',
      'O celular entra autenticado pela sessão deste computador.',
      'A leitura usa a câmera — sem leitor físico e sem instalar app.',
      'Para usar mais de um celular, leia este mesmo QR code em cada aparelho.',
    ]);
    expect(j.getByRole('note').textContent).toBe('Gerar um novo QR code desconecta os dispositivos já ligados.');
    expect(j.queryByRole('button', { name: 'CANCELAR' })).toBeNull();
    await user.click(j.getByRole('button', { name: 'FECHAR' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('clicar no QR pede confirmação; VOLTAR não troca; GERAR NOVO QR CODE troca o QR', async () => {
    const api = instalar();
    const user = userEvent.setup();
    const j = await abrirAba(user);
    await user.click(await j.findByRole('button', { name: 'Recarregar o QR code' }));
    expect(j.getByText('Gerar um novo QR code desconecta os celulares já ligados. Continuar?')).toBeTruthy();
    await user.click(j.getByRole('button', { name: 'VOLTAR' }));
    expect(api.recarregarLeitorCelular).not.toHaveBeenCalled();
    expect(j.getByRole('img', { name: 'QR code do leitor no celular' }).getAttribute('src')).toBe('data:image/png;base64,AAA');

    await user.click(j.getByRole('button', { name: 'Recarregar o QR code' }));
    await user.click(j.getByRole('button', { name: 'GERAR NOVO QR CODE' }));
    expect(api.recarregarLeitorCelular).toHaveBeenCalledTimes(1);
    expect((await j.findByRole('img', { name: 'QR code do leitor no celular' })).getAttribute('src')).toBe('data:image/png;base64,BBB');
    expect(j.getByText('https://192.168.0.10:5001/leitor#t=BBB')).toBeTruthy();
  });

  it('caixa reaberto com QR em uso: quadrado "Selecione para recarregar o QR code"; recarregar mostra o QR novo', async () => {
    const api = instalar({ leitorCelular: vi.fn(async () => ({ estado: 'sem_qr' })) });
    const user = userEvent.setup();
    const j = await abrirAba(user);
    await user.click(await j.findByRole('button', { name: 'Selecione para recarregar o QR code' }));
    await user.click(j.getByRole('button', { name: 'GERAR NOVO QR CODE' }));
    expect(api.recarregarLeitorCelular).toHaveBeenCalledTimes(1);
    expect(await j.findByRole('img', { name: 'QR code do leitor no celular' })).toBeTruthy();
  });

  it('porta ocupada: mostra o motivo, sem QR', async () => {
    instalar({ leitorCelular: vi.fn(async () => ({ estado: 'fora', erro: 'Não foi possível abrir o leitor no celular (porta 5001 ocupada)' })) });
    const j = await abrirAba();
    expect((await j.findByRole('alert')).textContent).toBe('Não foi possível abrir o leitor no celular (porta 5001 ocupada)');
    expect(j.queryByRole('img')).toBeNull();
    expect(j.queryByRole('button', { name: /recarregar/i })).toBeNull();
  });

  it('erro da ponte (sem operador) aparece no quadrado', async () => {
    instalar({ leitorCelular: vi.fn(async () => { throw new Error('Entre com seu PIN'); }) });
    const j = await abrirAba();
    expect((await j.findByRole('alert')).textContent).toBe('Entre com seu PIN');
  });

  it('servidor ainda subindo: "Abrindo o leitor no celular…" e pergunta de novo', async () => {
    const leitorCelular = vi.fn<() => Promise<EstadoLeitorCelular>>()
      .mockResolvedValueOnce({ estado: 'abrindo' })
      .mockResolvedValue(pronto('CCC'));
    instalar({ leitorCelular });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const j = await abrirAba(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }));
    expect((await j.findByRole('status')).textContent).toBe('Abrindo o leitor no celular…');
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_LEITOR_MS); });
    expect(await j.findByRole('img', { name: 'QR code do leitor no celular' })).toBeTruthy();
    expect(leitorCelular).toHaveBeenCalledTimes(2);
  });
});
