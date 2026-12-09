import { FORMAS_PAGAMENTO } from '@origem/core';
import { reais } from '@origem/ui';
import { ErroTela } from '../comum';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, NOME_FORMA, useRelatorio } from './dados';
import type { CardRelatorio, Coluna, DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

const COLUNAS: readonly Coluna[] = [
  { rotulo: 'Data e hora' }, { rotulo: 'Venda' }, { rotulo: 'Forma' }, { rotulo: 'Valor', tipo: 'dinheiro' },
  { rotulo: 'Troco', tipo: 'dinheiro' }, { rotulo: 'Quem recebeu' },
];

/**
 * Por forma de pagamento: um card por forma (valor e quantidade) e a tabela dos pagamentos das vendas. Estornados
 * aparecem riscados e não somam; o fiado não é dinheiro (entra quando o cliente paga).
 */
export function AbaPorForma({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioFormas(p), escolhido);
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { nomes } = dados;
  const cards: CardRelatorio[] = FORMAS_PAGAMENTO.map((f) => ({
    rotulo: NOME_FORMA[f], valor: reais(dados.formas[f].valorCentavos), nota: `${dados.formas[f].quantidade} pagamento(s)`,
    ...(f === 'fiado' ? { aviso: 'não é dinheiro: entra quando o cliente paga' } : {}),
  }));
  const { pagamentos } = dados;
  const tabela: DadosTabela = {
    titulo: 'Pagamentos', subtitulo: 'Os pagamentos das vendas, na ordem em que aconteceram. Estornados aparecem riscados e não somam.',
    colunas: COLUNAS,
    linhas: pagamentos.map((p) => [
      dataHora(p.criadoEm), String(p.numero),
      p.forma === 'fiado' && p.devedor?.tipo === 'cliente' ? `Fiado – ${nomes.clientes[p.devedor.id] ?? p.devedor.id}` : NOME_FORMA[p.forma],
      p.valorCentavos, p.trocoCentavos, nomes.pessoas[p.recebidoPor] ?? p.recebidoPor,
    ]),
    riscadas: pagamentos.map((p) => p.estornado),
    totalCentavos: pagamentos.reduce((t, p) => (p.estornado ? t : t + p.valorCentavos), 0),
  };
  return (
    <div className="rel-aba-conteudo">
      <Cards itens={cards} />
      <BarraExportar aba={aba} periodo={periodo} textoPeriodo={textoPeriodo} cards={cards} tabela={tabela} />
      <TabelaRelatorio tabela={tabela} />
    </div>
  );
}
