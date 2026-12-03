import { brutoDaLinha, descontosDaComanda, rotuloLeveN } from '@origem/core';
import type { Conta, EstadoComanda, Pessoa, Produto, RegraLeveN, UnidadeAberta } from '@origem/core';
import { reais } from './formato';
import { BOTAO, textoEscolhas, textoEscolhasCombo, textoRemovidos, textoSabores } from './estilo';
import { textoPeso } from './QuantoPesou';

export interface AcoesComanda {
  cancelar?: (itemId: string) => void;
  transferir?: () => void;
  trocarMesa?: () => void;
  conferencia?: () => void;
  /** remove o desconto (quem chama pede o motivo); o botão só aparece no desconto que ainda está em unidade aberta */
  removerDesconto?: (descontoId: string) => void;
}

/** regras que não precisam de aviso na linha: o preço de sempre */
const SEM_ROTULO = new Set(['', 'Normal', 'Combo']);

/**
 * A regra de preço das unidades abertas de uma linha. Uma regra só: o rótulo ("Leve 3 por R$ 25", "Promoção",
 * "Atacado 6+"; nada no preço normal e no combo). Regras diferentes: "3× Leve 3 por R$ 25 · 1× R$ 10,00 Normal", com o
 * preço por unidade (bruto, antes dos descontos) quando todas as daquela regra custam o mesmo. Com `regras`, a unidade de um grupo
 * Leve N mostra o rótulo da vitrine; sem ela (ou com a regra apagada), o texto do motor.
 */
export function textoRegras(unidades: UnidadeAberta[], regras: RegraLeveN[] = []): string {
  const porRegra = new Map<string, number[]>();
  for (const u of unidades) {
    const r = u.regraId ? regras.find((x) => x.id === u.regraId) : undefined;
    const rotulo = r ? rotuloLeveN(r) : u.regra;
    porRegra.set(rotulo, [...(porRegra.get(rotulo) ?? []), u.precoCentavos]);
  }
  const partes = [...porRegra];
  if (partes.length === 1) return SEM_ROTULO.has(partes[0]![0]) ? '' : partes[0]![0];
  return partes.map(([rotulo, precos]) => {
    const unico = precos.every((p) => p === precos[0]);
    return [`${precos.length}×`, unico ? reais(precos[0]!) : '', rotulo].filter((t) => t !== '').join(' ');
  }).join(' · ');
}

/**
 * Itens da comanda (com a regra de preço de cada linha), as linhas de desconto, total/pago/restante e só os botões
 * das ações recebidas. As linhas mostram o valor bruto e os descontos subtraem: Σ linhas − Σ descontos = Total. `regras`: as regras Leve N, para o rótulo da vitrine nas linhas.
 * `nomesInsumos`: nome de cada insumo, para o "sem Cebola" da linha (sem ele, o id). Combinação: "½ Batata + ½ Calabresa" na linha.
 * Por quilo: "0,679 kg × R$ 59,90/kg" na linha.
 */
export function ComandaView({ estado, conta, produtos, pessoas, acoes, regras, nomesInsumos }: {
  estado: EstadoComanda; conta: Conta; produtos: Map<string, Produto>; pessoas: Map<string, Pessoa>; acoes: AcoesComanda;
  regras?: RegraLeveN[]; nomesInsumos?: Map<string, string>;
}) {
  const linhas = new Map(conta.linhas.map((l) => [l.itemId, l]));
  const descontos = descontosDaComanda(estado);
  return (
    <div className="comanda-view">
      <ul>
        {estado.itens.map((i) => {
          const p = produtos.get(i.produtoId);
          const linha = linhas.get(i.id);
          const detalhe = [textoPeso(i, produtos), textoSabores(i.sabores, i.quantidade, produtos), p ? textoEscolhas(p, i.escolhas) : '', textoRemovidos(i.removidos, nomesInsumos), textoEscolhasCombo(i.escolhasCombo, i.quantidade, produtos)]
            .filter((t) => t !== '').join(' · ');
          const regra = linha && !i.cancelado ? textoRegras(linha.unidades, regras) : '';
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
              {linha && <> <span className="total-linha">{reais(brutoDaLinha(i, linha))}</span></>}
              {' '}<span className="garcom">{pessoas.get(i.pessoaId)?.nome ?? ''}</span>
              {regra && <> <small className="regra">{regra}</small></>}
              {!i.cancelado && acoes.cancelar && (
                <> <button type="button" style={BOTAO} onClick={() => acoes.cancelar?.(i.id)}>Cancelar item</button></>
              )}
            </li>
          );
        })}
      </ul>
      {descontos.length > 0 && (
        <ul className="descontos" aria-label="Descontos">
          {descontos.map((d) => (
            <li key={d.descontoId}>
              Desconto: {d.motivo} <span className="total-linha">−{reais(d.centavos)}</span>
              {d.removivel && acoes.removerDesconto && (
                <> <button type="button" style={BOTAO} aria-label={`Remover desconto: ${d.motivo}`}
                  onClick={() => acoes.removerDesconto?.(d.descontoId)}>Remover</button></>
              )}
            </li>
          ))}
        </ul>
      )}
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
