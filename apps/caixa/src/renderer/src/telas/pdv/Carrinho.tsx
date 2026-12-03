import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ATACADO_PADRAO, atacadoValeEm, brutoDaLinha, descontosDaComanda, saboresPorUnidade, type ConfigAtacado, type EscolhaComponente, type EstadoComanda, type Conta, type Produto, type RegraLeveN, type UnidadeAberta } from '@origem/core';
import { gramasDigitadas, msgErro, PESO_PEDE_CONFIRMACAO_GRAMAS, precoDoQuilo, QuantoPesou, reais, textoConfirmarPeso, textoDasGramas, textoEscolhasCombo, textoPeso, textoRegras, textoRemovidos, textoSabores, type PesoDigitado } from '@origem/ui';
import { Icone } from '../../casca/Menu';
import type { FimDaVenda, VendaBalcao } from '../Balcao';
import { ClienteDaComanda } from '../clientes/ParaQuemFicaAConta';
import { PedirDados, useExecutor } from '../comum';

type ItemDaComanda = EstadoComanda['itens'][number];

/** Uma linha do carrinho: os lançamentos iguais (produto, escolhas, o que tirou, sabores e observação) somados; `totalCentavos` é o bruto (antes dos descontos). */
export interface LinhaCarrinho {
  chave: string; produtoId: string; nome: string; detalhe: string; quantidade: number; totalCentavos: number;
  /** a regra de preço das unidades abertas da linha ("Leve 3 por R$ 25", "Promoção"); '' no preço normal */
  regra: string;
  /** os lançamentos da linha, na ordem em que foram feitos */
  itens: ItemDaComanda[];
}

/** Chave dos sabores: os blocos por unidade (todos iguais: um só), na ordem das partes; '' sem sabores. */
function chaveDosSabores(i: ItemDaComanda): string {
  const blocos = saboresPorUnidade(i.sabores ?? [], i.quantidade).map((b) => b.join('+'));
  return (blocos.every((b) => b === blocos[0]) ? blocos.slice(0, 1) : blocos).join('|');
}

const chaveDe = (i: ItemDaComanda): string => {
  // combo e por quilo: cada lançamento é uma linha (cada pesagem é a sua)
  if (i.escolhasCombo !== null || i.pesoGramas !== undefined) return `item:${i.id}`;
  const escolhas = Object.keys(i.escolhas).sort().map((g) => [g, [...(i.escolhas[g] ?? [])].sort()]);
  // combinação: os mesmos sabores na mesma ordem (½ Batata + ½ Calabresa ≠ ½ Calabresa + ½ Batata, a 1ª parte é outra)
  const sabores = chaveDosSabores(i);
  return JSON.stringify([i.produtoId, escolhas, [...(i.removidos ?? [])].sort(), i.observacao, ...(sabores ? [sabores] : [])]);
};

function detalheDe(p: Produto | undefined, i: ItemDaComanda, produtos: Map<string, Produto>, nomesInsumos: Map<string, string>): string {
  const nomes: string[] = [];
  const peso = textoPeso(i, produtos);
  if (peso) nomes.push(peso);
  const sabores = textoSabores(i.sabores, i.quantidade, produtos);
  if (sabores) nomes.push(sabores);
  for (const g of p?.ficha.grupos ?? []) {
    for (const oId of i.escolhas[g.id] ?? []) nomes.push(g.opcoes.find((o) => o.id === oId)?.nome ?? oId);
  }
  const sem = textoRemovidos(i.removidos, nomesInsumos);
  if (sem) nomes.push(sem);
  const combo = textoEscolhasCombo(i.escolhasCombo, i.quantidade, produtos);
  if (combo) nomes.push(combo);
  if (i.observacao) nomes.push(i.observacao);
  return nomes.join(', ');
}

/**
 * As linhas do carrinho (sem os itens cancelados) e a chave da linha do último lançamento. `regras`: as regras Leve N,
 * para o rótulo da vitrine ("Leve 3 por R$ 25") na linha. `nomesInsumos`: para o "sem Cebola" da linha (sem o nome, o id).
 */
