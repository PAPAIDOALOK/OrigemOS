import { proximoStatus, rotuloDoStatus, type FluxoPedidos } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { detalheDoItem, EtiquetaOnline, EtiquetaQr, hora, rotuloDoPedido, tempoDesde } from './pecas';

/**
 * O lado direito da vista Lista: o pedido escolhido (mesa ou comanda, hora, itens, status), com `Avançar para <próximo>`
 * e `Imprimir de novo` (na Entrega, também `Reimprimir via`, a via do entregador). Sem pedido: "Escolha um pedido na lista.".
 */
export function Detalhe({ pedido, fluxo, agora, ocupado, aoAvancar, aoReimprimir, aoReimprimirVia }: {
  pedido: PedidoDoQuadro | null; fluxo: FluxoPedidos; agora: number; ocupado: boolean;
  aoAvancar: (p: PedidoDoQuadro) => void; aoReimprimir: (p: PedidoDoQuadro) => void;
  /** só a Entrega tem via do entregador; ausente: sem o botão */
  aoReimprimirVia?: (p: PedidoDoQuadro) => void;
}) {
  if (!pedido) return <section className="ped-detalhe vazio" aria-label="Detalhe do pedido"><p>Escolha um pedido na lista.</p></section>;
  const proximo = proximoStatus(fluxo, pedido.tipo, pedido.status);
  return (
    <section className="ped-detalhe" aria-label="Detalhe do pedido">
      <header className="ped-detalhe-cabeca">
        <h3>{`Pedido ${pedido.numero}`}</h3>
        <span className={`ped-selo status-${pedido.status}`}>{rotuloDoPedido(pedido)}</span>
      </header>
      <p className="ped-detalhe-linha">
        <strong>{pedido.label}</strong>{pedido.qr && <EtiquetaQr />}{pedido.online && <EtiquetaOnline />}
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
            {`Avançar para ${rotuloDoStatus(pedido.tipo, proximo)}`}
          </button>
        )}
        <button type="button" className="ped-secundario" disabled={ocupado} onClick={() => aoReimprimir(pedido)}>Imprimir de novo</button>
        {pedido.tipo === 'entrega' && aoReimprimirVia && (
          <button type="button" className="ped-secundario" disabled={ocupado} onClick={() => aoReimprimirVia(pedido)}>Reimprimir via</button>
        )}
      </div>
    </section>
  );
}
