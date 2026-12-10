import { useRef, useState } from 'react';
import type { PeriodoEscolhido } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { MinhaLojaDados } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import { nomeDoPeriodo, SeletorPeriodo } from '../relatorios/SeletorPeriodo';
import { CatalogoDaLoja } from './CatalogoBalcao';
import { PERIODO_PADRAO_BALCAO, usePeriodoDoRelatorio } from './DesempenhoBalcao';
import { PedidoMinimo } from './PedidoMinimo';
import { Interruptor } from './pecas';

export const TEXTO_TOPO_ONLINE = 'Na sacola, no cartão que vai junto do pedido, na porta e no story. Quem aponta a câmera vê o seu catálogo com preço online e pede com entrega.';
export const MSG_QR_ONLINE = 'Disponível quando a loja online entrar no ar';
export const RODAPE_DESEMPENHO_ONLINE = 'Pedido feito pelo cartaz do balcão não entra nestes números: ele aparece em Catálogo › Catálogo do balcão.';
export const VAZIOS_ONLINE = {
  vendas: 'Nenhuma venda online no período.',
  vistos: 'Nenhum clique sem compra no período.',
  origem: 'Sem visitas no período. Mande o link.',
  pedidos: 'Nenhum pedido online ainda. Quando alguém comprar pela vitrine, aparece aqui.',
} as const;

const ICONES = {
  entregador: 'M5.5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 17.5 9 9h5l2 4.5M8 6h3',
  esgotados: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A9.8 9.8 0 0 1 12 5c5 0 9 4.5 10 7a12 12 0 0 1-3 4.3M6.1 6.1A12 12 0 0 0 2 12c1 2.5 5 7 10 7a9.7 9.7 0 0 0 4-.9',
  minimo: 'M3 7h18v13H3zM8 7V4h8v3M3 13h18',
  taxa: 'M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  grafico: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  sacola: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  olho: 'M2 12c1.5-3.5 5.5-7 10-7s8.5 3.5 10 7c-1.5 3.5-5.5 7-10 7S3.5 15.5 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  pessoas: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M19 15a7 7 0 0 1 3 6',
  seta: 'M9 18l6-6-6-6',
  busca: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
} as const;

const notaDoPeriodo = (p: PeriodoEscolhido): string => {
  const nome = nomeDoPeriodo(p);
  return nome.startsWith('Últimos') ? `nos ${nome.toLowerCase()}` : nome;
};

/** Um cartão de configuração (o do print): ícone, título, a linha de baixo e a seta (ou o interruptor). */
function CartaoConfig({ icone, titulo, nota, aoAbrir, interruptor }: {
  icone: string; titulo: string; nota: string; aoAbrir?: () => void; interruptor?: { ligado: boolean; aoMudar: (v: boolean) => void };
}) {
  const miolo = (
    <>
      <span className="mloja-cartao-icone"><Traco d={icone} /></span>
      <span className="mloja-cartao-texto"><strong>{titulo}</strong><span className="mloja-apagado">{nota}</span></span>
    </>
  );
  return interruptor ? (
    <div className="mloja-cartao">
      {miolo}
      <Interruptor ligado={interruptor.ligado} nome={titulo} aoMudar={interruptor.aoMudar} />
    </div>
  ) : (
    <button type="button" className="mloja-cartao" onClick={aoAbrir}>{miolo}<span className="mloja-cartao-seta"><Traco d={ICONES.seta} /></span></button>
  );
}

/** Um quadro de baixo: título, a nota e o vazio literal do print (ainda sem dados: a loja online não está no ar). */
function QuadroVazio({ icone, titulo, nota, vazio }: { icone: string; titulo: string; nota: string; vazio: string }) {
  return (
    <section className="mloja-quadro" aria-label={titulo}>
      <header><Traco d={icone} /><h3>{titulo}</h3><span className="mloja-apagado">{nota}</span></header>
      <p className="mloja-quadro-vazio">{vazio}</p>
    </section>
  );
}

/**
 * A aba Loja online (print do 360giro, na paleta do Origem), sem ir ao ar: o topo, os cartões de configuração (entregadores,
 * esgotados, pedido mínimo, taxa e área), o desempenho (tudo zerado), os quadros vazios e o catálogo com o "no ar" de cada
 * produto, gravado separado do balcão.
 */
