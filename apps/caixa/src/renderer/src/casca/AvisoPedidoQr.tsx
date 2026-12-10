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
    <div className="aviso-qr" role="status" aria-live="polite"
      style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 50, display: 'grid', gap: 6 }}>
      {mesas.map((m, i) => (
        <div key={i} style={{ background: 'var(--superficie, #fff)', color: 'var(--tinta, #222)', border: '1px solid var(--borda, #ccc)', borderRadius: 8, padding: '10px 14px', boxShadow: '0 4px 16px rgba(0,0,0,.25)', fontWeight: 600 }}>
          {`Pedido do QR na Mesa ${m}`}
        </div>
      ))}
    </div>
  );
}
