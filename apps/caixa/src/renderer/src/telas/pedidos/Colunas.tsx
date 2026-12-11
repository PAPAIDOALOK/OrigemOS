import { useRef, useState } from 'react';
import { proximoStatus, rotuloDoStatus, type FluxoPedidos, type StatusGravado } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { CartaoPedido } from './pecas';

const COLUNAS: readonly { status: StatusGravado; nome: string }[] = [
  { status: 'novo', nome: 'Novos' }, { status: 'em_preparo', nome: 'Em preparo' },
  { status: 'em_entrega', nome: 'Em entrega' }, { status: 'finalizado', nome: 'Finalizados' },
];

/**
 * Vista Colunas (print `pedidos e delivery 2`): Novos, Em preparo, Em entrega e Finalizados. Arrastar um cartão para
 * outra coluna põe o pedido naquele status (pode voltar); quem decide se o status está no caminho do tipo é `aoMover`.
 * Cancelados não aparecem aqui. Cada cartão aberto tem `Avançar`.
 */
export function Colunas({ pedidos, fluxo, agora, ocupado, aoAvancar, aoMover, aoAbrir }: {
  pedidos: PedidoDoQuadro[]; fluxo: FluxoPedidos; agora: number; ocupado: boolean;
  aoAvancar: (p: PedidoDoQuadro) => void; aoMover: (p: PedidoDoQuadro, status: StatusGravado) => void;
  /** clique (ou Enter) no cartão: abre o detalhe, com Avançar e Mover para (o caminho de quem usa só o teclado) */
  aoAbrir?: (p: PedidoDoQuadro) => void;
}) {
  const arrastando = useRef<PedidoDoQuadro | null>(null);
  const [sobre, setSobre] = useState<StatusGravado | null>(null);

  function soltar(status: StatusGravado, loteId: string) {
    setSobre(null);
    const p = arrastando.current ?? pedidos.find((x) => x.loteId === loteId);
    arrastando.current = null;
    if (p) aoMover(p, status);
  }

  return (
    <div className="ped-colunas">
      {COLUNAS.map(({ status, nome }) => {
        const daColuna = pedidos.filter((p) => p.status === status);
        return (
          <section key={status} className={`ped-coluna status-${status}${sobre === status ? ' sobre' : ''}`} aria-label={nome}
            onDragOver={(e) => { e.preventDefault(); setSobre(status); }}
            onDragLeave={() => setSobre((s) => (s === status ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              let loteId = '';
              try { loteId = e.dataTransfer.getData('text/plain'); } catch { /* sem dataTransfer */ }
              soltar(status, loteId);
            }}>
            <header className="ped-coluna-cabeca">
              <span className="ped-ponto" aria-hidden="true" />
              <h3>{nome}</h3>
              <span className="ped-contagem">{daColuna.length}</span>
            </header>
            {daColuna.length === 0 ? <p className="ped-coluna-vazia">Sem pedidos</p> : (
              <ul className="ped-cartoes" aria-label={`Pedidos ${nome}`}>
                {daColuna.map((p) => {
                  const proximo = proximoStatus(fluxo, p.tipo, p.status);
                  return (
                    <CartaoPedido key={p.loteId} pedido={p} agora={agora} arrastavel aoArrastar={() => { arrastando.current = p; }}
                      aoEscolher={aoAbrir && (() => aoAbrir(p))}
                      extra={proximo && (
                        <button type="button" className="ped-avancar" disabled={ocupado} title={`Avançar para ${rotuloDoStatus(p.tipo, proximo)}`}
                          onClick={() => aoAvancar(p)}>Avançar</button>
                      )} />
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
