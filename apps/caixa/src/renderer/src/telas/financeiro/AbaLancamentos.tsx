import { useRef, useState } from 'react';
import type { MovimentoFinanceiro, OrigemMovimento, PeriodoPadrao } from '@origem/core';
import { msgErro } from '@origem/ui';
import type { PeriodoFinanceiro } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { ComGerente } from './Dialogos';
import { SeletorPeriodo } from './Periodo';
import { comSinal, dataDoInstante, SeloOrigem, Traco, TRACOS, useRecarregar, valorDoCard } from './pecas';

/** O que a lista mostra: tudo, só as entradas (card Entradas) ou só as saídas (card Saídas). */
export type Sentido = 'todos' | 'entradas' | 'saidas';
/** O filtro do ícone, por origem (null = todas). */
export type FiltroOrigem = OrigemMovimento | null;

/** O que dá para estornar daqui: só o que é do Financeiro (a quitação, ou o lançamento Pago). */
function estornoDe(m: MovimentoFinanceiro): { tipo: 'quitacao' | 'lancamento'; id: string } | null {
  if (m.origem !== 'financeiro') return null;
  if (m.ref.quitacaoId) return { tipo: 'quitacao', id: m.ref.quitacaoId };
  if (m.ref.lancamentoId) return { tipo: 'lancamento', id: m.ref.lancamentoId };
  return null;
}

function Card({ rotulo, icone, valor, classe, nota, aoAbrir, ativo }: {
  rotulo: string; icone: string; valor: number; classe: string; nota?: string; aoAbrir?: () => void; ativo?: boolean;
}) {
  const corpo = (
    <>
      <span className="fin-card-rotulo"><Traco d={icone} />{rotulo}{aoAbrir && <span className="fin-card-seta"><Traco d={TRACOS.avancar} /></span>}</span>
      <strong className={`fin-card-valor ${classe}`}>{valorDoCard(valor)}</strong>
      {nota && <span className="fin-card-nota">{nota}</span>}
    </>
  );
  return aoAbrir
    ? <button type="button" className={`fin-card${ativo ? ' ativo' : ''}`} aria-pressed={ativo} onClick={aoAbrir}>{corpo}</button>
    : <div className="fin-card">{corpo}</div>;
}

const corDoSaldo = (v: number): string => (v < 0 ? 'fin-negativo' : 'fin-positivo');

/**
 * Aba Lançamentos (print `financeiro.PNG`): o período, os 5 cards e a lista do que entrou e saiu. Entradas e Saídas
 * filtram a lista pelo sinal; Custo (CMV) abre Estoque › Métricas.
 */
export function AbaLancamentos({ periodo, aoPeriodo, sentido, aoSentido, origem, aoAbrirMetricas }: {
  periodo: PeriodoPadrao; aoPeriodo: (p: PeriodoPadrao) => void; sentido: Sentido; aoSentido: (s: Sentido) => void;
  origem: FiltroOrigem; aoAbrirMetricas?: () => void;
}) {
  const [dados, setDados] = useState<PeriodoFinanceiro | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [estornar, setEstornar] = useState<MovimentoFinanceiro | null>(null);
  // só a resposta da leitura mais nova vale (trocar o período depressa não deixa a lista de um período velho)
  const leitura = useRef(0);
  const recarregar = useRecarregar(async () => {
    const minha = ++leitura.current;
    try {
      const r = await window.api.financeiroPeriodo(periodo);
      if (minha !== leitura.current) return;
      setDados(r);
      setErro(null);
    } catch (e) {
      if (minha === leitura.current) setErro(msgErro(e));
    }
  }, periodo);

  const trocar = (s: Sentido) => aoSentido(sentido === s ? 'todos' : s);
  const r = dados?.resumo;
  const lista = (dados?.movimentos ?? []).filter((m) => (sentido === 'entradas' ? m.valorCentavos > 0 : sentido === 'saidas' ? m.valorCentavos < 0 : true)
    && (origem === null || m.origem === origem));
  const alvo = estornar ? estornoDe(estornar) : null;

  return (
    <section className="fin-aba">
      <div className="fin-cabeca">
        <div>
          <h3 className="fin-titulo">Lançamentos do período</h3>
          <p className="fin-texto">Tudo que foi lançado, pago ou não. Para ver só o dinheiro que entrou e saiu de fato, use Relatórios › Fluxo de caixa.</p>
        </div>
        <SeletorPeriodo valor={periodo} aoMudar={aoPeriodo} />
      </div>
      <ErroTela erro={erro} />
      <div className="fin-cards">
        <Card rotulo="Entradas" icone={TRACOS.entrada} valor={r?.entradasCentavos ?? 0} classe="fin-positivo" aoAbrir={() => trocar('entradas')} ativo={sentido === 'entradas'} />
        <Card rotulo="Saídas" icone={TRACOS.saida} valor={r?.saidasCentavos ?? 0} classe="fin-negativo" aoAbrir={() => trocar('saidas')} ativo={sentido === 'saidas'} />
        <Card rotulo="Saldo" icone={TRACOS.carteira} valor={r?.saldoCentavos ?? 0} classe={corDoSaldo(r?.saldoCentavos ?? 0)} />
        <Card rotulo="Custo (CMV)" icone={TRACOS.tendencia} valor={r?.cmvCentavos ?? 0} classe="fin-custo" aoAbrir={aoAbrirMetricas ?? (() => {})} />
        <Card rotulo="Lucro recebido" icone={TRACOS.tendencia} valor={r?.lucroRecebidoCentavos ?? 0} classe={corDoSaldo(r?.lucroRecebidoCentavos ?? 0)}
          nota="Sobre o que entrou. No DRE, sobre o vendido." />
      </div>
      {sentido !== 'todos' && (
        <p className="fin-filtro">
          {sentido === 'entradas' ? 'Só as entradas.' : 'Só as saídas.'}
          <button type="button" className="fin-link" onClick={() => aoSentido('todos')}>Mostrar tudo</button>
        </p>
      )}
      {dados && (lista.length === 0 ? <p className="fin-vazio">Sem movimentações no período selecionado.</p> : (
        <ul className="fin-lista" aria-label="Lançamentos">
          {lista.map((m, i) => (
            <li key={`${m.em}:${i}`} className="fin-linha">
              <span className="fin-data">{dataDoInstante(m.em)}</span>
              <span className="fin-desc"><strong>{m.descricao}</strong><span className="fin-apagado">{m.categoria}</span></span>
              <SeloOrigem origem={m.origem} />
              <strong className={`fin-valor ${m.valorCentavos < 0 ? 'fin-negativo' : 'fin-positivo'}`}>{comSinal(m.valorCentavos)}</strong>
              <span className="fin-acoes">
                {estornoDe(m) && <button type="button" onClick={() => setEstornar(m)}>Estornar</button>}
              </span>
            </li>
          ))}
        </ul>
      ))}
      {estornar && alvo && (
        <ComGerente titulo="Estornar" linha={`${estornar.descricao} · ${comSinal(estornar.valorCentavos)}`} botao="Estornar"
          fazer={(motivo, pin) => (alvo.tipo === 'quitacao'
            ? window.api.estornarQuitacaoFinanceiro(alvo.id, motivo, pin)
            : window.api.estornarLancamentoFinanceiro(alvo.id, motivo, pin))}
          aoConcluir={async () => { setEstornar(null); await recarregar(); }} aoFechar={() => setEstornar(null)} />
      )}
    </section>
  );
}
