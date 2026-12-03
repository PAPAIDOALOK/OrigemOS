import { useRef, useState } from 'react';
import { nomeDaForma, type PeriodoPadrao } from '@origem/core';
import type { ItemPago } from '@origem/db';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { ComGerente } from './Dialogos';
import { SeletorPeriodo } from './Periodo';
import { dataDoInstante, SeloOrigem, useRecarregar } from './pecas';

/** O estorno certo de cada pago: conta de fornecedor, lançamento Pago ou quitação de A pagar/recorrente. */
function estornar(p: ItemPago, motivo: string, pin: string): Promise<void> {
  if (p.estorno === 'conta') return window.api.estornarPagamentoConta(p.id, motivo, pin);
  if (p.estorno === 'lancamento') return window.api.estornarLancamentoFinanceiro(p.id, motivo, pin);
  return window.api.estornarQuitacaoFinanceiro(p.id, motivo, pin);
}

/** Aba Pagos: o que foi pago no período (o mesmo seletor dos Lançamentos), do mais novo ao mais antigo, com Estornar (gerente). */
export function AbaPagos({ periodo, aoPeriodo }: { periodo: PeriodoPadrao; aoPeriodo: (p: PeriodoPadrao) => void }) {
  const [itens, setItens] = useState<ItemPago[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<ItemPago | null>(null);
  // só a resposta da leitura mais nova vale (trocar o período depressa não deixa a lista de um período velho)
  const leitura = useRef(0);
  const recarregar = useRecarregar(async () => {
    const minha = ++leitura.current;
    try {
      const r = await window.api.financeiroPagos(periodo);
      if (minha !== leitura.current) return;
      setItens(r);
      setErro(null);
    } catch (e) {
      if (minha === leitura.current) setErro(msgErro(e));
    }
  }, periodo);

  return (
    <section className="fin-aba">
      <div className="fin-cabeca">
        <div>
          <h3 className="fin-titulo">Pagos do período</h3>
          <p className="fin-texto">Contas de fornecedor, lançamentos pagos e o que foi pago do A pagar e dos recorrentes.</p>
        </div>
        <SeletorPeriodo valor={periodo} aoMudar={aoPeriodo} />
      </div>
      <ErroTela erro={erro} />
      {itens && (itens.length === 0 ? <p className="fin-vazio">Nada pago no período selecionado.</p> : (
        <ul className="fin-lista" aria-label="Pagos">
          {itens.map((p) => (
            <li key={`${p.estorno}:${p.id}`} className="fin-linha">
              <span className="fin-data">{dataDoInstante(p.em)}</span>
              <span className="fin-desc">
                <strong>{p.descricao}</strong>
                <span className="fin-apagado">{[p.fornecedorNome, p.categoria].filter(Boolean).join(' · ')}</span>
              </span>
              <SeloOrigem origem={p.origem} />
              {p.forma && <span className="fin-apagado">{nomeDaForma(p.forma)}</span>}
              <strong className="fin-valor fin-negativo">{reais(p.valorCentavos)}</strong>
              <span className="fin-acoes"><button type="button" onClick={() => setAlvo(p)}>Estornar</button></span>
            </li>
          ))}
        </ul>
      ))}
      {alvo && (
        <ComGerente titulo="Estornar o pagamento" linha={`${alvo.descricao} · ${reais(alvo.valorCentavos)}`} botao="Estornar"
          fazer={(motivo, pin) => estornar(alvo, motivo, pin)}
          aoConcluir={async () => { setAlvo(null); await recarregar(); }} aoFechar={() => setAlvo(null)} />
      )}
    </section>
  );
}
