import type { ReactNode } from 'react';
import type { PeriodoEscolhido } from '@origem/core';
import { reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import { useRelatorio } from '../relatorios/dados';
import { SeletorPeriodo } from '../relatorios/SeletorPeriodo';
import { notaDoPeriodo, usePeriodoDoRelatorio } from './DesempenhoBalcao';
import { diaMes } from './pecas';

export const RODAPE_DESEMPENHO_ONLINE = 'Pedido feito pelo cartaz do balcão não entra nestes números: ele aparece em Catálogo › Catálogo do balcão.';
export const VAZIOS_ONLINE = {
  vendas: 'Nenhuma venda online no período.',
  vistos: 'Nenhum clique sem compra no período.',
  origem: 'Sem visitas no período. Mande o link.',
  pedidos: 'Nenhum pedido online ainda. Quando alguém comprar pela vitrine, aparece aqui.',
} as const;

const ICONES = {
  grafico: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  sacola: 'M5.5 8h13l-1 12h-11zM9 8V6a3 3 0 0 1 6 0v2',
  olho: 'M2 12c1.5-3.5 5.5-7 10-7s8.5 3.5 10 7c-1.5 3.5-5.5 7-10 7S3.5 15.5 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  pessoas: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M19 15a7 7 0 0 1 3 6',
} as const;

const NOMES_ORIGEM: Record<string, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram', qr: 'QR', direto: 'Direto', facebook: 'Facebook' };
/** "whatsapp" → "WhatsApp"; o que o dono inventar no link (`?de=folheto`) aparece com a inicial maiúscula */
export const nomeDaOrigem = (de: string): string => NOMES_ORIGEM[de] ?? (de ? de.charAt(0).toUpperCase() + de.slice(1) : 'Direto');

/** Todos os dias de `de` a `ate` ("AAAA-MM-DD", inclusive), para o gráfico mostrar também os dias sem pedido. */
export function diasEntre(de: string, ate: string): string[] {
  const dias: string[] = [];
  const fim = Date.parse(`${ate}T00:00:00Z`);
  for (let t = Date.parse(`${de}T00:00:00Z`); t <= fim && dias.length < 400; t += 24 * 3600_000) dias.push(new Date(t).toISOString().slice(0, 10));
  return dias;
}

/** Conversão como o cartão mostra: "10%" (uma casa só quando precisa); sem visita, não há o que dividir. */
export const textoConversao = (pedidos: number, visitas: number): string =>
  visitas > 0 ? `${((pedidos / visitas) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—';

function Quadro({ icone, titulo, nota, selo, children }: { icone: string; titulo: string; nota: string; selo?: string; children: ReactNode }) {
  return (
    <section className="mloja-quadro" aria-label={titulo}>
      <header><Traco d={icone} /><h3>{titulo}</h3><span className="mloja-apagado">{nota}</span>{selo && <span className="mloja-selo">{selo}</span>}</header>
      {children}
    </section>
  );
}

/**
 * Desempenho online com dados reais: visitas e origem vêm da nuvem (`visitasOnline`), o resto das comandas do caixa
 * (`desempenhoOnline`). Traz também os quadros "Mais vendidos online", "Vistos, mas não comprados" (em breve) e "De onde vieram".
 */
export function DesempenhoOnline({ escolhido, aoEscolher }: { escolhido: PeriodoEscolhido; aoEscolher: (p: PeriodoEscolhido) => void }) {
  const periodo = usePeriodoDoRelatorio(escolhido);
  const { dados, erro } = useRelatorio((p) => window.api.desempenhoOnline(p), escolhido);
  const { dados: visitas, erro: erroVisitas } = useRelatorio((p) => window.api.visitasOnline(p), escolhido);

  const dias = periodo ? diasEntre(periodo.diaDe, periodo.diaAte) : (dados?.porDia.map((d) => d.dia) ?? []);
  const centavosDoDia = new Map((dados?.porDia ?? []).map((d) => [d.dia, d.centavos]));
  const maximo = Math.max(1, ...centavosDoDia.values());
  const passo = dias.length > 14 ? Math.ceil(dias.length / 7) : 1;
  const totalVisitas = visitas?.total ?? 0;
  const origens = visitas?.porOrigem ?? [];

  return (
    <>
      <section className="mloja-bloco" aria-labelledby="mloja-online-desempenho">
        <div className="mloja-bloco-topo">
          <div className="mloja-titulo-com-icone">
            <Traco d={ICONES.grafico} />
            <h2 id="mloja-online-desempenho" className="mloja-bloco-titulo">Desempenho online</h2>
            <span className="mloja-bloco-sub">quem entrou, quem comprou, quanto deixou</span>
          </div>
          <SeletorPeriodo escolhido={escolhido} periodo={periodo} aoAplicar={aoEscolher} />
        </div>
        <ErroTela erro={erro ?? erroVisitas} />
        <div className="mloja-cards mloja-cards-6">
          <div className="mloja-card"><span className="mloja-card-rotulo">VISITAS</span><strong className="mloja-card-valor">{visitas ? visitas.total : '—'}</strong><span className="mloja-card-nota">sessões no período</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">PEDIDOS</span><strong className="mloja-card-valor">{dados ? dados.pedidos : '—'}</strong><span className="mloja-card-nota">sem os cancelados</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">FATURAMENTO ONLINE</span><strong className="mloja-card-valor mloja-destaque">{dados ? reais(dados.faturamentoCentavos) : '—'}</strong><span className="mloja-card-nota">{notaDoPeriodo(escolhido)}</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">TICKET MÉDIO</span><strong className="mloja-card-valor">{dados && dados.pedidos > 0 ? reais(dados.ticketMedioCentavos) : '—'}</strong><span className="mloja-card-nota">por pedido online</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">CONVERSÃO</span><strong className="mloja-card-valor">{dados && visitas ? textoConversao(dados.pedidos, visitas.total) : '—'}</strong><span className="mloja-card-nota">pedidos por visita</span></div>
          <div className="mloja-card"><span className="mloja-card-rotulo">CLIENTES QUE VOLTARAM</span><strong className="mloja-card-valor">{dados ? dados.clientesQueVoltaram : '—'}</strong><span className="mloja-card-nota">compraram 2 vezes ou mais</span></div>
        </div>
        <div className="mloja-grafico" role="img" aria-label="Faturamento online por dia">
          {dias.map((dia, k) => {
            const centavos = centavosDoDia.get(dia) ?? 0;
            return (
              <div key={dia} className="mloja-coluna" title={`${diaMes(dia)}: ${reais(centavos)}`}>
                <span className="mloja-barra-trilho"><span className="mloja-barra" style={{ height: `${(centavos / maximo) * 100}%` }} /></span>
                <span className="mloja-dia">{k % passo === 0 ? diaMes(dia) : ''}</span>
              </div>
            );
          })}
        </div>
        <p className="mloja-rodape">{RODAPE_DESEMPENHO_ONLINE}</p>
      </section>

      <div className="mloja-quadros">
        <Quadro icone={ICONES.sacola} titulo="Mais vendidos online" nota="no período">
          {dados && dados.maisVendidos.length > 0 ? (
            <ol className="mloja-ranking">
              {dados.maisVendidos.map((m) => <li key={m.nome}><span>{m.nome}</span><strong>{m.quantidade}</strong></li>)}
            </ol>
          ) : <p className="mloja-quadro-vazio">{VAZIOS_ONLINE.vendas}</p>}
        </Quadro>
        <Quadro icone={ICONES.olho} titulo="Vistos, mas não comprados" nota="oportunidade de promoção" selo="em breve">
          <p className="mloja-quadro-vazio">{VAZIOS_ONLINE.vistos}</p>
        </Quadro>
        <Quadro icone={ICONES.pessoas} titulo="De onde vieram" nota="sessões, sem identificar ninguém">
          {origens.length > 0 ? (
            <ol className="mloja-ranking">
              {origens.map((o) => (
                <li key={o.de}><span>{nomeDaOrigem(o.de)}</span><strong>{o.visitas}</strong><span className="mloja-apagado">{totalVisitas > 0 ? `${Math.round((o.visitas / totalVisitas) * 100)}%` : ''}</span></li>
              ))}
            </ol>
          ) : <p className="mloja-quadro-vazio">{VAZIOS_ONLINE.origem}</p>}
        </Quadro>
      </div>
    </>
  );
}
