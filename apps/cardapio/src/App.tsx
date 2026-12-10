import { useEffect, useMemo, useRef, useState } from 'react';
import { produtoDoCardapio, retratoDe, type ProdutoCardapio, type Produto } from '@origem/core';
import type { ItemLancadoEntrada } from '@origem/core';
import { itemSemEscolhas, LancarItem, Logo, reais, temEscolhas, textoEscolhasCombo, textoPreco, textoRemovidos, textoSabores } from '@origem/ui';
import { Acompanhar, esquecerPedido, lembrarPedido, pedidoLembrado, type PedidoLembrado } from './Acompanhar';
import { useTema } from './tema';
import { criarApi, ErroApi, type Buscar, type RespostaCardapio } from './api';
import { Sacola, totalDaSacola, unidadesDaSacola, MAX_UNIDADES, type LinhaSacola } from './Sacola';

const semAcento = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** O produto como a sequência de escolhas precisa, com o preço de balcão (a promoção só vale para o item, não para um sabor). */
const paraEscolhas = (p: ProdutoCardapio): Produto => ({ ...produtoDoCardapio(p), precoCentavos: p.precoCentavos });

/** o preço de uma unidade como o cardápio mostra: promoção valendo e acréscimos, sem Leve N nem atacado */
function unitarioCom(p: ProdutoCardapio, item: ItemLancadoEntrada, porId: Map<string, Produto>): number {
  const base = { ...paraEscolhas(p), precoCentavos: p.promocao?.precoCentavos ?? p.precoCentavos };
  const partes = base.ficha.combinacao?.partes ?? 0;
  const r = retratoDe(base, item.escolhas, item.escolhasCombo ?? null, porId, '', item.sabores ? item.sabores.slice(0, partes) : null);
  return (r.precosBasePorUnidadeCentavos?.[0] ?? r.precoBaseCentavos) + r.acrescimoCentavos + (r.acrescimosPorUnidadeCentavos?.[0] ?? 0);
}

/** o cardápio novo aplicado à sacola: preço de cada linha refeito; some a linha cujo produto saiu ou esgotou */
function sacolaAtualizada(sacola: LinhaSacola[], d: RespostaCardapio): LinhaSacola[] {
  const lista = d.cardapio.departamentos.flatMap((x) => x.categorias.flatMap((c) => c.produtos));
  const porId = new Map<string, Produto>([...lista, ...d.cardapio.componentes].map((p) => [p.id, paraEscolhas(p)]));
  return sacola.flatMap((l) => {
    const p = lista.find((x) => x.id === l.item.produtoId);
    return p && !p.esgotado ? [{ ...l, unitCentavos: unitarioCom(p, l.item, porId) }] : [];
  });
}

function Cartao({ p, todos, podePedir, aoAdicionar }: {
  p: ProdutoCardapio; todos: Produto[]; podePedir: boolean; aoAdicionar: (p: ProdutoCardapio) => void;
}) {
  const produto = paraEscolhas(p);
  const combinacao = produto.ficha.combinacao !== undefined;
  const preco = textoPreco(produto, todos);
  return (
    <li className={`cartao${p.esgotado ? ' esgotado' : ''}`}>
      {p.temFoto && <img className="foto" src={`/cardapio/fotos/${encodeURIComponent(p.id)}.jpg`} alt="" loading="lazy" />}
      <div className="cartao-corpo">
        <h3>{p.nome}</h3>
        <p className="preco">
          {p.promocao && !combinacao ? (
            <>
              <s className="preco-antigo">{preco}</s>{' '}
              <strong className="preco-promo">{reais(p.promocao.precoCentavos)}</strong>
            </>
          ) : <strong>{preco}</strong>}
        </p>
        {p.leveN && <p className="leven">{p.leveN}</p>}
      </div>
      {p.esgotado ? <span className="selo-esgotado">Esgotado</span>
        : podePedir && <button type="button" className="adicionar" aria-label={`Adicionar ${p.nome}`} onClick={() => aoAdicionar(p)}>Adicionar</button>}
    </li>
  );
}

