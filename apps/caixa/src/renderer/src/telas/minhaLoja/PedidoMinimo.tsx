import { useRef, useState } from 'react';
import { parseReais } from '@origem/core';
import { msgErro } from '@origem/ui';
import { ErroTela } from '../comum';
import { Dialogo } from '../financeiro/Dialogos';

export const TEXTO_PEDIDO_MINIMO = 'O valor mínimo em produtos para a loja online aceitar um pedido com entrega. A taxa de entrega não conta, e retirada na loja não tem mínimo.';

/** Centavos como o campo mostra: 1250 → "12,50". */
export const emReais = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

/** O modal do print: o valor mínimo dos produtos para a loja online aceitar um pedido com entrega (zerado: qualquer valor entra). */
export function PedidoMinimo({ centavos, aoSalvar, aoFechar }: { centavos: number; aoSalvar: () => void | Promise<void>; aoFechar: () => void }) {
  const [valor, setValor] = useState(emReais(centavos));
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const configId = useRef(crypto.randomUUID());

  async function salvar() {
    if (ocupado) return;
    setErro(null);
    const v = valor.trim() === '' ? 0 : parseReais(valor);
    if (v === null || v < 0) { setErro('Informe um valor válido'); return; }
    setOcupado(true);
    try {
      await window.api.configurarMinhaLoja({ configId: configId.current, parcial: { online: { pedidoMinimoCentavos: v } } });
      await aoSalvar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Dialogo titulo="Pedido mínimo" aoEnviar={() => void salvar()}>
      <button type="button" className="mloja-x" aria-label="Fechar janela" onClick={aoFechar}>×</button>
      <p className="cli-apagado">{TEXTO_PEDIDO_MINIMO}</p>
      <label className="cli-campo">
        <span className="cli-rotulo">Valor mínimo em produtos</span>
        <span className="mloja-campo-reais"><span aria-hidden="true">R$</span>
          <input type="text" inputMode="decimal" autoFocus aria-label="Valor mínimo em produtos" value={valor} onChange={(e) => setValor(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
        </span>
      </label>
      <p className="cli-apagado">Zerado: qualquer valor entra.</p>
      <ErroTela erro={erro} />
      <div className="cli-botoes">
        <button type="button" onClick={aoFechar}>Fechar</button>
        <button type="submit" className="primario" disabled={ocupado}>Salvar</button>
      </div>
    </Dialogo>
  );
}
