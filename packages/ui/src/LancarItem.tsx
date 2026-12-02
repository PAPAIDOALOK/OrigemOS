import { useRef, useState } from 'react';
import type { EscolhaComponente, GrupoEscolha, ItemLancadoEntrada, Produto } from '@origem/core';
import { BuscaProdutos } from './BuscaProdutos';
import { msgErro } from './formato';
import { BOTAO, OPCAO, textoEscolhas, textoEscolhasCombo, textoRemovidos } from './estilo';

type Escolhas = Record<string, string[]>;

/** Uma unidade de componente de UM combo: "Copão 1", "Copão 2" (quando o componente vem mais de uma vez) ou "Batata 500g". */
interface UnidadeDoCombo { produtoId: string; produto: Produto | undefined; rotulo: string }

/** As unidades de componente de um combo, na ordem dos componentes (a ordem de `escolhasCombo`); [] se não é combo. */
export function unidadesDoCombo(p: Produto, produtos: Map<string, Produto>): UnidadeDoCombo[] {
  return (p.combo?.componentes ?? []).flatMap((c) => {
    const produto = produtos.get(c.produtoId);
    const nome = produto?.nome ?? c.produtoId;
    return Array.from({ length: c.quantidade }, (_, k) => ({ produtoId: c.produtoId, produto, rotulo: c.quantidade > 1 ? `${nome} ${k + 1}` : nome }));
  });
}

/** O produto tem algo a escolher: grupos na ficha (o tamanho, inclusive), ingredientes que dá para tirar ou, no combo, escolhas em algum produto de dentro. */
export function temEscolhas(p: Produto, produtos: Map<string, Produto>): boolean {
  return p.ficha.grupos.length > 0 || (p.ficha.removiveis?.length ?? 0) > 0 || unidadesDoCombo(p, produtos).some((u) => (u.produto?.ficha.grupos.length ?? 0) > 0);
}

/** `escolhasCombo` de `quantidade` combos iguais (um bloco por combo); null se não é combo. */
function escolhasDoCombo(p: Produto, produtos: Map<string, Produto>, porUnidade: Escolhas[], quantidade: number): EscolhaComponente[] | null {
  if (!p.combo) return null;
  const bloco = unidadesDoCombo(p, produtos);
  return Array.from({ length: quantidade }, () => bloco.map((u, k) => ({ produtoId: u.produtoId, escolhas: structuredClone(porUnidade[k] ?? {}) }))).flat();
}

/** O item de um produto lançado sem escolher nada (combo: cada unidade de dentro com escolhas vazias). */
export function itemSemEscolhas(p: Produto, produtos: Map<string, Produto>, quantidade = 1): ItemLancadoEntrada {
  return { id: crypto.randomUUID(), produtoId: p.id, quantidade, escolhas: {}, observacao: '', escolhasCombo: escolhasDoCombo(p, produtos, [], quantidade) };
}

/** Os grupos de escolha de um produto (o próprio item ou uma unidade de dentro do combo). `nome` separa os radios de cada um. */
function Grupos({ grupos, escolhas, nome, aoMudar }: {
  grupos: GrupoEscolha[]; escolhas: Escolhas; nome: string; aoMudar: (e: Escolhas) => void;
}) {
  function alternar(g: GrupoEscolha, oId: string) {
    const atual = escolhas[g.id] ?? [];
    if (g.max === 1) aoMudar({ ...escolhas, [g.id]: [oId] });
    else if (atual.includes(oId)) aoMudar({ ...escolhas, [g.id]: atual.filter((x) => x !== oId) });
    else if (atual.length < g.max) aoMudar({ ...escolhas, [g.id]: [...atual, oId] });
  }
  return grupos.map((g) => (
    <fieldset key={g.id} className="opcoes">
      <legend>{g.nome} (escolha {g.min === g.max ? g.min : `${g.min} a ${g.max}`})</legend>
      {g.min === 0 && g.max === 1 && (
        <label style={OPCAO}>
          <input type="radio" name={`${nome}${g.id}`} checked={(escolhas[g.id] ?? []).length === 0} onChange={() => aoMudar({ ...escolhas, [g.id]: [] })} />
          Nenhum
        </label>
      )}
      {g.opcoes.map((o) => (
        <label key={o.id} style={OPCAO}>
          <input type={g.max === 1 ? 'radio' : 'checkbox'} name={`${nome}${g.id}`} checked={(escolhas[g.id] ?? []).includes(o.id)} onChange={() => alternar(g, o.id)} />
          {o.nome}
        </label>
      ))}
    </fieldset>
  ));
}

