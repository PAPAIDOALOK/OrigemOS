import type { ParcelaPrevista } from '@origem/core';
import { ErroTela } from '../comum';
import { NOME_ORIGEM } from '../financeiro/pecas';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataDoDia, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS_DIA: readonly Coluna[] = [
  { rotulo: 'Dia' }, { rotulo: 'Entradas', tipo: 'dinheiro' }, { rotulo: 'Saídas', tipo: 'dinheiro' },
  { rotulo: 'Saldo do dia', tipo: 'dinheiro' }, { rotulo: 'Saldo acumulado', tipo: 'dinheiro' },
];
const COLUNAS_PREVISTO: readonly Coluna[] = [
  { rotulo: 'Vencimento' }, { rotulo: 'Descrição' }, { rotulo: 'Categoria' }, { rotulo: 'Origem' }, { rotulo: 'Valor', tipo: 'dinheiro' },
];

const nomeDaOrigem = (o: string): string => (NOME_ORIGEM as Record<string, string>)[o] ?? o;

function tabelaPrevista(titulo: string, subtitulo: string, parcelas: readonly ParcelaPrevista[], totalCentavos: number): DadosTabela {
  return {
    titulo, subtitulo, colunas: COLUNAS_PREVISTO, totalCentavos,
    linhas: parcelas.map((p) => [dataDoDia(p.vencimento), p.descricao, p.categoria, nomeDaOrigem(p.origem), p.saldoCentavos]),
  };
}

/**
 * Fluxo de caixa: os cards Entradas · Saídas · Saldo do Financeiro (mesmas regras), a tabela por dia com o saldo
 * acumulado e o Previsto (A receber e A pagar que vencem no período e ainda estão em aberto). O CSV é a tabela por dia;
 * o PDF leva também as duas do Previsto.
 */
export function AbaFluxo({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioFluxoDeCaixa(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { resumo, dias, previsto } = dados;
  const cards: CardRelatorio[] = [
    { rotulo: 'Entradas', valor: dinheiro(resumo.entradasCentavos) },
    { rotulo: 'Saídas', valor: dinheiro(resumo.saidasCentavos) },
    { rotulo: 'Saldo', valor: dinheiro(resumo.saldoCentavos), negativo: resumo.saldoCentavos < 0 },
  ];
  const tabela: DadosTabela = {
    titulo: 'Fluxo por dia', subtitulo: 'Entradas e saídas do Financeiro em cada dia, com o saldo acumulado no período.',
    colunas: COLUNAS_DIA, totalCentavos: resumo.saldoCentavos,
    linhas: dias.map((d) => [dataDoDia(d.dia), d.entradasCentavos, d.saidasCentavos, d.saldoCentavos, d.acumuladoCentavos]),
  };
  const aReceber = tabelaPrevista('A receber', 'Em aberto, com vencimento no período.', previsto.aReceber, previsto.aReceberCentavos);
  const aPagar = tabelaPrevista('A pagar', 'Contas de fornecedor, do Financeiro e recorrentes em aberto, com vencimento no período.',
    previsto.aPagar, previsto.aPagarCentavos);
  const cardsPrevisto: CardRelatorio[] = [
    { rotulo: 'A receber', valor: dinheiro(previsto.aReceberCentavos) },
    { rotulo: 'A pagar', valor: dinheiro(previsto.aPagarCentavos) },
    { rotulo: 'Saldo previsto', valor: dinheiro(previsto.saldoCentavos), negativo: previsto.saldoCentavos < 0 },
  ];
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={[...cards, ...cardsPrevisto]} tabela={tabela}
        outras={[aReceber, aPagar]} />
      <TabelaRelatorio tabela={tabela} />
      <section className="rel-bloco" aria-labelledby="rel-previsto">
        <h3 id="rel-previsto" className="rel-bloco-titulo">Previsto</h3>
        <p className="rel-apagado">A receber e a pagar que vencem no período e ainda estão em aberto.</p>
        <Cards itens={cardsPrevisto} />
        <TabelaRelatorio tabela={aReceber} />
        <TabelaRelatorio tabela={aPagar} />
      </section>
    </div>
  );
}
