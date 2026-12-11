import { useState } from 'react';
import type { FluxoPedidos, StatusPedido } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { Detalhe } from './Detalhe';
import { CartaoPedido } from './pecas';

type Aba = 'Todos' | 'Novos' | 'Preparo' | 'Entrega' | 'Concluídos' | 'Cancelados';
const ABAS: readonly { aba: Aba; status: StatusPedido | null; vazio: string }[] = [
  { aba: 'Todos', status: null, vazio: 'Nenhum pedido agora. Quando chegar, ele entra aqui.' },
  { aba: 'Novos', status: 'novo', vazio: 'Nenhum pedido novo agora. Quando chegar, ele entra aqui.' },
  { aba: 'Preparo', status: 'em_preparo', vazio: 'Nenhum pedido em preparo agora.' },
  { aba: 'Entrega', status: 'em_entrega', vazio: 'Nenhum pedido em entrega agora.' },
  { aba: 'Concluídos', status: 'finalizado', vazio: 'Nenhum pedido concluído hoje.' },
  { aba: 'Cancelados', status: 'cancelado', vazio: 'Nenhum pedido cancelado hoje.' },
];

/**
 * Vista Lista (print `pedidos e delivery 1`): abas por status com a contagem, os cartões à esquerda e o detalhe do
 * escolhido à direita. Começa na aba Novos, como no print.
 */
export function Lista({ pedidos, fluxo, agora, ocupado, aoAvancar, aoReimprimir, aoReimprimirVia }: {
  pedidos: PedidoDoQuadro[]; fluxo: FluxoPedidos; agora: number; ocupado: boolean;
  aoAvancar: (p: PedidoDoQuadro) => void; aoReimprimir: (p: PedidoDoQuadro) => void; aoReimprimirVia?: (p: PedidoDoQuadro) => void;
}) {
  const [aba, setAba] = useState<Aba>('Novos');
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const daAba = (status: StatusPedido | null) => (status === null ? pedidos : pedidos.filter((p) => p.status === status));
  const atual = ABAS.find((a) => a.aba === aba)!;
  const lista = daAba(atual.status);
  const pedido = pedidos.find((p) => p.loteId === escolhido) ?? null;

  return (
    <div className="ped-lista">
      <section className="ped-lista-esquerda" aria-label="Lista de pedidos">
        <div className="ped-abas" role="tablist" aria-label="Status">
          {ABAS.map(({ aba: a, status }) => (
            <button key={a} type="button" role="tab" aria-selected={a === aba} className={`ped-aba${a === aba ? ' ativa' : ''}`}
              onClick={() => setAba(a)}>
              {a}{' '}<span className="ped-contagem">{daAba(status).length}</span>
            </button>
          ))}
        </div>
        {lista.length === 0 ? <p className="ped-vazio">{atual.vazio}</p> : (
          <ul className="ped-cartoes" aria-label="Pedidos">
            {lista.map((p) => (
              <CartaoPedido key={p.loteId} pedido={p} agora={agora} selecionado={p.loteId === escolhido} aoEscolher={() => setEscolhido(p.loteId)} />
            ))}
          </ul>
        )}
      </section>
      <Detalhe pedido={pedido} fluxo={fluxo} agora={agora} ocupado={ocupado} aoAvancar={aoAvancar} aoReimprimir={aoReimprimir} aoReimprimirVia={aoReimprimirVia} />
    </div>
  );
}