/** Os botões "Sem <ingrediente>" dos removíveis da ficha: cada toque liga ou desliga (aria-pressed). */
function Removiveis({ removiveis, removidos, nomesInsumos, aoMudar }: {
  removiveis: string[]; removidos: string[]; nomesInsumos?: Map<string, string>; aoMudar: (r: string[]) => void;
}) {
  if (removiveis.length === 0) return null;
  return (
    <div className="removiveis" role="group" aria-label="Tirar ingrediente">
      {removiveis.map((id) => {
        const ligado = removidos.includes(id);
        return (
          <button key={id} type="button" style={BOTAO} aria-pressed={ligado} className={ligado ? 'ligado' : undefined}
            onClick={() => aoMudar(ligado ? removidos.filter((x) => x !== id) : [...removidos, id])}>
            Sem {nomesInsumos?.get(id) ?? id}
          </button>
        );
      })}
    </div>
  );
}

const falta = (grupos: GrupoEscolha[], escolhas: Escolhas | undefined): GrupoEscolha | null =>
  grupos.find((g) => (escolhas?.[g.id]?.length ?? 0) < g.min) ?? null;

/**
 * Busca → escolhas → quantidade/observação → "Adicionar"; carrinho; "Enviar".
 * Grupo com min=1 e max=1 é um radio: um toque escolhe. Sem `window.api`: tudo por props.
 * `imediato` (PDV): sem carrinho próprio; "Adicionar" já lança, e tocar num produto sem escolhas lança 1 unidade a cada toque
 * (sem trava: `aoLancar` deve enfileirar). Combo: uma seção por unidade de componente ("Copão 1", "Copão 2", "Batata 500g")
 * com as escolhas de cada uma; a quantidade repete o combo inteiro. Combo com alguma escolha nunca lança direto.
 */
