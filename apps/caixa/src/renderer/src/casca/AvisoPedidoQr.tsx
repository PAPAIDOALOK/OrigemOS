import { useEffect, useRef, useState } from 'react';
import type { AvisoPedidoOnline } from '../../../shared/api';

/** "Pedido online 12 · Entrega · Centro" (a Retirada não tem bairro: "Pedido online 13 · Retirada"). */
export const textoDoPedidoOnline = (p: AvisoPedidoOnline): string =>
  ['Pedido online ' + p.numero, p.tipo === 'entrega' ? 'Entrega' : 'Retirada', ...(p.tipo === 'entrega' && p.bairro ? [p.bairro] : [])].join(' · ');

/**
 * O aviso (toast) de pedido novo: "Pedido do QR na Mesa N" (o cliente pediu pelo QR da mesa) ou "Pedido online N · Entrega ·
 * <bairro>" (a loja online abriu uma comanda). Chega do main; some depois de `duracaoMs` e guarda os 3 últimos.
 */
export function AvisoPedidoQr({ duracaoMs = 8000 }: { duracaoMs?: number }) {
  const [avisos, setAvisos] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const mostrar = (texto: string) => {
      setAvisos((a) => [...a, texto].slice(-3));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setAvisos([]), duracaoMs);
    };
    const pararQr = window.eventos?.aoPedidoQr?.((mesa) => mostrar(`Pedido do QR na Mesa ${mesa}`));
    const pararOnline = window.eventos?.aoPedidoOnline?.((p) => mostrar(textoDoPedidoOnline(p)));
    return () => { pararQr?.(); pararOnline?.(); clearTimeout(timer.current); };
  }, [duracaoMs]);
  if (avisos.length === 0) return null;
  return (
    <div className="aviso-qr" role="status" aria-live="polite">
      {avisos.map((a, i) => <div key={i} className="aviso-qr-item">{a}</div>)}
    </div>
  );
}