export function linhasDoCarrinho(
  estado: EstadoComanda, conta: Conta, produtos: Map<string, Produto>, regras: RegraLeveN[] = [], nomesInsumos: Map<string, string> = new Map(),
): { linhas: LinhaCarrinho[]; ultima: string | null } {
  const contaDoItem = new Map(conta.linhas.map((l) => [l.itemId, l]));
  const porChave = new Map<string, LinhaCarrinho>();
  const unidades = new Map<string, UnidadeAberta[]>();
  let ultima: string | null = null;
  for (const i of estado.itens) {
    if (i.cancelado) continue;
    const chave = chaveDe(i);
    const l = contaDoItem.get(i.id);
    const total = l ? brutoDaLinha(i, l) : 0;
    unidades.set(chave, [...(unidades.get(chave) ?? []), ...(l?.unidades ?? [])]);
    const linha = porChave.get(chave);
    if (linha) {
      linha.quantidade += i.quantidade;
      linha.totalCentavos += total;
      linha.itens.push(i);
    } else {
      const p = produtos.get(i.produtoId);
      porChave.set(chave, {
        chave, produtoId: i.produtoId, nome: p?.nome ?? i.produtoId, detalhe: detalheDe(p, i, produtos, nomesInsumos), quantidade: i.quantidade, totalCentavos: total,
        regra: '', itens: [i],
      });
    }
    ultima = chave;
  }
  for (const linha of porChave.values()) linha.regra = textoRegras(unidades.get(linha.chave) ?? [], regras);
  return { linhas: [...porChave.values()], ultima };
}

/** `17:00` → `17h`, `08:00` → `8h`, `17:30` → `17h30`. */
function hora(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return hhmm;
  return `${Number(m[1])}h${m[2] === '00' ? '' : m[2]}`;
}

/**
 * Selo de atacado do carrinho (print): `Atacado` (sempre), `Atacado até 17h` (dentro do horário) ou
 * `Varejo · atacado volta às 8h` (fora). Sem "atacado para todos", o atacado é só de alguns clientes: sem selo.
 */
export function seloAtacado(cfg: { atacado: ConfigAtacado | null; atacadoParaTodos: boolean } | null, agoraIso: string): { texto: string; vale: boolean } | null {
  if (!cfg || !cfg.atacadoParaTodos) return null;
  const a = cfg.atacado ?? ATACADO_PADRAO;
  if (a.modo !== 'horario' || a.inicio.trim() === a.fim.trim()) return { texto: 'Atacado', vale: true };
  return atacadoValeEm(a, agoraIso)
    ? { texto: `Atacado até ${hora(a.fim)}`, vale: true }
    : { texto: `Varejo · atacado volta às ${hora(a.inicio)}`, vale: false };
}

function SeloAtacado() {
  const [cfg, setCfg] = useState<Parameters<typeof seloAtacado>[0]>(null);
  const [agora, setAgora] = useState(() => new Date().toISOString());
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.lerConfigLoja()).then((c) => { if (vivo) setCfg(c); }, () => {});
    const t = setInterval(() => setAgora(new Date().toISOString()), 30_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  const selo = seloAtacado(cfg, agora);
  if (!selo) return null;
  return (
    <span className={`pdv-selo-atacado${selo.vale ? ' vale' : ''}`}>
      <Icone nome="relogio" />{selo.texto}
    </span>
  );
}

const textoItens = (n: number): string => `${n} ${n === 1 ? 'item' : 'itens'}`;
const textoUnidades = (n: number): string => `${n} ${n === 1 ? 'unidade' : 'unidades'}`;

export const MSG_PAGOS_FICAM = 'Itens já pagos ficam: estorne o pagamento antes.';

/**
 * Cancela vários lançamentos, um `cancelar_item` cada, com o mesmo motivo e PIN. Para no primeiro que falhar
 * (o motivo vai para `ex.erro`); tentar de novo continua de onde parou: o que já foi cancelado (agora ou antes) é pulado.
 */
