import { useState } from 'react';
import type { PeriodoDePagamento } from '@origem/core';
import type { Central, DetalheLoja, Plano } from '../central';
import { centavos, dia, emReais, haQuanto, hoje, msg, reais, situacao } from '../formato';
import { useCarga } from '../useCarga';
import { Codigo } from './Codigo';
import { Selo } from './Lojas';

const PERIODOS: [PeriodoDePagamento, string][] = [['mensal', 'Mensal'], ['semestral', 'Semestral'], ['anual', 'Anual']];
const precoDo = (p: Plano | undefined, per: PeriodoDePagamento): number =>
  !p ? 0 : per === 'mensal' ? p.precoMensal : per === 'semestral' ? p.precoSemestral : p.precoAnual;

export function Loja({ central, id, aoVoltar }: { central: Central; id: string; aoVoltar: () => void }) {
  const d = useCarga(() => central.detalhe(id), id);
  const pl = useCarga(() => central.planos(), central);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [confirmaCodigo, setConfirmaCodigo] = useState(false);

  const [valor, setValor] = useState('');
  const [periodo, setPeriodo] = useState<PeriodoDePagamento>('mensal');
  const [pagoEm, setPagoEm] = useState(hoje());
  const [novoPlano, setNovoPlano] = useState<string | null>(null);
  const [novaData, setNovaData] = useState('');
  const [motivo, setMotivo] = useState('');

  if (d.erro) return <p className="erro" role="alert">{d.erro}</p>;
  if (!d.dados) return <p className="vazio">Carregando…</p>;
  const { loja, pagamentos, correcoes, aparelhos }: DetalheLoja = d.dados;
  const planos = pl.dados ?? [];
  const plano = planos.find((p) => p.id === loja.planoId);
  const s = situacao(loja);

  async function agir(fazer: () => Promise<void>, ok: string): Promise<boolean> {
    setErro(null);
    setAviso(null);
    setOcupado(true);
    try {
      await fazer();
      setAviso(ok);
      d.recarregar();
      return true;
    } catch (x) {
      setErro(msg(x));
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function registrar() {
    const c = centavos(valor);
    if (c === null) { setErro('Informe o valor pago, como 89,90'); return; }
    if (!pagoEm) { setErro('Informe a data do pagamento'); return; }
    if (await agir(() => central.registrarPagamento(loja.id, c, periodo, pagoEm), 'Pagamento registrado')) setValor('');
  }

  async function corrigir() {
    if (!novaData) { setErro('Informe a nova data'); return; }
    if (await agir(() => central.corrigirPagoAte(loja.id, novaData, motivo.trim()), 'Pago até corrigido')) { setNovaData(''); setMotivo(''); }
  }

  async function gerarCodigo() {
    setConfirmaCodigo(false);
    await agir(async () => { setCodigo(await central.novoCodigo(loja.id)); }, 'Código novo gerado');
  }

  function trocarPeriodo(p: PeriodoDePagamento) {
    setPeriodo(p);
    setValor(emReais(precoDo(plano, p)));
  }

  return (
    <>
      <div className="barra-titulo">
        <h1>{loja.nome}</h1>
        <button type="button" className="botao" onClick={aoVoltar}>Voltar às lojas</button>
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {aviso && <p className="aviso" role="status">{aviso}</p>}

      <div className="blocos">
        <section className="bloco">
          <h2>Dados</h2>
          <dl className="dados">
            <dt>Situação</dt><dd><Selo s={s} /></dd>
            <dt>Plano</dt><dd>{plano?.nome ?? '—'}</dd>
            <dt>Teste até</dt><dd>{dia(loja.testeAte)}</dd>
            <dt>Pago até</dt><dd>{dia(loja.pagoAte)}</dd>
            <dt>Último contato</dt><dd>{haQuanto(loja.ultimoContato)}</dd>
            <dt>Versão do programa</dt><dd>{loja.versaoApp ?? '—'}</dd>
          </dl>
        </section>

        <section className="bloco">
          <h2>Registrar pagamento</h2>
          <div className="formulario">
            <label htmlFor="valor">Valor (R$)</label>
            <div className="controle"><input id="valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={emReais(precoDo(plano, periodo))} /></div>
            <label htmlFor="periodo">Período</label>
            <div className="controle">
              <select id="periodo" value={periodo} onChange={(e) => trocarPeriodo(e.target.value as PeriodoDePagamento)}>
                {PERIODOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            </div>
            <label htmlFor="pago-em">Pago em</label>
            <div className="controle"><input id="pago-em" type="date" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} /></div>
            <button type="button" className="botao primario" disabled={ocupado} onClick={() => void registrar()}>Registrar pagamento</button>
          </div>
        </section>

        <section className="bloco">
          <h2>Plano e situação</h2>
          <div className="formulario">
            <label htmlFor="trocar-plano">Trocar para o plano</label>
            <div className="controle">
              <select id="trocar-plano" value={novoPlano ?? loja.planoId ?? ''} onChange={(e) => setNovoPlano(e.target.value)}>
                {loja.planoId === null && <option value="">Sem plano</option>}
                {planos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
            <button type="button" className="botao" disabled={ocupado || !novoPlano || novoPlano === loja.planoId}
              onClick={() => void agir(() => central.mudarPlano(loja.id, novoPlano!), 'Plano mudado')}>Mudar plano</button>
          </div>
          <div className="acoes separa">
            {loja.situacaoManual === 'bloqueada'
              ? <button type="button" className="botao" disabled={ocupado} onClick={() => void agir(() => central.liberar(loja.id), 'Loja liberada')}>Liberar</button>
              : <button type="button" className="botao perigo" disabled={ocupado} onClick={() => void agir(() => central.bloquear(loja.id), 'Loja bloqueada')}>Bloquear</button>}
            {loja.situacaoManual === 'vitalicia'
              ? <button type="button" className="botao" disabled={ocupado} onClick={() => void agir(() => central.vitalicia(loja.id, false), 'Vitalícia desligada')}>Desligar vitalícia</button>
              : <button type="button" className="botao" disabled={ocupado} onClick={() => void agir(() => central.vitalicia(loja.id, true), 'Vitalícia ligada')}>Ligar vitalícia</button>}
          </div>
        </section>

        <section className="bloco">
          <h2>Corrigir pago até</h2>
          <div className="formulario">
            <label htmlFor="nova-data">Nova data</label>
            <div className="controle"><input id="nova-data" type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} /></div>
            <label htmlFor="motivo">Motivo</label>
            <div className="controle"><input id="motivo" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></div>
            <button type="button" className="botao" disabled={ocupado || motivo.trim() === ''} onClick={() => void corrigir()}>Corrigir pago até</button>
          </div>
        </section>

        <section className="bloco">
          <h2>Código de ativação</h2>
          {codigo && <Codigo codigo={codigo} nomeLoja={loja.nome} />}
          {confirmaCodigo ? (
            <div className="confirma">
              <p>Os caixas atuais desta loja deixam de funcionar e vão precisar do código novo para ativar de novo. Gerar mesmo assim?</p>
              <div className="acoes">
                <button type="button" className="botao perigo" disabled={ocupado} onClick={() => void gerarCodigo()}>Sim, gerar novo código</button>
                <button type="button" className="botao" onClick={() => setConfirmaCodigo(false)}>Cancelar</button>
              </div>
            </div>
          ) : (
            <button type="button" className="botao" disabled={ocupado} onClick={() => setConfirmaCodigo(true)}>Gerar novo código</button>
          )}
        </section>

        <section className="bloco">
          <h2>Aparelhos</h2>
          <table>
            <thead><tr><th>Aparelho</th><th>Ativado em</th><th>Último contato</th></tr></thead>
            <tbody>
              {aparelhos.map((a) => (
                <tr key={a.id}><td>{a.nome}</td><td>{dia(a.ativadoEm.slice(0, 10))}</td><td>{haQuanto(a.ultimoContato)}</td></tr>
              ))}
            </tbody>
          </table>
          {aparelhos.length === 0 && <p className="vazio">Nenhum caixa ativado ainda.</p>}
        </section>

        <section className="bloco largo">
          <h2>Pagamentos</h2>
          <table>
            <thead><tr><th>Pago em</th><th>Período</th><th className="num">Valor</th><th>Pago até</th></tr></thead>
            <tbody>
              {pagamentos.map((p) => (
                <tr key={p.id}><td>{dia(p.pagoEm)}</td><td>{p.periodo}</td><td className="num">{reais(p.valorCentavos)}</td><td>{dia(p.ate)}</td></tr>
              ))}
            </tbody>
          </table>
          {pagamentos.length === 0 && <p className="vazio">Nenhum pagamento ainda.</p>}
          <h2 className="subtitulo">Correções</h2>
          <table>
            <thead><tr><th>Quando</th><th>De</th><th>Para</th><th>Motivo</th></tr></thead>
            <tbody>
              {correcoes.map((c) => (
                <tr key={c.id}><td>{dia(c.em.slice(0, 10))}</td><td>{dia(c.de)}</td><td>{dia(c.para)}</td><td>{c.motivo}</td></tr>
              ))}
            </tbody>
          </table>
          {correcoes.length === 0 && <p className="vazio">Nenhuma correção.</p>}
        </section>
      </div>
    </>
  );
}
