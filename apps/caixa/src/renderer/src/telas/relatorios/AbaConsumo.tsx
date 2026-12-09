import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Data' }, { rotulo: 'Consumo' }, { rotulo: 'Itens' }, { rotulo: 'Quem consumiu' }, { rotulo: 'Quem liberou' },
  { rotulo: 'Ao preço', tipo: 'dinheiro' }, { rotulo: 'Ao custo', tipo: 'dinheiro' },
];

/**
 * Consumo interno: o que foi pago como consumo da casa (devedor loja) ou da equipe (com a pessoa), com os itens, quem
 * consumiu, quem liberou (o gerente; sem ele, quem lançou) e o valor ao preço e ao custo. Cards: Casa e Equipe.
 */
export function AbaConsumo({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioConsumoInterno(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { nomes } = dados;
  const pessoa = (id: string): string => nomes.pessoas[id] ?? id;
  const custo = dados.linhas.reduce((t, l) => t + l.custoCentavos, 0);
  const cards: CardRelatorio[] = [
    { rotulo: 'Casa', valor: dinheiro(dados.casaCentavos), nota: 'ao preço de venda' },
    { rotulo: 'Equipe', valor: dinheiro(dados.equipeCentavos), nota: 'ao preço de venda' },
    { rotulo: 'Ao custo', valor: dinheiro(custo), nota: 'o que custou para a loja' },
  ];
  const tabela: DadosTabela = {
    titulo: 'Consumo interno', subtitulo: 'O que foi pago como consumo da casa ou da equipe, ao preço de venda e ao custo.',
    colunas: COLUNAS, totalCentavos: dados.casaCentavos + dados.equipeCentavos,
    linhas: dados.linhas.map((l) => [
      dataHora(l.criadoEm), l.tipo === 'casa' ? 'Casa' : 'Equipe',
      l.itens.length === 0 ? null : l.itens.map((i) => `${i.quantidade}× ${i.produtoId === null ? '?' : nomes.produtos[i.produtoId] ?? i.produtoId}`).join(', '),
      l.tipo === 'casa' || l.pessoaId === null ? 'Casa' : pessoa(l.pessoaId),
      pessoa(l.gerenteId ?? l.registradoPor), l.valorCentavos, l.custoCentavos,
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
