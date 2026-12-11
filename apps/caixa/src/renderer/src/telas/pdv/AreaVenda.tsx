import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createMenuSearch, eanValido, lerEtiqueta, mesmoGtin, pesoPorValor, type Balanca, type ItemLancadoEntrada, type Produto } from '@origem/core';
import { LancarItem, itemSemEscolhas, msgErro, temEscolhas } from '@origem/ui';
import { Icone, Logo } from '../../casca/Menu';
import { emCampo } from './Atalhos';

export type ModoVenda = 'bipe' | 'catalogo';

/**
 * O produto ativo cujo código é exatamente o texto (bipado ou digitado). Sem o exato, um código de barras válido
 * acha o produto de código de barras válido com o mesmo GTIN: o leitor manda o UPC-A com 12 dígitos e o produto pode ter sido gravado com 0 na frente (ou o contrário).
 */
export function produtoDoCodigo(produtos: Iterable<Produto>, texto: string): Produto | null {
  const codigo = texto.trim();
  if (codigo === '') return null;
  const ativos = [...produtos].filter((p) => p.ativo && p.codigo !== null);
  const exato = ativos.find((p) => p.codigo!.trim() === codigo);
  if (exato) return exato;
  if (!eanValido(codigo)) return null;
  // o código do produto também precisa ser código de barras válido: um código interno ("00", 7 dígitos) só vale exato
  return ativos.find((p) => eanValido(p.codigo!) && mesmoGtin(p.codigo!, codigo)) ?? null;
}

/**
 * O item de uma etiqueta de balança lida (produto por quilo, quantidade 1): etiqueta de peso leva `pesoGramas`; de preço,
 * `valorEtiquetaCentavos` e o peso derivado dele pelo preço do quilo (como o servidor faz).
 */
export function itemDaEtiqueta(p: Produto, tipo: 'peso' | 'preco', valor: number): ItemLancadoEntrada {
  const base = { id: crypto.randomUUID(), produtoId: p.id, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null };
  return tipo === 'peso' ? { ...base, pesoGramas: valor } : { ...base, valorEtiquetaCentavos: valor, pesoGramas: pesoPorValor(valor, p.precoCentavos) };
}

/**
 * Coluna da esquerda do PDV (print `painel caixa`): a barra (busca, ↶, Bipe/Catálogo e os botões de `botoes`)
 * e a área. No Bipe, Enter na busca lança 1 unidade do produto com aquele código; com escolhas obrigatórias,
 * abre a escolha do `LancarItem`. No Catálogo, a grade de produtos por categoria (filtrada pela mesma busca), e Enter
 * lança o produto se só um aparece. Os lançamentos vão para a fila de `lancar`: um bipe com outro em andamento espera a vez.
 * Leitor de código: com o foco fora de um campo (num botão, na página), o que se digita e o Enter vão para a busca.
 * `outra`: a faixa que toma o lugar da barra e o que ocupa a área no lugar da venda (Pedidos, Mesas…); a barra e a venda ficam
 * montadas e escondidas, para não perder o que estava sendo lançado.
 * `bloqueado`: uma janela está aberta por cima (nada se bipa). `caixaFechado`: a busca, o ↶ e o Bipe/Catálogo ficam desligados.
 * Etiqueta de balança (`balancas`): o bipe lança direto o produto por quilo com o peso (ou o valor); etiqueta que não
 * dá para ler mostra o motivo (no Bipe e no Catálogo). Um produto cujo código é exatamente o texto ganha de qualquer etiqueta.
 * Produto por quilo bipado pelo próprio código, ou tocado no Catálogo, abre "Quanto pesou?".
 */
