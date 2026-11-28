import type { Conta, EstadoComanda, Pessoa, Produto } from '@origem/core';
import { reais } from './formato';
import { BOTAO, textoEscolhas } from './estilo';

export interface AcoesComanda {
  cancelar?: (itemId: string) => void;
  transferir?: () => void;
  trocarMesa?: () => void;
  conferencia?: () => void;
}

/** Itens da comanda, total/pago/restante e só os botões das ações recebidas. */
export function ComandaView({ estado, conta, produtos, pessoas, acoes }: {
  estado: EstadoComanda; conta: Conta; produtos: Map<string, Produto>; pessoas: Map<string, Pessoa>; acoes: AcoesComanda;
}) {
  const linhas = new Map(conta.linhas.map((l) => [l.itemId, l]));
  return (
    <div className="comanda-view">
      <ul>
        {estado.itens.map((i) => {
          const p = produtos.get(i.produtoId);
          const linha = linhas.get(i.id);
          const detalhe = p ? textoEscolhas(p, i.escolhas) : '';
          const texto = (
            <>
              {i.quantidade}x {p?.nome ?? i.produtoId}
              {detalhe && ` (${detalhe})`}
              {i.observacao && ` — ${i.observacao}`}
            </>
          );
          return (
            <li key={i.id} className={i.cancelado ? 'cancelado' : undefined}>
              {i.cancelado ? <s>{texto}</s> : texto}
              {linha && <> <span className="total-linha">{reais(linha.totalAbertoCentavos + linha.totalPagoPorItemCentavos)}</span></>}
              {' '}<span className="garcom">{pessoas.get(i.pessoaId)?.nome ?? ''}</span>
              {!i.cancelado && acoes.cancelar && (
                <> <button type="button" style={BOTAO} onClick={() => acoes.cancelar?.(i.id)}>Cancelar item</button></>
              )}
            </li>
          );
        })}
      </ul>
      <p>Total: {reais(conta.totalCentavos)}</p>
      <p>Pago: {reais(conta.pagoCentavos)}</p>
      <p>Restante: {reais(conta.restanteCentavos)}</p>
      <div className="acoes">
        {acoes.transferir && <button type="button" style={BOTAO} onClick={acoes.transferir}>Transferir</button>}
        {acoes.trocarMesa && <button type="button" style={BOTAO} onClick={acoes.trocarMesa}>Trocar mesa</button>}
        {acoes.conferencia && <button type="button" style={BOTAO} onClick={acoes.conferencia}>Conferência</button>}
      </div>
    </div>
  );
}
