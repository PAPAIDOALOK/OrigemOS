import { useEffect, useState } from 'react';
import { custoTeorico, normalize, type Insumo, type Produto, type Saldo } from '@origem/core';
import { textoPreco } from '@origem/ui';
import { msgErro, reais } from '../formato';
import { BarraEstoque, type FiltroCusto, type Vista } from './BarraEstoque';

/** Quantidade na unidade da ficha: garrafa em ml (fechadas × volume + a aberta); simples na unidade do insumo. */
export function saldoBase(i: Insumo, s: Saldo | undefined): number {
  const principal = s?.principal ?? 0;
  return i.tipo === 'garrafa' ? principal * (i.volumeMl ?? 0) + (s?.abertaMl ?? 0) : principal;
}

/** "Dá para fazer N": o menor floor(saldo ÷ quantidade) entre os insumos da ficha fixa; sem ficha fixa, nulo. */
export function daParaFazer(p: Produto, insumos: Map<string, Insumo>, saldos: Map<string, Saldo>): number | null {
  let n: number | null = null;
  for (const c of p.ficha.fixos) {
    if (c.quantidade <= 0) continue;
    const i = insumos.get(c.insumoId);
    const tem = i ? Math.max(0, saldoBase(i, saldos.get(i.id))) : 0;
    const k = Math.floor(tem / c.quantidade + 1e-9); // 0,3 ÷ 0,1 dá 2,999… em ponto flutuante
    n = n === null ? k : Math.min(n, k);
  }
  return n;
}