export function App({ buscar, token }: { buscar?: Buscar; token?: string | null } = {}) {
  const m = token !== undefined ? token : new URLSearchParams(location.search).get('m');
  const api = useMemo(() => criarApi(buscar ?? ((u, i) => fetch(u, i)), m), [buscar, m]);
  const marca = useTema(api);
  const [dados, setDados] = useState<RespostaCardapio | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);
  const [consulta, setConsulta] = useState('');
  const [dep, setDep] = useState<string | null>(null);
  const [cat, setCat] = useState<string | null>(null);
  const [sacola, setSacola] = useState<LinhaSacola[]>([]);
  const [aberto, setAberto] = useState<ProdutoCardapio | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [lembrado, setLembrado] = useState<PedidoLembrado | null>(() => pedidoLembrado(m));
  const [mesaEnviada, setMesaEnviada] = useState(false);
  const pedidoId = useRef<string | null>(null);

  useEffect(() => {
    let vivo = true;
    api.cardapio().then((d) => { if (vivo) setDados(d); }, (e: unknown) => {
      if (vivo) setRecusa(e instanceof Error ? e.message : 'Não foi possível abrir o cardápio');
    });
    return () => { vivo = false; };
  }, [api]);

  // a sacola mudou: o próximo envio é outro pedido (o mesmo id só se repete numa nova tentativa igual)
  useEffect(() => { pedidoId.current = null; }, [sacola]);

  const todosCardapio = useMemo(() => {
    if (!dados) return [];
    return dados.cardapio.departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos));
  }, [dados]);
  /** todos (esgotados e as partes fixas de combo inclusive) por id, só para achar os de dentro do combo e conferir preços */
  const porId = useMemo(() => new Map<string, Produto>(
    [...todosCardapio, ...(dados?.cardapio.componentes ?? [])].map((p) => [p.id, paraEscolhas(p)]),
  ), [todosCardapio, dados]);
  /** os sabores: o esgotado não pode ser escolhido */
  const disponiveis = useMemo(() => todosCardapio.filter((p) => !p.esgotado).map((p) => porId.get(p.id)!), [todosCardapio, porId]);
  const todosProdutos = useMemo(() => [...porId.values()], [porId]);
  const nomesInsumos = useMemo(() => new Map(
    [...todosCardapio, ...(dados?.cardapio.componentes ?? [])].flatMap((p) => (p.escolhas?.removiveis ?? []).map((r): [string, string] => [r.insumoId, r.nome])),
  ), [todosCardapio, dados]);

  if (recusa) {
    return (
      <main className="app">
        <header className="topo"><Logo className="logo-topo" imagem={marca.imagem} /></header>
        <p className="recusa" role="alert">{recusa}</p>
      </main>
    );
  }
  if (!dados) return <main className="app"><header className="topo"><Logo className="logo-topo" imagem={marca.imagem} /></header><p className="carregando">Carregando o cardápio…</p></main>;

  const { alvo } = dados;
  const podePedir = dados.aberto && dados.aceitaPedidos;
  const departamentos = dados.cardapio.departamentos;
  const depAtual = departamentos.find((d) => d.nome === dep) ?? null;
  const categorias = (depAtual ? [depAtual] : departamentos).flatMap((d) => d.categorias);
  const q = semAcento(consulta.trim());
  const secoes = categorias
    .filter((c) => cat === null || c.nome === cat)
    .map((c) => ({ nome: c.nome, produtos: c.produtos.filter((p) => q === '' || semAcento(p.nome).includes(q)) }))
    .filter((c) => c.produtos.length > 0);

  /** o preço de uma unidade como o cardápio mostra: promoção valendo e acréscimos, sem Leve N nem atacado */
  function unitario(p: ProdutoCardapio, item: ItemLancadoEntrada): number {
    return unitarioCom(p, item, porId);
  }

  function detalheDe(p: ProdutoCardapio, i: ItemLancadoEntrada): string {
    const grupos = p.escolhas?.grupos ?? [];
    const escolhidas = grupos.flatMap((g) => (i.escolhas[g.id] ?? []).map((o) => g.opcoes.find((x) => x.id === o)?.nome ?? '')).filter((t) => t !== '').join(', ');
    return [textoSabores(i.sabores, i.quantidade, porId), escolhidas, textoRemovidos(i.removidos, nomesInsumos), textoEscolhasCombo(i.escolhasCombo, i.quantidade, porId)]
      .filter((t) => t !== '').join(' · ');
  }

  function pôrNaSacola(p: ProdutoCardapio, item: ItemLancadoEntrada) {
    if (unidadesDaSacola(sacola) + item.quantidade > MAX_UNIDADES) {
      setErroEnvio(`No máximo ${MAX_UNIDADES} unidades por pedido`);
      return;
    }
    setErroEnvio(null);
    setSacola((atual) => {
      const igual = atual.find((l) => l.item.produtoId === p.id && !p.escolhas && l.item.observacao === '' && item.observacao === '');
      if (igual) return atual.map((l) => (l === igual ? { ...l, item: { ...l.item, quantidade: l.item.quantidade + item.quantidade } } : l));
      return [...atual, { item, nome: p.nome, detalhe: detalheDe(p, item), unitCentavos: unitario(p, item) }];
    });
  }

  function adicionar(p: ProdutoCardapio) {
    if (p.esgotado) return;
    if (temEscolhas(porId.get(p.id)!, porId)) setAberto(p);
    else pôrNaSacola(p, itemSemEscolhas(porId.get(p.id)!, porId));
  }

  async function enviar(contato: { nome: string; telefone: string }) {
    if (enviando) return;
    pedidoId.current ??= crypto.randomUUID();
    setEnviando(true);
    setErroEnvio(null);
    try {
      const r = await api.enviar({
        pedidoId: pedidoId.current,
        itens: sacola.map((l) => ({
          produtoId: l.item.produtoId, quantidade: l.item.quantidade, precoVistoCentavos: l.unitCentavos,
          ...(l.item.observacao ? { observacao: l.item.observacao.trim() } : {}),
          escolhas: l.item.escolhas,
          ...(l.item.escolhasCombo ? { escolhasCombo: l.item.escolhasCombo } : {}),
          ...(l.item.sabores ? { sabores: l.item.sabores } : {}),
          ...(l.item.removidos ? { removidos: l.item.removidos } : {}),
        })),
        totalVistoCentavos: totalDaSacola(sacola),
        ...(alvo.tipo === 'balcao' ? { nome: contato.nome, ...(contato.telefone ? { telefone: contato.telefone } : {}) } : {}),
      });
      setSacola([]);
      if (alvo.tipo === 'balcao') {
        const p = { pedidoId: r.pedidoId, numero: r.numero, token: m, em: Date.now() };
        lembrarPedido(p);
        setLembrado(p);
      } else setMesaEnviada(true);
    } catch (e) {
      let msg = e instanceof ErroApi || e instanceof Error ? e.message : 'Não foi possível enviar o pedido';
      if (e instanceof ErroApi && e.status === 422) {
        // o cardápio mudou desde que a página abriu: busca de novo, refaz os preços e tira o que acabou
        try {
          const novo = await api.cardapio();
          setDados(novo);
          setSacola((atual) => sacolaAtualizada(atual, novo));
          msg = `${msg}. Sacola atualizada: confira e envie de novo`;
        } catch { /* sem rede: fica a mensagem do servidor */ }
      }
      setErroEnvio(msg);
    } finally {
      setEnviando(false);
    }
  }

  const titulo = alvo.tipo === 'balcao' ? 'Balcão' : `Mesa ${alvo.numero}`;
  const cabeca = (
    <header className="topo">
      <Logo className="logo-topo" imagem={marca.imagem} />
      <div className="topo-info">
        <h1>{titulo}</h1>
        <p className={`situacao ${dados.aberto ? 'aberto' : 'fechado'}`}>{dados.textoStatus}</p>
      </div>
    </header>
  );

  if (alvo.tipo === 'balcao' && lembrado) {
    return (
      <main className="app">
        {cabeca}
        <Acompanhar api={api} pedido={lembrado} aoNovo={() => { esquecerPedido(); setLembrado(null); }} />
      </main>
    );
  }
  if (mesaEnviada && alvo.tipo === 'mesa') {
    return (
      <main className="app">
        {cabeca}
        <section className="acompanhar">
          <h2>Pedido enviado para a cozinha. Mesa {alvo.numero}</h2>
          <button type="button" className="primario" onClick={() => setMesaEnviada(false)}>Fazer outro pedido</button>
        </section>
      </main>
    );
  }

  if (aberto) {
    return (
      <main className="app">
        {cabeca}
        <section className="folha">
          <button type="button" className="voltar" onClick={() => setAberto(null)}>Voltar ao cardápio</button>
          <LancarItem key={aberto.id} imediato permitirTrocar={false} produtoInicial={porId.get(aberto.id)!} produtos={disponiveis} componentes={porId}
            nomesInsumos={nomesInsumos}
            aoLancar={async (itens) => {
              for (const i of itens) pôrNaSacola(todosCardapio.find((x) => x.id === i.produtoId) ?? aberto, i);
              setAberto(null);
            }} />
        </section>
      </main>
    );
  }

  return (
    <main className="app">
      {cabeca}
      <div className="filtros">
        <input type="search" className="campo busca" aria-label="Buscar no cardápio" placeholder="Buscar no cardápio" value={consulta}
          onChange={(e) => setConsulta(e.target.value)} />
        <div className="pilulas" role="group" aria-label="Departamentos">
          <button type="button" className="pilula" aria-pressed={dep === null} onClick={() => { setDep(null); setCat(null); }}>Todos</button>
          {departamentos.map((d) => (
            <button key={d.nome} type="button" className="pilula" aria-pressed={dep === d.nome} onClick={() => { setDep(d.nome); setCat(null); }}>{d.nome}</button>
          ))}
        </div>
        <div className="pilulas" role="group" aria-label="Categorias">
          {categorias.map((c) => (
            <button key={c.nome} type="button" className="pilula" aria-pressed={cat === c.nome} onClick={() => setCat(cat === c.nome ? null : c.nome)}>{c.nome}</button>
          ))}
        </div>
      </div>
      {secoes.length === 0 && <p className="vazio">Nenhum produto encontrado</p>}
      {secoes.map((s) => (
        <section key={s.nome} className="secao">
          <h2>{s.nome}</h2>
          <ul className="lista">
            {s.produtos.map((p) => <Cartao key={p.id} p={p} todos={todosProdutos} podePedir={podePedir} aoAdicionar={adicionar} />)}
          </ul>
        </section>
      ))}
      {podePedir && <Sacola linhas={sacola} alvo={alvo} enviando={enviando} erro={erroEnvio} aoMudar={setSacola} aoEnviar={(c) => void enviar(c)} />}
    </main>
  );
}
