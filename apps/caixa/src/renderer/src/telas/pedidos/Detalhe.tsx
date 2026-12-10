import { NOME_STATUS, proximoStatus, type FluxoPedidos } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { detalheDoItem, EtiquetaQr, hora, tempoDesde } from './pecas';

/**
 * O lado direito da vista Lista: o pedido escolhido (mesa ou comanda, hora, itens, status), com `Avançar para <próximo>`
 * e `Imprimir de novo`. Sem pedido: "Escolha um pedido na lista.".
 */
export function Detalhe({ pedido, fluxo, agora, ocupado, aoAvancar, aoReimprimir }: {
  pedido: PedidoDoQuadro | null; fluxo: FluxoPedidos; agora: number; ocupado: boolean;
  aoAvancar: (p: PedidoDoQuadro) => void; aoReimprimir: (p: PedidoDoQuadro) => void;
}) {
  if (!pedido) return <section className="ped-detalhe vazio" aria-label="Detalhe do pedido"><p>Escolha um pedido na lista.</p></section>;
  const proximo = proximoStatus(fluxo, pedido.tipo, pedido.status);
  return (
    <section className="ped-detalhe" aria-label="Detalhe do pedido">
      <header className="ped-detalhe-cabeca">
        <h3>{`Pedido ${pedido.numero}`}</h3>
        <span className={`ped-selo status-${pedido.status}`}>{NOME_STATUS[pedido.status]}</span>
      </header>
      <p className="ped-detalhe-linha">
        <strong>{pedido.label}</strong>{pedido.qr && <EtiquetaQr />}
        <span className="ped-apagado">{`${hora(pedido.criadoEm)} · ${tempoDesde(pedido.criadoEm, agora)}`}</span>
      </p>
      <ul className="ped-itens" aria-label="Itens do pedido">
        {pedido.itens.map((i) => {
          const detalhe = detalheDoItem(i);
          return (
            <li key={i.itemId}>
              <strong>{`${i.quantidade}x ${i.produto}`}</strong>
              {detalhe && <span className="ped-apagado">{detalhe}</span>}
            </li>
          );
        })}
      </ul>
      <div className="ped-detalhe-botoes">
        {proximo && pedido.status !== 'cancelado' && (
          <button type="button" className="ped-primario" disabled={ocupado} onClick={() => aoAvancar(pedido)}>
            {`Avançar para ${NOME_STATUS[proximo]}`}
          </button>
        )}
        <button type="button" className="ped-secundario" disabled={ocupado} onClick={() => aoReimprimir(pedido)}>Imprimir de novo</button>
      </div>
    </section>
  );
}
