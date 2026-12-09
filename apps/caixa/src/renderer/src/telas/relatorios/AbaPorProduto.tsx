import { useState } from 'react';
import { normalize } from '@origem/core';
import { fmtNum, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { percentual, useRelatorio } from './dados';
import type { CardRelatorio, Coluna, DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Produto' }, { rotulo: 'Categoria' }, { rotulo: 'Unidades', tipo: 'numero' }, { rotulo: 'Vendido', tipo: 'dinheiro' },
  { rotulo: 'Custo', tipo: 'dinheiro' }, { rotulo: 'Margem', tipo: 'dinheiro' }, { rotulo: 'Margem %', tipo: 'percentual' },
];

/** Vendas por produto: cards, a busca por nome e a tabela do mais vendido ao menos (o cálculo de Métricas). */
export function AbaPorProduto({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioPorProduto(p), escolhido);
  const [busca, setBusca] = useState('');
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { resumo } = dados;
  const alvo = normalize(busca.trim());
  const visiveis = alvo === '' ? dados.produtos : dados.produtos.filter((p) => normalize(p.nome).includes(alvo));
  const margem = resumo.vendidoCentavos === 0 ? null : Math.round((resumo.margemCentavos * 10000) / resumo.vendidoCentavos);
  const cards: CardRelatorio[] = [
    { rotulo: 'Produtos vendidos', valor: fmtNum(resumo.produtos) },
    { rotulo: 'Unidades', valor: fmtNum(resumo.unidades), nota: 'o pacote conta as unidades dele' },
    { rotulo: 'Vendido', valor: reais(resumo.vendidoCentavos) },
    { rotulo: 'Margem', valor: reais(resumo.margemCentavos), nota: margem === null ? 'sem vendas no período' : `${percentual(margem)} do vendido` },
  ];
  const tabela: DadosTabela = {
    titulo: 'Vendas por produto', subtitulo: 'Do mais vendido para o menos vendido. Custo pelo custo médio do estoque.', colunas: COLUNAS,
    linhas: visiveis.map((p) => [p.nome, p.categoria || null, p.unidades, p.vendidoCentavos, p.custoCentavos, p.margemCentavos, p.margemCentesimos]),
    totalCentavos: visiveis.reduce((t, p) => t + p.vendidoCentavos, 0),
  };
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <label className="rel-busca">
        <Traco d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3" />
        <input type="search" placeholder="Buscar produto" aria-label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <TabelaRelatorio tabela={tabela} />
    </div>
  );
}
