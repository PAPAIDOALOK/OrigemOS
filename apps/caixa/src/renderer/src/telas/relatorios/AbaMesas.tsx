import { useId, useState, type ReactNode } from 'react';
import type { LinhaGarcom, Salao } from '@origem/core';
import type { RelatorioMesas } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco } from '../financeiro/pecas';
import type { PropsAba } from './Abas';
import { Cards } from './Cards';
import { dataHora, tempo, useRelatorio } from './dados';
import { dinheiro, type CardRelatorio, type Coluna, type DadosTabela } from './exportar';
import { BarraExportar, TabelaRelatorio } from './TabelaRelatorio';

type Vista = 'salao' | 'garcons';

const TALHERES = 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2 1-3 4-3 7h3';
const CLOCHE = 'M3 18h18M5 18a7 7 0 0 1 14 0M12 9V7M10 7h4';

const SUBCARTOES: readonly { vista: Vista; titulo: string; texto: string; icone: string }[] = [
  { vista: 'salao', titulo: 'Salão', texto: 'Os três tempos, o giro e o pico', icone: TALHERES },
  { vista: 'garcons', titulo: 'Garçons', texto: 'Quem lançou, levou, fechou', icone: CLOCHE },
];

const RITMO_TEXTO = 'é o tempo médio entre um pedido e o seguinte da mesma mesa. Ritmo que cai no meio do jantar costuma ser mesa '
  + 'esperando alguém passar, não cliente satisfeito.';

/** GIRO com uma casa decimal ("1,5"); sem mesa, "—". */
const giro = (g: number | null): string => (g === null ? '—' : g.toFixed(1).replace('.', ','));
/** 20 → "20h"; 9 → "09h" */
const horaCheia = (h: number): string => `${String(h).padStart(2, '0')}h`;

const COLUNAS_PRATO: readonly Coluna[] = [
  { rotulo: 'Mesa' }, { rotulo: 'Nº cozinha', tipo: 'numero' }, { rotulo: 'Itens' }, { rotulo: 'Pronto' }, { rotulo: 'Esperou' },
];
const COLUNAS_CANCELADO: readonly Coluna[] = [
  { rotulo: 'Item' }, { rotulo: 'Mesa' }, { rotulo: 'Motivo' }, { rotulo: 'Gerente' }, { rotulo: 'Valor', tipo: 'dinheiro' },
];
const COLUNAS_GARCONS: readonly Coluna[] = [
  { rotulo: 'Pessoa' }, { rotulo: 'Itens lançados', tipo: 'numero' }, { rotulo: 'Lançado', tipo: 'dinheiro' },
  { rotulo: 'Pedidos levados', tipo: 'numero' }, { rotulo: 'Comandas fechadas', tipo: 'numero' }, { rotulo: 'Valor fechado', tipo: 'dinheiro' },
];

type NomesRelatorio = RelatorioMesas['nomes'];

function montarSalao(s: Salao, nomes: NomesRelatorio) {
  const mesa = (id: string | null): string => (id === null ? '—' : `Mesa ${nomes.mesas[id] ?? id}`);
  const produto = (id: string, q: number): string => `${q}× ${nomes.produtos[id] ?? id}`;
  const tempos: CardRelatorio[] = [
    { rotulo: 'COZINHA', valor: tempo(s.tempos.cozinhaMinutos), nota: 'pedido até pronto' },
    { rotulo: 'BALCÃO', valor: tempo(s.tempos.balcaoMinutos), nota: 'pronto até a mesa' },
    { rotulo: 'MESA', valor: tempo(s.tempos.mesaMinutos), nota: 'abriu até fechar' },
  ];
  const movimento: CardRelatorio[] = [
    { rotulo: 'MESAS', valor: String(s.movimento.mesas) },
    { rotulo: 'CLIENTES', valor: String(s.movimento.clientes) },
    { rotulo: 'GIRO', valor: giro(s.movimento.giro), nota: 'por mesa no período' },
    { rotulo: 'GIRADO', valor: dinheiro(s.movimento.giradoCentavos) },
  ];
  const pratos: DadosTabela = {
    titulo: 'Prato esperando no balcão', subtitulo: 'Pratos prontos que levaram mais de 10 minutos até a mesa.',
    colunas: COLUNAS_PRATO, totalCentavos: null,
    linhas: s.pratosEsperando.map((p) => [
      mesa(p.mesaId), p.numeroCozinha, p.itens.map((i) => produto(i.produtoId, i.quantidade)).join(', '), dataHora(p.prontoEm), tempo(p.esperaMinutos),
    ]),
  };
  const cancelados: DadosTabela = {
    titulo: 'Cancelado depois de pronto', subtitulo: 'Itens cancelados quando o prato já estava pronto.',
    colunas: COLUNAS_CANCELADO, totalCentavos: s.canceladosDepoisDePronto.reduce((t, c) => t + c.valorCentavos, 0),
    linhas: s.canceladosDepoisDePronto.map((c) => [
      produto(c.produtoId, c.quantidade), mesa(c.mesaId), c.motivo, c.gerenteId === null ? '—' : nomes.pessoas[c.gerenteId] ?? c.gerenteId,
      c.valorCentavos,
    ]),
  };
  return { tempos, movimento, ritmo: { rotulo: 'RITMO DA MESA', valor: tempo(s.ritmoMinutos) } satisfies CardRelatorio, pratos, cancelados };
}

