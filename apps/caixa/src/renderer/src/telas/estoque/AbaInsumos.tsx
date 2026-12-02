import { useEffect, useState } from 'react';
import { normalize, type Insumo, type Saldo } from '@origem/core';
import { fmtNum, msgErro, reais, textoSaldo } from '../formato';
import { BarraEstoque, type FiltroCusto, type Vista } from './BarraEstoque';

/** Custo médio numa medida que se lê: por garrafa, por unidade, por litro ou por quilo (o custo base é por ml/g/un). */
function textoCusto(i: Insumo, c: number): string {
  if (c <= 0) return 'Sem custo';
  if (i.tipo === 'garrafa') return `${reais(Math.round(c * (i.volumeMl ?? 0)))} / garrafa`;
  if (i.unidade === 'ml') return `${reais(Math.round(c * 1000))} / L`;
  if (i.unidade === 'g') return `${reais(Math.round(c * 1000))} / kg`;
  return `${reais(Math.round(c))} / un`;
}

/** quantidade na unidade base (garrafa: fechadas x volume + a aberta em ml; simples: a unidade do insumo) */
function qtdBase(i: Insumo, s: Saldo | undefined): number {
  const principal = s?.principal ?? 0;
  return i.tipo === 'garrafa' ? principal * (i.volumeMl ?? 0) + (s?.abertaMl ?? 0) : principal;
}

interface Item { insumo: Insumo; saldo: Saldo | undefined; custo: number }

/**
 * Aba Insumos: o cadastro de insumos com o saldo de hoje (o que ficava em Posição), o mínimo e o custo médio.
 * Abaixo do mínimo ganha o selo, como na lista antiga. Sem filtro de categoria: insumo não tem categoria.
 */
export function AbaInsumos({ vista, aoVista, aoAbrir, aoProduzir, aoContagem, aoConfig }: {
  vista: Vista; aoVista: (v: Vista) => void; aoAbrir: (id: string) => void; aoProduzir: (id: string) => void; aoContagem: () => void; aoConfig: () => void;
}) {
  const [itens, setItens] = useState<Item[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [custo, setCusto] = useState<FiltroCusto>('todos');

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [is, ss, cs] = await Promise.all([window.api.listarInsumos(), window.api.saldos(), window.api.custosBase()]);
      const saldos = new Map(ss.map((s) => [s.insumoId, s]));
      const lista = is
        .map((i): Item => ({ insumo: i, saldo: saldos.get(i.id), custo: cs[i.id] ?? 0 }))
        .sort((a, b) => a.insumo.nome.localeCompare(b.insumo.nome, 'pt-BR'));
      if (vivo) setItens(lista);
    })().catch((e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);

  const todos = itens ?? [];
  const termo = normalize(busca.trim());
  const visiveis = todos.filter(({ insumo: i, custo: c }) =>
    (termo === '' || normalize(i.nome).includes(termo) || i.embalagens.some((e) => normalize(e.nome).includes(termo)))
    && (custo === 'todos' || (custo === 'com' ? c > 0 : c <= 0)));
  const valorEmEstoque = todos.reduce((t, it) => (it.insumo.ativo ? t + Math.round(Math.max(0, qtdBase(it.insumo, it.saldo)) * it.custo) : t), 0);
  const abaixo = (it: Item) => it.insumo.ativo && (it.saldo?.principal ?? 0) < it.insumo.estoqueMinimo;
  // insumo fabricado (com receita) ganha o Produzir: abre só o passo Produção para o próximo lote
  const produzir = (it: Item) => (it.insumo.receita ? (
    <button type="button" className="est-produzir" onClick={() => aoProduzir(it.insumo.id)}>Produzir</button>
  ) : null);
  const selo = (it: Item) => (!it.insumo.ativo ? <span className="est-selo neutro">Inativo</span>
    : abaixo(it) ? <span className="est-selo">Abaixo do mínimo</span> : null);

  return (
    <>
      <BarraEstoque
        busca={busca} aoBuscar={setBusca} placeholder="Nome do insumo ou da embalagem" categorias={null} categoria="" aoCategoria={() => undefined}
        custo={custo} aoCusto={setCusto} aoContagem={aoContagem} aoConfig={aoConfig}
        contador={`${visiveis.length} de ${todos.length} insumos · Valor em estoque ${reais(valorEmEstoque)}`} vista={vista} aoVista={aoVista}
      />
      {erro && <p className="erro" role="alert">{erro}</p>}
      {itens === null ? null : visiveis.length === 0 ? (
        <div className="est-vazio">{todos.length > 0 ? 'Nenhum item com estes filtros.' : 'Nenhum item em insumos ainda.'}</div>
      ) : vista === 'cartoes' ? (
        <ul className="est-cartoes">
          {visiveis.map((it) => (
            <li key={it.insumo.id} className={it.insumo.receita ? 'est-com-acao' : undefined}>
              <button type="button" className={`est-cartao${abaixo(it) ? ' abaixo' : ''}${it.insumo.ativo ? '' : ' inativo'}`} onClick={() => aoAbrir(it.insumo.id)}>
                <span className="est-cartao-nome">{it.insumo.nome}{selo(it)}</span>
                <span className="est-cartao-saldo">{textoSaldo(it.insumo, it.saldo)}</span>
                <span className="est-cartao-numeros">
                  <span className="est-apagado">{`Mínimo ${fmtNum(it.insumo.estoqueMinimo)}`}</span>
                  <span className="est-apagado">{textoCusto(it.insumo, it.custo)}</span>
                </span>
              </button>
              {produzir(it)}
            </li>
          ))}
        </ul>
      ) : (
        <table className="tabela est-tabela">
          <thead><tr><th>Insumo</th><th>Saldo</th><th>Mínimo</th><th>Custo médio</th><th></th></tr></thead>
          <tbody>
            {visiveis.map((it) => (
              <tr key={it.insumo.id} className={abaixo(it) ? 'abaixo-minimo' : ''}>
                <td><button type="button" className="est-link" onClick={() => aoAbrir(it.insumo.id)}>{it.insumo.nome}</button></td>
                <td>{textoSaldo(it.insumo, it.saldo)}</td>
                <td>{fmtNum(it.insumo.estoqueMinimo)}</td>
                <td>{textoCusto(it.insumo, it.custo)}</td>
                <td>{selo(it)}{produzir(it)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
