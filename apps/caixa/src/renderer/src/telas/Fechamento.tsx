import { useState } from 'react';
import { descontosDaComanda, dividirIgual, type FormaPrevista, parseReais, type Conta, type Devedor, type EstadoComanda, type FormaPagamento, type Produto } from '@origem/core';
import { reais, textoPeso, textoRemovidos, textoSabores } from '@origem/ui';
import { BotaoGaveta, nomeDoItem, PedirDados, useExecutor, useNomesInsumos } from './comum';
import { Desconto } from './Desconto';
import { ParaQuemFicaAConta } from './clientes/ParaQuemFicaAConta';
import './telas.css';

const FORMAS: { forma: FormaPagamento; nome: string }[] = [
  { forma: 'dinheiro', nome: 'Dinheiro' }, { forma: 'pix', nome: 'Pix' }, { forma: 'debito', nome: 'Débito' }, { forma: 'credito', nome: 'Crédito' },
  { forma: 'fiado', nome: 'Fiado' },
];
/**
 * A forma que o cliente da loja online escolheu no site, já marcada ao receber: dinheiro e pix têm a mesma forma aqui. Cartão
 * pode ser débito ou crédito (o site não pergunta): fica o padrão (Dinheiro) e o aviso "Pagamento previsto" manda escolher.
 */
const PREVISTA: Record<FormaPrevista, { marca: FormaPagamento | null; nome: string }> = {
  dinheiro: { marca: 'dinheiro', nome: 'Dinheiro' }, pix: { marca: 'pix', nome: 'Pix' }, cartao: { marca: null, nome: 'Cartão (escolha Débito ou Crédito)' },
};
const formaInicial = (estado: EstadoComanda): FormaPagamento => (estado.online ? PREVISTA[estado.online.pagamento.forma].marca : null) ?? 'dinheiro';

type Modo = 'valor' | 'dividir' | 'itens';
type Pedido = { tipo: 'estornar'; pagamentoId: string } | { tipo: 'cancelar' } | { tipo: 'reabrir' } | { tipo: 'remover_desconto'; descontoId: string };

/**
 * Receber (valor, dividir igual ou por itens), desconto, estornar, fechar, reabrir e cancelar a comanda. Só o caixa usa.
 * `descontos`: lista os descontos com Remover (no PDV, onde a conta não aparece ao lado; em Mesas a ComandaView já lista).
 */
