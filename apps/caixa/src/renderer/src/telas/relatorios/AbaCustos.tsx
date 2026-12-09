import { useState } from 'react';
import { nomeDaForma } from '@origem/core';
import { ErroTela } from '../comum';
import { NOME_ORIGEM } from '../financeiro/pecas';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, percentual, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Data' }, { rotulo: 'Categoria' }, { rotulo: 'Descrição' }, { rotulo: 'Origem' }, { rotulo: 'Forma' }, { rotulo: 'Valor', tipo: 'dinheiro' },
];

const nomeDaOrigem = (o: string): string => (NOME_ORIGEM as Record<string, string>)[o] ?? o;

/**
 * Central de custos: as saídas do período do Financeiro por categoria (as compras de fornecedor pagas entram como
 * "Mercadoria (compras)"), com uma barra e a % de cada uma. Clicar na categoria lista só os lançamentos dela (clicar de
 * novo volta a mostrar todos).
 */
export function AbaCustos({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioCentralDeCustos(p), escolhido);
  const [filtro, setFiltro] = useState<string | null>(null);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { categorias, totalCentavos } = dados;
  const escolhida = categorias.find((c) => c.categoria === filtro) ?? null;
  const lancamentos = (escolhida ? [escolhida] : categorias)
    .flatMap((c) => c.lancamentos.map((l) => ({ ...l, categoria: c.categoria })))
    .sort((a, b) => (a.em < b.em ? 1 : a.em > b.em ? -1 : 0));
  const cards: CardRelatorio[] = [
    { rotulo: 'Saídas', valor: dinheiro(totalCentavos), nota: 'O que saiu do Financeiro no período' },
    { rotulo: 'Categorias', valor: String(categorias.length) },
  ];
  const tabela: DadosTabela = {
    titulo: escolhida ? `Lançamentos – ${escolhida.categoria}` : 'Lançamentos',
    subtitulo: 'Saídas do Financeiro no período. Clique numa categoria para ver só os lançamentos dela.',
    colunas: COLUNAS, totalCentavos: escolhida ? escolhida.valorCentavos : totalCentavos,
    linhas: lancamentos.map((l) => [dataHora(l.em), l.categoria, l.descricao, nomeDaOrigem(l.origem), l.forma ? nomeDaForma(l.forma) : null, l.valorCentavos]),
  };
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <section className="rel-barras" aria-label="Por categoria">
        {categorias.length === 0 ? <p className="rel-vazio">Sem saídas no período.</p> : (
          <ul>
            {categorias.map((c) => {
              const ativa = c.categoria === filtro;
              return (
                <li key={c.categoria}>
                  <button type="button" className={`rel-barra${ativa ? ' ativa' : ''}`} aria-pressed={ativa}
                    onClick={() => setFiltro(ativa ? null : c.categoria)}>
                    <span className="rel-barra-nome">{c.categoria}</span>
                    <span className="rel-barra-trilho"><span className="rel-barra-valor" style={{ width: `${c.centesimos / 100}%` }} /></span>
                    <span className="rel-barra-pct">{percentual(c.centesimos)}</span>
                    <strong className="rel-barra-reais">{dinheiro(c.valorCentavos)}</strong>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <TabelaRelatorio tabela={tabela} />
    </div>
  );
}
