import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { gtinNormal, mesmoGtin, normalize, type ProdutoDoCatalogo } from '@origem/core';
import type { PreenchimentoDoCatalogo } from '../../preenchimentoDoCatalogo';
import { JanelaDoProduto } from './JanelaDoProduto';
import { QuadroFotoDoCatalogo } from './useFotoDoCatalogo';
import './catalogo.css';

/** Quantos cartões aparecem de cada vez; "Mostrar mais" traz o próximo bloco (o catálogo tem cerca de mil itens). */
const BLOCO = 60;
const ORDEM_DOS_SETORES = ['Bebidas', 'Tabacaria', 'Mercearia', 'Limpeza', 'Higiene e perfumaria', 'Utilidades e bazar'];
/** as categorias na ordem do bar (cerveja primeiro), setor a setor; as que não estão aqui vêm depois, em ordem alfabética */
const ORDEM_DAS_CATEGORIAS = [
  'Cervejas', 'Refrigerantes', 'Energéticos', 'Destilados', 'Águas', 'Sucos', 'Vinhos',
  'Cigarros', 'Cigarros e acessórios',
  'Chocolates', 'Balas, chicletes e pirulitos', 'Salgadinhos', 'Biscoitos',
];
/** um Collator só para todas as ordenações da página */
const COLLATOR = new Intl.Collator('pt-BR');

/** posição na lista fixa; quem não está nela vai para o fim */
const posicao = (lista: readonly string[], nome: string): number => {
  const i = lista.indexOf(nome);
  return i === -1 ? lista.length : i;
};
const porOrdem = (lista: readonly string[]) => (a: string, b: string): number =>
  posicao(lista, a) - posicao(lista, b) || COLLATOR.compare(a, b);
const ordemDoSetor = porOrdem(ORDEM_DOS_SETORES);
const ordemDaCategoria = porOrdem(ORDEM_DAS_CATEGORIAS);

/** a busca e as pílulas; o Estoque guarda para a página voltar como estava (depois de cancelar um cadastro ou de ver um produto) */
export interface FiltrosDoCatalogo { busca: string; setor: string | null; categoria: string | null }
export const SEM_FILTROS: FiltrosDoCatalogo = { busca: '', setor: null, categoria: null };

type Dados = { produtos: ProdutoDoCatalogo[]; naLoja: Set<string> };

/** o código e a outra forma do mesmo UPC-A: 12 dígitos ⇄ 13 com 0 na frente */
const formasDoCodigo = (c: string): string[] =>
  c.length === 12 ? [c, `0${c}`] : c.length === 13 && c.startsWith('0') ? [c, c.slice(1)] : [c];

const contar = <T,>(itens: readonly T[], chave: (i: T) => string): Map<string, number> => {
  const m = new Map<string, number>();
  for (const i of itens) m.set(chave(i), (m.get(chave(i)) ?? 0) + 1);
  return m;
};

function Pilula({ ativa, aoClicar, children }: { ativa: boolean; aoClicar: () => void; children: string }) {
  return <button type="button" className={`cat-pilula${ativa ? ' ativa' : ''}`} aria-pressed={ativa} onClick={aoClicar}>{children}</button>;
}

function Cartao({ p, naLoja, aoAbrir, aoVer }: { p: ProdutoDoCatalogo; naLoja: boolean; aoAbrir: () => void; aoVer: () => void }) {
  const corpo = (
    <>
      <div className="cat-imagem">
        <QuadroFotoDoCatalogo codigo={p.codigo} nome={p.nome} temFoto={p.foto} />
        <span className="cat-etiqueta">{p.categoria}</span>
        {p.pacote && <span className="cat-pacote">{`PACOTE DE ${p.pacote.quantidade}`}</span>}
      </div>
      <div className="cat-texto">
        <div className="cat-nome">{p.nome}</div>
        <div className="cat-marca">{[p.marca, p.volume].filter(Boolean).join(' · ')}</div>
        {p.fonte === 'off' && <div className="cat-confira-cartao">Confira o código com a embalagem</div>}
        <div className="cat-codigo">{p.codigo}</div>
      </div>
    </>
  );
  return (
    <li className={`cat-cartao${naLoja ? ' na-loja' : ''}`}>
      {naLoja ? <div className="cat-corpo">{corpo}</div>
        : <button type="button" className="cat-corpo" aria-label={`Abrir ${p.nome}`} onClick={aoAbrir}>{corpo}</button>}
      {naLoja ? (
        <div className="cat-rodape-cartao">
          <span className="cat-ja">Já na loja</span>
          <button type="button" className="cat-ver" onClick={aoVer}>Ver</button>
        </div>
      ) : <span className="cat-mais" aria-hidden="true">+</span>}
    </li>
  );
}

