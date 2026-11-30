import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { parseReais, type ContaAPagar, type FormaPagamentoCompra } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { ErroTela } from '../comum';
import { diaLocal } from '../Posicao';
import '../clientes/clientes.css';
import './fornecedores.css';

export const NOME_FORMA_COMPRA: Record<FormaPagamentoCompra, string> = {
  dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', boleto: 'Boleto', cheque: 'Cheque',
  transferencia: 'Transferência', dinheiro_caixa: 'Dinheiro do caixa',
};
const FORMAS: FormaPagamentoCompra[] = ['dinheiro', 'pix', 'debito', 'credito', 'boleto', 'cheque', 'transferencia'];

/**
 * Botões de forma de pagar fornecedor (Pagar conta e a compra). "Dinheiro do caixa" entra no fim só com o caixa
 * aberto, porque vira sangria. `rotuloId`: o texto que dá nome ao grupo; `nome`: o name dos radios.
 */
export function EscolhaForma({ valor, aoMudar, rotuloId, nome }: {
  valor: FormaPagamentoCompra | null; aoMudar: (f: FormaPagamentoCompra) => void; rotuloId: string; nome: string;
}) {
  const [caixaAberto, setCaixaAberto] = useState(false);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.sessaoAberta()).then((s) => { if (vivo) setCaixaAberto(s !== null); }, () => {});
    return () => { vivo = false; };
  }, []);
  const formas = caixaAberto ? [...FORMAS, 'dinheiro_caixa' as const] : FORMAS;
  return (
    <div className="cli-formas" role="radiogroup" aria-labelledby={rotuloId}>
      {formas.map((f) => (
        <label key={f} className={`cli-forma${valor === f ? ' ativo' : ''}`}>
          <input type="radio" name={nome} value={f} checked={valor === f} onChange={() => aoMudar(f)} />
          {NOME_FORMA_COMPRA[f]}
        </label>
      ))}
    </div>
  );
}

/** "R$ 1.320,00" → "1.320,00": o campo começa com o saldo da parcela e pode virar um pagamento parcial. */
const semMoeda = (centavos: number): string => reais(centavos).replace(/^R\$\s*/, '');

/**
 * Pagar uma parcela: valor (padrão = saldo), forma e "Pago em" (hoje). "Dinheiro do caixa" só aparece com o caixa
 * aberto (vira sangria). O mesmo pagamentoId vale até dar certo, então repetir o clique não paga duas vezes.
 */
export function PagarConta({ conta, descricao, aoPagar, aoFechar }: {
  conta: ContaAPagar;
  /** quem e de qual compra, na linha abaixo do título */
  descricao: string;
  aoPagar: () => void | Promise<void>; aoFechar: () => void;
}) {
  const tituloId = useId();
  const formaId = useId();
  const [valor, setValor] = useState(semMoeda(conta.saldoCentavos));
  const [forma, setForma] = useState<FormaPagamentoCompra>('dinheiro');
  const [pagoEm, setPagoEm] = useState(diaLocal());
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pagamentoId = useRef(crypto.randomUUID());

  async function pagar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setErro(null);
    const v = parseReais(valor);
    if (v === null || v <= 0) { setErro('Informe um valor maior que zero'); return; }
    setOcupado(true);
    try {
      await window.api.pagarConta({
        pagamentoId: pagamentoId.current, compraId: conta.compraId, parcela: conta.parcela, valorCentavos: v, forma, pagoEm,
      });
      await aoPagar();
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="cli-fundo-dialogo">
      <form className="cli-dialogo" role="dialog" aria-modal="true" aria-labelledby={tituloId} onSubmit={(e) => void pagar(e)}>
        <h3 id={tituloId}>Pagar conta</h3>
        <p className="cli-apagado">{`${descricao} · saldo ${reais(conta.saldoCentavos)}`}</p>
        <label className="cli-campo">
          <span className="cli-rotulo">Valor</span>
          <input type="text" inputMode="decimal" autoFocus value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <div className="cli-campo">
          <span className="cli-rotulo" id={formaId}>Forma</span>
          <EscolhaForma valor={forma} aoMudar={setForma} rotuloId={formaId} nome="forma-conta" />
        </div>
        <label className="cli-campo">
          <span className="cli-rotulo">Pago em</span>
          <input type="date" className="forn-data" value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
        </label>
        <ErroTela erro={erro} />
        <div className="cli-botoes">
          <button type="button" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="primario" disabled={ocupado}>Pagar</button>
        </div>
      </form>
    </div>
  );
}