function montarGarcons(linhas: readonly LinhaGarcom[], nomes: NomesRelatorio): DadosTabela {
  return {
    titulo: 'Garçons', subtitulo: 'Quem lançou, levou, fechou: uma linha por pessoa.', colunas: COLUNAS_GARCONS,
    totalCentavos: linhas.reduce((t, l) => t + l.fechadoCentavos, 0),
    linhas: linhas.map((l) => [
      nomes.pessoas[l.pessoaId] ?? l.pessoaId, l.itensUnidades, l.itensCentavos, l.pedidosLevados, l.comandasFechadas, l.fechadoCentavos,
    ]),
  };
}

/** Uma seção do Salão: o rótulo em caixa alta (como no print) e o conteúdo. */
function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="rel-secao" aria-labelledby={id}>
      <h3 id={id} className="rel-secao-titulo">{titulo}</h3>
      {children}
    </section>
  );
}

/**
 * Mesas (print `loja.360giro.com.br_reports.png`): os sub-cartões Salão (padrão) e Garçons. Salão: OS TRÊS TEMPOS,
 * O MOVIMENTO, o pico, RITMO DA MESA, PRATO ESPERANDO NO BALCÃO e CANCELADO DEPOIS DE PRONTO. Garçons: uma linha por
 * pessoa. Exportar leva a vista aberta: no Salão, o CSV é o prato esperando e o PDF leva os cards, o prato esperando e o
 * cancelado depois de pronto; em Garçons, a tabela dos garçons.
 */
export function AbaMesas({ aba, escolhido, periodo, textoPeriodo }: PropsAba) {
  const { dados, erro } = useRelatorio((p) => window.api.relatorioMesas(p), escolhido);
  const [vista, setVista] = useState<Vista>('salao');
  if (erro) return <ErroTela erro={erro} />;
  if (!dados) return <p className="rel-apagado">Carregando…</p>;
  const { salao: s, nomes } = dados;
  const subcartoes = (
    <div className="rel-subcartoes">
      {SUBCARTOES.map((c) => (
        <button key={c.vista} type="button" className={`rel-subcartao${vista === c.vista ? ' ativo' : ''}`} aria-pressed={vista === c.vista}
          onClick={() => setVista(c.vista)}>
          <span className="rel-subcartao-titulo"><Traco d={c.icone} />{c.titulo}</span>
          <span className="rel-subcartao-texto">{c.texto}</span>
        </button>
      ))}
    </div>
  );

  if (vista === 'garcons') {
    const tabela = montarGarcons(dados.garcons, nomes);
    return (
      <div className="rel-aba-conteudo">
        {subcartoes}
        <BarraExportar aba={`${aba} › Garçons`} periodo={periodo} textoPeriodo={textoPeriodo} cards={[]} tabela={tabela} />
        <TabelaRelatorio tabela={tabela} />
      </div>
    );
  }

  const m = montarSalao(s, nomes);
  return (
    <div className="rel-aba-conteudo">
      {subcartoes}
      <BarraExportar aba={`${aba} › Salão`} periodo={periodo} textoPeriodo={textoPeriodo} cards={[...m.tempos, ...m.movimento, m.ritmo]}
        tabela={m.pratos} outras={[m.cancelados]} />
      <Secao titulo="OS TRÊS TEMPOS"><Cards itens={m.tempos} /></Secao>
      <Secao titulo="O MOVIMENTO">
        <Cards itens={m.movimento} />
        {s.pico === null
          ? <p className="rel-apagado">Ainda não deu para ver horário de pico.</p>
          : (
            <div className="rel-pico">
              <strong>{`Pico: das ${horaCheia(s.pico.deHora)} às ${horaCheia(s.pico.ateHora)}`}</strong>
              <ul>{s.pico.porHora.map((h) => <li key={h.hora}>{`${horaCheia(h.hora)}: ${h.comandas} comanda(s)`}</li>)}</ul>
            </div>
          )}
      </Secao>
      <Secao titulo="RITMO DA MESA">
        <div className="rel-ritmo">
          <strong className="rel-card-valor">{m.ritmo.valor}</strong>
          <p>{RITMO_TEXTO}</p>
        </div>
      </Secao>
      <Secao titulo="PRATO ESPERANDO NO BALCÃO">
        <TabelaRelatorio tabela={m.pratos} semCabeca vazio="Nenhum prato pronto no período." />
      </Secao>
      <Secao titulo="CANCELADO DEPOIS DE PRONTO">
        <TabelaRelatorio tabela={m.cancelados} semCabeca vazio="Nenhum. Comida feita foi comida servida." />
      </Secao>
    </div>
  );
}
