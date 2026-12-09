import type { TipoMovimento } from '@origem/core';
import { fmtNum } from '@origem/ui';
import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Data' }, { rotulo: 'Item' }, { rotulo: 'Tipo' }, { rotulo: 'Motivo' }, { rotulo: 'Quantidade' },
  { rotulo: 'Valor', tipo: 'dinheiro' }, { rotulo: 'Quem fez' },
];

const NOME_TIPO: Partial<Record<TipoMovimento, string>> = {
  perda: 'Perda', ajuste_contagem: 'Ajuste de contagem', abertura_garrafa: 'Abertura de garrafa',
};

/** Com sinal ("+3", "-2"); a garrafa aberta em ml ("+750 ml"). */
const quantidade = (q: number, aberta: boolean): string => `${q > 0 ? '+' : ''}${fmtNum(q)}${aberta ? ' ml' : ''}`;

/** "+ R$ 15,00" / "− R$ 7,00" / "R$ 0,00" */
const comSinal = (c: number): string => (c > 0 ? `+ ${dinheiro(c)}` : dinheiro(c));

/**
 * Ajustes de estoque do período: perdas (com o motivo), ajustes de contagem e aberturas de garrafa, com o valor pelo
 * custo médio e o aparelho que fez (o movimento não guarda a pessoa). Cards: Perdas e Ajustes de contagem (+/−).
 */
export function AbaAjustes({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioAjustes(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const cards: CardRelatorio[] = [
    { rotulo: 'Perdas', valor: dinheiro(dados.perdasCentavos), nota: 'pelo custo médio' },
    { rotulo: 'Ajustes de contagem', valor: comSinal(dados.ajustesContagemCentavos), nota: 'sobrou (+) ou faltou (−) na contagem',
      negativo: dados.ajustesContagemCentavos < 0 },
  ];
  const tabela: DadosTabela = {
    titulo: 'Ajustes de estoque', subtitulo: 'Perdas, ajustes de contagem e aberturas de garrafa do período. O valor é pelo custo médio.',
    colunas: COLUNAS, totalCentavos: null,
    linhas: dados.linhas.map((l) => [
      dataHora(l.em), l.nome, NOME_TIPO[l.tipo] ?? l.tipo, l.motivo, quantidade(l.quantidade, l.parte === 'aberta'), l.valorCentavos, l.aparelho,
    ]),
  };
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <TabelaRelatorio tabela={tabela} />
    </div>
  );
}