export function AreaVenda({ produtos, balancas = [], modo, aoTrocarModo, lancar, buscaRef, botoes, outra, aoDevolucao, bloqueado = false, caixaFechado = false, nomesInsumos }: {
  produtos: Map<string, Produto>; balancas?: Balanca[]; modo: ModoVenda; aoTrocarModo: () => void;
  lancar: (itens: ItemLancadoEntrada[]) => Promise<void>;
  buscaRef: RefObject<HTMLInputElement | null>; botoes: ReactNode; outra?: { faixa: ReactNode; conteudo: ReactNode }; aoDevolucao: () => void;
  bloqueado?: boolean; caixaFechado?: boolean;
  /** nome de cada insumo, para os botões "Sem Cebola" da escolha */
  nomesInsumos?: Map<string, string>;
}) {
  const [texto, setTexto] = useState('');
  /** o texto da busca já, sem esperar o React (o leitor digita e manda o Enter no mesmo instante) */
  const textoAgora = useRef('');
  const mudarTexto = (t: string) => { textoAgora.current = t; setTexto(t); };
  const [erro, setErro] = useState<string | null>(null);
  /** produto que tem escolhas a fazer antes de lançar (e quantas vezes, para recomeçar a escolha) */
  const [escolhendo, setEscolhendo] = useState<{ produto: Produto; vez: number } | null>(null);
  const ativos = useMemo(() => [...produtos.values()].filter((p) => p.ativo), [produtos]);
  /** a mesma busca da grade do Catálogo (`BuscaProdutos`), para o Enter saber quantos produtos aparecem */
  const buscaCatalogo = useMemo(() => {
    const porCategoria = new Map<string, Produto[]>();
    for (const p of ativos) porCategoria.set(p.categoria, [...(porCategoria.get(p.categoria) ?? []), p]);
    return createMenuSearch([...porCategoria].map(([name, items]) => ({ name, items })), { mode: 'pdv', fields: { name: 'nome', code: 'codigo' } });
  }, [ativos]);
  const focarBusca = () => buscaRef.current?.focus();

  function lancarUm(p: Produto, temEscolha: boolean) {
    if (temEscolha) {
      setEscolhendo((e) => ({ produto: p, vez: (e?.vez ?? 0) + 1 }));
      return;
    }
    lancar([itemSemEscolhas(p, produtos)]).catch((e: unknown) => setErro(msgErro(e)));
  }

  function bipar() {
    const t = textoAgora.current;
    if (bloqueado || caixaFechado || t.trim() === '') return;
    setErro(null);
    // um produto cujo código é exatamente o texto ganha de qualquer etiqueta (códigos antigos começando com 2 seguem valendo)
    const exato = produtoDoCodigo(ativos, t);
    const etiqueta = exato ? null : lerEtiqueta(t, balancas, ativos);
    if (etiqueta?.ok) {
      const p = produtos.get(etiqueta.produtoId!);
      if (p) {
        mudarTexto('');
        lancar([itemDaEtiqueta(p, etiqueta.tipo, etiqueta.valor)]).catch((e: unknown) => setErro(msgErro(e)));
        return;
      }
    }
    // etiqueta de uma balança cadastrada que não dá para ler: o motivo, no Bipe e no Catálogo
    if (etiqueta && !etiqueta.ok) { setErro(etiqueta.motivo); return; }
    if (modo === 'catalogo') {
      const achados = buscaCatalogo.search(t).categories.flatMap((c) => c.items as Produto[]);
      if (achados.length !== 1) return; // vários ou nenhum: a grade já mostra
      mudarTexto('');
      lancarUm(achados[0]!, temEscolhas(achados[0]!, produtos)); // como tocar nele
      return;
    }
    const p = exato;
    if (!p) { setErro('Produto não encontrado'); return; }
    mudarTexto('');
    // combo com escolhas dentro sempre abre a escolha; combinação sempre (os sabores); por quilo sempre (o peso); produto
    // comum, só com escolha obrigatória (o tamanho, inclusive). Só ingredientes que dá para tirar não abrem: o bipe lança direto (o "Sem" fica para o toque no Catálogo)
    lancarUm(p, p.combo ? temEscolhas(p, produtos)
      : p.ficha.combinacao !== undefined || p.ficha.porQuilo !== undefined || p.ficha.grupos.some((g) => g.min > 0));
  }

  async function lancarEscolhido(itens: ItemLancadoEntrada[]) {
    await lancar(itens);
    setEscolhendo(null);
    focarBusca();
  }

  /** tocar no Catálogo: lança e devolve o foco à busca (o próximo bipe não "aperta" o produto tocado) */
  function lancarDoCatalogo(itens: ItemLancadoEntrada[]) {
    focarBusca();
    return lancar(itens);
  }

  // leitor de código: fora de um campo, as teclas de texto e o Enter vão para a busca (o * fica com o Mudar quantidade)
  const leitor = useRef({ ligado: false, bipar });
  leitor.current = { ligado: !bloqueado && !caixaFechado && outra === undefined, bipar };
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const campo = buscaRef.current;
      if (!campo || !leitor.current.ligado || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || emCampo(e.target)) return;
      if (e.key === 'Enter') {
        if (textoAgora.current.trim() === '') return; // nada digitado: o Enter é do botão em foco
        e.preventDefault();
        campo.focus();
        leitor.current.bipar();
        return;
      }
      if (e.key.length !== 1 || e.key === '*') return;
      e.preventDefault();
      campo.focus();
      mudarTexto(textoAgora.current + e.key);
      setErro(null);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [buscaRef]);

  return (
    <>
      {outra?.faixa}
      <div className="pdv-barra" hidden={outra !== undefined}>
        <label className="pdv-busca">
          <Icone nome="busca" />
          <input ref={buscaRef} type="text" aria-label="Buscar produto ou código de barras" placeholder="Buscar produto ou código de barras"
            autoFocus={modo === 'bipe' && !caixaFechado} autoComplete="off" value={texto} disabled={caixaFechado}
            onChange={(e) => { mudarTexto(e.target.value); setErro(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); bipar(); } }} />
        </label>
        <button type="button" className="pdv-barra-botao pdv-barra-icone" aria-label="Devolução e troca" title="Devolução e troca (F9)"
          disabled={caixaFechado} onClick={aoDevolucao}><Icone nome="devolver" /></button>
        <button type="button" className="pdv-barra-botao pdv-barra-icone ativo" aria-label={modo === 'bipe' ? 'Modo Bipe' : 'Modo Catálogo'}
          title="Catálogo/Bipe (F2)" disabled={caixaFechado} onClick={aoTrocarModo}><Icone nome={modo === 'bipe' ? 'bipe' : 'catalogo'} /></button>
        {botoes}
      </div>
      {erro && !outra && <p className="erro pdv-erro-busca" role="alert">{erro}</p>}
      <div className="pdv-area">
        <div className="pdv-venda" hidden={outra !== undefined}>
          {escolhendo ? (
            <div className="tela pdv-escolha">
              <LancarItem key={escolhendo.vez} produtos={ativos} componentes={produtos} produtoInicial={escolhendo.produto} imediato aoLancar={lancarEscolhido}
                nomesInsumos={nomesInsumos} />
              <button type="button" onClick={() => { setEscolhendo(null); focarBusca(); }}>Voltar</button>
            </div>
          ) : modo === 'catalogo' ? (
            <div className="tela pdv-catalogo">
              <LancarItem produtos={ativos} componentes={produtos} imediato consulta={texto} aoLancar={lancarDoCatalogo} nomesInsumos={nomesInsumos} />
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