/**
 * "Do catálogo Origem" (print inventory_novo?caminho=catalogo): busca, pílulas de setor e de categoria e os cartões
 * agrupados por categoria. O cartão abre a janela do produto; "Cadastrar na loja" entrega o preenchimento em `aoCadastrar`.
 * Um item que a loja já tem mostra "Já na loja" e "Ver" (`aoVer` recebe o id do produto da loja).
 * `recado`: o aviso depois de cadastrar um item (a página volta com o cartão marcado).
 */
export function DoCatalogo({ aoCadastrar, aoVer, recado = null, filtros = SEM_FILTROS, aoMudarFiltros }: {
  aoCadastrar: (p: PreenchimentoDoCatalogo) => void; aoVer: (produtoId: string) => void; recado?: string | null;
  filtros?: FiltrosDoCatalogo; aoMudarFiltros?: (f: FiltrosDoCatalogo) => void;
}) {
  const [dados, setDados] = useState<Dados | null | undefined>(undefined);
  const [setor, setSetor] = useState<string | null>(filtros.setor);
  const [categoria, setCategoria] = useState<string | null>(filtros.categoria);
  const [busca, setBusca] = useState(filtros.busca);
  const [limite, setLimite] = useState(BLOCO);
  const [aberto, setAberto] = useState<ProdutoDoCatalogo | null>(null);
  const [problema, setProblema] = useState<string | null>(null);
  const termo = useDeferredValue(busca);

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.catalogo()).then(
      // o código comparado sem os zeros da frente: o UPC-A de 12 e o mesmo com 0 na frente são o mesmo produto
      (c) => { if (vivo) setDados(c ? { produtos: c.produtos, naLoja: new Set(c.naLoja.map(gtinNormal)) } : null); },
      () => { if (vivo) setDados(null); },
    );
    return () => { vivo = false; };
  }, []);

  /** o texto de busca de cada produto, normalizado uma vez só */
  const palheiro = useMemo(
    () => new Map((dados?.produtos ?? []).map((p) => [p.codigo, normalize(`${p.nome} ${p.marca} ${p.codigo}`)])),
    [dados],
  );

  const produtos = dados?.produtos;
  const setores = useMemo(() => {
    const n = contar(produtos ?? [], (p) => p.setor);
    return [...n.keys()].sort(ordemDoSetor).map((s) => ({ nome: s, n: n.get(s) ?? 0 }));
  }, [produtos]);
  /** as categorias na ordem dos setores (Bebidas, Tabacaria, Mercearia…) e, dentro do setor, na ordem do bar */
  const categorias = useMemo(() => {
    const doFiltro = (produtos ?? []).filter((p) => setor === null || p.setor === setor);
    const n = contar(doFiltro, (p) => p.categoria);
    const setorDa = new Map(doFiltro.map((p) => [p.categoria, p.setor]));
    return [...n.keys()]
      .sort((a, b) => ordemDoSetor(setorDa.get(a) ?? '', setorDa.get(b) ?? '') || ordemDaCategoria(a, b))
      .map((nome) => ({ nome, n: n.get(nome) ?? 0 }));
  }, [produtos, setor]);

  const filtrados = useMemo(() => {
    const palavras = normalize(termo).split(' ').filter(Boolean);
    const ordemCategoria = new Map(categorias.map((c, i) => [c.nome, i]));
    return (produtos ?? [])
      .filter((p) => (setor === null || p.setor === setor) && (categoria === null || p.categoria === categoria)
        && palavras.every((w) => (palheiro.get(p.codigo) ?? '').includes(w)))
      .sort((a, b) => (ordemCategoria.get(a.categoria) ?? 0) - (ordemCategoria.get(b.categoria) ?? 0) || COLLATOR.compare(a.nome, b.nome));
  }, [produtos, setor, categoria, termo, palheiro, categorias]);

  const grupos = useMemo(() => {
    const total = contar(filtrados, (p) => p.categoria);
    const vistos = filtrados.slice(0, limite);
    const saida: { categoria: string; total: number; itens: ProdutoDoCatalogo[] }[] = [];
    for (const p of vistos) {
      const ultimo = saida[saida.length - 1];
      if (ultimo && ultimo.categoria === p.categoria) ultimo.itens.push(p);
      else saida.push({ categoria: p.categoria, total: total.get(p.categoria) ?? 0, itens: [p] });
    }
    return saida;
  }, [filtrados, limite]);

  if (dados === undefined) return <div className="tela catalogo"><p className="cat-vazio">Carregando o catálogo…</p></div>;
  if (dados === null) return <div className="tela catalogo"><p className="cat-vazio">Catálogo indisponível nesta instalação</p></div>;

  /** muda um filtro (ou mais), volta ao primeiro bloco e avisa o Estoque, que guarda para a volta */
  const trocar = (novo: Partial<FiltrosDoCatalogo>) => {
    const f = { busca, setor, categoria, ...novo };
    setBusca(f.busca); setSetor(f.setor); setCategoria(f.categoria);
    setLimite(BLOCO);
    aoMudarFiltros?.(f);
  };
  const jaNaLoja = (p: ProdutoDoCatalogo): boolean =>
    dados.naLoja.has(gtinNormal(p.codigo)) || (p.pacote?.codigo != null && dados.naLoja.has(gtinNormal(p.pacote.codigo)));

  /** o produto da loja que tem o código da unidade ou do pacote: pelo código do produto, ou pelo insumo da embalagem */
  async function ver(p: ProdutoDoCatalogo) {
    setProblema(null);
    try {
      const lista = await window.api.listarProdutos();
      const codigos = [p.codigo, p.pacote?.codigo].filter((c): c is string => !!c);
      let alvo = lista.find((x) => x.ativo && x.codigo !== null && codigos.some((c) => mesmoGtin(c, x.codigo as string)));
      // a embalagem pode ter sido gravada com 12 ou com 13 dígitos (0 na frente): procura as duas formas
      for (const c of codigos.flatMap(formasDoCodigo)) {
        if (alvo) break;
        const achado = await window.api.acharCodigoBarras(c);
        if (achado?.insumoId) alvo = lista.find((x) => x.ativo && x.ficha.fixos.some((f) => f.insumoId === achado.insumoId));
      }
      if (alvo) aoVer(alvo.id);
      else setProblema('Não achei esse produto na lista da loja. Procure pelo código em Estoque › Produtos.');
    } catch {
      setProblema('Não deu para abrir o produto agora. Tente de novo.');
    }
  }

  return (
    <div className="tela catalogo">
      <div className="cat-painel">
        <h2 className="cat-titulo">Do catálogo Origem</h2>
        <p className="cat-sub">Seu catálogo já está pronto. Toque num produto e diga só quanto pagou, por quanto vende e quantos entraram.</p>
        {recado && <p className="cat-recado" role="status">{recado}</p>}
        {problema && <p className="cat-erro" role="alert">{problema}</p>}

        <label className="cat-busca">
          <svg className="icone" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" placeholder="Nome, marca ou código de barras" aria-label="Nome, marca ou código de barras" value={busca}
            onChange={(e) => trocar({ busca: e.target.value })} />
        </label>

        <div className="cat-pilulas" role="group" aria-label="Setores">
          <Pilula ativa={setor === null} aoClicar={() => trocar({ setor: null, categoria: null })}>Todos os setores</Pilula>
          {setores.map((s) => (
            <Pilula key={s.nome} ativa={setor === s.nome} aoClicar={() => trocar({ setor: s.nome, categoria: null })}>{`${s.nome} (${s.n})`}</Pilula>
          ))}
        </div>
        <div className="cat-pilulas cat-categorias" role="group" aria-label="Categorias">
          <Pilula ativa={categoria === null} aoClicar={() => trocar({ categoria: null })}>Todos</Pilula>
          {categorias.map((c) => (
            <Pilula key={c.nome} ativa={categoria === c.nome} aoClicar={() => trocar({ categoria: c.nome })}>{`${c.nome} (${c.n})`}</Pilula>
          ))}
        </div>

        {filtrados.length === 0 ? <p className="cat-vazio">Nenhum produto encontrado</p> : grupos.map((g, k) => (
          <section key={`${g.categoria}-${k}`} className="cat-grupo">
            <h3>{g.categoria}{' '}<span>{g.total}</span></h3>
            <ul className="cat-grade">
              {g.itens.map((p) => (
                <Cartao key={p.codigo} p={p} naLoja={jaNaLoja(p)} aoAbrir={() => setAberto(p)} aoVer={() => void ver(p)} />
              ))}
            </ul>
          </section>
        ))}
        {filtrados.length > limite && (
          <div className="cat-mais-linha">
            <button type="button" className="est-secundario" onClick={() => setLimite((l) => l + BLOCO)}>Mostrar mais</button>
            <span>{`${limite} de ${filtrados.length}`}</span>
          </div>
        )}

        <p className="cat-creditos">Fotos e dados de produtos: Open Food Facts (openfoodfacts.org), licença ODbL e CC BY-SA</p>
      </div>
      {aberto && <JanelaDoProduto produto={aberto} aoFechar={() => setAberto(null)} aoCadastrar={(pre) => { setAberto(null); aoCadastrar(pre); }} />}
    </div>
  );
}
