import { useEffect, useState } from 'react';
import type { PeriodoEscolhido, PeriodoRelatorio } from '@origem/core';
import { reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { useRelatorio } from '../relatorios/dados';
import { nomeDoPeriodo, SeletorPeriodo } from '../relatorios/SeletorPeriodo';
import { Traco } from '../financeiro/pecas';
import { diaMes } from './pecas';

/** O período padrão do desempenho (o do print). */
export const PERIODO_PADRAO_BALCAO: PeriodoEscolhido = 'ultimos_7';
const ICONE_QR = 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v7M14 20h3';
export const RODAPE_DESEMPENHO = 'Quantas pessoas escanearam o cartaz sem pedir ainda não é contado. Pedido com entrega aparece em Pedidos & Delivery › Loja online.';

/** "nos últimos 7 dias"; os outros períodos, pelo nome ("Este mês"). */
export const notaDoPeriodo = (p: PeriodoEscolhido): string => {
  const nome = nomeDoPeriodo(p);
  return nome.startsWith('Últimos') ? `nos ${nome.toLowerCase()}` : nome;
};

/** O período do relatório (datas resolvidas no dia da loja) para o `SeletorPeriodo`; null enquanto carrega. */
export function usePeriodoDoRelatorio(escolhido: PeriodoEscolhido): PeriodoRelatorio | null {
  const [periodo, setPeriodo] = useState<PeriodoRelatorio | null>(null);
  const chave = JSON.stringify(escolhido);
  useEffect(() => {
    let vivo = true;
    setPeriodo(null);
    Promise.resolve().then(() => window.api.relatorioPeriodo(JSON.parse(chave) as PeriodoEscolhido))
      .then((p) => { if (vivo) setPeriodo(p); }, () => {});
    return () => { vivo = false; };
  }, [chave]);
  return periodo;
}

/**
 * Desempenho do balcão ("quem escaneou o cartaz e pediu"): o seletor de período dos Relatórios (padrão Últimos 7 dias),
 * os cards (PEDIDOS, FATURAMENTO, TICKET MÉDIO e PEDIDOS NAS MESAS), as barras por dia e o rodapé do print.
 */
export function DesempenhoBalcao() {
  const [escolhido, setEscolhido] = useState<PeriodoEscolhido>(PERIODO_PADRAO_BALCAO);
  const periodo = usePeriodoDoRelatorio(escolhido);
  const { dados, erro } = useRelatorio((p) => window.api.desempenhoBalcao(p), escolhido);
  const maximo = Math.max(1, ...(dados?.porDia.map((d) => d.pedidos) ?? []));
  const passo = dados && dados.porDia.length > 14 ? Math.ceil(dados.porDia.length / 7) : 1;

  return (
    <section className="mloja-bloco" aria-labelledby="mloja-desempenho-titulo">
      <div className="mloja-bloco-topo">
        <div className="mloja-titulo-com-icone">
          <Traco d={ICONE_QR} />
          <h2 id="mloja-desempenho-titulo" className="mloja-bloco-titulo">Desempenho do balcão</h2>
          <span className="mloja-bloco-sub">quem escaneou o cartaz e pediu</span>
        </div>
        <SeletorPeriodo escolhido={escolhido} periodo={periodo} aoAplicar={setEscolhido} />
      </div>
      <ErroTela erro={erro} />
      <div className="mloja-cards">
        <div className="mloja-card">
          <span className="mloja-card-rotulo">PEDIDOS</span>
          <strong className="mloja-card-valor">{dados ? dados.pedidos : '—'}</strong>
          <span className="mloja-card-nota">{dados ? `${dados.retirados} retirados` : ''}</span>
        </div>
        <div className="mloja-card">
          <span className="mloja-card-rotulo">FATURAMENTO</span>
          <strong className="mloja-card-valor mloja-destaque">{dados ? reais(dados.faturamentoCentavos) : '—'}</strong>
          <span className="mloja-card-nota">{notaDoPeriodo(escolhido)}</span>
        </div>
        <div className="mloja-card">
          <span className="mloja-card-rotulo">TICKET MÉDIO</span>
          <strong className="mloja-card-valor">{dados?.ticketCentavos != null ? reais(dados.ticketCentavos) : '—'}</strong>
          <span className="mloja-card-nota">por pedido do cartaz</span>
        </div>
        <div className="mloja-card">
          <span className="mloja-card-rotulo">PEDIDOS NAS MESAS</span>
          <strong className="mloja-card-valor">{dados ? dados.mesas.pedidos : '—'}</strong>
          <span className="mloja-card-nota">{dados ? reais(dados.mesas.centavos) : ''}</span>
        </div>
      </div>
      <div className="mloja-grafico" role="img" aria-label="Pedidos do balcão por dia">
        {(dados?.porDia ?? []).map((d, k) => (
          <div key={d.dia} className="mloja-coluna" title={`${diaMes(d.dia)}: ${d.pedidos} pedido(s), ${reais(d.centavos)}`}>
            <span className="mloja-barra-trilho"><span className="mloja-barra" style={{ height: `${(d.pedidos / maximo) * 100}%` }} /></span>
            <span className="mloja-dia">{k % passo === 0 ? diaMes(d.dia) : ''}</span>
          </div>
        ))}
      </div>
      <p className="mloja-rodape">{RODAPE_DESEMPENHO}</p>
    </section>
  );
}
