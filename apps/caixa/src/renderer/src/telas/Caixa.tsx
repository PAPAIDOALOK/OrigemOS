import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { parseReais, type FormaRecebimento, type ResumoSessao } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import type { EnderecoServidor } from '../../../shared/api';
import { ErroTela, useAtualizar, useExecutor } from './comum';
import './telas.css';

const dinheiro = (c: number): string => (c < 0 ? `−${reais(-c)}` : reais(c));
/** recebimento de fiado no resumo: só as formas com valor (negativo quando se estornou aqui o de outra sessão) */
const FORMAS_RECEBIMENTO: [FormaRecebimento, string][] = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Débito'], ['credito', 'Crédito']];

function QrGarcom() {
  const [dados, setDados] = useState<EnderecoServidor | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.enderecoServidor()).then(
      (d) => { if (vivo) setDados(d); },
      (e: unknown) => { if (vivo) setAviso(msgErro(e)); },
    );
    return () => { vivo = false; };
  }, []);
  if (aviso) return <p className="nota">{aviso}</p>;
  if (!dados) return null;
  return (
    <div className="qr-garcom">
      <p><strong>Garçom: aponte o celular para o QR code</strong></p>
      <img src={dados.qrDataUrl} alt="QR code para o garçom" width={200} height={200} />
      <p>{dados.endereco}</p>
    </div>
  );
}

/** Sessão de caixa: abrir com troco, ver o esperado por forma, sangria, suprimento e fechar com o dinheiro contado. */
export function Caixa() {
  const [sessao, setSessao] = useState<ResumoSessao | null | undefined>(undefined);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [troco, setTroco] = useState('');
  const [contado, setContado] = useState('');
  const [mov, setMov] = useState<'sangria' | 'suprimento' | null>(null);
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [fechado, setFechado] = useState<{ contado: number; esperado: number } | null>(null);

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

  async function abrir(e: FormEvent) {
    e.preventDefault();
    const c = troco.trim() === '' ? 0 : parseReais(troco);
    setAviso(null);
    if (c === null || c < 0) { setAviso('Troco inválido'); return; }
    if (await ex.executar('abrir', (id) => ({ tipo: 'abrir_caixa', sessaoId: id, trocoCentavos: c }))) {
      setTroco('');
      setFechado(null);
    }
  }

  async function fechar(e: FormEvent) {
    e.preventDefault();
    const c = parseReais(contado);
    setAviso(null);
    if (c === null || c < 0) { setAviso('Dinheiro contado inválido'); return; }
    if (!sessao) return;
    const esperado = sessao.esperadoDinheiroCentavos;
    if (await ex.executar('fechar', () => ({ tipo: 'fechar_caixa', contadoDinheiroCentavos: c }))) {
      setFechado({ contado: c, esperado });
      setContado('');
    }
  }

  async function movimentar(e: FormEvent) {
    e.preventDefault();
    const v = parseReais(valor);
    setAviso(null);
    if (!mov) return;
    if (v === null || v <= 0) { setAviso('Informe um valor maior que zero'); return; }
    if (motivo.trim() === '') { setAviso('Informe o motivo'); return; }
    const tipo = mov;
    if (await ex.executar(`mov:${tipo}`, () => ({ tipo, valorCentavos: v, motivo: motivo.trim() }))) {
      setMov(null); setValor(''); setMotivo('');
    }
  }

  const contadoCentavos = contado.trim() === '' ? null : parseReais(contado);
  const dif = sessao && contadoCentavos !== null ? contadoCentavos - sessao.esperadoDinheiroCentavos : null;
  const recebimentosFiado = sessao ? FORMAS_RECEBIMENTO.filter(([f]) => sessao.recebimentosFiadoPorForma[f] !== 0) : [];
  const classeDif = (d: number) => `total ${d < 0 ? 'falta' : d > 0 ? 'sobra' : ''}`.trim();

  return (
    <section className="tela caixa">
      <ErroTela erro={erroCarga} />
      <ErroTela erro={ex.erro} />
      {aviso && <p className="erro" role="alert">{aviso}</p>}
      {fechado && (
        <div>
          <p className="ok" role="status">Caixa fechado e conferido</p>
          <p className={classeDif(fechado.contado - fechado.esperado)}>
            {`Diferença: ${dinheiro(fechado.contado - fechado.esperado)} (esperado ${reais(fechado.esperado)}, contado ${reais(fechado.contado)})`}
          </p>
        </div>
      )}
      {sessao === undefined ? <p>Carregando…</p> : sessao === null ? (
        <form className="form" onSubmit={(e) => void abrir(e)}>
          <p><strong>Abrir o caixa</strong></p>
          <label>Troco inicial (R$)
            <input inputMode="decimal" placeholder="0,00" value={troco} onChange={(e) => setTroco(e.target.value)} />
          </label>
          <div className="acoes"><button type="submit" className="primario" disabled={ex.ocupado}>Abrir caixa</button></div>
        </form>
      ) : (
        <>
          <p><strong>Caixa aberto</strong>{` desde ${new Date(sessao.abertaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}</p>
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
          {mov ? (
            <form className="form" onSubmit={(e) => void movimentar(e)}>
              <p><strong>{mov === 'sangria' ? 'Sangria (tirar dinheiro)' : 'Suprimento (colocar dinheiro)'}</strong></p>
              <label>Valor (R$)<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} autoFocus /></label>
              <label>Motivo<input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></label>
              <div className="acoes">
                <button type="submit" className="primario" disabled={ex.ocupado}>Confirmar</button>
                <button type="button" onClick={() => { setMov(null); setAviso(null); }}>Voltar</button>
              </div>
            </form>
          ) : (
            <div className="acoes">
              <button type="button" onClick={() => setMov('sangria')}>Sangria</button>
              <button type="button" onClick={() => setMov('suprimento')}>Suprimento</button>
            </div>
          )}
          <form className="form" onSubmit={(e) => void fechar(e)}>
            <label>Dinheiro contado (R$)
              <input inputMode="decimal" placeholder="0,00" value={contado} onChange={(e) => setContado(e.target.value)} />
            </label>
            {dif !== null && <p className={classeDif(dif)}>{`Diferença: ${dinheiro(dif)}`}</p>}
            <div className="acoes">
              <button type="submit" disabled={ex.ocupado || contadoCentavos === null}>Fechar caixa</button>
            </div>
          </form>
        </>
      )}
      <QrGarcom />
    </section>
  );
}