export function AbaLojaOnline({ dados, recarregar, aoAbrirTaxa, aoAbrirModulo }: {
  dados: MinhaLojaDados; recarregar: () => Promise<void>; aoAbrirTaxa: () => void; aoAbrirModulo: (id: 'equipe' | 'promocoes') => void;
}) {
  const { pedidoMinimoCentavos, mostrarEsgotados, entrega } = dados.config.online;
  const [janela, setJanela] = useState<'minimo' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<PeriodoEscolhido>(PERIODO_PADRAO_BALCAO);
  const periodo = usePeriodoDoRelatorio(escolhido);
  const esgotadosId = useRef(crypto.randomUUID());

  async function gravarEsgotados(valor: boolean) {
    setErro(null);
    try {
      await window.api.configurarMinhaLoja({ configId: esgotadosId.current, parcial: { online: { mostrarEsgotados: valor } } });
      esgotadosId.current = crypto.randomUUID();
      await recarregar();
    } catch (e) {
      esgotadosId.current = crypto.randomUUID();
      setErro(msgErro(e));
    }
  }
  const salvouMinimo = async () => { setJanela(null); await recarregar(); };
  const notaTaxa = !entrega.taxaDefinida ? 'Taxa ainda não definida'
    : `Raio de ${String(entrega.raioKm).replace('.', ',')} km · ${entrega.modo === 'faixa' ? (entrega.faixas.length ? `${entrega.faixas.length} faixa(s)` : 'entrega grátis') : `fixa ${reais(entrega.fixaCentavos)} + ${reais(entrega.porKmCentavos)} por km`}`;

  return (
    <div className="mloja-aba">
      <section className="mloja-bloco mloja-destaque-bloco" aria-labelledby="mloja-online-titulo">
        <div className="mloja-qr-texto">
          <span className="mloja-eyebrow">LOJA ONLINE · ORIGEM PORÇÕES</span>
          <h2 id="mloja-online-titulo" className="mloja-qr-titulo">Mande este QR e o cliente recebe em casa</h2>
          <p className="mloja-qr-paragrafo">{TEXTO_TOPO_ONLINE}</p>
          <div className="mloja-cartoes">
            <CartaoConfig icone={ICONES.entregador} titulo="Cadastrar entregadores" nota="Quem faz as entregas fica na Equipe" aoAbrir={() => aoAbrirModulo('equipe')} />
            <CartaoConfig icone={ICONES.esgotados} titulo="Mostrar esgotados"
              nota={mostrarEsgotados ? 'Ligado: o zerado aparece como esgotado' : 'Desligado: o zerado some da loja'}
              interruptor={{ ligado: mostrarEsgotados, aoMudar: (v) => void gravarEsgotados(v) }} />
            <CartaoConfig icone={ICONES.minimo} titulo="Pedido mínimo"
              nota={pedidoMinimoCentavos > 0 ? `Mínimo ${reais(pedidoMinimoCentavos)} em produtos` : 'Sem mínimo · qualquer valor entra'} aoAbrir={() => setJanela('minimo')} />
            <CartaoConfig icone={ICONES.taxa} titulo="Taxa e área de entrega" nota={notaTaxa} aoAbrir={aoAbrirTaxa} />
          </div>
          <ErroTela erro={erro} />
        </div>
        <div className="mloja-folha mloja-folha-online">
          <p className="mloja-folha-vazio">{MSG_QR_ONLINE}</p>
        </div>
      </section>

      <section className="mloja-bloco" aria-labelledby="mloja-online-desempenho">
        <div className="mloja-bloco-topo">
          <div className="mloja-titulo-com-icone">
            <Traco d={ICONES.grafico} />
            <h2 id="mloja-online-desempenho" className="mloja-bloco-titulo">Desempenho online</h2>
            <span className="mloja-bloco-sub">quem entrou, quem comprou, quanto deixou</span>
          </div>
          <SeletorPeriodo escolhido={escolhido} periodo={periodo} aoAplicar={setEscolhido} />
        </div>
        <div className="mloja-cards mloja-cards-6">
          <div className="mloja-card"><span className="mloja-card-rotulo">VISITAS</span><strong className="mloja-card-valor">0</strong><span className="mloja-card-nota">0 pessoas diferentes</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">PEDIDOS</span><strong className="mloja-card-valor">0</strong><span className="mloja-card-nota">0 entregues</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">FATURAMENTO ONLINE</span><strong className="mloja-card-valor mloja-destaque">{reais(0)}</strong><span className="mloja-card-nota">{notaDoPeriodo(escolhido)}</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">TICKET MÉDIO</span><strong className="mloja-card-valor">—</strong><span className="mloja-card-nota">por pedido online</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">CONVERSÃO</span><strong className="mloja-card-valor">—</strong><span className="mloja-card-nota">pedidos por visita</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">CLIENTES QUE VOLTARAM</span><strong className="mloja-card-valor">0</strong><span className="mloja-card-nota">compraram 2 vezes ou mais</span></div>
        </div>
        <div className="mloja-grafico mloja-grafico-vazio" role="img" aria-label="Pedidos online por dia: nenhum no período" />
        <p className="mloja-rodape">{RODAPE_DESEMPENHO_ONLINE}</p>
      </section>

      <div className="mloja-quadros">
        <QuadroVazio icone={ICONES.sacola} titulo="Mais vendidos online" nota="no período" vazio={VAZIOS_ONLINE.vendas} />
        <QuadroVazio icone={ICONES.olho} titulo="Vistos, mas não comprados" nota="oportunidade de promoção" vazio={VAZIOS_ONLINE.vistos} />
        <QuadroVazio icone={ICONES.pessoas} titulo="De onde vieram" nota="sessões, sem identificar ninguém" vazio={VAZIOS_ONLINE.origem} />
      </div>

      <section className="mloja-quadro" aria-label="Pedidos online">
        <header>
          <Traco d={ICONES.sacola} /><h3>Pedidos online</h3><span className="mloja-apagado">todo o histórico da vitrine</span>
          <span className="mloja-quadro-filtros">
            <span className="mloja-chip ativa">Todos</span>
            <label className="rel-busca"><Traco d={ICONES.busca} /><input type="search" aria-label="Buscar pedido online" placeholder="nome, telefone ou nº" disabled /></label>
          </span>
        </header>
        <p className="mloja-quadro-vazio">{VAZIOS_ONLINE.pedidos}</p>
      </section>

      <CatalogoDaLoja modo="online" aoCriarPromocao={() => aoAbrirModulo('promocoes')} />

      {janela === 'minimo' && <PedidoMinimo centavos={pedidoMinimoCentavos} aoSalvar={salvouMinimo} aoFechar={() => setJanela(null)} />}
    </div>
  );
}
