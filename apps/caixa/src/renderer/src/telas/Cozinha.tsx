import { useCallback, useEffect, useState } from 'react';
import { msgErro } from '@origem/ui';
import type { ItemFila } from '../../../shared/api';
import { useAtualizar } from './comum';
import './telas.css';

const ESTADOS: Record<ItemFila['estado'], string> = { pendente: 'Pendente', impresso: 'Impresso', erro: 'Erro' };

function titulo(i: ItemFila): string {
  const c = i.conteudo;
  if (!c) return 'Impressão';
  if (c.tipo === 'pedido') return `Pedido: ${c.comanda}`;
  if (c.tipo === 'cancelamento') return `Cancelamento: ${c.comanda}`;
  return `Conferência: ${c.comanda}`;
}

function detalhe(i: ItemFila): string {
  const c = i.conteudo;
  if (!c || c.tipo === 'conferencia') return '';
  return c.itens.map((x) => `${x.quantidade}x ${x.produto}`).join(', ');
}

/** Fila de impressão ainda não vista: o que falta imprimir ou deu erro, com Reimprimir e Visto. */
export function Cozinha() {
  const [fila, setFila] = useState<ItemFila[]>([]);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const todas = await window.api.filaImpressao();
      setFila(todas.filter((i) => !i.visto));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  useAtualizar(carregar, 'cozinha');
  // a impressão acontece no main sem aviso para cá: olha a fila de novo a cada 5 s
  useEffect(() => {
    const t = setInterval(() => { void carregar(); }, 5000);
    return () => clearInterval(t);
  }, [carregar]);

  async function agir(acao: 'reimprimir' | 'marcarVisto', id: string) {
    try {
      await window.api[acao](id);
      await carregar();
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  return (
    <section className="tela cozinha">
      {erro && <p className="erro" role="alert">{erro}</p>}
      {fila.length === 0 ? <p>Nada na fila.</p> : (
        <ul>
          {fila.map((i) => (
            <li key={i.id} className={i.estado === 'erro' ? 'falta' : ''}>
              <strong>{titulo(i)}</strong>
              {` · ${i.papel === 'cozinha' ? 'Cozinha' : 'Caixa'} · `}
              <span className="selo neutro">{ESTADOS[i.estado]}</span>
              {detalhe(i) && <div>{detalhe(i)}</div>}
              {i.erro && <div className="erro">{i.erro}</div>}
              {i.tentativas > 0 && <div>{`${i.tentativas} ${i.tentativas === 1 ? 'tentativa' : 'tentativas'}`}</div>}
              <div className="acoes">
                <button type="button" onClick={() => void agir('reimprimir', i.id)}>Reimprimir</button>
                <button type="button" onClick={() => void agir('marcarVisto', i.id)}>Visto</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
