import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { parseReais, type FormaPagamentoCompra } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { MSG_DATA_NO_FUTURO } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { diaLocal } from '../formato';
import { EscolhaForma } from '../fornecedores/PagarConta';
import '../clientes/clientes.css';
import '../fornecedores/fornecedores.css';

/** "R$ 1.320,00" → "1.320,00": o campo começa com o saldo e pode virar um valor parcial. */
const semMoeda = (centavos: number): string => reais(centavos).replace(/^R\$\s*/, '');

/** A moldura dos diálogos do Financeiro (a mesma de Clientes e Fornecedores). */
export function Dialogo({ titulo, linha, aoEnviar, children }: { titulo: string; linha?: string; aoEnviar: () => void; children: ReactNode }) {
  const tituloId = useId();
  const enviar = (e: FormEvent) => { e.preventDefault(); aoEnviar(); };
  return (
    <div className="cli-fundo-dialogo">
      <form className="cli-dialogo fin-dialogo" role="dialog" aria-modal="true" aria-labelledby={tituloId} onSubmit={enviar} noValidate>
        <h3 id={tituloId}>{titulo}</h3>
        {linha && <p className="cli-apagado">{linha}</p>}
        {children}
      </form>
    </div>
  );
}

/**
 * Receber (A receber) ou Pagar (A pagar e recorrente) uma parcela: valor (padrão = saldo; pode ser parcial), forma
 * ("Dinheiro do caixa" só com o caixa aberto) e a data. O mesmo `quitacaoId` vale até dar certo, então repetir o clique
 * não quita duas vezes.
 */
export function Quitar({ modo, lancamentoId, parcela, saldoCentavos, descricao, aoConcluir, aoFechar }: {
  modo: 'receber' | 'pagar'; lancamentoId: string; parcela: number; saldoCentavos: number; descricao: string;
  aoConcluir: () => void | Promise<void>; aoFechar: () => void;
}) {
  const formaId = useId();
  const [valor, setValor] = useState(semMoeda(saldoCentavos));
  const [forma, setForma] = useState<FormaPagamentoCompra>('dinheiro');
  const [em, setEm] = useState(diaLocal());
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const quitacaoId = useRef(crypto.randomUUID());
  const rotulo = modo === 'receber' ? 'Receber' : 'Pagar';

  async function quitar() {
    if (ocupado) return;
    setErro(null);
    const v = parseReais(valor);
    if (v === null || v <= 0) { setErro('Informe um valor maior que zero'); return; }
    if (v > saldoCentavos) { setErro('Valor maior que o saldo da parcela'); return; }
    if (em > diaLocal()) { setErro(MSG_DATA_NO_FUTURO); return; }
    setOcupado(true);
    try {
      await window.api.quitarFinanceiro({ quitacaoId: quitacaoId.current, lancamentoId, parcela, valorCentavos: v, forma, em });
      await aoConcluir();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialogo titulo={rotulo} linha={`${descricao} · saldo ${reais(saldoCentavos)}`} aoEnviar={() => void quitar()}>
      <label className="cli-campo">
        <span className="cli-rotulo">Valor</span>
        <input type="text" inputMode="decimal" autoFocus value={valor} onChange={(e) => setValor(e.target.value)} />
      </label>
      <div className="cli-campo">
        <span className="cli-rotulo" id={formaId}>Forma</span>
        <EscolhaForma valor={forma} aoMudar={setForma} rotuloId={formaId} nome={`forma-${modo}`} />
      </div>
      <label className="cli-campo">
        <span className="cli-rotulo">{modo === 'receber' ? 'Recebido em' : 'Pago em'}</span>
        <input type="date" className="forn-data" max={diaLocal()} value={em} onChange={(e) => setEm(e.target.value)} />
      </label>
      <ErroTela erro={erro} />
      <div className="cli-botoes">
        <button type="button" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="primario" disabled={ocupado}>{rotulo}</button>
      </div>
    </Dialogo>
  );
}

/** Ações que só um gerente faz: o PIN dele (e o motivo, nos estornos) antes de chamar `fazer`. */
export function ComGerente({ titulo, linha, botao, motivo = true, fazer, aoConcluir, aoFechar }: {
  titulo: string; linha?: string; botao: string; motivo?: boolean;
  fazer: (motivo: string, pin: string) => Promise<void>; aoConcluir: () => void | Promise<void>; aoFechar: () => void;
}) {
  const [m, setM] = useState('');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pronto = (!motivo || m.trim() !== '') && pin.trim() !== '';

  async function enviar() {
    if (!pronto || ocupado) return;
    setErro(null);
    setOcupado(true);
    try {
      await fazer(m.trim(), pin.trim());
      await aoConcluir();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialogo titulo={titulo} linha={linha} aoEnviar={() => void enviar()}>
      {motivo && (
        <label className="cli-campo">
          <span className="cli-rotulo">Motivo</span>
          <input type="text" autoFocus value={m} onChange={(e) => setM(e.target.value)} />
        </label>
      )}
      <label className="cli-campo">
        <span className="cli-rotulo">PIN do gerente</span>
        <input type="password" inputMode="numeric" autoComplete="off" autoFocus={!motivo} value={pin} onChange={(e) => setPin(e.target.value)} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="cli-botoes">
        <button type="button" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="perigo" disabled={!pronto || ocupado}>{botao}</button>
      </div>
    </Dialogo>
  );
}
