import { useEffect, useState } from 'react';
import { custoDaReceita, daParaProduzir, normalize, type Insumo, type Produto, type ReceitaInsumo, type Saldo } from '@origem/core';
import { fmtNum, msgErro, reais, textoSaldo } from '../formato';
import { itemDoProduto, ListaProdutos, type ItemProduto } from './AbaProdutos';
import { BarraEstoque, type Vista } from './BarraEstoque';
import { textoCustoUnidade } from './fabricacao/Produzir';

/** Um fabricado: o insumo com receita e, quando é um produto pronto, o produto que vende 1 dele. */
interface Fabricado {
  insumo: Insumo & { receita: ReceitaInsumo }; produto: Produto | null; saldo: Saldo | undefined;
  /** custo de cada unidade pela receita (centavos por g/ml/un) */
  custo: number;
  /** quanto os ingredientes de hoje ainda fazem, na unidade do fabricado */
  fazer: number;
}

/**
 * O insumo pronto de um produto pronto: ficha fixa de exatamente 1 unidade de um insumo com receita, sem escolhas (e que
 * não veio do assistente Fabrico na hora).
 */
function prontoDe(p: Produto, insumos: Map<string, Insumo>): string | null {
  const [c, ...resto] = p.ficha.fixos;
  if (!c || resto.length > 0 || c.quantidade !== 1 || p.ficha.grupos.length > 0 || p.ficha.fabrico) return null;
  return insumos.get(c.insumoId)?.receita ? c.insumoId : null;
}

/**
 * O que a aba Fabricação própria lista (a mesma regra conta os itens nas Configurações do Estoque):
 * - fabricados: os insumos com receita, cada um com o produto pronto que vende 1 dele (ou nenhum). O insumo inativo
 *   só entra quando um produto ativo ainda o vende (aí aparece marcado `Inativo`, para não sumir da lista);
 * - montados: os produtos ativos com 2 ou mais insumos na ficha fixa, ou feitos no assistente Fabrico na hora (as
 *   combinações não: elas ficam na vista Combinar).
 */
export function itensDaFabricacao(ps: readonly Produto[], is: readonly Insumo[]): {
  fabricados: { insumo: Insumo & { receita: ReceitaInsumo }; produto: Produto | null }[]; montados: Produto[];
} {
  const insumos = new Map(is.map((i) => [i.id, i]));
  const ativos = ps.filter((p) => p.ativo);
  const produtoDoPronto = new Map<string, Produto>();
  for (const p of ativos) {
    const id = prontoDe(p, insumos);
    if (id && !produtoDoPronto.has(id)) produtoDoPronto.set(id, p);
  }
  return {
    fabricados: is
      .filter((i): i is Insumo & { receita: ReceitaInsumo } => !!i.receita && (i.ativo || produtoDoPronto.has(i.id)))
      .map((i) => ({ insumo: i, produto: produtoDoPronto.get(i.id) ?? null })),
    // as combinações ficam só na vista Combinar
    montados: ativos.filter((p) => !p.ficha.combinacao && (p.ficha.fixos.length >= 2 || !!p.ficha.fabrico)),
  };
}

const nomeDe = (f: Fabricado) => f.produto?.nome ?? f.insumo.nome;
const textoFazer = (f: Fabricado) => `dá para fazer ${fmtNum(f.fazer)}${f.insumo.unidade === 'un' ? '' : ` ${f.insumo.unidade}`}`;

/**
 * Aba Fabricação própria (print `estoque fabricacao propria`): os fabricados — insumos com receita e produtos prontos,
 * estes como um item só, com o nome do produto — com o saldo do pronto, o custo de cada unidade pela receita, quanto os
 * ingredientes ainda fazem e o `Produzir`. Abaixo, os "Montados na hora", que abrem no assistente Fabrico na hora
 * (`aoAbrirMontado`).
 */
