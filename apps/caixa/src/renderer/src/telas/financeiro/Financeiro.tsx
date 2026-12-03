import { useEffect, useRef, useState } from 'react';
import type { PeriodoPadrao } from '@origem/core';
import { AbaAPagar } from './AbaAPagar';
import { AbaAReceber } from './AbaAReceber';
import { AbaLancamentos, type FiltroOrigem, type Sentido } from './AbaLancamentos';
import { AbaPagos } from './AbaPagos';
import { AbaRecorrentes } from './AbaRecorrentes';
import { Lancar } from './lancar/Lancar';
import { PERIODO_PADRAO } from './Periodo';
import { NOME_ORIGEM, Traco, TRACOS } from './pecas';
import '../telas.css';
import './financeiro.css';

export type AbaFinanceiro = 'Lançamentos' | 'A receber' | 'A pagar' | 'Pagos' | 'Recorrentes';
export const ABAS_FINANCEIRO: readonly AbaFinanceiro[] = ['Lançamentos', 'A receber', 'A pagar', 'Pagos', 'Recorrentes'];
const RECADO_MS = 4000;
const ORIGENS: readonly Exclude<FiltroOrigem, null>[] = ['caixa', 'fiado', 'fornecedores', 'financeiro'];

/** O filtro (ícone do print): a lista dos Lançamentos por origem. */
function Filtro({ valor, aoMudar }: { valor: FiltroOrigem; aoMudar: (o: FiltroOrigem) => void }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, [aberto]);
  const escolher = (o: FiltroOrigem) => { aoMudar(o); setAberto(false); };
  return (
    <div className="fin-periodo" ref={raiz}>
      <button type="button" className={`fin-icone${valor ? ' ativo' : ''}`} aria-label="Filtrar" aria-haspopup="menu" aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}><Traco d={TRACOS.filtro} /></button>
      {aberto && (
        <div className="fin-menu" role="menu" aria-label="Origem">
          <button type="button" role="menuitemradio" aria-checked={valor === null} className={valor === null ? 'ativa' : ''}
            onClick={() => escolher(null)}>Todas as origens</button>
          {ORIGENS.map((o) => (
            <button key={o} type="button" role="menuitemradio" aria-checked={valor === o} className={valor === o ? 'ativa' : ''}
              onClick={() => escolher(o)}>{NOME_ORIGEM[o]}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Módulo Financeiro (print `financeiro.PNG` do 360giro, com a paleta do Origem): as abas-pílula, o filtro e `+ Lançar`.
 * `+ Lançar` abre a subpágina Lançar (as abas somem; o topo mostra "Lançar" e o "‹"); depois de lançar, volta na aba
 * com o nome da escolha e um recado curto. O período é o mesmo em Lançamentos e Pagos.
 */
export function Financeiro({ abaInicial = 'Lançamentos', aoAbrirCliente, aoAbrirMetricas }: {
  abaInicial?: AbaFinanceiro; aoAbrirCliente?: (clienteId: string) => void; aoAbrirMetricas?: () => void;
}) {
  const [aba, setAba] = useState<AbaFinanceiro>(abaInicial);
  const [lancar, setLancar] = useState(false);
  const [periodo, setPeriodo] = useState<PeriodoPadrao>(PERIODO_PADRAO);
  const [sentido, setSentido] = useState<Sentido>('todos');
  const [origem, setOrigem] = useState<FiltroOrigem>(null);
  /** `fixo`: o recado com erro de impressão fica até o dono fechar */
  const [recado, setRecado] = useState<{ texto: string; fixo: boolean } | null>(null);
  useEffect(() => {
    if (!recado || recado.fixo) return;
    const t = setTimeout(() => setRecado(null), RECADO_MS);
    return () => clearTimeout(t);
  }, [recado]);

  if (lancar) {
    return (
      <div className="tela financeiro">
        <Lancar aoSair={() => setLancar(false)} aoLancado={(a, r, fixo = false) => { setLancar(false); setAba(a); setRecado({ texto: r, fixo }); }} />
      </div>
    );
  }

  return (
    <div className="tela financeiro">
      <div className="fin-topo">
        <div className="abas" role="tablist" aria-label="Financeiro">
          {ABAS_FINANCEIRO.map((a) => (
            <button key={a} type="button" role="tab" aria-selected={a === aba} className={`aba${a === aba ? ' ativa' : ''}`}
              onClick={() => setAba(a)}>{a}</button>
          ))}
        </div>
        <div className="fin-botoes">
          {aba === 'Lançamentos' && <Filtro valor={origem} aoMudar={setOrigem} />}
          <button type="button" className="primario fin-lancar" onClick={() => setLancar(true)}><Traco d={TRACOS.mais} />Lançar</button>
        </div>
      </div>
      {recado && (
        <p className={`ok fin-recado${recado.fixo ? ' fin-recado-fixo' : ''}`} role="status">
          <span>{recado.texto}</span>
          {recado.fixo && <button type="button" className="fin-link" onClick={() => setRecado(null)}>Fechar o aviso</button>}
        </p>
      )}
      {aba === 'Lançamentos' ? (
        <AbaLancamentos periodo={periodo} aoPeriodo={setPeriodo} sentido={sentido} aoSentido={setSentido} origem={origem} aoAbrirMetricas={aoAbrirMetricas} />
      ) : aba === 'A receber' ? <AbaAReceber aoAbrirCliente={aoAbrirCliente} />
        : aba === 'A pagar' ? <AbaAPagar />
        : aba === 'Pagos' ? <AbaPagos periodo={periodo} aoPeriodo={setPeriodo} />
        : <AbaRecorrentes />}
    </div>
  );
}
