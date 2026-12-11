// Acompanhar o pedido online pelo código secreto do `#p=<codigo>`: consulta o `status_pedido` a cada 10 s até o fim
// (finalizado, cancelado ou recusado) e mostra os passos, o resumo e o pagamento.
import { useEffect, useState } from 'react';
import { rotuloDoStatus, type TipoOnline } from '@origem/core';
import { reais } from '@origem/ui';
import type { ApiOnline, StatusNuvem, StatusOnline } from './apiOnline';
import { NOME_FORMA } from './Finalizar';

export const INTERVALO_ONLINE_MS = 10_000;

const FINAIS: readonly StatusNuvem[] = ['finalizado', 'cancelado', 'recusado'];

/** O texto que o cliente vê para cada status da nuvem. */
export function textoDoStatus(s: Pick<StatusOnline, 'numero' | 'status' | 'tipo' | 'motivo'>): string {
  switch (s.status) {
    case 'novo':
    case 'recebido': return `Pedido ${s.numero} recebido`;
    case 'em_preparo': return 'Em preparo';
    case 'em_entrega': return rotuloDoStatus(s.tipo, 'em_entrega');
    case 'finalizado': return s.tipo === 'entrega' ? 'Entregue' : 'Retirado';
    case 'cancelado': return 'Cancelado';
    case 'recusado': return `A loja não conseguiu aceitar: ${s.motivo ?? ''}`.trim();
  }
}

/** Os passos do pedido, na ordem, e em qual ele está. */
function passos(numero: number, tipo: TipoOnline): { status: StatusNuvem; texto: string }[] {
  return (['recebido', 'em_preparo', 'em_entrega', 'finalizado'] as const).map((status) => ({ status, texto: textoDoStatus({ numero, status, tipo, motivo: null }) }));
}
const ORDEM: Record<StatusNuvem, number> = { novo: 0, recebido: 0, em_preparo: 1, em_entrega: 2, finalizado: 3, cancelado: -1, recusado: -1 };

export function AcompanharOnline({ api, codigo, numero, nomes, aoNovo }: {
  api: ApiOnline; codigo: string;
  /** o número que o `fazer_pedido` devolveu (mostra "Pedido N recebido" antes da primeira consulta) */
  numero: number | null;
  nomes: Map<string, string>; aoNovo: () => void;
}) {
  const [pedido, setPedido] = useState<StatusOnline | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const final = pedido !== null && FINAIS.includes(pedido.status);

  useEffect(() => {
    if (final || naoAchou) return;
    let vivo = true;
    async function consultar() {
      try {
        const r = await api.status(codigo);
        if (!vivo) return;
        if (r === null) setNaoAchou(true);
        else setPedido(r);
        setAviso(null);
      } catch (e) {
        if (vivo) setAviso(e instanceof Error ? e.message : 'Sem conexão');
      }
    }
    void consultar();
    const t = setInterval(() => void consultar(), INTERVALO_ONLINE_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [api, codigo, final, naoAchou]);

  if (naoAchou) {
    return (
      <section className="acompanhar">
        <h2>Pedido não encontrado</h2>
        <button type="button" className="primario" onClick={aoNovo}>Voltar ao cardápio</button>
      </section>
    );
  }
  if (!pedido) {
    return (
      <section className="acompanhar" aria-live="polite">
        <p className="status-pedido" role="status">{numero !== null ? `Pedido ${numero} recebido` : 'Carregando o pedido…'}</p>
        {aviso && <p className="aviso">{aviso}</p>}
      </section>
    );
  }

  const atual = ORDEM[pedido.status];
  const forma = NOME_FORMA(pedido.tipo)[pedido.pagamento.forma];
  const trocoTexto = pedido.pagamento.trocoParaCentavos !== null ? ` (troco para ${reais(pedido.pagamento.trocoParaCentavos)})` : '';
  return (
    <section className="acompanhar" aria-live="polite">
      <h2>Pedido {pedido.numero}</h2>
      <p className={`status-pedido status-${pedido.status}`} role="status">{textoDoStatus(pedido)}</p>
      {atual >= 0 && (
        <ol className="passos">
          {passos(pedido.numero, pedido.tipo).map((p, i) => (
            <li key={p.status} className={i < atual ? 'feito' : i === atual ? 'atual' : ''} aria-current={i === atual ? 'step' : undefined}>{p.texto}</li>
          ))}
        </ol>
      )}
      {aviso && <p className="aviso">{aviso}</p>}
      <div className="resumo">
        <ul className="resumo-itens">
          {pedido.itens.map((i, k) => (
            <li key={k}><span>{i.quantidade}x {nomes.get(i.produtoId) ?? i.nome ?? 'Item'}</span>{' '}
              {typeof i.precoVistoCentavos === 'number' && <span>{reais(i.precoVistoCentavos * i.quantidade)}</span>}</li>
          ))}
        </ul>
        <p className="resumo-linha"><span>Subtotal</span> <span>{reais(pedido.totalVistoCentavos)}</span></p>
        {pedido.tipo === 'entrega' && <p className="resumo-linha"><span>Taxa de entrega</span> <span>{reais(pedido.taxaCentavos)}</span></p>}
        <p className="resumo-linha resumo-total"><span>Total</span> <strong>{reais(pedido.totalVistoCentavos + pedido.taxaCentavos)}</strong></p>
        <p className="resumo-pagamento">Pagamento: {forma}{trocoTexto}</p>
      </div>
      {final && <button type="button" className="primario" onClick={aoNovo}>Fazer outro pedido</button>}
    </section>
  );
}
