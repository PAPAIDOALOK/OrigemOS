import { useEffect, useRef, useState } from 'react';
import type { PeriodoPadrao } from '@origem/core';
import { Traco } from './pecas';

export const OPCOES_PERIODO: readonly { valor: PeriodoPadrao; rotulo: string }[] = [
  { valor: 'hoje', rotulo: 'Hoje' },
  { valor: 'ultimos_7', rotulo: 'Últimos 7 dias' },
  { valor: 'ultimos_30', rotulo: 'Últimos 30 dias' },
  { valor: 'este_mes', rotulo: 'Este mês' },
  { valor: 'mes_passado', rotulo: 'Mês passado' },
];
export const PERIODO_PADRAO: PeriodoPadrao = 'ultimos_7';

/**
 * O seletor de período do Financeiro (print: "Últimos 7 dias ⌄"). Só manda a chave: o main calcula as datas no dia de
 * São Paulo, com o relógio dele.
 */
export function SeletorPeriodo({ valor, aoMudar }: { valor: PeriodoPadrao; aoMudar: (p: PeriodoPadrao) => void }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  const rotulo = OPCOES_PERIODO.find((o) => o.valor === valor)?.rotulo ?? '';
  return (
    <div className="fin-periodo" ref={raiz}>
      <button type="button" className="fin-periodo-botao" aria-haspopup="menu" aria-expanded={aberto} aria-label={rotulo}
        onClick={() => setAberto(!aberto)}>
        {rotulo}<Traco d="M6 9l6 6 6-6" />
      </button>
      {aberto && (
        <div className="fin-menu" role="menu" aria-label="Período">
          {OPCOES_PERIODO.map((o) => (
            <button key={o.valor} type="button" role="menuitemradio" aria-checked={valor === o.valor}
              className={valor === o.valor ? 'ativa' : ''} onClick={() => { aoMudar(o.valor); setAberto(false); }}>{o.rotulo}</button>
          ))}
        </div>
      )}
    </div>
  );
}