function useCancelarLancamentos(venda: VendaBalcao) {
  const ex = useExecutor(venda.recarregar);
  const feitos = useRef(new Set<string>());
  async function cancelarTodos(itens: ItemDaComanda[], d: { motivo: string; pin: string | undefined }): Promise<boolean> {
    const jaCancelados = new Set((venda.estado?.itens ?? []).filter((i) => i.cancelado).map((i) => i.id));
    for (const i of itens) {
      if (feitos.current.has(i.id) || jaCancelados.has(i.id)) continue;
      const id = await ex.executar(`cancelar_item:${i.id}`, () => ({ tipo: 'cancelar_item', comandaId: venda.comandaId, itemId: i.id, motivo: d.motivo }), d.pin);
      if (!id) return false;
      feitos.current.add(i.id);
    }
    return true;
  }
  return { ex, cancelarTodos };
}

/**
 * Coluna da direita do PDV: a venda de balcão aberta (cada linha com a regra de preço), os descontos, cancelar item e
 * o TOTAL. As linhas mostram o bruto e os descontos subtraem: Σ linhas − Σ descontos = TOTAL. `regras`: as regras Leve N, para o rótulo da vitrine nas linhas.
 */
export function Carrinho({ venda, produtos, regras, nomesInsumos }: {
  venda: VendaBalcao; produtos: Map<string, Produto>; regras?: RegraLeveN[]; nomesInsumos?: Map<string, string>;
}) {
  const { estado, conta } = venda;
  const { ex, cancelarTodos } = useCancelarLancamentos(venda);
  const [cancelando, setCancelando] = useState<LinhaCarrinho | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { linhas } = estado && conta ? linhasDoCarrinho(estado, conta, produtos, regras, nomesInsumos) : { linhas: [] };
  const descontos = estado ? descontosDaComanda(estado) : [];
  const quantidade = linhas.reduce((t, l) => t + l.quantidade, 0);

  // a linha pode sumir (outra tela cancelou ou a venda acabou)
  useEffect(() => { if (!estado) setCancelando(null); }, [estado]);

  /** a lixeira cancela os lançamentos da linha que não têm nada pago */
  const cancelaveis = (l: LinhaCarrinho) => l.itens.filter((i) => i.pagas.length === 0);
  function pedirCancelamento(l: LinhaCarrinho) {
    ex.limparErro();
    if (cancelaveis(l).length === 0) { setCancelando(null); setAviso(MSG_PAGOS_FICAM); return; }
    setAviso(null);
    setCancelando(l);
  }
  async function cancelar(linha: LinhaCarrinho, d: { motivo: string; pin: string | undefined }) {
    if (await cancelarTodos(cancelaveis(linha), d)) setCancelando(null);
  }

  return (
    <aside className="pdv-carrinho" aria-label="Carrinho">
      <div className="pdv-carrinho-topo">
        <h2 className="pdv-carrinho-titulo">Carrinho</h2>
        <p className="pdv-carrinho-conta"><span>{textoItens(quantidade)}</span><SeloAtacado /></p>
        {estado && <ClienteDaComanda estado={estado} recarregar={venda.recarregar} />}
      </div>
      <div className="pdv-carrinho-corpo">
        {cancelando && (
          <>
            <PedirDados titulo={`Cancelar item: ${cancelaveis(cancelando).reduce((t, i) => t + i.quantidade, 0)}x ${cancelando.nome}`} motivo pin
              ocupado={ex.ocupado} aoVoltar={() => { setCancelando(null); ex.limparErro(); }} aoConfirmar={(d) => void cancelar(cancelando, d)} />
            {cancelaveis(cancelando).length < cancelando.itens.length && <p className="erro">{MSG_PAGOS_FICAM}</p>}
          </>
        )}
        {aviso && <p className="erro" role="alert">{aviso}</p>}
        {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
        {linhas.length === 0 ? (
          <div className="pdv-carrinho-vazio">
            {venda.fim && <FimVenda fim={venda.fim} />}
            <p>Selecione produtos para adicionar à venda.</p>
          </div>
        ) : (
          <ul className="pdv-carrinho-itens" aria-label="Itens do carrinho">
            {linhas.map((l) => (
              <li key={l.chave}>
                <span className="pdv-item-qtd">{l.quantidade}x</span>
                <span className="pdv-item-nome">{l.nome}{l.detalhe && <small>{l.detalhe}</small>}{l.regra && <small className="pdv-item-regra">{l.regra}</small>}</span>
                <span className="pdv-item-preco">{reais(l.totalCentavos)}</span>
                <button type="button" className="pdv-item-cancelar" aria-label={`Cancelar item: ${l.nome}`} title="Cancelar item"
                  onClick={() => pedirCancelamento(l)}><Icone nome="lixeira" /></button>
              </li>
            ))}
          </ul>
        )}
        {linhas.length > 0 && descontos.length > 0 && (
          <ul className="pdv-carrinho-descontos" aria-label="Descontos">
            {descontos.map((d) => (
              <li key={d.descontoId}><span>Desconto: {d.motivo}</span><span className="pdv-item-preco">−{reais(d.centavos)}</span></li>
            ))}
          </ul>
        )}
      </div>
      <div className="pdv-carrinho-total">
        <span>TOTAL</span>
        <strong>{reais(conta?.totalCentavos ?? 0)}</strong>
      </div>
    </aside>
  );
}

/** O carrinho com o caixa fechado (o PDV aberto só para Mesas e Pedidos): não se vende. */
export function CarrinhoCaixaFechado() {
  return (
    <aside className="pdv-carrinho" aria-label="Carrinho">
      <div className="pdv-carrinho-topo"><h2 className="pdv-carrinho-titulo">Carrinho</h2></div>
      <div className="pdv-carrinho-corpo">
        <div className="pdv-carrinho-vazio"><p>Abra o caixa para vender.</p></div>
      </div>
    </aside>
  );
}

function FimVenda({ fim }: { fim: FimDaVenda }) {
  return fim.situacao === 'fechada'
    ? <p className="ok" role="status">{`Venda concluída · Total ${reais(fim.totalCentavos)}`}</p>
    : <p className="pdv-venda-cancelada" role="status">Venda cancelada</p>;
}

/** acima disto, a busca de combinações desiste (uma linha de balcão quase nunca tem tantos lançamentos) */
const MAX_LANCAMENTOS_NA_BUSCA = 16;

/**
 * Lançamentos a cancelar para tirar exatamente `tirar` unidades da linha, cada um inteiro (cancelar item cancela o
 * lançamento todo); pagos ficam. Primeiro um lançamento do tamanho certo (o mais recente); senão, a primeira
 * combinação que soma exato, preferindo os mais recentes. null se nenhuma soma.
 */
export function paraCancelar(itens: ItemDaComanda[], tirar: number): ItemDaComanda[] | null {
  const livres = itens.filter((i) => i.pagas.length === 0).reverse();
  if (tirar <= 0) return [];
  const exato = livres.find((i) => i.quantidade === tirar);
  if (exato) return [exato];
  const candidatos = livres.filter((i) => i.quantidade < tirar).slice(0, MAX_LANCAMENTOS_NA_BUSCA);
  const escolhidos: ItemDaComanda[] = [];
  const buscar = (k: number, falta: number): boolean => {
    if (falta === 0) return true;
    for (let j = k; j < candidatos.length; j++) {
      const i = candidatos[j]!;
      if (i.quantidade > falta) continue;
      escolhidos.push(i);
      if (buscar(j + 1, falta - i.quantidade)) return true;
      escolhidos.pop();
    }
    return false;
  };
  return buscar(0, tirar) ? escolhidos : null;
}

/** As escolhas do combo de mais `n` unidades: o bloco da primeira unidade repetido. */
function maisEscolhasCombo(i: ItemDaComanda, n: number): EscolhaComponente[] | null {
  if (i.escolhasCombo === null) return null;
  const porUnidade = i.escolhasCombo.length / i.quantidade;
  const bloco = i.escolhasCombo.slice(0, porUnidade);
  return Array.from({ length: n }, () => structuredClone(bloco)).flat();
}

/** Os sabores da combinação de mais `n` unidades: os da primeira unidade repetidos. */
function maisSabores(i: ItemDaComanda, n: number): string[] {
  const sabores = i.sabores ?? [];
  const bloco = sabores.slice(0, sabores.length / i.quantidade);
  return Array.from({ length: n }, () => bloco).flat();
}

/**
 * `*` Mudar quantidade da última linha: para mais, lança as unidades que faltam (iguais à linha);
 * para menos, cancela lançamentos inteiros dela (com motivo e PIN, como cancelar item). Se não dá, diz o motivo.
 * Linha por quilo: muda o peso (`MudarPeso`).
 */
export function MudarQuantidade({ venda, linha, produtos, aoFechar }: {
  venda: VendaBalcao; linha: LinhaCarrinho; produtos?: Map<string, Produto>; aoFechar: () => void;
}) {
  const modelo = linha.itens[linha.itens.length - 1];
  if (modelo?.pesoGramas !== undefined) return <MudarPeso venda={venda} linha={linha} item={modelo} produtos={produtos ?? new Map()} aoFechar={aoFechar} />;
  return <MudarUnidades venda={venda} linha={linha} aoFechar={aoFechar} />;
}

export const MSG_ETIQUETA_DE_PRECO = 'Item de etiqueta de preço não muda o peso';

/**
 * `*` numa pesagem: "Quanto pesou?" com o peso de agora; confirmar lança a nova pesagem (mesmo produto, escolhas e
 * observação) e depois cancela a antiga (motivo `Peso mudou`; o PIN do gerente só se ela já saiu na cozinha). Lançar
 * primeiro nunca perde a venda: se o cancelamento falha, o erro fica na janela e tentar de novo só cancela. Acima de
 * 50 kg pede "Confirmar N kg?". A etiqueta de preço não muda o peso (o valor dela é o que se cobra).
 */
function MudarPeso({ venda, linha, item, produtos, aoFechar }: {
  venda: VendaBalcao; linha: LinhaCarrinho; item: ItemDaComanda; produtos: Map<string, Produto>; aoFechar: () => void;
}) {
  const { ex, cancelarTodos } = useCancelarLancamentos(venda);
  const [peso, setPeso] = useState<PesoDigitado>({ texto: textoDasGramas(item.pesoGramas ?? 0, 'kg'), unidade: 'kg' });
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarPeso, setConfirmarPeso] = useState(false);
  /** o peso já relançado (a nova pesagem entrou): tentar de novo só cancela a antiga */
  const relancado = useRef<number | null>(null);
  const p = produtos.get(item.produtoId);
  const etiqueta = item.valorEtiquetaCentavos !== undefined;

  async function confirmar(e: FormEvent | null, pesoConfirmado = false) {
    e?.preventDefault();
    if (ocupado) return;
    setErro(null);
    ex.limparErro();
    const gramas = relancado.current ?? gramasDigitadas(peso);
    if (!(gramas > 0)) { setErro('Informe quanto pesou'); return; }
    if (gramas === item.pesoGramas) { aoFechar(); return; }
    if (relancado.current === null && gramas > PESO_PEDE_CONFIRMACAO_GRAMAS && !pesoConfirmado) { setConfirmarPeso(true); return; }
    setConfirmarPeso(false);
    setOcupado(true);
    try {
      if (relancado.current === null) {
        await venda.lancar([{
          id: crypto.randomUUID(), produtoId: item.produtoId, quantidade: 1, escolhas: structuredClone(item.escolhas),
          observacao: item.observacao, escolhasCombo: null, ...(item.removidos ? { removidos: [...item.removidos] } : {}), pesoGramas: gramas,
        }]);
        relancado.current = gramas;
      }
      if (!(await cancelarTodos([item], { motivo: 'Peso mudou', pin: pin.trim() === '' ? undefined : pin.trim() }))) return;
      aoFechar();
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="pdv-janela pdv-janela-pequena tela" role="dialog" aria-modal="true" aria-labelledby="janela-peso-titulo">
        <button type="button" className="pdv-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        <h2 id="janela-peso-titulo" className="pdv-janela-titulo">Mudar o peso</h2>
        <p className="pdv-janela-linha"><strong>{linha.nome}</strong>{linha.detalhe && ` (${linha.detalhe})`}</p>
        {etiqueta ? (
          <>
            <p className="erro">{MSG_ETIQUETA_DE_PRECO}</p>
            <div className="acoes"><button type="button" onClick={aoFechar}>Voltar</button></div>
          </>
        ) : (
          <form className="form" onSubmit={(e) => void confirmar(e)}>
            <QuantoPesou precoKgCentavos={p ? precoDoQuilo(p) : 0} valor={peso} autoFocus
              aoMudar={(v) => { if (relancado.current === null) { setPeso(v); setConfirmarPeso(false); } }} />
            <label>PIN do gerente (se o item já saiu na cozinha)
              <input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
            </label>
            <div className="acoes">
              <button type="submit" className="primario" disabled={ocupado}>Confirmar</button>
              {confirmarPeso && (
                <button type="button" className="primario" disabled={ocupado} onClick={() => void confirmar(null, true)}>
                  {textoConfirmarPeso(gramasDigitadas(peso))}
                </button>
              )}
              <button type="button" onClick={aoFechar}>Voltar</button>
            </div>
          </form>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
      </div>
    </div>
  );
}

function MudarUnidades({ venda, linha, aoFechar }: { venda: VendaBalcao; linha: LinhaCarrinho; aoFechar: () => void }) {
  const { ex, cancelarTodos } = useCancelarLancamentos(venda);
  const [texto, setTexto] = useState(String(linha.quantidade));
  const [erro, setErro] = useState<string | null>(null);
  const [cancelar, setCancelar] = useState<ItemDaComanda[] | null>(null);
  const [lancando, setLancando] = useState(false);

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (lancando) return;
    setErro(null);
    const nova = Number(texto.trim());
    if (texto.trim() === '' || !Number.isInteger(nova) || nova < 0) { setErro('Quantidade inválida'); return; }
    if (nova === linha.quantidade) { aoFechar(); return; }
    if (nova > linha.quantidade) {
      const modelo = linha.itens[linha.itens.length - 1]!;
      const n = nova - linha.quantidade;
      setLancando(true);
      try {
        await venda.lancar([{
          id: crypto.randomUUID(), produtoId: modelo.produtoId, quantidade: n, escolhas: structuredClone(modelo.escolhas),
          observacao: modelo.observacao, escolhasCombo: maisEscolhasCombo(modelo, n),
          ...(modelo.removidos ? { removidos: [...modelo.removidos] } : {}),
          ...(modelo.sabores ? { sabores: maisSabores(modelo, n) } : {}),
        }]);
        aoFechar();
      } catch (err) {
        setErro(msgErro(err));
      } finally {
        setLancando(false);
      }
      return;
    }
    const itens = paraCancelar(linha.itens, linha.quantidade - nova);
    if (!itens) {
      setErro(`Não dá para deixar ${nova}: as unidades foram lançadas juntas (ou já pagas) e só saem inteiras. Cancele o item e lance de novo.`);
      return;
    }
    setCancelar(itens);
  }

  async function cancelarUnidades(d: { motivo: string; pin: string | undefined }) {
    if (await cancelarTodos(cancelar ?? [], d)) aoFechar();
  }

  return (
    <div className="pdv-fundo-janela" onMouseDown={(e) => { if (e.target === e.currentTarget) aoFechar(); }}>
      <div className="pdv-janela pdv-janela-pequena tela" role="dialog" aria-modal="true" aria-labelledby="janela-qtd-titulo">
        <button type="button" className="pdv-janela-x" aria-label="Fechar" onClick={aoFechar}>×</button>
        <h2 id="janela-qtd-titulo" className="pdv-janela-titulo">Mudar quantidade</h2>
        <p className="pdv-janela-linha"><strong>{linha.nome}</strong>{linha.detalhe && ` (${linha.detalhe})`}</p>
        {cancelar ? (
          <PedirDados titulo={`Cancelar ${textoUnidades(cancelar.reduce((t, i) => t + i.quantidade, 0))}`}
            motivo pin ocupado={ex.ocupado} aoVoltar={() => { setCancelar(null); ex.limparErro(); }} aoConfirmar={(d) => void cancelarUnidades(d)} />
        ) : (
          <form className="form" onSubmit={(e) => void confirmar(e)}>
            <label>Quantidade
              <input type="number" min={0} step={1} inputMode="numeric" autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} />
            </label>
            <div className="acoes">
              <button type="submit" className="primario" disabled={lancando}>Confirmar</button>
              <button type="button" onClick={aoFechar}>Voltar</button>
            </div>
          </form>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
      </div>
    </div>
  );
}