interface LinhaCsv { nome: string; categoria: string; precoCentavos: number; custoCentavos: number }
const valor = (c: number): string => (c / 100).toFixed(2).replace('.', ',');
const campo = (t: string): string => (/[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);

/** CSV do Exportar (separado por ";" e com vírgula decimal, como o Excel em português abre). */
export function csvProdutos(itens: readonly LinhaCsv[]): string {
  return [
    'Nome;Categoria;Preço;Custo',
    ...itens.map((p) => [campo(p.nome), campo(p.categoria), valor(p.precoCentavos), valor(p.custoCentavos)].join(';')),
  ].join('\r\n');
}

function baixarCsv(nome: string, texto: string): void {
  baixarArquivo(nome, texto);
}

/** Baixa um texto como CSV por um link no documento. `bom: false` tira a marca do UTF-8 (para programas que não a leem). */
export function baixarArquivo(nome: string, texto: string, { bom = true }: { bom?: boolean } = {}): void {
  const url = URL.createObjectURL(new Blob(bom ? ['﻿', texto] : [texto], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a); // fora do documento, alguns navegadores ignoram o clique
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // revogar na hora pode cortar o download
}

export interface ItemProduto { produto: Produto; custo: number; fazer: number | null }

/** Custo teórico (como na ficha: a primeira opção de cada grupo) e quanto dá para fazer com o saldo de hoje. */
export function itemDoProduto(p: Produto, insumos: Map<string, Insumo>, saldos: Map<string, Saldo>, custos: Map<string, number>): ItemProduto {
  const escolhas: Record<string, string[]> = {};
  for (const g of p.ficha.grupos) if (g.opcoes[0]) escolhas[g.id] = [g.opcoes[0].id];
  return { produto: p, custo: custoTeorico(p, escolhas, insumos, custos), fazer: daParaFazer(p, insumos, saldos) };
}

const fazer = (n: number | null) => (n === null ? null : `dá para fazer ${n}`);

/**
 * Os produtos em cartões ou em lista: nome, categoria, preço, custo teórico e "dá para fazer N". A combinação (sem preço
 * próprio) mostra "a partir de R$ X" pelos sabores mais baratos de `catalogo` (todos os produtos, sem os filtros da
 * tela; sem ele, os da lista), ou nada.
 */
export function ListaProdutos({ itens, vista, aoAbrir, rotulo, catalogo }: {
  itens: readonly ItemProduto[]; vista: Vista; aoAbrir: (id: string) => void; rotulo?: string; catalogo?: readonly Produto[];
}) {
  const todos = catalogo ?? itens.map((i) => i.produto);
  return vista === 'cartoes' ? (
    <ul className="est-cartoes" aria-label={rotulo}>
      {itens.map(({ produto: p, custo: c, fazer: n }) => (
        <li key={p.id}>
          <button type="button" className="est-cartao" onClick={() => aoAbrir(p.id)}>
            <span className="est-cartao-nome">{p.nome}</span>
            <span className="est-apagado">{p.categoria}</span>
            <span className="est-cartao-numeros">
              <strong>{textoPreco(p, todos)}</strong>
              <span className="est-apagado">{`Custo ${reais(c)}`}</span>
            </span>
            {n !== null && <span className={`est-fazer${n === 0 ? ' zero' : ''}`}>{fazer(n)}</span>}
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <table className="tabela est-tabela" aria-label={rotulo}>
      <thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Custo</th><th>Estoque</th></tr></thead>
      <tbody>
        {itens.map(({ produto: p, custo: c, fazer: n }) => (
          <tr key={p.id}>
            <td><button type="button" className="est-link" onClick={() => aoAbrir(p.id)}>{p.nome}</button></td>
            <td>{p.categoria}</td>
            <td>{textoPreco(p, todos)}</td>
            <td>{reais(c)}</td>
            <td className={n === 0 ? 'est-zero' : ''}>{fazer(n)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Aba Produtos (só os ativos, como a contagem das Configurações).
 * O cartão mostra nome, categoria, preço, custo teórico e quanto dá para fazer com o saldo de hoje.
 */
export function AbaProdutos({ vista, aoVista, aoAbrir, aoContagem, aoEtiquetas, aoConfig }: {
  vista: Vista; aoVista: (v: Vista) => void;
  aoAbrir: (id: string) => void; aoContagem: () => void; aoEtiquetas: () => void; aoConfig: () => void;
}) {
  const [itens, setItens] = useState<ItemProduto[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [custo, setCusto] = useState<FiltroCusto>('todos');

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [ps, is, ss, cs] = await Promise.all([
        window.api.listarProdutos(), window.api.listarInsumos(), window.api.saldos(), window.api.custosBase(),
      ]);
      const insumos = new Map(is.map((i) => [i.id, i]));
      const saldos = new Map(ss.map((s) => [s.insumoId, s]));
      const custos = new Map(Object.entries(cs));
      const lista = ps
        .filter((p) => p.ativo)
        .map((p) => itemDoProduto(p, insumos, saldos, custos))
        .sort((a, b) => a.produto.nome.localeCompare(b.produto.nome, 'pt-BR'));
      if (vivo) setItens(lista);
    })().catch((e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);

  const todos = itens ?? [];
  const categorias = [...new Set(todos.map((i) => i.produto.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const termo = normalize(busca.trim());
  const visiveis = todos.filter(({ produto: p, custo: c }) =>
    (termo === '' || normalize(p.nome).includes(termo) || normalize(p.codigo ?? '').includes(termo))
    && (categoria === '' || p.categoria === categoria)
    && (custo === 'todos' || (custo === 'com' ? c > 0 : c <= 0)));

  const exportar = () => baixarCsv('estoque-produtos.csv', csvProdutos(visiveis.map((i) => ({
    nome: i.produto.nome, categoria: i.produto.categoria, precoCentavos: i.produto.precoCentavos, custoCentavos: i.custo,
  }))));

  return (
    <>
      <BarraEstoque
        busca={busca} aoBuscar={setBusca} categorias={categorias} categoria={categoria} aoCategoria={setCategoria}
        custo={custo} aoCusto={setCusto} aoExportar={exportar} aoContagem={aoContagem} aoEtiquetas={aoEtiquetas} aoConfig={aoConfig}
        contador={`${visiveis.length} de ${todos.length} produtos`} vista={vista} aoVista={aoVista}
      />
      {erro && <p className="erro" role="alert">{erro}</p>}
      {itens === null ? null : visiveis.length === 0 ? (
        <div className="est-vazio">{todos.length > 0 ? 'Nenhum item com estes filtros.' : 'Nenhum item em estoque ainda.'}</div>
      ) : <ListaProdutos itens={visiveis} vista={vista} aoAbrir={aoAbrir} catalogo={todos.map((i) => i.produto)} />}
    </>
  );
}
