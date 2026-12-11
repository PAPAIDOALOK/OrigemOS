// O que o cardápio do QR (Wi-Fi da loja) e o site da loja online mostram igual: os produtos, a busca com as pílulas, o
// cartão de cada produto, a sequência de escolhas e o preço de cada linha da sacola.
import { useMemo } from 'react';
import { produtoDoCardapio, retratoDe, type CardapioPublico, type ItemLancadoEntrada, type Produto, type ProdutoCardapio } from '@origem/core';
import { LancarItem, reais, textoEscolhasCombo, textoPreco, textoRemovidos, textoSabores } from '@origem/ui';
import { MAX_UNIDADES, unidadesDaSacola, type LinhaSacola } from './Sacola';

const semAcento = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** O produto como a sequência de escolhas precisa, com o preço de balcão (a promoção só vale para o item, não para um sabor). */
export const paraEscolhas = (p: ProdutoCardapio): Produto => ({ ...produtoDoCardapio(p), precoCentavos: p.precoCentavos });

/** o preço de uma unidade como o cardápio mostra: promoção valendo e acréscimos, sem Leve N nem atacado */
export function unitarioCom(p: ProdutoCardapio, item: ItemLancadoEntrada, porId: Map<string, Produto>): number {
  const base = { ...paraEscolhas(p), precoCentavos: p.promocao?.precoCentavos ?? p.precoCentavos };
  const partes = base.ficha.combinacao?.partes ?? 0;
  const r = retratoDe(base, item.escolhas, item.escolhasCombo ?? null, porId, '', item.sabores ? item.sabores.slice(0, partes) : null);
  return (r.precosBasePorUnidadeCentavos?.[0] ?? r.precoBaseCentavos) + r.acrescimoCentavos + (r.acrescimosPorUnidadeCentavos?.[0] ?? 0);
}

const produtosDe = (c: CardapioPublico): ProdutoCardapio[] => c.departamentos.flatMap((d) => d.categorias.flatMap((x) => x.produtos));

/** o cardápio novo aplicado à sacola: preço de cada linha refeito; some a linha cujo produto saiu ou esgotou */
export function sacolaAtualizada(sacola: LinhaSacola[], c: CardapioPublico): LinhaSacola[] {
  const lista = produtosDe(c);
  const porId = new Map<string, Produto>([...lista, ...c.componentes].map((p) => [p.id, paraEscolhas(p)]));
  return sacola.flatMap((l) => {
    const p = lista.find((x) => x.id === l.item.produtoId);
    return p && !p.esgotado ? [{ ...l, unitCentavos: unitarioCom(p, l.item, porId) }] : [];
  });
}

/** Os produtos do cardápio nas formas que a tela usa. */
export function useProdutos(c: CardapioPublico | null) {
  const todosCardapio = useMemo(() => (c ? produtosDe(c) : []), [c]);
  /** todos (esgotados e as partes fixas de combo inclusive) por id, só para achar os de dentro do combo e conferir preços */
  const porId = useMemo(() => new Map<string, Produto>(
    [...todosCardapio, ...(c?.componentes ?? [])].map((p) => [p.id, paraEscolhas(p)]),
  ), [todosCardapio, c]);
  /** os sabores: o esgotado não pode ser escolhido */
  const disponiveis = useMemo(() => todosCardapio.filter((p) => !p.esgotado).map((p) => porId.get(p.id)!), [todosCardapio, porId]);
  const todosProdutos = useMemo(() => [...porId.values()], [porId]);
  const nomesInsumos = useMemo(() => new Map(
    [...todosCardapio, ...(c?.componentes ?? [])].flatMap((p) => (p.escolhas?.removiveis ?? []).map((r): [string, string] => [r.insumoId, r.nome])),
  ), [todosCardapio, c]);
  return { todosCardapio, porId, disponiveis, todosProdutos, nomesInsumos };
}
export type Produtos = ReturnType<typeof useProdutos>;

/** O texto das escolhas de um item, como a sacola mostra embaixo do nome. */
export function detalheDe(p: ProdutoCardapio, i: ItemLancadoEntrada, x: Produtos): string {
  const grupos = p.escolhas?.grupos ?? [];
  const escolhidas = grupos.flatMap((g) => (i.escolhas[g.id] ?? []).map((o) => g.opcoes.find((y) => y.id === o)?.nome ?? '')).filter((t) => t !== '').join(', ');
  return [textoSabores(i.sabores, i.quantidade, x.porId), escolhidas, textoRemovidos(i.removidos, x.nomesInsumos), textoEscolhasCombo(i.escolhasCombo, i.quantidade, x.porId)]
    .filter((t) => t !== '').join(' · ');
}

/** O erro de quem passaria de `MAX_UNIDADES` com mais `quantidade` (ou null). */
export const erroDeUnidades = (sacola: readonly LinhaSacola[], quantidade: number): string | null =>
  unidadesDaSacola(sacola) + quantidade > MAX_UNIDADES ? `No máximo ${MAX_UNIDADES} unidades por pedido` : null;

