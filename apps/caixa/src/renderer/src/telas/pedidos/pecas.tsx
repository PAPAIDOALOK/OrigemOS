import type { ReactNode } from 'react';
import { rotuloDoStatus, type StatusPedido, type TipoVenda } from '@origem/core';
import type { ItemDoPedido, PedidoDoQuadro } from '@origem/db';

/** Filtro `Mostrando:` (o chip `Loja online` fica desligado: em construção; Entrega e Retirada são os pedidos da loja online). */
export type Filtro = 'todas' | TipoVenda;
export const FILTROS: readonly { id: Filtro; nome: string }[] = [
  { id: 'todas', nome: 'Todas' }, { id: 'mesa', nome: 'Mesa' }, { id: 'comanda', nome: 'Comanda' }, { id: 'balcao', nome: 'Balcão' },
  { id: 'entrega', nome: 'Entrega' }, { id: 'retirada', nome: 'Retirada' },
];
export const doFiltro = (ps: readonly PedidoDoQuadro[], f: Filtro): PedidoDoQuadro[] => (f === 'todas' ? [...ps] : ps.filter((p) => p.tipo === f));

/** Um pedido em aberto: ainda não finalizado nem cancelado. */
export const emAberto = (s: StatusPedido): boolean => s === 'novo' || s === 'em_preparo' || s === 'em_entrega';

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

/** O resumo do cabeçalho: nada na fila, ou quantos esperam em cada status aberto. */
export function textoResumo(ps: readonly PedidoDoQuadro[]): string {
  const conta = (s: StatusPedido) => ps.filter((p) => p.status === s).length;
  const partes = [
    [conta('novo'), plural(conta('novo'), 'novo', 'novos')],
    [conta('em_preparo'), `${conta('em_preparo')} em preparo`],
    [conta('em_entrega'), `${conta('em_entrega')} em entrega`],
  ].filter(([n]) => (n as number) > 0).map(([, t]) => t as string);
  if (partes.length === 0) return 'Nada na fila agora: nenhum pedido esperando aceite, preparo ou entregador.';
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
  return `Na fila agora: ${lista}.`;
}

export const textoAoVivo = (n: number): string => `ao vivo · ${plural(n, 'pedido', 'pedidos')}`;

/** "agora", "há 5 min", "há 2 h". */
export function tempoDesde(iso: string, agora: number): string {
  const min = Math.max(0, Math.floor((agora - Date.parse(iso)) / 60_000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h`;
}

export const hora = (iso: string): string => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Os detalhes de um item como no papel da cozinha: peso, escolhas, sabores, o que vai no combo, "sem X" e a observação. */
export function detalheDoItem(i: ItemDoPedido): string {
  const sabores = i.sabores ?? [];
  // combinação: um texto por unidade; todas iguais saem uma vez só
  const textoSabores = (sabores.every((t) => t === sabores[0]) ? sabores.slice(0, 1) : sabores).join(' · ');
  const componentes = (i.componentes ?? [])
    .map((c) => (c.escolhas.length > 0 ? `${c.produto} (${c.escolhas.join(', ')})` : c.produto)).join(' + ');
  const sem = (i.removidos ?? []).map((n) => `sem ${n}`).join(', ');
  return [i.peso ?? '', i.escolhas.join(', '), textoSabores, componentes, sem, i.observacao ? `Obs: ${i.observacao}` : '']
    .filter((t) => t !== '').join(' · ');
}

export const resumoDosItens = (p: PedidoDoQuadro): string => p.itens.map((i) => `${i.quantidade}x ${i.produto}`).join(' · ');

/** A etiqueta `QR`: o cliente fez o pedido pelo celular. */
export const EtiquetaQr = () => <span className="ped-selo ped-qr" title="Pedido feito pelo QR">QR</span>;

/** A etiqueta `Online`: a comanda veio da loja online (também no que o caixa lançou nela depois). */
export const EtiquetaOnline = () => <span className="ped-selo ped-online" title="Pedido feito pela loja online">Online</span>;

/** O status com o nome do tipo: "Saiu para entrega" na Entrega, "Pronto: retire na loja" na Retirada. */
export const rotuloDoPedido = (p: Pick<PedidoDoQuadro, 'tipo' | 'status'>): string => rotuloDoStatus(p.tipo, p.status);

/** Cartão de um pedido (lista e colunas): número, mesa/comanda, há quanto tempo e os itens. */
export function CartaoPedido({ pedido, agora, selecionado, aoEscolher, extra, arrastavel, aoArrastar }: {
  pedido: PedidoDoQuadro; agora: number; selecionado?: boolean; aoEscolher?: () => void; extra?: ReactNode;
  arrastavel?: boolean; aoArrastar?: () => void;
}) {
  return (
    <li className={`ped-cartao${selecionado ? ' selecionado' : ''}`} aria-label={`Pedido ${pedido.numero}`}
      draggable={arrastavel} onDragStart={(e) => {
        try { e.dataTransfer.setData('text/plain', pedido.loteId); } catch { /* sem dataTransfer */ }
        aoArrastar?.();
      }}>
      <button type="button" className="ped-cartao-corpo" aria-pressed={selecionado} onClick={aoEscolher}>
        <span className="ped-cartao-topo">
          <strong>{`Pedido ${pedido.numero}`}</strong>
          <span className="ped-apagado">{tempoDesde(pedido.criadoEm, agora)}</span>
        </span>
        <span className="ped-cartao-label">{pedido.label}{pedido.qr && <> <EtiquetaQr /></>}{pedido.online && <> <EtiquetaOnline /></>}</span>
        {(pedido.tipo === 'entrega' || pedido.tipo === 'retirada') && pedido.status !== 'cancelado' && (
          <span className={`ped-selo status-${pedido.status}`}>{rotuloDoPedido(pedido)}</span>
        )}
        <span className="ped-cartao-itens">{resumoDosItens(pedido)}</span>
      </button>
      {extra}
    </li>
  );
}
