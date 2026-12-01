import { useState, type FormEvent } from 'react';
import { parseReais, type Conta, type EstadoComanda, type Produto } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { MSG_PRECISA_GERENTE, nomeDoItem, useExecutor } from './comum';
import './telas.css';

/** Valor digitado: R$ em centavos; % como número (aceita vírgula), de 0 a 100. null = inválido. */
function lerValor(tipo: 'reais' | 'percentual', txt: string): number | null {
  if (txt.trim() === '') return null;
  if (tipo === 'reais') {
    const c = parseReais(txt);
    return c !== null && c > 0 ? c : null;
  }
  const n = Number(txt.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : null;
}

/**
 * Desconto na conta ou num item, em R$ ou %, sempre com motivo. Acima do limite da loja o caixa responde "Precisa do PIN
 * de um gerente": aparece o PIN e o mesmo desconto vai de novo com ele.
 */
export function Desconto({ estado, conta, produtos, recarregar, aoFechar }: {
  estado: EstadoComanda; conta: Conta; produtos: Map<string, Produto>; recarregar: () => void | Promise<void>; aoFechar: () => void;
}) {
  const ex = useExecutor(recarregar);
  const [alvo, setAlvo] = useState<'conta' | 'item'>('conta');
  const [itemId, setItemId] = useState('');
  const [tipo, setTipo] = useState<'reais' | 'percentual'>('reais');
  const [valorTxt, setValorTxt] = useState('');
  const [motivo, setMotivo] = useState('');
  const [pedePin, setPedePin] = useState(false);
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  /** o que muda o desconto pede o PIN de novo só se o caixa pedir (outro valor pode caber no limite) */
  const mudou = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPedePin(false); setPin(''); };
  const linhas = conta.linhas.filter((l) => l.unidades.length > 0);
  const valor = lerValor(tipo, valorTxt);
  const pronto = valor !== null && motivo.trim() !== '' && (alvo === 'conta' || itemId !== '') && (!pedePin || pin.trim() !== '');

  async function aplicar(e: FormEvent) {
    e.preventDefault();
    if (!pronto || ex.ocupado || valor === null) return;
    setErro(null);
    try {
      await ex.executarOuLancar('aplicar_desconto', (descontoId) => ({
        tipo: 'aplicar_desconto', comandaId: estado.id, descontoId, alvo, itemId: alvo === 'item' ? itemId : null,
        modo: tipo, valor, motivo: motivo.trim(),
      }), pedePin ? pin.trim() : undefined);
      aoFechar();
    } catch (err) {
      const msg = msgErro(err);
      if (msg.includes(MSG_PRECISA_GERENTE)) setPedePin(true);
      setErro(msg);
    }
  }

  return (
    <form className="form desconto" onSubmit={(e) => void aplicar(e)}>
      <p><strong>Desconto</strong></p>
      <fieldset>
        <legend>Onde</legend>
        <label className="opcao-forma"><input type="radio" name="desconto-alvo" checked={alvo === 'conta'} onChange={() => mudou(setAlvo)('conta')} />Na conta</label>
        <label className="opcao-forma"><input type="radio" name="desconto-alvo" checked={alvo === 'item'} onChange={() => mudou(setAlvo)('item')} />Num item</label>
      </fieldset>
      {alvo === 'item' && (
        <label>Item
          <select value={itemId} onChange={(e) => mudou(setItemId)(e.target.value)}>
            <option value="">Escolha o item</option>
            {linhas.map((l) => (
              <option key={l.itemId} value={l.itemId}>{`${nomeDoItem(estado, produtos, l.itemId)} (${l.unidades.length})`}</option>
            ))}
          </select>
        </label>
      )}
      <fieldset>
        <legend>Tipo</legend>
        <label className="opcao-forma"><input type="radio" name="desconto-tipo" checked={tipo === 'reais'} onChange={() => mudou(setTipo)('reais')} />R$</label>
        <label className="opcao-forma"><input type="radio" name="desconto-tipo" checked={tipo === 'percentual'} onChange={() => mudou(setTipo)('percentual')} />%</label>
      </fieldset>
      <label>Valor
        <input type="text" inputMode="decimal" placeholder={tipo === 'reais' ? reais(0) : '0'} value={valorTxt} onChange={(e) => mudou(setValorTxt)(e.target.value)} />
      </label>
      <label>Motivo
        <input type="text" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {pedePin && (
        <label>PIN do gerente
          <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="submit" className="primario" disabled={!pronto || ex.ocupado}>Aplicar desconto</button>
        <button type="button" onClick={aoFechar}>Voltar</button>
      </div>
    </form>
  );
}