/** Junta o item na sacola: o simples sem observação soma na linha igual. */
export function juntarNaSacola(atual: LinhaSacola[], p: ProdutoCardapio, item: ItemLancadoEntrada, x: Produtos): LinhaSacola[] {
  const igual = atual.find((l) => l.item.produtoId === p.id && !p.escolhas && l.item.observacao === '' && item.observacao === '');
  if (igual) return atual.map((l) => (l === igual ? { ...l, item: { ...l.item, quantidade: l.item.quantidade + item.quantidade } } : l));
  return [...atual, { item, nome: p.nome, detalhe: detalheDe(p, item, x), unitCentavos: unitarioCom(p, item, x.porId) }];
}

export function Cartao({ p, foto, todos, podePedir, aoAdicionar }: {
  p: ProdutoCardapio; foto: string | null; todos: Produto[]; podePedir: boolean; aoAdicionar: (p: ProdutoCardapio) => void;
}) {
  const produto = paraEscolhas(p);
  const combinacao = produto.ficha.combinacao !== undefined;
  const preco = textoPreco(produto, todos);
  return (
    <li className={`cartao${p.esgotado ? ' esgotado' : ''}`}>
      {foto && <img className="foto" src={foto} alt="" loading="lazy" />}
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

/** A busca e as pílulas escolhidas (ficam com quem mostra a vitrine: voltam iguais depois das escolhas de um produto). */
export interface Filtro { consulta: string; dep: string | null; cat: string | null }
export const FILTRO_INICIAL: Filtro = { consulta: '', dep: null, cat: null };

/** A busca, as pílulas de departamento e categoria e as seções com os cartões. */
export function Vitrine({ cardapio, produtos, podePedir, fotoDe, aoAdicionar, filtro, aoFiltrar }: {
  cardapio: CardapioPublico; produtos: Produtos; podePedir: boolean;
  fotoDe: (p: ProdutoCardapio) => string | null; aoAdicionar: (p: ProdutoCardapio) => void;
  filtro: Filtro; aoFiltrar: (f: Filtro) => void;
}) {
  const { consulta, dep, cat } = filtro;
  const setConsulta = (consulta: string) => aoFiltrar({ ...filtro, consulta });
  const setDep = (dep: string | null) => aoFiltrar({ ...filtro, dep, cat: null });
  const setCat = (cat: string | null) => aoFiltrar({ ...filtro, cat });
  const departamentos = cardapio.departamentos;
  const depAtual = departamentos.find((d) => d.nome === dep) ?? null;
  const categorias = (depAtual ? [depAtual] : departamentos).flatMap((d) => d.categorias);
  const q = semAcento(consulta.trim());
  const secoes = categorias
    .filter((c) => cat === null || c.nome === cat)
    .map((c) => ({ nome: c.nome, produtos: c.produtos.filter((p) => q === '' || semAcento(p.nome).includes(q)) }))
    .filter((c) => c.produtos.length > 0);
  return (
    <>
      <div className="filtros">
        <input type="search" className="campo busca" aria-label="Buscar no cardápio" placeholder="Buscar no cardápio" value={consulta}
          onChange={(e) => setConsulta(e.target.value)} />
        <div className="pilulas" role="group" aria-label="Departamentos">
          <button type="button" className="pilula" aria-pressed={dep === null} onClick={() => setDep(null)}>Todos</button>
          {departamentos.map((d) => (
            <button key={d.nome} type="button" className="pilula" aria-pressed={dep === d.nome} onClick={() => setDep(d.nome)}>{d.nome}</button>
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
            {s.produtos.map((p) => <Cartao key={p.id} p={p} foto={fotoDe(p)} todos={produtos.todosProdutos} podePedir={podePedir} aoAdicionar={aoAdicionar} />)}
          </ul>
        </section>
      ))}
    </>
  );
}

/** A sequência de escolhas de um produto (tamanho, sabores, combo), com "Voltar ao cardápio". */
export function FolhaDoProduto({ produto, produtos, aoPor, aoVoltar }: {
  produto: ProdutoCardapio; produtos: Produtos;
  aoPor: (p: ProdutoCardapio, item: ItemLancadoEntrada) => void; aoVoltar: () => void;
}) {
  return (
    <section className="folha">
      <button type="button" className="voltar" onClick={aoVoltar}>Voltar ao cardápio</button>
      <LancarItem key={produto.id} imediato permitirTrocar={false} produtoInicial={produtos.porId.get(produto.id)!} produtos={produtos.disponiveis}
        componentes={produtos.porId} nomesInsumos={produtos.nomesInsumos}
        aoLancar={async (itens) => {
          for (const i of itens) aoPor(produtos.todosCardapio.find((x) => x.id === i.produtoId) ?? produto, i);
          aoVoltar();
        }} />
    </section>
  );
}
