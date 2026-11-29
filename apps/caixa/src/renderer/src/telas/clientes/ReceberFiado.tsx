import { useState, type FormEvent } from 'react';
import { parseReais, type FormaRecebimento } from '@origem/core';
import { reais } from '@origem/ui';
import { ErroTela, useExecutor } from '../comum';
import './clientes.css';

const FORMAS: { valor: FormaRecebimento; nome: string }[] = [
  { valor: 'dinheiro', nome: 'Dinheiro' }, { valor: 'pix', nome: 'Pix' }, { valor: 'debito', nome: 'Débito' }, { valor: 'credito', nome: 'Crédito' },
];

/** "R$ 30,00" → "30,00": o campo começa com o valor em aberto e pode ser trocado por um recebimento parcial. */
const semMoeda = (centavos: number): string => reais(centavos).replace(/^R\$\s*/, '');

/**
 * Receber fiado: valor (padrão = em aberto), forma e observação. Vai como comando do caixa (exige caixa aberto) e entra
 * no resumo da sessão; o mesmo recebimentoId é a chave para não duplicar se o clique se repetir.
 */
export function ReceberFiado({ clienteId, nome, devidoCentavos, aoReceber, aoFechar }: {
  clienteId: string; nome: string; devidoCentavos: number; aoReceber: () => void | Promise<void>; aoFechar: () => void;
}) {
  const [valor, setValor] = useState(semMoeda(devidoCentavos));
  const [forma, setForma] = useState<FormaRecebimento>('dinheiro');
  const [observacao, setObservacao] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const ex = useExecutor(aoReceber);

  async function receber(e: FormEvent) {
    e.preventDefault();
    setAviso(null);
    const v = parseReais(valor);
    if (v === null || v <= 0) { setAviso('Informe um valor maior que zero'); return; }
    await ex.executar(`receber:${clienteId}`, (id) => ({
      tipo: 'receber_fiado', recebimentoId: id, devedor: { tipo: 'cliente', id: clienteId }, valorCentavos: v, forma,
      observacao: observacao.trim(),
    }));
  }

  return (
    <div className="cli-fundo-dialogo">
      <form className="cli-dialogo" role="dialog" aria-modal="true" aria-labelledby="receber-fiado-titulo" onSubmit={(e) => void receber(e)}>
        <h3 id="receber-fiado-titulo">Receber fiado</h3>
        <p className="cli-apagado">{`${nome} · em aberto ${reais(devidoCentavos)}`}</p>
        <label className="cli-campo">
          <span className="cli-rotulo">Valor</span>
          <input type="text" inputMode="decimal" autoFocus value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <div className="cli-campo">
          <span className="cli-rotulo" id="receber-fiado-forma">Forma</span>
          <div className="cli-formas" role="radiogroup" aria-labelledby="receber-fiado-forma">
            {FORMAS.map((f) => (
              <label key={f.valor} className={`cli-forma${forma === f.valor ? ' ativo' : ''}`}>
                <input type="radio" name="forma-fiado" value={f.valor} checked={forma === f.valor} onChange={() => setForma(f.valor)} />
                {f.nome}
              </label>
            ))}
          </div>
        </div>
        <label className="cli-campo">
          <span className="cli-rotulo">Observação</span>
          <input type="text" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
        </label>
        {aviso && <p className="erro" role="alert">{aviso}</p>}
        <ErroTela erro={ex.erro} />
        <div className="cli-botoes">
          <button type="button" onClick={aoFechar}>Cancelar</button>
          <button type="submit" className="primario" disabled={ex.ocupado}>Receber</button>
        </div>
      </form>
    </div>
  );
}
