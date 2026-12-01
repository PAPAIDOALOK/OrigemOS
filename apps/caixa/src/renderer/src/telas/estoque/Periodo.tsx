import { useEffect, useRef, useState } from 'react';
import { IconeEst } from './BarraEstoque';

export type OpcaoPeriodo = 'este-mes' | 'mes-passado' | '90-dias' | 'datas';
/** `de` e `ate` só valem em `datas` (texto yyyy-mm-dd dos campos de data). */
export interface PeriodoEscolhido { opcao: OpcaoPeriodo; de: string; ate: string }
export const ESTE_MES: PeriodoEscolhido = { opcao: 'este-mes', de: '', ate: '' };

const OPCOES: { valor: OpcaoPeriodo; rotulo: string }[] = [
  { valor: 'este-mes', rotulo: 'Este mês' },
  { valor: 'mes-passado', rotulo: 'Mês passado' },
  { valor: '90-dias', rotulo: 'Últimos 90 dias' },
  { valor: 'datas', rotulo: 'Escolher datas' },
];

/** yyyy-mm-dd (campo de data) para o começo desse dia, na hora local */
function diaLocal(texto: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/**
 * O intervalo [de, ate) do período, na hora local; `ate` fora do intervalo (exclusivo). Nulo enquanto as datas escolhidas
 * estão incompletas ou invertidas. Com `abertoNoFim`, Este mês e Últimos 90 dias não têm `ate` (o que for lançado depois entra).
 */
export function intervaloDoPeriodo(p: PeriodoEscolhido, agora: Date, abertoNoFim: boolean): { de: string; ate?: string } | null {
  const ano = agora.getFullYear();
  const mes = agora.getMonth();
  switch (p.opcao) {
    case 'este-mes':
      return { de: new Date(ano, mes, 1).toISOString(), ...(abertoNoFim ? {} : { ate: new Date(ano, mes + 1, 1).toISOString() }) };
    case 'mes-passado':
      return { de: new Date(ano, mes - 1, 1).toISOString(), ate: new Date(ano, mes, 1).toISOString() };
    case '90-dias':
      return { de: new Date(ano, mes, agora.getDate() - 90).toISOString(), ...(abertoNoFim ? {} : { ate: new Date(ano, mes, agora.getDate() + 1).toISOString() }) };
    case 'datas': {
      const de = diaLocal(p.de);
      const ate = diaLocal(p.ate);
      if (!de || !ate || ate < de) return null;
      return { de: de.toISOString(), ate: new Date(ate.getFullYear(), ate.getMonth(), ate.getDate() + 1).toISOString() };
    }
  }
}

const brData = (t: string) => t.split('-').reverse().join('/');
function rotulo(p: PeriodoEscolhido): string {
  if (p.opcao === 'datas' && p.de && p.ate) return `${brData(p.de)} a ${brData(p.ate)}`;
  return OPCOES.find((o) => o.valor === p.opcao)?.rotulo ?? '';
}

/** O chip de período (padrão Este mês): um botão que abre o menu de períodos; Escolher datas mostra De e Até. */
export function SeletorPeriodo({ valor, aoMudar, compacto = false }: { valor: PeriodoEscolhido; aoMudar: (p: PeriodoEscolhido) => void; compacto?: boolean }) {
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

  const escolher = (opcao: OpcaoPeriodo) => {
    aoMudar({ ...valor, opcao });
    if (opcao !== 'datas') setAberto(false);
  };

  return (
    <div className="est-periodo-seletor" ref={raiz}>
      <button type="button" className={`est-periodo${compacto ? ' est-periodo-botao' : ''}`} aria-haspopup="menu" aria-expanded={aberto}
        onClick={() => setAberto(!aberto)}>
        <IconeEst nome="calendario" />{rotulo(valor)}
      </button>
      {aberto && (
        <div className="est-periodo-menu" role="menu" aria-label="Período">
          {OPCOES.map((o) => (
            <button key={o.valor} type="button" role="menuitemradio" aria-checked={valor.opcao === o.valor}
              className={valor.opcao === o.valor ? 'ativa' : ''} onClick={() => escolher(o.valor)}>{o.rotulo}</button>
          ))}
          {valor.opcao === 'datas' && (
            <div className="est-periodo-datas">
              <label>De<input type="date" value={valor.de} max={valor.ate || undefined} onChange={(e) => aoMudar({ ...valor, de: e.target.value })} /></label>
              <label>Até<input type="date" value={valor.ate} min={valor.de || undefined} onChange={(e) => aoMudar({ ...valor, ate: e.target.value })} /></label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
