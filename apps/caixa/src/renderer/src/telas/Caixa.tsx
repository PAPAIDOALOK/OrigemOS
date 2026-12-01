import { useCallback, useState, type FormEvent } from 'react';
import { parseReais, type FormaRecebimento, type ResumoSessao } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { useAtualizar, useExecutor } from './comum';
import './telas.css';

/**
 * Peças da sessão de caixa (abrir com troco, resumo por forma, sangria, suprimento e fechar com o dinheiro contado),
 * usadas pela página Caixa (abrir) e pela janela Caixa aberto do PDV (o resto).
 */

export const dinheiro = (c: number): string => (c < 0 ? `−${reais(-c)}` : reais(c));
/** recebimento de fiado no resumo: só as formas com valor (negativo quando se estornou aqui o de outra sessão) */
const FORMAS_RECEBIMENTO: [FormaRecebimento, string][] = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Débito'], ['credito', 'Crédito']];
const classeDif = (d: number) => `total ${d < 0 ? 'falta' : d > 0 ? 'sobra' : ''}`.trim();

/** Há quanto tempo a sessão está aberta, como no 360giro: `21h32` (minutos com dois dígitos). */
export function tempoAberto(abertaEm: string, agora: number): string {
  const min = Math.max(0, Math.floor((agora - Date.parse(abertaEm)) / 60_000));
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

/** Os quatro números da janela Caixa aberto. */
export function numerosDoCaixa(s: ResumoSessao): { vendas: number; saldo: number; entradas: number; saidas: number } {
  const soma = (o: Record<string, number>) => Object.values(o).reduce((t, v) => t + v, 0);
  return {
    vendas: soma(s.porForma),
    saldo: s.esperadoDinheiroCentavos,
    entradas: s.suprimentosCentavos + soma(s.recebimentosFiadoPorForma),
    saidas: s.sangriasCentavos,
  };
}

/** A sessão aberta (null: caixa fechado; undefined: carregando), relida quando as comandas mudam, e o executor dos comandos do caixa. */
export function useSessaoCaixa() {
  const [sessao, setSessao] = useState<ResumoSessao | null | undefined>(undefined);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    try {
      setSessao(await window.api.sessaoAberta());
      setErroCarga(null);
    } catch (e) {
      setErroCarga(msgErro(e));
      setSessao((s) => s ?? null);
    }
  }, []);
  useAtualizar(carregar, 'caixa');
  const ex = useExecutor(carregar);
  return { sessao, erroCarga, ex };
}

type Executor = ReturnType<typeof useExecutor>;

/** O que o fechamento conferiu: o dinheiro contado e o esperado na gaveta (a diferença é contado − esperado). */
export interface ResultadoFechamento { contado: number; esperado: number }

/** `Caixa fechado e conferido · Diferença: R$ X (esperado R$ Y, contado R$ Z)` */
export const textoConferido = (r: ResultadoFechamento): string =>
  `Caixa fechado e conferido · Diferença: ${dinheiro(r.contado - r.esperado)} (esperado ${reais(r.esperado)}, contado ${reais(r.contado)})`;

/** Abrir o caixa com o troco inicial. */
export function AbrirCaixa({ ex }: { ex: Executor }) {
  const [troco, setTroco] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  async function abrir(e: FormEvent) {
    e.preventDefault();
    const c = troco.trim() === '' ? 0 : parseReais(troco);
    setAviso(null);
    if (c === null || c < 0) { setAviso('Troco inválido'); return; }
    if (await ex.executar('abrir', (id) => ({ tipo: 'abrir_caixa', sessaoId: id, trocoCentavos: c }))) setTroco('');
  }
  return (
    <form className="form" onSubmit={(e) => void abrir(e)}>
      {aviso && <p className="erro" role="alert">{aviso}</p>}
      <label>Troco inicial (R$)
        <input inputMode="decimal" placeholder="0,00" value={troco} onChange={(e) => setTroco(e.target.value)} />
      </label>
      <div className="acoes"><button type="submit" className="primario" disabled={ex.ocupado}>Abrir caixa</button></div>
    </form>
  );
}

