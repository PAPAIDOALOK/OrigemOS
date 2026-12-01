import { useMemo, useState, type ReactNode, type RefObject } from 'react';
import type { ItemLancadoEntrada, Produto } from '@origem/core';
import { LancarItem, msgErro } from '@origem/ui';
import { Icone, Logo } from '../../casca/Menu';

export type ModoVenda = 'bipe' | 'catalogo';

/** O produto ativo cujo código é exatamente o texto (bipado ou digitado). */
export function produtoDoCodigo(produtos: Iterable<Produto>, texto: string): Produto | null {
  const codigo = texto.trim();
  if (codigo === '') return null;
  for (const p of produtos) if (p.ativo && p.codigo !== null && p.codigo.trim() === codigo) return p;
  return null;
}

/**
 * Coluna da esquerda do PDV (print `painel caixa`): a barra (busca, ↶, Bipe/Catálogo e os botões de `botoes`)
 * e a área. No Bipe, Enter na busca lança 1 unidade do produto com aquele código; com escolhas obrigatórias,
 * abre a escolha do `LancarItem`. No Catálogo, a grade de produtos por categoria (filtrada pela mesma busca).
 * `outra`: a faixa que toma o lugar da barra e o que ocupa a área no lugar da venda (Pedidos, Mesas…); a barra e a venda ficam
 * montadas e escondidas, para não perder o que estava sendo lançado.
 */
export function AreaVenda({ produtos, modo, aoTrocarModo, lancar, buscaRef, botoes, outra, aoDevolucao }: {
  produtos: Map<string, Produto>; modo: ModoVenda; aoTrocarModo: () => void;
  lancar: (itens: ItemLancadoEntrada[]) => Promise<void>;
  buscaRef: RefObject<HTMLInputElement | null>; botoes: ReactNode; outra?: { faixa: ReactNode; conteudo: ReactNode }; aoDevolucao: () => void;
}) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  /** produto bipado que tem escolhas obrigatórias (e quantas vezes, para recomeçar a escolha) */
  const [escolhendo, setEscolhendo] = useState<{ produto: Produto; vez: number } | null>(null);
  const [bipando, setBipando] = useState(false);
  const ativos = useMemo(() => [...produtos.values()].filter((p) => p.ativo), [produtos]);

  async function bipar() {
    if (bipando || texto.trim() === '') return;
    setErro(null);
    const p = produtoDoCodigo(ativos, texto);
    if (!p) { setErro('Produto não encontrado'); return; }
    setTexto('');
    if (p.ficha.grupos.some((g) => g.min > 0)) {
      setEscolhendo((e) => ({ produto: p, vez: (e?.vez ?? 0) + 1 }));
      return;
    }
    setBipando(true);
    try {
      await lancar([{ id: crypto.randomUUID(), produtoId: p.id, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }]);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setBipando(false);
    }
  }

  async function lancarEscolhido(itens: ItemLancadoEntrada[]) {
    await lancar(itens);
    setEscolhendo(null);
  }

  return (
    <>
      {outra?.faixa}
      <div className="pdv-barra" hidden={outra !== undefined}>
        <label className="pdv-busca">
          <Icone nome="busca" />
          <input ref={buscaRef} type="text" aria-label="Buscar produto ou código de barras" placeholder="Buscar produto ou código de barras"
            autoFocus={modo === 'bipe'} autoComplete="off" value={texto}
            onChange={(e) => { setTexto(e.target.value); setErro(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void bipar(); } }} />
        </label>
        <button type="button" className="pdv-barra-botao pdv-barra-icone" aria-label="Devolução e troca" title="Devolução e troca (F9)" onClick={aoDevolucao}><Icone nome="devolver" /></button>
        <button type="button" className="pdv-barra-botao pdv-barra-icone ativo" aria-label={modo === 'bipe' ? 'Modo Bipe' : 'Modo Catálogo'}
          title="Catálogo/Bipe (F2)" onClick={aoTrocarModo}><Icone nome={modo === 'bipe' ? 'bipe' : 'catalogo'} /></button>
        {botoes}
      </div>
      {erro && !outra && <p className="erro pdv-erro-busca" role="alert">{erro}</p>}
      <div className="pdv-area">
        <div className="pdv-venda" hidden={outra !== undefined}>
          {escolhendo ? (
            <div className="tela pdv-escolha">
              <LancarItem key={escolhendo.vez} produtos={ativos} produtoInicial={escolhendo.produto} imediato aoLancar={lancarEscolhido} />
              <button type="button" onClick={() => setEscolhendo(null)}>Voltar</button>
            </div>
          ) : modo === 'catalogo' ? (
            <div className="tela pdv-catalogo">
              <LancarItem produtos={ativos} imediato consulta={texto} aoLancar={lancar} />
            </div>
          ) : (
            <div className="pdv-bipe">
              <Logo />
              <p>Bipe um produto para adicionar ao carrinho</p>
            </div>
          )}
        </div>
        {outra?.conteudo}
      </div>
    </>
  );
}
