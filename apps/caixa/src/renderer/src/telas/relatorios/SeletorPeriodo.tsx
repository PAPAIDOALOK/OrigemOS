import { useEffect, useRef, useState } from 'react';
import type { ChavePeriodo, PeriodoEscolhido, PeriodoRelatorio } from '@origem/core';
import { Traco } from '../financeiro/pecas';
import { dataDoDia } from './dados';

type Opcao = ChavePeriodo | 'personalizado';

/** A lista do print, na ordem. */
export const OPCOES_PERIODO: readonly { valor: Opcao; rotulo: string }[] = [
  { valor: 'hoje', rotulo: 'Hoje' },
  { valor: 'ontem', rotulo: 'Ontem' },
  { valor: 'ultimos_7', rotulo: 'Últimos 7 dias' },
  { valor: 'ultimos_14', rotulo: 'Últimos 14 dias' },
  { valor: 'ultimos_30', rotulo: 'Últimos 30 dias' },
  { valor: 'este_mes', rotulo: 'Este mês' },
  { valor: 'mes_passado', rotulo: 'Mês passado' },
  { valor: 'maximo', rotulo: 'Máximo' },
  { valor: 'personalizado', rotulo: 'Personalizado' },
];
const ROTULO = Object.fromEntries(OPCOES_PERIODO.map((o) => [o.valor, o.rotulo])) as Record<Opcao, string>;

/** O nome do período escolhido ("Este mês"; "Personalizado"). */
export const nomeDoPeriodo = (p: PeriodoEscolhido): string => ROTULO[typeof p === 'object' ? 'personalizado' : p];
/** O texto do botão: o nome do período; no Personalizado, o intervalo. */
export const rotuloDoBotao = (p: PeriodoEscolhido): string =>
  (typeof p === 'object' ? `${dataDoDia(p.de)} – ${dataDoDia(p.ate)}` : ROTULO[p]);

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
const doisDigitos = (n: number): string => String(n).padStart(2, '0');

