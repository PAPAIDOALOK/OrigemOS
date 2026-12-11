// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { AvisoPedidoOnline } from '../src/shared/api';
import { AvisoPedidoQr } from '../src/renderer/src/casca/AvisoPedidoQr';

afterEach(() => cleanup());

describe('caixa: aviso do pedido do QR', () => {
  it('mostra "Pedido do QR na Mesa N" quando o main avisa', () => {
    let avisar: (mesa: number) => void = () => {};
    (window as unknown as { eventos: unknown }).eventos = {
      aoMudarComandas: () => () => {}, aoPedidoQr: (f: (m: number) => void) => { avisar = f; return () => {}; },
    };
    render(<AvisoPedidoQr />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => avisar(5));
    expect(screen.getByRole('status').textContent).toBe('Pedido do QR na Mesa 5');
  });

  it('pedido online: "Pedido online N · Entrega · bairro" e, na retirada, "Pedido online N · Retirada"', () => {
    let avisar: (p: AvisoPedidoOnline) => void = () => {};
    (window as unknown as { eventos: unknown }).eventos = {
      aoMudarComandas: () => () => {}, aoPedidoOnline: (f: (p: AvisoPedidoOnline) => void) => { avisar = f; return () => {}; },
    };
    render(<AvisoPedidoQr />);
    act(() => avisar({ numero: 12, tipo: 'entrega', bairro: 'Centro' }));
    act(() => avisar({ numero: 13, tipo: 'retirada', bairro: null }));
    const itens = screen.getByRole('status').querySelectorAll('.aviso-qr-item');
    expect([...itens].map((i) => i.textContent)).toEqual(['Pedido online 12 · Entrega · Centro', 'Pedido online 13 · Retirada']);
  });

  it('entrega sem bairro não deixa o separador solto', () => {
    let avisar: (p: AvisoPedidoOnline) => void = () => {};
    (window as unknown as { eventos: unknown }).eventos = {
      aoMudarComandas: () => () => {}, aoPedidoOnline: (f: (p: AvisoPedidoOnline) => void) => { avisar = f; return () => {}; },
    };
    render(<AvisoPedidoQr />);
    act(() => avisar({ numero: 14, tipo: 'entrega', bairro: null }));
    expect(screen.getByRole('status').textContent).toBe('Pedido online 14 · Entrega');
  });
});