/** O esperado por forma, o fiado, os recebimentos de fiado, suprimentos, sangrias e o dinheiro esperado. */
export function ResumoCaixa({ sessao }: { sessao: ResumoSessao }) {
  const recebimentosFiado = FORMAS_RECEBIMENTO.filter(([f]) => sessao.recebimentosFiadoPorForma[f] !== 0);
  return (
    <ul className="resumo-caixa">
      <li><span>Troco inicial</span> <span>{reais(sessao.trocoCentavos)}</span></li>
      <li><span>Pix</span> <span>{reais(sessao.porForma.pix)}</span></li>
      <li><span>Débito</span> <span>{reais(sessao.porForma.debito)}</span></li>
      <li><span>Crédito</span> <span>{reais(sessao.porForma.credito)}</span></li>
      <li><span>Dinheiro recebido</span> <span>{reais(sessao.porForma.dinheiro)}</span></li>
      <li><span>Fiado (a prazo)</span> <span>{reais(sessao.porForma.fiado)}</span></li>
      {recebimentosFiado.length > 0 && (
        <>
          <li className="grupo"><strong>Recebimento de fiado</strong></li>
          {recebimentosFiado.map(([f, nome]) => (
            <li key={f}><span>{nome}</span> <span>{dinheiro(sessao.recebimentosFiadoPorForma[f])}</span></li>
          ))}
        </>
      )}
      <li><span>Suprimentos</span> <span>{reais(sessao.suprimentosCentavos)}</span></li>
      <li><span>Sangrias</span> <span>{reais(sessao.sangriasCentavos)}</span></li>
      <li className="total"><span>Dinheiro esperado</span> <span>{reais(sessao.esperadoDinheiroCentavos)}</span></li>
    </ul>
  );
}

/** Sangria (tirar dinheiro) ou suprimento (colocar dinheiro), com valor e motivo. */
export function MovimentoCaixa({ tipo, ex, aoVoltar, aoConcluir }: {
  tipo: 'sangria' | 'suprimento'; ex: Executor; aoVoltar: () => void; aoConcluir: () => void;
}) {
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  async function movimentar(e: FormEvent) {
    e.preventDefault();
    const v = parseReais(valor);
    setAviso(null);
    if (v === null || v <= 0) { setAviso('Informe um valor maior que zero'); return; }
    if (motivo.trim() === '') { setAviso('Informe o motivo'); return; }
    if (await ex.executar(`mov:${tipo}`, () => ({ tipo, valorCentavos: v, motivo: motivo.trim() }))) aoConcluir();
  }
  return (
    <form className="form" onSubmit={(e) => void movimentar(e)}>
      <p><strong>{tipo === 'sangria' ? 'Sangria (tirar dinheiro)' : 'Suprimento (colocar dinheiro)'}</strong></p>
      {aviso && <p className="erro" role="alert">{aviso}</p>}
      <label>Valor (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus /></label>
      <label>Motivo<input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
      <div className="acoes">
        <button type="submit" className="primario" disabled={ex.ocupado}>Confirmar</button>
        <button type="button" onClick={() => { ex.limparErro(); aoVoltar(); }}>Voltar</button>
      </div>
    </form>
  );
}

/** Fechar com o dinheiro contado: mostra a diferença para o esperado antes de fechar. */
export function FecharCaixa({ sessao, ex, aoFechado }: { sessao: ResumoSessao; ex: Executor; aoFechado: (r: ResultadoFechamento) => void }) {
  const [contado, setContado] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  async function fechar(e: FormEvent) {
    e.preventDefault();
    const c = parseReais(contado);
    setAviso(null);
    if (c === null || c < 0) { setAviso('Dinheiro contado inválido'); return; }
    const esperado = sessao.esperadoDinheiroCentavos;
    if (await ex.executar('fechar', () => ({ tipo: 'fechar_caixa', contadoDinheiroCentavos: c }))) aoFechado({ contado: c, esperado });
  }
  const contadoCentavos = contado.trim() === '' ? null : parseReais(contado);
  const dif = contadoCentavos !== null ? contadoCentavos - sessao.esperadoDinheiroCentavos : null;
  return (
    <form className="form" onSubmit={(e) => void fechar(e)}>
      {aviso && <p className="erro" role="alert">{aviso}</p>}
      <label>Dinheiro contado (R$)
        <input inputMode="decimal" placeholder="0,00" value={contado} onChange={(e) => setContado(e.target.value)} />
      </label>
      {dif !== null && <p className={classeDif(dif)}>{`Diferença: ${dinheiro(dif)}`}</p>}
      <div className="acoes">
        <button type="submit" disabled={ex.ocupado || contadoCentavos === null}>Fechar caixa</button>
      </div>
    </form>
  );
}
