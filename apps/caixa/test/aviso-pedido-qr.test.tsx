// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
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
});
