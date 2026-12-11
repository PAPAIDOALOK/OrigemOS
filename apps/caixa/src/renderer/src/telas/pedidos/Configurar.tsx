import { useId, useRef, useState, type ReactNode } from 'react';
import type { FluxoPedidos, TipoVenda } from '@origem/core';
import { EVENTO_OPERADOR } from '../comum';
import { msgErro } from '../formato';

const TIPOS: readonly { tipo: TipoVenda; nome: string }[] = [
  { tipo: 'mesa', nome: 'Mesa' }, { tipo: 'comanda', nome: 'Comanda' }, { tipo: 'balcao', nome: 'Balcão' },
  { tipo: 'entrega', nome: 'Entrega' }, { tipo: 'retirada', nome: 'Retirada' },
];

/** Janela por cima do quadro (fecha no ×, no clique fora e no Esc). */
export function JanelaPedidos({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div className="ped-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="ped-janela" role="dialog" aria-modal="true" aria-labelledby={id}
        onKeyDown={(e) => { if (e.key === 'Escape') aoFechar(); }}>
        <button type="button" className="ped-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        <h3 id={id}>{titulo}</h3>
        {children}
      </div>
    </div>
  );
}

/**
 * Configurar: para cada tipo de venda (Mesa, Comanda, Balcão, Entrega, Retirada), as chaves `Em preparo` e `Em entrega`. Novo e
 * Finalizado valem sempre. Salvar pede o gerente como os outros cadastros: com o operador gerente (ou loja sem gerente)
 * grava direto; senão pede o PIN de um gerente e então grava.
 */
export function Configurar({ fluxo, aoFechar, aoSalvar }: { fluxo: FluxoPedidos; aoFechar: () => void; aoSalvar: () => void }) {
  const [rascunho, setRascunho] = useState<FluxoPedidos>(fluxo);
  const [erro, setErro] = useState<string | null>(null);
  const [pedirPin, setPedirPin] = useState(false);
  const [pin, setPin] = useState('');
  const ocupado = useRef(false);

  const mudar = (tipo: TipoVenda, chave: 'preparo' | 'entrega', valor: boolean) =>
    setRascunho((r) => ({ ...r, [tipo]: { ...r[tipo], [chave]: valor } }));

  async function gravar() {
    await window.api.salvarFluxoPedidos(rascunho);
    aoSalvar();
  }

  async function salvar() {
    if (ocupado.current) return;
    ocupado.current = true;
    setErro(null);
    try {
      const [operador, pessoas] = await Promise.all([window.api.operadorAtual(), window.api.listarPessoas()]);
      const gerente = !!operador && pessoas.some((p) => p.id === operador.id && p.ativo && p.gerente);
      if (gerente || !pessoas.some((p) => p.ativo && p.gerente)) await gravar();
      else setPedirPin(true);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      ocupado.current = false;
    }
  }

  async function confirmarPin() {
    if (ocupado.current || pin.trim() === '') return;
    ocupado.current = true;
    setErro(null);
    try {
      const gerente = await window.api.entrarOperador(pin.trim(), { exigirGerente: true });
      window.dispatchEvent(new CustomEvent(EVENTO_OPERADOR, { detail: gerente }));
      await gravar();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setPin('');
      ocupado.current = false;
    }
  }

  return (
    <JanelaPedidos titulo="Configurar" aoFechar={aoFechar}>
      <p className="ped-apagado">O caminho de cada pedido até Finalizado. Novo e Finalizado valem sempre.</p>
      <ul className="ped-config" aria-label="Caminho por tipo de venda">
        {TIPOS.map(({ tipo, nome }) => (
          <li key={tipo}>
            <strong>{nome}</strong>
            {(['preparo', 'entrega'] as const).map((chave) => (
              <label key={chave} className="ped-chave">
                <input type="checkbox" role="switch" aria-label={`${nome}: ${chave === 'preparo' ? 'Em preparo' : 'Em entrega'}`}
                  checked={rascunho[tipo][chave]} onChange={(e) => mudar(tipo, chave, e.target.checked)} />
                <span>{chave === 'preparo' ? 'Em preparo' : 'Em entrega'}</span>
              </label>
            ))}
          </li>
        ))}
      </ul>
      {pedirPin && (
        <form className="ped-pin" onSubmit={(e) => { e.preventDefault(); void confirmarPin(); }}>
          <p className="ped-apagado">Salvar precisa do PIN de um gerente.</p>
          <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN do gerente" value={pin} autoFocus
            onChange={(e) => setPin(e.target.value)} />
          <button type="submit" className="ped-primario" disabled={pin.trim() === ''}>Confirmar</button>
        </form>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="ped-janela-botoes">
        <button type="button" className="ped-secundario" onClick={aoFechar}>Cancelar</button>
        {!pedirPin && <button type="button" className="ped-primario" onClick={() => void salvar()}>Salvar</button>}
      </div>
    </JanelaPedidos>
  );
}
