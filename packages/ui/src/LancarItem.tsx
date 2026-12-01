import { useRef, useState } from 'react';
import type { GrupoEscolha, ItemLancadoEntrada, Produto } from '@origem/core';
import { BuscaProdutos } from './BuscaProdutos';
import { msgErro } from './formato';
import { BOTAO, OPCAO, textoEscolhas } from './estilo';

/**
 * Busca → escolhas → quantidade/observação → "Adicionar"; carrinho; "Enviar".
 * Grupo com min=1 e max=1 é um radio: um toque escolhe. Sem `window.api`: tudo por props.
 * `imediato` (PDV): sem carrinho próprio; "Adicionar" já lança, e tocar num produto sem escolhas lança 1 unidade a cada toque
 * (sem trava: `aoLancar` deve enfileirar).
 */
export function LancarItem({ produtos, aoLancar, carrinhoInicial, imediato = false, produtoInicial = null, consulta }: {
  produtos: Produto[]; aoLancar: (itens: ItemLancadoEntrada[]) => Promise<void>;
  /** itens que já começam no carrinho (ex.: lançamento que não chegou ao caixa e o garçom vai lançar de novo) */
  carrinhoInicial?: ItemLancadoEntrada[];
  imediato?: boolean;
  /** começa já nas escolhas deste produto (ex.: o PDV bipou um produto que tem escolhas obrigatórias) */
  produtoInicial?: Produto | null;
  /** texto da busca de quem tem o próprio campo (ver `BuscaProdutos`) */
  consulta?: string;
}) {
  const [prod, setProd] = useState<Produto | null>(produtoInicial);
  const [escolhas, setEscolhas] = useState<Record<string, string[]>>({});
  const [quantidade, setQuantidade] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [carrinho, setCarrinho] = useState<ItemLancadoEntrada[]>(() => carrinhoInicial ?? []);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const travado = useRef(false); // fecha a janela entre dois cliques antes do React re-renderizar

  const porId = new Map(produtos.map((p) => [p.id, p]));
  const faltando = prod?.ficha.grupos.find((g) => (escolhas[g.id]?.length ?? 0) < g.min) ?? null;

  function escolher(p: Produto) {
    if (imediato && p.ficha.grupos.length === 0) {
      // cada toque lança, sem esperar o anterior (quem recebe põe na fila): dois toques rápidos são duas unidades
      setErro(null);
      aoLancar([{ id: crypto.randomUUID(), produtoId: p.id, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }])
        .catch((e: unknown) => setErro(msgErro(e)));
      return;
    }
    setProd(p); setEscolhas({}); setQuantidade(1); setObservacao(''); setErro(null);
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

  function alternar(g: GrupoEscolha, oId: string) {
    const atual = escolhas[g.id] ?? [];
    if (g.max === 1) setEscolhas({ ...escolhas, [g.id]: [oId] });
    else if (atual.includes(oId)) setEscolhas({ ...escolhas, [g.id]: atual.filter((x) => x !== oId) });
    else if (atual.length < g.max) setEscolhas({ ...escolhas, [g.id]: [...atual, oId] });
  }

  function adicionar() {
    if (!prod || faltando) return;
    const item = { id: crypto.randomUUID(), produtoId: prod.id, quantidade, escolhas, observacao: observacao.trim(), escolhasCombo: null };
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
          {prod.ficha.grupos.map((g) => (
            <fieldset key={g.id} className="opcoes">
              <legend>{g.nome} (escolha {g.min === g.max ? g.min : `${g.min} a ${g.max}`})</legend>
              {g.min === 0 && g.max === 1 && (
                <label style={OPCAO}>
                  <input type="radio" name={g.id} checked={(escolhas[g.id] ?? []).length === 0} onChange={() => setEscolhas({ ...escolhas, [g.id]: [] })} />
                  Nenhum
                </label>
              )}
              {g.opcoes.map((o) => (
                <label key={o.id} style={OPCAO}>
                  <input type={g.max === 1 ? 'radio' : 'checkbox'} name={g.id} checked={(escolhas[g.id] ?? []).includes(o.id)} onChange={() => alternar(g, o.id)} />
                  {o.nome}
                </label>
              ))}
            </fieldset>
          ))}
          <div className="quantidade">
            <button type="button" style={BOTAO} aria-label="Menos" disabled={quantidade <= 1} onClick={() => setQuantidade(quantidade - 1)}>−</button>
            <output aria-label="Quantidade">{quantidade}</output>
            <button type="button" style={BOTAO} aria-label="Mais" onClick={() => setQuantidade(quantidade + 1)}>+</button>
          </div>
          <label>Observação
            <input type="text" style={BOTAO} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </label>
          {faltando && <p className="erro">Escolha {faltando.min} em {faltando.nome}</p>}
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
              const detalhe = p ? textoEscolhas(p, i.escolhas) : '';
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
