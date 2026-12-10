import { useEffect, useRef, useState } from 'react';

/** O aviso (toast) "Pedido do QR na Mesa N": chega do servidor da loja quando o cliente pede pelo QR da mesa. */
export function AvisoPedidoQr({ duracaoMs = 8000 }: { duracaoMs?: number }) {
  const [mesas, setMesas] = useState<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const parar = window.eventos?.aoPedidoQr?.((mesa) => {
      setMesas((m) => [...m, mesa].slice(-3));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setMesas([]), duracaoMs);
    });
    return () => { parar?.(); clearTimeout(timer.current); };
  }, [duracaoMs]);
  if (mesas.length === 0) return null;
  return (
    <div className="aviso-qr" role="status" aria-live="polite">
      {mesas.map((m, i) => <div key={i} className="aviso-qr-item">{`Pedido do QR na Mesa ${m}`}</div>)}
    </div>
  );
}
