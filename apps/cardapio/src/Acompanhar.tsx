import { useEffect, useState } from 'react';
import type { Api, StatusPedido } from './api';

const CHAVE = 'origem.cardapio.pedido';
export const VALIDADE_MS = 12 * 60 * 60 * 1000;
export const INTERVALO_MS = 5000;

export interface PedidoLembrado { pedidoId: string; numero: number | null; token: string | null; em: number }

export const TEXTO_STATUS: Record<StatusPedido, string> = {
  recebido: 'Recebido',
  em_preparo: 'Em preparo',
  pronto: 'Pronto: retire no balcão',
  retirado: 'Retirado',
  cancelado: 'Cancelado',
};

export function lembrarPedido(p: PedidoLembrado): void {
  try { localStorage.setItem(CHAVE, JSON.stringify(p)); } catch { /* sem Storage */ }
}
export function esquecerPedido(): void {
  try { localStorage.removeItem(CHAVE); } catch { /* sem Storage */ }
}
/** O pedido do balcão em andamento neste celular (lembrado por 12 h), ou null. */
export function pedidoLembrado(token: string | null, agora = Date.now()): PedidoLembrado | null {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return null;
    const p = JSON.parse(bruto) as PedidoLembrado;
    if (typeof p.pedidoId !== 'string' || typeof p.em !== 'number' || agora - p.em >= VALIDADE_MS || p.token !== token) {
      localStorage.removeItem(CHAVE);
      return null;
    }
    return p;
  } catch { return null; }
}

/** "Pedido N recebido" e o status ao vivo (consulta a cada 5 s até Retirado ou Cancelado). */
export function Acompanhar({ api, pedido, aoNovo }: { api: Api; pedido: PedidoLembrado; aoNovo: () => void }) {
  const [status, setStatus] = useState<StatusPedido>('recebido');
  const [aviso, setAviso] = useState<string | null>(null);
  const final = status === 'retirado' || status === 'cancelado';

  useEffect(() => {
    if (final) return;
    let vivo = true;
    async function consultar() {
      try {
        const r = await api.status(pedido.pedidoId);
        if (!vivo) return;
        setStatus(r.status);
        setAviso(null);
      } catch (e) {
        if (vivo) setAviso(e instanceof Error ? e.message : 'Sem conexão com a loja');
      }
    }
    void consultar();
    const t = setInterval(() => void consultar(), INTERVALO_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [api, pedido.pedidoId, final]);

  return (
    <section className="acompanhar" aria-live="polite">
      <h2>{pedido.numero !== null ? `Pedido ${pedido.numero} recebido` : 'Pedido recebido'}</h2>
      <p className={`status-pedido status-${status}`} role="status">{TEXTO_STATUS[status]}</p>
      {aviso && <p className="aviso">{aviso}</p>}
      {final && <button type="button" className="primario" onClick={aoNovo}>Fazer outro pedido</button>}
    </section>
  );
}