/** 'AAAA-MM' somado de `n` meses */
function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${doisDigitos((total % 12) + 1)}`;
}

const anoDeHoje = (): number => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));

interface Faixa { de: string; ate: string }

/** Um mês do calendário: ano e mês em seletores, a grade dom…sab e os dias (os de fora do mês, apagados). */
function Mes({ mes, anos, faixa, aoMudarMes, aoEscolher }: {
  mes: string; anos: readonly number[]; faixa: Faixa | null; aoMudarMes: (mes: string) => void; aoEscolher: (dia: string) => void;
}) {
  const [ano, m] = mes.split('-').map(Number) as [number, number];
  const primeiroDia = new Date(Date.UTC(ano, m - 1, 1)).getUTCDay();
  const diasNoMes = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  const diasAntes = new Date(Date.UTC(ano, m - 1, 0)).getUTCDate();
  const celulas: { dia: number; doMes: boolean }[] = [
    ...Array.from({ length: primeiroDia }, (_, k) => ({ dia: diasAntes - primeiroDia + 1 + k, doMes: false })),
    ...Array.from({ length: diasNoMes }, (_, k) => ({ dia: k + 1, doMes: true })),
  ];
  for (let d = 1; celulas.length % 7 !== 0; d += 1) celulas.push({ dia: d, doMes: false });
  const semanas = Array.from({ length: celulas.length / 7 }, (_, k) => celulas.slice(k * 7, k * 7 + 7));
  return (
    <div className="rel-mes" role="group" aria-label={`${MESES[m - 1]} de ${ano}`}>
      <div className="rel-mes-seletores">
        <select aria-label="Ano" value={ano} onChange={(e) => aoMudarMes(`${e.target.value}-${doisDigitos(m)}`)}>
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select aria-label="Mês" value={m} onChange={(e) => aoMudarMes(`${ano}-${doisDigitos(Number(e.target.value))}`)}>
          {MESES.map((nome, k) => <option key={nome} value={k + 1}>{nome}</option>)}
        </select>
      </div>
      <table className="rel-calendario">
        <thead><tr>{SEMANA.map((s) => <th key={s}>{s}</th>)}</tr></thead>
        <tbody>
          {semanas.map((s, k) => (
            <tr key={k}>
              {s.map((c, i) => {
                if (!c.doMes) return <td key={i}><span className="rel-dia fora" aria-hidden="true">{c.dia}</span></td>;
                const dia = `${mes}-${doisDigitos(c.dia)}`;
                const dentro = faixa !== null && faixa.de <= dia && dia <= faixa.ate;
                const ponta = faixa !== null && (dia === faixa.de || dia === faixa.ate);
                return (
                  <td key={i}>
                    <button type="button" className={`rel-dia${dentro ? ' dentro' : ''}${ponta ? ' ponta' : ''}`} aria-label={dataDoDia(dia)}
                      onClick={() => aoEscolher(dia)}>{c.dia}</button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * O seletor de período do print: o botão no canto e, aberto, a lista, o calendário de dois meses, o intervalo
 * `dd/mm/aaaa – dd/mm/aaaa` e Cancelar · Aplicar. Um período da lista mostra o intervalo que o main calcula (no dia da
 * loja); clicar num dia vira Personalizado (o 1º clique é o início, o 2º o fim). Só Aplicar muda o período.
 */
export function SeletorPeriodo({ escolhido, periodo, aoAplicar }: {
  escolhido: PeriodoEscolhido; periodo: PeriodoRelatorio | null; aoAplicar: (p: PeriodoEscolhido) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState<PeriodoEscolhido>(escolhido);
  const [faixa, setFaixa] = useState<Faixa | null>(null);
  const [pendente, setPendente] = useState(false);
  const [mes, setMes] = useState('');
  const raiz = useRef<HTMLDivElement>(null);
  /** a vez da última pergunta ao main: a resposta de uma escolha velha não muda o intervalo */
  const vez = useRef(0);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  function abrir() {
    vez.current += 1;
    const atual = typeof escolhido === 'object' ? escolhido : periodo ? { de: periodo.diaDe, ate: periodo.diaAte } : null;
    setRascunho(escolhido);
    setFaixa(atual);
    setPendente(false);
    setMes((atual?.de ?? `${anoDeHoje()}-01-01`).slice(0, 7));
    setAberto(true);
  }

  function escolherOpcao(o: Opcao) {
    vez.current += 1;
    setPendente(false);
    if (o === 'personalizado') {
      if (faixa) setRascunho({ ...faixa });
      return;
    }
    setRascunho(o);
    const minha = vez.current;
    Promise.resolve().then(() => window.api.relatorioPeriodo(o)).then((p) => {
      if (minha !== vez.current) return;
      setFaixa({ de: p.diaDe, ate: p.diaAte });
      setMes(p.diaDe.slice(0, 7));
    }, () => {});
  }

  function escolherDia(dia: string) {
    vez.current += 1;
    const nova = pendente && faixa ? (dia < faixa.de ? { de: dia, ate: faixa.de } : { de: faixa.de, ate: dia }) : { de: dia, ate: dia };
    setFaixa(nova);
    setPendente(!pendente);
    setRascunho(nova);
  }

  const marcada: Opcao = typeof rascunho === 'object' ? 'personalizado' : rascunho;
  const ano = anoDeHoje();
  const anoDoMes = Number(mes.slice(0, 4)) || ano;
  const anos = Array.from({ length: Math.max(ano + 1, anoDoMes + 1) - Math.min(2020, anoDoMes) + 1 }, (_, k) => Math.min(2020, anoDoMes) + k);
  const rotulo = rotuloDoBotao(escolhido);

  return (
    <div className="rel-periodo" ref={raiz}>
      <button type="button" className={`rel-periodo-botao${aberto ? ' aberto' : ''}`} aria-haspopup="dialog" aria-expanded={aberto}
        aria-label={rotulo} onClick={() => (aberto ? setAberto(false) : abrir())}>
        <Traco d="M3 5h18v16H3zM3 10h18M8 3v4M16 3v4" />{rotulo}
      </button>
      {aberto && (
        <div className="rel-periodo-painel" role="dialog" aria-label="Período">
          <div className="rel-periodo-lista" role="radiogroup" aria-label="Períodos">
            {OPCOES_PERIODO.map((o) => (
              <button key={o.valor} type="button" role="radio" aria-checked={marcada === o.valor} className={marcada === o.valor ? 'ativa' : undefined}
                onClick={() => escolherOpcao(o.valor)}>{o.rotulo}</button>
            ))}
          </div>
          <div className="rel-periodo-calendario">
            <div className="rel-meses">
              <Mes mes={mes} anos={anos} faixa={faixa} aoMudarMes={setMes} aoEscolher={escolherDia} />
              <Mes mes={somarMes(mes, 1)} anos={anos} faixa={faixa} aoMudarMes={(m) => setMes(somarMes(m, -1))} aoEscolher={escolherDia} />
            </div>
            <div className="rel-periodo-rodape">
              <span className="rel-intervalo">{faixa ? `${dataDoDia(faixa.de)} – ${dataDoDia(faixa.ate)}` : ''}</span>
              <div className="rel-periodo-acoes">
                <button type="button" className="rel-link" onClick={() => setAberto(false)}>Cancelar</button>
                <button type="button" className="primario" onClick={() => { aoAplicar(rascunho); setAberto(false); }}>Aplicar</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
