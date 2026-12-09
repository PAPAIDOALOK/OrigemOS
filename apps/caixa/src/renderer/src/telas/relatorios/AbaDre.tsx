import type { Dre } from '@origem/core';
import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { centesimosDe, percentual, useRelatorio } from './dados';
import { dinheiro, textoCelula, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [{ rotulo: 'Linha' }, { rotulo: 'Valor', tipo: 'dinheiro' }, { rotulo: '% da receita líquida', tipo: 'percentual' }];
const NOTA = 'Despesas pelo que foi pago no período. Compras de mercadoria entram pelo CMV.';
const CONSUMO = 'Consumo interno (a custo)';

/** Uma linha do DRE: as deduções vêm negativas; `tipo` diz se é subtotal (negrito) ou o Resultado (verde ou vermelho). */
interface LinhaDre { rotulo: string; valorCentavos: number; centesimos: number | null; tipo: 'linha' | 'subtotal' | 'resultado' }

/** As linhas na ordem do DRE, com a % sobre a receita líquida (as deduções em módulo). */
export function linhasDoDre(d: Dre): LinhaDre[] {
  const liq = d.receitaLiquidaCentavos;
  const linha = (rotulo: string, valor: number): LinhaDre => ({ rotulo, valorCentavos: valor, centesimos: centesimosDe(Math.abs(valor), liq), tipo: 'linha' });
  const subtotal = (rotulo: string, valor: number, tipo: LinhaDre['tipo'] = 'subtotal'): LinhaDre =>
    ({ rotulo, valorCentavos: valor, centesimos: centesimosDe(valor, liq), tipo });
  return [
    linha('Receita bruta', d.receitaBrutaCentavos),
    linha('(−) Descontos', -d.descontosCentavos),
    subtotal('= Receita líquida', liq),
    linha('(−) CMV', -d.cmvCentavos),
    { ...subtotal('= Lucro bruto', d.lucroBrutoCentavos), centesimos: d.margemBrutaCentesimos },
    linha('(−) Taxas da maquininha (estimadas)', -d.taxasCentavos),
    ...d.despesas.map((x) => linha(`(−) ${x.categoria}`, -x.valorCentavos)),
    { ...subtotal('= Resultado', d.resultadoCentavos, 'resultado'), centesimos: d.resultadoCentesimos },
  ];
}

const corDoResultado = (c: number): string => (c < 0 ? 'rel-negativo' : c > 0 ? 'rel-positivo' : '');

/**
 * DRE sobre o vendido (regime de competência das vendas): Receita bruta − Descontos = Receita líquida − CMV = Lucro
 * bruto − Taxas − Despesas por categoria = Resultado (verde ou vermelho), cada linha com a % da receita líquida. O
 * consumo interno a custo aparece abaixo, só como informação.
 */
export function AbaDre({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioDre(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const linhas = linhasDoDre(dados);
  const cards: CardRelatorio[] = [
    { rotulo: 'Receita líquida', valor: dinheiro(dados.receitaLiquidaCentavos) },
    { rotulo: 'Lucro bruto', valor: dinheiro(dados.lucroBrutoCentavos), nota: `margem ${percentual(dados.margemBrutaCentesimos)}`,
      negativo: dados.lucroBrutoCentavos < 0 },
    { rotulo: 'Resultado', valor: dinheiro(dados.resultadoCentavos), nota: `${percentual(dados.resultadoCentesimos)} da receita líquida`,
      negativo: dados.resultadoCentavos < 0, positivo: dados.resultadoCentavos > 0 },
  ];
  const tabela: DadosTabela = {
    titulo: 'DRE', subtitulo: 'Sobre o vendido, pelas vendas fechadas no período.', colunas: COLUNAS, totalCentavos: dados.resultadoCentavos,
    linhas: [...linhas.map((l) => [l.rotulo, l.valorCentavos, l.centesimos]), [CONSUMO, dados.consumoInternoCustoCentavos, null]],
  };
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <section className="rel-tabela rel-dre" aria-label="DRE">
        <div className="rel-tabela-cabeca">
          <div>
            <h3>DRE</h3>
            <p>{tabela.subtitulo}</p>
          </div>
        </div>
        <div className="rel-rolagem">
          <table>
            <thead>
              <tr>{COLUNAS.map((c) => <th key={c.rotulo} className={c.tipo ? 'rel-num' : undefined}>{c.rotulo}</th>)}</tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.rotulo} className={l.tipo === 'linha' ? undefined : 'rel-dre-subtotal'}>
                  <td>{l.rotulo}</td>
                  <td className={['rel-num', l.tipo === 'resultado' ? corDoResultado(l.valorCentavos) : ''].filter(Boolean).join(' ')}>
                    {textoCelula(l.valorCentavos, 'dinheiro')}
                  </td>
                  <td className="rel-num">{percentual(l.centesimos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rel-dre-info">
          <span>{CONSUMO}</span>
          <strong>{dinheiro(dados.consumoInternoCustoCentavos)}</strong>
          <span className="rel-apagado">Só informação: não entra no resultado.</span>
        </div>
      </section>
      <p className="rel-apagado">{NOTA}</p>
    </div>
  );
}