export function AbaFabricacao({ vista, aoVista, aoAbrirProduto, aoAbrirMontado, aoAbrirInsumo, aoProduzir, aoEtiquetas, aoConfig }: {
  vista: Vista; aoVista: (v: Vista) => void; aoAbrirProduto: (id: string) => void; aoAbrirMontado: (id: string) => void; aoAbrirInsumo: (id: string) => void;
  aoProduzir: (insumoId: string) => void; aoEtiquetas: () => void; aoConfig: () => void;
}) {
  const [dados, setDados] = useState<{ fabricados: Fabricado[]; montados: ItemProduto[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [ps, is, ss, cs] = await Promise.all([
        window.api.listarProdutos(), window.api.listarInsumos(), window.api.saldos(), window.api.custosBase(),
      ]);
      const insumos = new Map(is.map((i) => [i.id, i]));
      const saldos = new Map(ss.map((s) => [s.insumoId, s]));
      const custos = new Map(Object.entries(cs));
      const itens = itensDaFabricacao(ps, is);
      const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
      const fabricados = itens.fabricados
        .map(({ insumo: i, produto }): Fabricado => ({
          insumo: i, produto, saldo: saldos.get(i.id),
          custo: custoDaReceita(i.receita, custos, insumos).porUnidadeCentavos,
          fazer: daParaProduzir(i.receita, saldos, insumos) * i.receita.rendimento,
        }))
        .sort((a, b) => porNome(nomeDe(a), nomeDe(b)));
      const montados = itens.montados
        .map((p) => itemDoProduto(p, insumos, saldos, custos))
        .sort((a, b) => porNome(a.produto.nome, b.produto.nome));
      if (vivo) setDados({ fabricados, montados });
    })().catch((e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);

  const fabricados = dados?.fabricados ?? [];
  const montados = dados?.montados ?? [];
  const categorias = [...new Set([...fabricados.map((f) => f.produto?.categoria ?? ''), ...montados.map((m) => m.produto.categoria)].filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const termo = normalize(busca.trim());
  const passa = (nome: string, cat: string, codigo: string | null) =>
    (termo === '' || normalize(nome).includes(termo) || normalize(codigo ?? '').includes(termo)) && (categoria === '' || cat === categoria);
  const fabVisiveis = fabricados.filter((f) => passa(nomeDe(f), f.produto?.categoria ?? '', f.produto?.codigo ?? null));
  const monVisiveis = montados.filter((m) => passa(m.produto.nome, m.produto.categoria, m.produto.codigo));
  const total = fabricados.length + montados.length;
  const visiveis = fabVisiveis.length + monVisiveis.length;

  const abrir = (f: Fabricado) => (f.produto ? aoAbrirProduto(f.produto.id) : aoAbrirInsumo(f.insumo.id));
  const selo = (f: Fabricado) => (f.insumo.ativo ? null : <span className="est-selo neutro">Inativo</span>);
  const produzir = (f: Fabricado) => (
    <button type="button" className="est-produzir" onClick={() => aoProduzir(f.insumo.id)}>Produzir</button>
  );

  return (
    <>
      <BarraEstoque
        busca={busca} aoBuscar={setBusca} categorias={categorias} categoria={categoria} aoCategoria={setCategoria}
        custo={null} aoCusto={() => undefined} aoEtiquetas={aoEtiquetas} aoConfig={aoConfig}
        contador={`${visiveis} de ${total} fabricados`} vista={vista} aoVista={aoVista}
      />
      {erro && <p className="erro" role="alert">{erro}</p>}
      {dados === null ? null : visiveis === 0 ? (
        <div className="est-vazio">{total > 0 ? 'Nenhum item com estes filtros.' : 'Nenhum item em fabricação própria ainda.'}</div>
      ) : (
        <>
          {fabVisiveis.length > 0 && (vista === 'cartoes' ? (
            <ul className="est-cartoes" aria-label="Fabricados">
              {fabVisiveis.map((f) => (
                <li key={f.insumo.id} className="est-com-acao">
                  <button type="button" className={`est-cartao${f.insumo.ativo ? '' : ' inativo'}`} onClick={() => abrir(f)}>
                    <span className="est-cartao-nome">{nomeDe(f)}{selo(f)}</span>
                    {f.produto && <span className="est-apagado">{f.produto.categoria}</span>}
                    <span className="est-cartao-saldo">{textoSaldo(f.insumo, f.saldo)}</span>
                    <span className="est-cartao-numeros">
                      {f.produto && <strong>{reais(f.produto.precoCentavos)}</strong>}
                      <span className="est-apagado">{`Custo ${textoCustoUnidade(f.insumo.unidade, f.custo)}`}</span>
                    </span>
                    <span className={`est-fazer${f.fazer === 0 ? ' zero' : ''}`}>{textoFazer(f)}</span>
                  </button>
                  {produzir(f)}
                </li>
              ))}
            </ul>
          ) : (
            <table className="tabela est-tabela" aria-label="Fabricados">
              <thead><tr><th>Fabricado</th><th>Saldo</th><th>Custo</th><th>Estoque</th><th></th></tr></thead>
              <tbody>
                {fabVisiveis.map((f) => (
                  <tr key={f.insumo.id}>
                    <td><button type="button" className="est-link" onClick={() => abrir(f)}>{nomeDe(f)}</button>{selo(f)}</td>
                    <td>{textoSaldo(f.insumo, f.saldo)}</td>
                    <td>{textoCustoUnidade(f.insumo.unidade, f.custo)}</td>
                    <td className={f.fazer === 0 ? 'est-zero' : ''}>{textoFazer(f)}</td>
                    <td>{produzir(f)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
          {monVisiveis.length > 0 && (
            <section className="est-montados" aria-labelledby="est-montados">
              <h4 id="est-montados">Montados na hora</h4>
              <ListaProdutos itens={monVisiveis} vista={vista} aoAbrir={aoAbrirMontado} rotulo="Montados na hora" />
            </section>
          )}
        </>
      )}
    </>
  );
}
