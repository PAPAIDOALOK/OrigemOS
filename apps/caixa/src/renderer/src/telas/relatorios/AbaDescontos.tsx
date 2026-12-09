import { useState } from 'react';
import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { centesimosDe, dataHora, percentual, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

type Agrupar = 'nenhum' | 'motivo' | 'gerente';
const AGRUPAR: readonly { valor: Agrupar; rotulo: string }[] = [
  { valor: 'nenhum', rotulo: 'Nenhum' }, { valor: 'motivo', rotulo: 'Motivo' }, { valor: 'gerente', rotulo: 'Gerente' },
];

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Data' }, { rotulo: 'Venda' }, { rotulo: 'Item ou conta' }, { rotulo: 'Motivo' }, { rotulo: 'Quem pediu' },
  { rotulo: 'Gerente que liberou' }, { rotulo: 'Valor', tipo: 'dinheiro' },
];
const colunasDoGrupo = (rotulo: string): readonly Coluna[] => [{ rotulo }, { rotulo: 'Descontos', tipo: 'numero' }, { rotulo: 'Valor', tipo: 'dinheiro' }];

/**
 * Descontos dados nas vendas do período (os removidos não contam). Cards: Descontos dados, Vendas com desconto e % do
 * vendido. A tabela pode ser agrupada por motivo ou por gerente; o CSV e o PDF levam a tabela visível.
 */
export function AbaDescontos({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioDescontos(p), escolhido);
  const [agrupar, setAgrupar] = useState<Agrupar>('nenhum');
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { nomes, numeros } = dados;
  const pessoa = (id: string | null): string | null => (id === null ? null : nomes.pessoas[id] ?? id);
  const cards: CardRelatorio[] = [
    { rotulo: 'Descontos dados', valor: dinheiro(dados.totalCentavos) },
    { rotulo: 'Vendas com desconto', valor: String(dados.vendasComDesconto) },
    { rotulo: '% do vendido', valor: percentual(centesimosDe(dados.totalCentavos, dados.vendidoCentavos)), nota: `Vendido: ${dinheiro(dados.vendidoCentavos)}` },
  ];
  let tabela: DadosTabela;
  if (agrupar === 'motivo') {
    tabela = {
      titulo: 'Descontos por motivo', subtitulo: 'Do maior valor para o menor.', colunas: colunasDoGrupo('Motivo'), totalCentavos: dados.totalCentavos,
      linhas: dados.porMotivo.map((g) => [g.motivo, g.quantidade, g.valorCentavos]),
    };
  } else if (agrupar === 'gerente') {
    tabela = {
      titulo: 'Descontos por gerente', subtitulo: 'Quem liberou, do maior valor para o menor.', colunas: colunasDoGrupo('Gerente'),
      totalCentavos: dados.totalCentavos, linhas: dados.porGerente.map((g) => [pessoa(g.gerenteId), g.quantidade, g.valorCentavos]),
    };
  } else {
    tabela = {
      titulo: 'Descontos', subtitulo: 'Descontos das vendas do período, na ordem em que foram dados. Os removidos não contam.',
      colunas: COLUNAS, totalCentavos: dados.totalCentavos,
      linhas: dados.linhas.map((l) => [
        dataHora(l.criadoEm), numeros[l.comandaId] === undefined ? null : String(numeros[l.comandaId]),
        l.alvo === 'conta' ? 'Conta' : (l.produtoId === null ? null : nomes.produtos[l.produtoId] ?? l.produtoId),
        l.motivo, pessoa(l.pedidoPor), pessoa(l.gerenteId), l.valorCentavos,
      ]),
    };
  }
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <div className="rel-porta" role="group" aria-label="Agrupar por">
        <span className="rel-rotulo-filtro">Agrupar por:</span>
        {AGRUPAR.map((a) => (
          <button key={a.valor} type="button" className={`rel-chip${agrupar === a.valor ? ' ativa' : ''}`} aria-pressed={agrupar === a.valor}
            onClick={() => setAgrupar(a.valor)}>{a.rotulo}</button>
        ))}
      </div>
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <TabelaRelatorio tabela={tabela} />
    </div>
  );
}