export function Fechamento({ estado, conta, produtos, recarregar, descontos = false }: {
  estado: EstadoComanda; conta: Conta; produtos: Map<string, Produto>; recarregar: () => void | Promise<void>; descontos?: boolean;
}) {
  const ex = useExecutor(recarregar);
  const [forma, setForma] = useState<FormaPagamento>(() => formaInicial(estado));
  // outra comanda na mesma tela (Comandas): começa de novo pela forma prevista dela
  const [comandaDaForma, setComandaDaForma] = useState(estado.id);
  if (comandaDaForma !== estado.id) { setComandaDaForma(estado.id); setForma(formaInicial(estado)); }
  const [modo, setModo] = useState<Modo>('valor');
  const [valorTxt, setValorTxt] = useState('');
  const [recebidoTxt, setRecebidoTxt] = useState('');
  const [pessoas, setPessoas] = useState('2');
  const [partes, setPartes] = useState<{ rodada: number; base: number; valores: number[]; pagas: Set<number> } | null>(null);
  const [recebidosParte, setRecebidosParte] = useState<Record<number, string>>({});
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [pedido, setPedido] = useState<Pedido | null>(null);
  /** Fiado escolhido: a janela "Para quem fica a conta?" fica aberta até lançar ou cancelar; guarda a forma de antes */
  const [fiadoDe, setFiadoDe] = useState<FormaPagamento | null>(null);
  const [desconto, setDesconto] = useState(false);

  const restante = conta.restanteCentavos;
  const aberta = estado.situacao === 'aberta';

  // ---- valor livre
  const valor = valorTxt.trim() === '' ? restante : parseReais(valorTxt);
  const dinheiro = forma === 'dinheiro';
  /** recebido digitado (null = não informado); `ok` segue o core: recebido menor que o valor não passa */
  const conferir = (txt: string, valorCentavos: number) => {
    const informado = txt.trim() === '' ? null : parseReais(txt);
    const efetivo = informado ?? valorCentavos;
    const aplicadoDe = Math.min(valorCentavos, restante);
    return { informado, troco: Math.max(0, efetivo - aplicadoDe), ok: txt.trim() === '' || (informado !== null && informado >= valorCentavos) };
  };
  const cv = valor === null ? null : conferir(recebidoTxt, valor);
  const troco = dinheiro && cv ? cv.troco : 0;
  const valorOk = valor !== null && valor > 0 && (dinheiro || valor <= restante) && (!dinheiro || (cv?.ok ?? false));

  // ---- por itens
  const nomesInsumos = useNomesInsumos();
  /** "Suco", "Suco (sem Gelo)", "Meio a meio (½ Batata + ½ Calabresa)" ou "Picanha (0,679 kg × R$ 59,90/kg)" */
  const nomeDe = (itemId: string) => {
    const i = estado.itens.find((x) => x.id === itemId);
    const detalhe = [i ? textoPeso(i, produtos) : '', textoSabores(i?.sabores, i?.quantidade ?? 0, produtos), textoRemovidos(i?.removidos, nomesInsumos)]
      .filter((t) => t !== '').join(', ');
    return `${nomeDoItem(estado, produtos, itemId)}${detalhe ? ` (${detalhe})` : ''}`;
  };
  const linhasAbertas = conta.linhas.filter((l) => l.quantidadeAberta > 0);
  const escolhidos = linhasAbertas.map((l) => ({ l, q: Number(qtds[l.itemId] ?? '0') }));
  const qtdsOk = escolhidos.every(({ l, q }) => Number.isInteger(q) && q >= 0 && q <= l.quantidadeAberta);
  const itensEscolhidos = escolhidos.filter(({ q }) => q > 0);
  // as próximas q unidades abertas, na ordem do motor (a mesma do pagar), cada uma com o seu preço já com desconto
  const liquidoDas = (l: Conta['linhas'][number], q: number) => l.unidades.slice(0, q).reduce((t, u) => t + u.precoCentavos - u.reducaoCentavos, 0);
  const valorItens = itensEscolhidos.reduce((t, { l, q }) => t + liquidoDas(l, q), 0);
  const ci = conferir(recebidoTxt, valorItens);

  const pagar = (chave: string, valorCentavos: number, recebidoCentavos: number | null, itens: { itemId: string; quantidade: number }[]) =>
    ex.executar(chave, (pagamentoId) => ({
      tipo: 'pagar', comandaId: estado.id, pagamentoId, forma, valorCentavos, recebidoCentavos, itens,
    }));

  /** Fiado é sempre do valor (o restante, ou a parte digitada em Valor); a janela diz para quem fica. */
  function escolherForma(f: FormaPagamento) {
    if (f !== 'fiado') { setForma(f); return; }
    ex.limparErro();
    setFiadoDe(forma);
    setForma('fiado');
    setModo('valor');
  }
  const cancelarFiado = () => { setForma(fiadoDe ?? 'dinheiro'); setFiadoDe(null); ex.limparErro(); };

  async function lancarFiado(devedor: Devedor, gerentePin?: string) {
    if (valor === null || valor <= 0 || valor > restante) return;
    const id = await ex.executar('pagar:fiado', (pagamentoId) => ({
      tipo: 'pagar', comandaId: estado.id, pagamentoId, forma: 'fiado', valorCentavos: valor, recebidoCentavos: null, itens: [], devedor,
    }), gerentePin);
    if (id) { setValorTxt(''); setForma('dinheiro'); setFiadoDe(null); }
  }

  async function receberValor() {
    if (valor === null) return;
    const id = await pagar('pagar:valor', valor, dinheiro ? cv!.informado : null, []);
    if (id) { setValorTxt(''); setRecebidoTxt(''); }
  }

  async function receberItens() {
    const itens = itensEscolhidos.map(({ l, q }) => ({ itemId: l.itemId, quantidade: q }));
    const id = await pagar('pagar:itens', valorItens, dinheiro ? ci.informado : null, itens);
    if (id) { setQtds({}); setRecebidoTxt(''); }
  }

  function calcularPartes() {
    const n = Number(pessoas);
    if (!Number.isInteger(n) || n < 1 || restante <= 0) return;
    setPartes({ rodada: (partes?.rodada ?? 0) + 1, base: restante, valores: dividirIgual(restante, n), pagas: new Set() });
    setRecebidosParte({});
  }

  async function receberParte(i: number) {
    if (!partes) return;
    const v = partes.valores[i]!;
    const c = conferir(recebidosParte[i] ?? '', v);
    if (dinheiro && !c.ok) return;
    const antes = partes;
    setPartes({ ...partes, pagas: new Set([...partes.pagas, i]) }); // marca já: o total muda assim que o pagamento grava
    const id = await pagar(`pagar:parte:${partes.rodada}:${i}`, v, dinheiro ? c.informado : null, []);
    if (!id) setPartes(antes);
  }

  // as partes só valem enquanto o restante é o do cálculo menos o que elas mesmas receberam
  const somaPagas = partes ? [...partes.pagas].reduce((t, i) => t + partes.valores[i]!, 0) : 0;
  const partesValidas = partes !== null && (restante === partes.base || restante === partes.base - somaPagas);

  async function confirmar(d: { motivo: string; pin: string | undefined }) {
    if (!pedido) return;
    const id = pedido.tipo === 'estornar'
      ? await ex.executar(`estornar:${pedido.pagamentoId}`, () => ({ tipo: 'estornar', comandaId: estado.id, pagamentoId: pedido.pagamentoId, motivo: d.motivo }))
      : pedido.tipo === 'cancelar'
        ? await ex.executar('cancelar_comanda', () => ({ tipo: 'cancelar_comanda', comandaId: estado.id, motivo: d.motivo }), d.pin)
        : pedido.tipo === 'remover_desconto'
          ? await ex.executar(`remover_desconto:${pedido.descontoId}`,
            () => ({ tipo: 'remover_desconto', comandaId: estado.id, descontoId: pedido.descontoId, motivo: d.motivo }))
          : await ex.executar('reabrir', () => ({ tipo: 'reabrir', comandaId: estado.id, motivo: d.motivo }), d.pin);
    if (id) setPedido(null);
  }

  if (desconto && aberta) {
    return (
      <div className="fechamento">
        <Desconto estado={estado} conta={conta} produtos={produtos} recarregar={recarregar} aoFechar={() => setDesconto(false)} />
      </div>
    );
  }

  if (pedido) {
    const titulos: Record<Pedido['tipo'], string> = {
      estornar: 'Estornar pagamento', cancelar: 'Cancelar a comanda inteira', reabrir: 'Reabrir a comanda', remover_desconto: 'Remover desconto',
    };
    const comPin = pedido.tipo === 'cancelar' || pedido.tipo === 'reabrir';
    return (
      <div className="fechamento">
        <PedirDados
          titulo={titulos[pedido.tipo]} motivo pin={comPin} pinObrigatorio={comPin} ocupado={ex.ocupado}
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

      {descontos && <ListaDescontos estado={estado} aberta={aberta} aoRemover={(descontoId) => { ex.limparErro(); setPedido({ tipo: 'remover_desconto', descontoId }); }} />}

      {aberta && restante > 0 && (
        <div className="receber">
          {estado.online && (
            <p className="unitario" role="note">
              {`Pagamento previsto: ${PREVISTA[estado.online.pagamento.forma].nome}`}
              {estado.online.pagamento.forma === 'dinheiro' && estado.online.pagamento.trocoParaCentavos !== null
                && <> · <strong>{`Troco para ${reais(estado.online.pagamento.trocoParaCentavos)}`}</strong></>}
            </p>
          )}
          <fieldset>
            <legend>Forma de pagamento</legend>
            {FORMAS.map((f) => (
              <label key={f.forma} className="opcao-forma">
                <input type="radio" name="forma" checked={forma === f.forma} onChange={() => escolherForma(f.forma)} />{f.nome}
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
              {partes && !partesValidas && <p className="erro">O total mudou, calcule de novo</p>}
              {partes && partesValidas && (
                <ul aria-label="Partes">
                  {partes.valores.map((v, i) => {
                    const c = conferir(recebidosParte[i] ?? '', v);
                    return (
                      <li key={i}>
                        Parte {i + 1}: {reais(v)}{' '}
                        {partes.pagas.has(i) ? <span className="ok">recebida</span> : (
                          <>
                            {dinheiro && (
                              <label>Recebido
                                <input type="text" inputMode="decimal" aria-label={`Recebido da parte ${i + 1}`} value={recebidosParte[i] ?? ''}
                                  onChange={(e) => setRecebidosParte({ ...recebidosParte, [i]: e.target.value })} />
                              </label>
                            )}
                            {dinheiro && c.troco > 0 && <span> Troco {reais(c.troco)} </span>}
                            <button type="button" disabled={ex.ocupado || v <= 0 || (dinheiro && !c.ok)} onClick={() => void receberParte(i)}>Receber</button>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {modo === 'itens' && (
            <div className="form">
              {linhasAbertas.map((l) => (
                <label key={l.itemId}>{nomeDe(l.itemId)} (aberto: {l.quantidadeAberta} · {reais(liquidoDas(l, l.quantidadeAberta))})
                  <input type="number" min={0} max={l.quantidadeAberta} step={1} aria-label={`Quantidade de ${nomeDe(l.itemId)}`}
                    value={qtds[l.itemId] ?? '0'} onChange={(e) => setQtds({ ...qtds, [l.itemId]: e.target.value })} />
                </label>
              ))}
              <p className="unitario">Valor dos itens: {reais(valorItens)}</p>
              {dinheiro && (
                <label>Recebido
                  <input type="text" inputMode="decimal" value={recebidoTxt} onChange={(e) => setRecebidoTxt(e.target.value)} />
                </label>
              )}
              {dinheiro && ci.troco > 0 && <p className="unitario">Troco {reais(ci.troco)}</p>}
              <button type="button" className="primario" disabled={!qtdsOk || valorItens <= 0 || ex.ocupado || (dinheiro && !ci.ok)} onClick={() => void receberItens()}>Receber itens</button>
            </div>
          )}
        </div>
      )}

      {fiadoDe !== null && aberta && restante > 0 && (
        <ParaQuemFicaAConta valorCentavos={valor !== null && valor > 0 && valor <= restante ? valor : undefined}
          ocupado={ex.ocupado} erro={valor === null || valor <= 0 || valor > restante ? 'Valor inválido' : ex.erro}
          aoEscolher={(d, pin) => void lancarFiado(d, pin)} aoFechar={cancelarFiado} />
      )}

      {conta.creditoCentavos > 0 && (
        <p className="erro">Estorne {reais(conta.creditoCentavos)}: foi pago a mais e a comanda não fecha com crédito.</p>
      )}

      <div className="acoes">
        {aberta && (
          <button type="button" className="primario" disabled={restante > 0 || conta.creditoCentavos > 0 || ex.ocupado}
            onClick={() => void ex.executar('fechar', () => ({ tipo: 'fechar', comandaId: estado.id }))}>Fechar comanda</button>
        )}
        {aberta && restante > 0 && <button type="button" onClick={() => { ex.limparErro(); setDesconto(true); }}>Desconto</button>}
        {aberta && <button type="button" onClick={() => setPedido({ tipo: 'cancelar' })}>Cancelar comanda</button>}
        {estado.situacao === 'fechada' && <button type="button" onClick={() => setPedido({ tipo: 'reabrir' })}>Reabrir</button>}
        <BotaoGaveta />
      </div>
      {ex.erro && fiadoDe === null && <p className="erro" role="alert">{ex.erro}</p>}
    </div>
  );
}

/** Os descontos da comanda; Remover só no que ainda está em unidade aberta (quem chama pede o motivo). */
function ListaDescontos({ estado, aberta, aoRemover }: { estado: EstadoComanda; aberta: boolean; aoRemover: (descontoId: string) => void }) {
  const lista = descontosDaComanda(estado);
  if (lista.length === 0) return null;
  return (
    <ul aria-label="Descontos">
      {lista.map((d) => (
        <li key={d.descontoId}>
          Desconto: {d.motivo} −{reais(d.centavos)}
          {aberta && d.removivel && (
            <> <button type="button" aria-label={`Remover desconto: ${d.motivo}`} onClick={() => aoRemover(d.descontoId)}>Remover</button></>
          )}
        </li>
      ))}
    </ul>
  );
}
