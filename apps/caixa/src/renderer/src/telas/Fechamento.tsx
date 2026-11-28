import { useState } from 'react';
import { dividirIgual, parseReais, type Conta, type EstadoComanda, type FormaPagamento, type Produto } from '@origem/core';
import { reais } from '@origem/ui';
import { BotaoGaveta, PedirDados, useExecutor } from './comum';
import './telas.css';

const FORMAS: { forma: FormaPagamento; nome: string }[] = [
  { forma: 'dinheiro', nome: 'Dinheiro' }, { forma: 'pix', nome: 'Pix' }, { forma: 'debito', nome: 'Débito' }, { forma: 'credito', nome: 'Crédito' },
];
type Modo = 'valor' | 'dividir' | 'itens';
type Pedido = { tipo: 'estornar'; pagamentoId: string } | { tipo: 'cancelar' } | { tipo: 'reabrir' };

/** Receber (valor, dividir igual ou por itens), estornar, fechar, reabrir e cancelar a comanda. Só o caixa usa. */
export function Fechamento({ estado, conta, produtos, recarregar }: {
  estado: EstadoComanda; conta: Conta; produtos: Map<string, Produto>; recarregar: () => void | Promise<void>;
}) {
  const ex = useExecutor(recarregar);
  const [forma, setForma] = useState<FormaPagamento>('dinheiro');
  const [modo, setModo] = useState<Modo>('valor');
  const [valorTxt, setValorTxt] = useState('');
  const [recebidoTxt, setRecebidoTxt] = useState('');
  const [pessoas, setPessoas] = useState('2');
  const [partes, setPartes] = useState<{ rodada: number; valores: number[]; pagas: Set<number> } | null>(null);
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [pedido, setPedido] = useState<Pedido | null>(null);

  const restante = conta.restanteCentavos;
  const aberta = estado.situacao === 'aberta';

  // ---- valor livre
  const valor = valorTxt.trim() === '' ? restante : parseReais(valorTxt);
  const recebido = recebidoTxt.trim() === '' ? null : parseReais(recebidoTxt);
  const aplicado = valor === null ? 0 : Math.min(valor, restante);
  const troco = forma === 'dinheiro' && recebido !== null ? recebido - aplicado : 0;
  const valorOk = valor !== null && valor > 0 && (forma === 'dinheiro' || valor <= restante)
    && (forma !== 'dinheiro' || recebidoTxt.trim() === '' || (recebido !== null && recebido >= aplicado));

  // ---- por itens
  const nomeDe = (itemId: string) => {
    const it = estado.itens.find((i) => i.id === itemId);
    return produtos.get(it?.produtoId ?? '')?.nome ?? it?.produtoId ?? itemId;
  };
  const linhasAbertas = conta.linhas.filter((l) => l.quantidadeAberta > 0);
  const escolhidos = linhasAbertas.map((l) => ({ l, q: Number(qtds[l.itemId] ?? '0') }));
  const qtdsOk = escolhidos.every(({ l, q }) => Number.isInteger(q) && q >= 0 && q <= l.quantidadeAberta);
  const itensEscolhidos = escolhidos.filter(({ q }) => q > 0);
  const valorItens = itensEscolhidos.reduce((t, { l, q }) => t + q * l.precoUnitarioCentavos, 0);

  const pagar = (chave: string, valorCentavos: number, recebidoCentavos: number | null, itens: { itemId: string; quantidade: number }[]) =>
    ex.executar(chave, (pagamentoId) => ({
      tipo: 'pagar', comandaId: estado.id, pagamentoId, forma, valorCentavos, recebidoCentavos, itens,
    }));

  async function receberValor() {
    if (valor === null) return;
    const id = await pagar('pagar:valor', valor, forma === 'dinheiro' ? recebido : null, []);
    if (id) { setValorTxt(''); setRecebidoTxt(''); }
  }

  async function receberItens() {
    const itens = itensEscolhidos.map(({ l, q }) => ({ itemId: l.itemId, quantidade: q }));
    const id = await pagar('pagar:itens', valorItens, null, itens);
    if (id) setQtds({});
  }

  function calcularPartes() {
    const n = Number(pessoas);
    if (!Number.isInteger(n) || n < 1 || restante <= 0) return;
    setPartes({ rodada: (partes?.rodada ?? 0) + 1, valores: dividirIgual(restante, n), pagas: new Set() });
  }

  async function receberParte(i: number) {
    if (!partes) return;
    const id = await pagar(`pagar:parte:${partes.rodada}:${i}`, partes.valores[i]!, null, []);
    if (id) setPartes({ ...partes, pagas: new Set([...partes.pagas, i]) });
  }

  async function confirmar(d: { motivo: string; pin: string | undefined }) {
    if (!pedido) return;
    const id = pedido.tipo === 'estornar'
      ? await ex.executar(`estornar:${pedido.pagamentoId}`, () => ({ tipo: 'estornar', comandaId: estado.id, pagamentoId: pedido.pagamentoId, motivo: d.motivo }))
      : pedido.tipo === 'cancelar'
        ? await ex.executar('cancelar_comanda', () => ({ tipo: 'cancelar_comanda', comandaId: estado.id, motivo: d.motivo }), d.pin)
        : await ex.executar('reabrir', () => ({ tipo: 'reabrir', comandaId: estado.id, motivo: d.motivo }), d.pin);
    if (id) setPedido(null);
  }

  if (pedido) {
    return (
      <div className="fechamento">
        <PedirDados
          titulo={pedido.tipo === 'estornar' ? 'Estornar pagamento' : pedido.tipo === 'cancelar' ? 'Cancelar a comanda inteira' : 'Reabrir a comanda'}
          motivo pin={pedido.tipo !== 'estornar'} pinObrigatorio={pedido.tipo !== 'estornar'} ocupado={ex.ocupado}
          aoConfirmar={(d) => void confirmar(d)} aoVoltar={() => { setPedido(null); ex.limparErro(); }}
        />
        {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
      </div>
    );
  }

  return (
    <div className="fechamento">
      <h3>Fechamento</h3>
      {estado.pagamentos.length > 0 && (
        <ul aria-label="Pagamentos">
          {estado.pagamentos.map((p) => {
            const nome = FORMAS.find((f) => f.forma === p.forma)?.nome ?? p.forma;
            return (
              <li key={p.id} className={p.estornado ? 'cancelado' : undefined}>
                {p.estornado ? <s>{nome} {reais(p.valorCentavos)}</s> : <>{nome} {reais(p.valorCentavos)}</>}
                {p.estornado && ' (estornado)'}
                {!p.estornado && aberta && <> <button type="button" onClick={() => setPedido({ tipo: 'estornar', pagamentoId: p.id })}>Estornar</button></>}
              </li>
            );
          })}
        </ul>
      )}

      {aberta && restante > 0 && (
        <div className="receber">
          <fieldset>
            <legend>Forma de pagamento</legend>
            {FORMAS.map((f) => (
              <label key={f.forma} className="opcao-forma">
                <input type="radio" name="forma" checked={forma === f.forma} onChange={() => setForma(f.forma)} />{f.nome}
              </label>
            ))}
          </fieldset>
          <div className="acoes">
            <button type="button" className={modo === 'valor' ? 'ativo' : ''} onClick={() => setModo('valor')}>Valor</button>
            <button type="button" className={modo === 'dividir' ? 'ativo' : ''} onClick={() => setModo('dividir')}>Dividir igual</button>
            <button type="button" className={modo === 'itens' ? 'ativo' : ''} onClick={() => setModo('itens')}>Pagar por itens</button>
          </div>

          {modo === 'valor' && (
            <div className="form">
              <label>Valor
                <input type="text" inputMode="decimal" placeholder={reais(restante)} value={valorTxt} onChange={(e) => setValorTxt(e.target.value)} />
              </label>
              {forma === 'dinheiro' && (
                <label>Recebido
                  <input type="text" inputMode="decimal" value={recebidoTxt} onChange={(e) => setRecebidoTxt(e.target.value)} />
                </label>
              )}
              {forma === 'dinheiro' && troco > 0 && <p className="unitario">Troco {reais(troco)}</p>}
              <button type="button" className="primario" disabled={!valorOk || ex.ocupado} onClick={() => void receberValor()}>Receber</button>
            </div>
          )}

          {modo === 'dividir' && (
            <div className="form">
              <label>Pessoas
                <input type="number" min={1} step={1} value={pessoas} onChange={(e) => setPessoas(e.target.value)} />
              </label>
              <button type="button" onClick={calcularPartes}>Calcular partes</button>
              {partes && (
                <ul aria-label="Partes">
                  {partes.valores.map((v, i) => (
                    <li key={i}>
                      Parte {i + 1}: {reais(v)}{' '}
                      {partes.pagas.has(i) ? <span className="ok">recebida</span>
                        : <button type="button" disabled={ex.ocupado || v <= 0} onClick={() => void receberParte(i)}>Receber</button>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {modo === 'itens' && (
            <div className="form">
              {linhasAbertas.map((l) => (
                <label key={l.itemId}>{nomeDe(l.itemId)} (aberto: {l.quantidadeAberta} × {reais(l.precoUnitarioCentavos)})
                  <input type="number" min={0} max={l.quantidadeAberta} step={1} aria-label={`Quantidade de ${nomeDe(l.itemId)}`}
                    value={qtds[l.itemId] ?? '0'} onChange={(e) => setQtds({ ...qtds, [l.itemId]: e.target.value })} />
                </label>
              ))}
              <p className="unitario">Valor dos itens: {reais(valorItens)}</p>
              <button type="button" className="primario" disabled={!qtdsOk || valorItens <= 0 || ex.ocupado} onClick={() => void receberItens()}>Receber itens</button>
            </div>
          )}
        </div>
      )}

      {conta.creditoCentavos > 0 && (
        <p className="erro">Estorne {reais(conta.creditoCentavos)}: foi pago a mais e a comanda não fecha com crédito.</p>
      )}

      <div className="acoes">
        {aberta && (
          <button type="button" className="primario" disabled={restante > 0 || conta.creditoCentavos > 0 || ex.ocupado}
            onClick={() => void ex.executar('fechar', () => ({ tipo: 'fechar', comandaId: estado.id }))}>Fechar comanda</button>
        )}
        {aberta && <button type="button" onClick={() => setPedido({ tipo: 'cancelar' })}>Cancelar comanda</button>}
        {estado.situacao === 'fechada' && <button type="button" onClick={() => setPedido({ tipo: 'reabrir' })}>Reabrir</button>}
        <BotaoGaveta />
      </div>
      {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
    </div>
  );
}
