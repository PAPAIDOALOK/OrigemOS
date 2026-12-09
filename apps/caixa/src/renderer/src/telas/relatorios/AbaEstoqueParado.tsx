import { fmtNum } from '@origem/ui';
import type { LinhaEstoqueParado } from '@origem/core';
import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Item' }, { rotulo: 'Saldo' }, { rotulo: 'Valor parado', tipo: 'dinheiro' }, { rotulo: 'Última venda' },
  { rotulo: 'Dias sem vender', tipo: 'numero' },
];

/** "4 un + 300 ml aberta" */
const textoDoSaldo = (l: LinhaEstoqueParado): string =>
  [l.saldo.principal > 0 ? `${fmtNum(l.saldo.principal)} ${l.unidade}` : '', l.saldo.abertaMl > 0 ? `${fmtNum(l.saldo.abertaMl)} ml aberta` : '']
    .filter(Boolean).join(' + ');

/**
 * Estoque parado: produtos e insumos com saldo que não tiveram saída por venda no período escolhido (o mesmo seletor
 * das outras abas), com o valor parado (saldo × custo médio), a última venda e os dias sem vender. Do maior valor para
 * o menor (a ordem vem do core).
 */
export function AbaEstoqueParado({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioEstoqueParado(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const cards: CardRelatorio[] = [
    { rotulo: 'R$ parado', valor: dinheiro(dados.paradoCentavos), nota: 'saldo × custo médio' },
    { rotulo: 'Itens parados', valor: String(dados.linhas.length) },
  ];
  const tabela: DadosTabela = {
    titulo: 'Estoque parado', subtitulo: 'Com saldo e sem saída por venda no período, do maior valor para o menor.',
    colunas: COLUNAS, totalCentavos: dados.paradoCentavos,
    linhas: dados.linhas.map((l) => [
      l.nome, textoDoSaldo(l), l.valorCentavos, l.ultimaVendaEm === null ? 'Nunca vendeu' : dataHora(l.ultimaVendaEm), l.diasSemVender,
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
