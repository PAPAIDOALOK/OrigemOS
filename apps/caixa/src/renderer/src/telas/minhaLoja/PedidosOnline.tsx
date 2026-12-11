import { useCallback, useEffect, useState } from 'react';
import { FUSO_DA_LOJA, rotuloDoStatus } from '@origem/core';
import type { PedidoOnlineDaLoja } from '@origem/db';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import { VAZIOS_ONLINE } from './DesempenhoOnline';

const ICONE_SACOLA = 'M5.5 8h13l-1 12h-11zM9 8V6a3 3 0 0 1 6 0v2';
const ICONE_BUSCA = 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3';
/** a lista relê os pedidos a cada 10 s (o caixa puxa da nuvem nesse ritmo) */
export const RELER_PEDIDOS_ONLINE_MS = 10_000;

const hora = (iso: string): string => {
  const d = new Date(iso);
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleString('pt-BR', { timeZone: FUSO_DA_LOJA, ...o });
  return `${f({ day: '2-digit', month: '2-digit' })} ${f({ hour: '2-digit', minute: '2-digit', hour12: false })}`;
};
/** o dia da loja ("AAAA-MM-DD") de um instante */
const diaDaLojaDe = (d: Date): string => d.toLocaleDateString('en-CA', { timeZone: FUSO_DA_LOJA });
/** finalizado ou cancelado em um dia anterior: já saiu do quadro de hoje (o clique avisa) */
export const foraDoQuadro = (p: PedidoOnlineDaLoja, agora = new Date()): boolean =>
  (p.status === 'finalizado' || p.status === 'cancelado') && diaDaLojaDe(new Date(p.criadoEm)) < diaDaLojaDe(agora);
export const statusDoPedidoOnline = (p: PedidoOnlineDaLoja): string => (p.status === 'cancelado' ? 'Cancelado' : rotuloDoStatus(p.tipo, p.status));

/** "Pedidos online": os últimos 30 dias, do mais novo ao mais velho; clicar abre o pedido em Pedidos & Delivery. */
export function PedidosOnline({ aoAbrir }: { aoAbrir: (comandaId: string) => void }) {
  const [pedidos, setPedidos] = useState<PedidoOnlineDaLoja[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  const ler = useCallback(async () => {
    try {
      setPedidos(await window.api.pedidosOnline());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useEffect(() => {
    void ler();
    const t = setInterval(() => { if (!document.hidden) void ler(); }, RELER_PEDIDOS_ONLINE_MS);
    return () => clearInterval(t);
  }, [ler]);

  const q = busca.trim().toLowerCase();
  const mostrados = (pedidos ?? []).filter((p) => q === '' || p.nome.toLowerCase().includes(q) || String(p.numero) === q.replace(/^#/, ''));

  return (
    <section className="mloja-quadro" aria-label="Pedidos online">
      <header>
        <Traco d={ICONE_SACOLA} /><h3>Pedidos online</h3><span className="mloja-apagado">todo o histórico da vitrine</span>
        <span className="mloja-quadro-filtros">
          <span className="mloja-chip ativa">Todos</span>
          <label className="rel-busca"><Traco d={ICONE_BUSCA} />
            <input type="search" aria-label="Buscar pedido online" placeholder="nome ou nº" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
        </span>
      </header>
      <ErroTela erro={erro} />
      {mostrados.length === 0 ? (
        <p className="mloja-quadro-vazio">{pedidos !== null && pedidos.length > 0 ? 'Nenhum pedido com essa busca.' : VAZIOS_ONLINE.pedidos}</p>
      ) : (
        <ul className="mloja-pedidos-online">
          {mostrados.map((p) => (
            <li key={p.comandaId}>
              <button type="button" className={`mloja-pedido-online${foraDoQuadro(p) ? ' antigo' : ''}`} aria-label={`Abrir o pedido ${p.numero}`} onClick={() => aoAbrir(p.comandaId)}>
                <strong>#{p.numero}</strong>
                <span>{hora(p.criadoEm)}</span>
                <span className="mloja-pedido-cliente">{p.nome}</span>
                <span>{p.tipo === 'entrega' ? 'Entrega' : 'Retirada'}</span>
                <span className="mloja-pedido-total">{reais(p.totalCentavos)}</span>
                <span className="mloja-chip">{statusDoPedidoOnline(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