export function LancarItem({ produtos, componentes, aoLancar, carrinhoInicial, imediato = false, produtoInicial = null, consulta, nomesInsumos }: {
  produtos: Produto[];
  /**
   * todos os produtos (inativos inclusive) para achar os de dentro do combo: um produto vendido só no combo pode estar
   * inativo no cardápio. Sem ele, só os de `produtos`.
   */
  componentes?: Map<string, Produto>;
  aoLancar: (itens: ItemLancadoEntrada[]) => Promise<void>;
  /** itens que já começam no carrinho (ex.: lançamento que não chegou ao caixa e o garçom vai lançar de novo) */
  carrinhoInicial?: ItemLancadoEntrada[];
  imediato?: boolean;
  /** começa já nas escolhas deste produto (ex.: o PDV bipou um produto que tem escolhas obrigatórias) */
  produtoInicial?: Produto | null;
  /** texto da busca de quem tem o próprio campo (ver `BuscaProdutos`) */
  consulta?: string;
  /** nome de cada insumo (id → nome), para os botões "Sem Cebola" e o "sem Cebola" do carrinho; sem ele, o id */
  nomesInsumos?: Map<string, string>;
}) {
  const [prod, setProd] = useState<Produto | null>(produtoInicial);
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  /** escolhas de cada unidade de componente do combo (índice = posição em `unidadesDoCombo`) */
  const [escolhasCombo, setEscolhasCombo] = useState<Escolhas[]>([]);
  /** os insumos removíveis que o cliente pediu para tirar */
  const [removidos, setRemovidos] = useState<string[]>([]);
  const [quantidade, setQuantidade] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [carrinho, setCarrinho] = useState<ItemLancadoEntrada[]>(() => carrinhoInicial ?? []);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const travado = useRef(false); // fecha a janela entre dois cliques antes do React re-renderizar

  const porId = componentes ?? new Map(produtos.map((p) => [p.id, p]));
  const unidades = prod ? unidadesDoCombo(prod, porId) : [];
  const faltaProprio = prod ? falta(prod.ficha.grupos, escolhas) : null;
  const faltaCombo = unidades.map((u, k) => ({ u, g: falta(u.produto?.ficha.grupos ?? [], escolhasCombo[k]) })).find((x) => x.g !== null);
  const faltando = faltaProprio ? `Escolha ${faltaProprio.min} em ${faltaProprio.nome}`
    : faltaCombo?.g ? `Escolha ${faltaCombo.g.min} em ${faltaCombo.g.nome} (${faltaCombo.u.rotulo})` : null;

  function escolher(p: Produto) {
    if (imediato && !temEscolhas(p, porId)) {
      // cada toque lança, sem esperar o anterior (quem recebe põe na fila): dois toques rápidos são duas unidades
      setErro(null);
      aoLancar([itemSemEscolhas(p, porId)]).catch((e: unknown) => setErro(msgErro(e)));
      return;
    }
    setProd(p); setEscolhas({}); setEscolhasCombo([]); setRemovidos([]); setQuantidade(1); setObservacao(''); setErro(null);
  }

  /** modo imediato: lança agora, sem passar pelo carrinho; volta para a lista se deu certo */
  async function lancarJa(itens: ItemLancadoEntrada[]) {
    if (travado.current) return;
    travado.current = true;
    setEnviando(true);
    setErro(null);
    try {
      await aoLancar(itens);
      setProd(null);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      travado.current = false;
      setEnviando(false);
    }
  }

  function adicionar() {
    if (!prod || faltando) return;
    const item: ItemLancadoEntrada = { id: crypto.randomUUID(), produtoId: prod.id, quantidade, escolhas, observacao: observacao.trim(),
      escolhasCombo: escolhasDoCombo(prod, porId, escolhasCombo, quantidade),
      // na ordem da ficha; sem nada tirado, o item vai sem o campo (como antes)
      ...(removidos.length > 0 ? { removidos: (prod.ficha.removiveis ?? []).filter((id) => removidos.includes(id)) } : {}) };
    if (imediato) { void lancarJa([item]); return; }
    setCarrinho([...carrinho, item]);
    setProd(null);
  }

  async function enviar() {
    if (travado.current || carrinho.length === 0) return;
    travado.current = true;
    setEnviando(true);
    setErro(null);
    try {
      const enviados = new Set(carrinho.map((x) => x.id));
      await aoLancar(carrinho);
      setCarrinho((c) => c.filter((x) => !enviados.has(x.id)));
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      travado.current = false;
      setEnviando(false);
    }
  }

  return (
    <div className="lancar-item">
      {prod ? (
        <div>
          <button type="button" style={BOTAO} onClick={() => setProd(null)}>Trocar produto</button>
          <h3>{prod.nome}</h3>
          <Grupos grupos={prod.ficha.grupos} escolhas={escolhas} nome="" aoMudar={setEscolhas} />
          <Removiveis removiveis={prod.ficha.removiveis ?? []} removidos={removidos} nomesInsumos={nomesInsumos} aoMudar={setRemovidos} />
          {unidades.map((u, k) => ((u.produto?.ficha.grupos.length ?? 0) === 0 ? (
            <p key={k} className="combo-unidade">{u.rotulo}</p>
          ) : (
            <fieldset key={k} className="combo-unidade">
              <legend>{u.rotulo}</legend>
              <Grupos grupos={u.produto?.ficha.grupos ?? []} escolhas={escolhasCombo[k] ?? {}} nome={`u${k}:`}
                aoMudar={(e) => setEscolhasCombo((atual) => { const novo = [...atual]; novo[k] = e; return novo; })} />
            </fieldset>
          )))}
          <div className="quantidade">
            <button type="button" style={BOTAO} aria-label="Menos" disabled={quantidade <= 1} onClick={() => setQuantidade(quantidade - 1)}>−</button>
            <output aria-label="Quantidade">{quantidade}</output>
            <button type="button" style={BOTAO} aria-label="Mais" onClick={() => setQuantidade(quantidade + 1)}>+</button>
          </div>
          <label>Observação
            <input type="text" style={BOTAO} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </label>
          {faltando && <p className="erro">{faltando}</p>}
          <button type="button" style={BOTAO} className="primario" disabled={faltando !== null || (imediato && enviando)} onClick={adicionar}>Adicionar</button>
        </div>
      ) : (
        <BuscaProdutos produtos={produtos} aoEscolher={escolher} consulta={consulta} />
      )}

      {carrinho.length > 0 && (
        <div className="carrinho">
          <ul aria-label="Carrinho">
            {carrinho.map((i) => {
              const p = porId.get(i.produtoId);
              const detalhe = [p ? textoEscolhas(p, i.escolhas) : '', textoRemovidos(i.removidos, nomesInsumos), textoEscolhasCombo(i.escolhasCombo, i.quantidade, porId)]
                .filter((t) => t !== '').join(' · ');
              return (
                <li key={i.id}>
                  {i.quantidade}x {p?.nome ?? i.produtoId}
                  {detalhe && ` (${detalhe})`}
                  {i.observacao && ` — ${i.observacao}`}
                  {' '}
                  <button type="button" style={BOTAO} aria-label={`Remover ${p?.nome ?? i.produtoId}`} disabled={enviando}
                    onClick={() => setCarrinho(carrinho.filter((x) => x.id !== i.id))}>Remover</button>
                </li>
              );
            })}
          </ul>
          <button type="button" style={BOTAO} className="primario" disabled={enviando} onClick={() => void enviar()}>Enviar</button>
        </div>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </div>
  );
}
