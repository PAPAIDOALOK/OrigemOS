import { FORMAS_PAGAMENTO } from '@origem/core';
import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, NOME_FORMA, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Operador' }, { rotulo: 'Abriu' }, { rotulo: 'Fechou' }, { rotulo: 'Vendas', tipo: 'numero' },
  ...FORMAS_PAGAMENTO.map((f): Coluna => ({ rotulo: NOME_FORMA[f], tipo: 'dinheiro' })),
  { rotulo: 'Sangrias', tipo: 'dinheiro' }, { rotulo: 'Suprimentos', tipo: 'dinheiro' }, { rotulo: 'Esperado', tipo: 'dinheiro' },
  { rotulo: 'Contado', tipo: 'dinheiro' }, { rotulo: 'Diferença', tipo: 'dinheiro' },
];

/** O caixa ainda aberto não fechou, não foi contado e não tem diferença. */
const ABERTO = 'aberto';

/**
 * Operador de caixa (`resumoSessao`): uma linha por abertura de caixa no período, com as formas, sangrias, suprimentos,
 * o esperado em dinheiro, o contado e a diferença (em vermelho quando faltou). Cards: Caixas abertos, Vendido e
 * Diferença total.
 */
export function AbaOperador({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioOperadores(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { linhas, nomes } = dados;
  const cards: CardRelatorio[] = [
    { rotulo: 'Caixas abertos', valor: String(dados.caixasAbertos) },
    { rotulo: 'Vendido', valor: dinheiro(dados.vendidoCentavos) },
    { rotulo: 'Diferença total', valor: dinheiro(dados.diferencaTotalCentavos), negativo: dados.diferencaTotalCentavos < 0 },
  ];
  const tabela: DadosTabela = {
    titulo: 'Caixas', subtitulo: 'Uma linha por abertura de caixa no período. Diferença em vermelho quando faltou dinheiro.'
      + ' Fiado inclui consumo da casa e da equipe.',
    colunas: COLUNAS, totalCentavos: dados.vendidoCentavos,
    linhas: linhas.map((l) => [
      nomes.pessoas[l.operadorId] ?? l.operadorId, dataHora(l.abertaEm), l.fechadaEm === null ? ABERTO : dataHora(l.fechadaEm), l.vendas,
      ...FORMAS_PAGAMENTO.map((f) => l.porForma[f]),
      l.sangriasCentavos, l.suprimentosCentavos, l.esperadoDinheiroCentavos,
      l.fechadaEm === null || l.contadoDinheiroCentavos === null ? ABERTO : l.contadoDinheiroCentavos,
      l.fechadaEm === null || l.diferencaCentavos === null ? ABERTO : l.diferencaCentavos,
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
