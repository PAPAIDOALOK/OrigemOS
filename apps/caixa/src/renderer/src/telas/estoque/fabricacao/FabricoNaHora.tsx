import { useEffect, useId, useRef, useState } from 'react';
import {
  custoTeorico, GRUPO_ADICIONAIS, GRUPO_TAMANHO, lerFichaFabricoNaHora, montarFichaFabricoNaHora, nomePadraoDoTamanho, parseReais, type ComponenteFicha, type FaixaPreco, type FichaTecnica,
  type GrupoEscolha, type Insumo, type Produto, type Tarja,
} from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { EVENTO_OPERADOR } from '../../comum';
import { msgErro, reais } from '../../formato';
import { CabecaFabricar, dec, positivo, RodapeFabricar } from './Produzir';
import { CartaoTarjas, componentesDe, Icone, Ingredientes, Passos, quantidadesDe, tarjasEmOrdem, type Linha } from './Receita';
import './fabricacao.css';

const PASSOS = ['O produto', 'Tamanho e embalagem', 'A receita', 'Preço de venda'] as const;
const FABRICANTE = 'Origem';
const SUBTITULO = 'Montado na hora. O cliente escolhe o que vem, e o insumo sai a cada venda.';
type UnidadeTamanho = 'ml' | 'g' | 'un';
const MSG_FORA = 'Este produto foi alterado fora do assistente. Edite a ficha em Produtos.';
type Passo = 1 | 2 | 3 | 4;

/** Um tamanho na tela: o primeiro é a unidade (a quantidade dele é o "Quanto tem uma unidade"). */
interface LinhaTamanho {
  chave: number; nome: string; quantidade: string; embalagem: string; qtdEmbalagem: string; preco: string;
  /** id da opção já gravada (ao editar): renomear não troca o id, e as comandas abertas com ela seguem valendo */
  idAntigo?: string;
}
/** Um adicional na tela: nome, um insumo × quantidade e o preço a mais. `resto`: outros insumos que a ficha já tinha (ficam). */
interface LinhaAdicional {
  chave: number; nome: string; insumoId: string; quantidade: string; preco: string; resto: ComponenteFicha[]; idAntigo?: string;
}

/** centavos no campo de preço: 1000 → "10,00" */
const centavosEmTexto = (c: number): string => (c / 100).toFixed(2).replace('.', ',');
/** preço digitado: vazio vale 0 (adicional), senão centavos >= 0, ou null */
const precoOpcional = (t: string): number | null => {
  if (t.trim() === '') return 0;
  const c = parseReais(t);
  return c === null || c < 0 ? null : c;
};

/**
 * Os ids das opções que já existiam ficam (o id nasce do nome, e renomear mudaria o id); uma opção nova cujo id cai num
 * id que ficou ganha " (2)", " (3)"...
 */
function comIdsAntigos(g: GrupoEscolha | undefined, antigos: readonly (string | undefined)[]): GrupoEscolha | undefined {
  if (!g) return g;
  const ficam = new Set(antigos.filter((a): a is string => !!a));
  const todos = new Set([...ficam, ...g.opcoes.map((o) => o.id)]);
  return {
    ...g,
    opcoes: g.opcoes.map((o, k) => {
      const antigo = antigos[k];
      if (antigo) return { ...o, id: antigo };
      if (!ficam.has(o.id)) return o;
      let id = o.id;
      for (let n = 2; todos.has(id); n++) id = `${o.id} (${n})`;
      todos.add(id);
      return { ...o, id };
    }),
  };
}

/** O que a tela guarda de um produto já gravado. */
interface Inicial {
  nome: string; categoria: string; unidade: UnidadeTamanho; unidadeQtd: string; tamanhos: LinhaTamanho[]; linhas: Linha[];
  removiveis: string[]; adicionais: LinhaAdicional[]; tarjas: Tarja[]; outras: GrupoEscolha[];
  atacado: boolean; atacadoDe: string; atacadoPreco: string;
}

/**
 * Lê o produto para a tela. Do assistente: o que `lerFichaFabricoNaHora` devolve, com os ids das opções; os grupos sem
 * papel (de outro editor) ficam como "outras escolhas". Ficha antiga: a receita de um tamanho só (1 un) com os fixos,
 * e todos os grupos dela como "outras escolhas" — publicar sem mudar nada deixa a baixa igual.
 */
function lerProduto(p: Produto): Inicial {
  const lido = lerFichaFabricoNaHora(p);
  // o assistente só é dono do atacado quando o produto tem uma faixa só; com mais (da tela Preço de atacado), não mexe
  const faixa = p.faixasPreco.length === 1 ? p.faixasPreco[0] : undefined;
  const comuns = {
    nome: p.nome, categoria: p.categoria, tarjas: p.ficha.fabrico?.tarjas ?? [],
    atacado: !!faixa, atacadoDe: faixa ? String(faixa.aPartirDe) : '', atacadoPreco: faixa ? centavosEmTexto(faixa.precoUnitarioCentavos) : '',
  };
  const linhasDe = (cs: readonly ComponenteFicha[]): Linha[] => cs.map((c, k) => ({ chave: k, insumoId: c.insumoId, quantidade: dec(c.quantidade) }));
  if (!lido) {
    return {
      ...comuns, unidade: 'un', unidadeQtd: '1', linhas: linhasDe(p.ficha.fixos), removiveis: [...(p.ficha.removiveis ?? [])], adicionais: [],
      tamanhos: [{ chave: 0, nome: '', quantidade: '1', embalagem: '', qtdEmbalagem: '', preco: centavosEmTexto(p.precoCentavos) }],
      outras: p.ficha.grupos,
    };
  }
  const q0 = lido.tamanhos[0]!.quantidade;
  // a tela usa o primeiro tamanho como a unidade: a receita passa para ele (a baixa fica a mesma)
  const fator = q0 / lido.quantidadeUnidade;
  const grupoTamanho = p.ficha.grupos.find((g) => g.papel === 'tamanho');
  const grupoAdicionais = p.ficha.grupos.find((g) => g.papel === 'adicionais');
  return {
    ...comuns, unidade: lido.unidade, unidadeQtd: dec(q0),
    linhas: linhasDe(lido.receita.map((c) => ({ insumoId: c.insumoId, quantidade: Math.round(c.quantidade * fator * 1e9) / 1e9 }))),
    removiveis: lido.removiveis,
    tamanhos: lido.tamanhos.map((t, k) => ({
      // o nome deixado em branco (gravado como o padrão) volta em branco
      chave: k, nome: t.nome === nomePadraoDoTamanho(t.quantidade, lido.unidade) ? '' : t.nome, quantidade: dec(t.quantidade),
      embalagem: t.embalagem?.insumoId ?? '',
      qtdEmbalagem: t.embalagem ? dec(t.embalagem.quantidade) : '', preco: centavosEmTexto(t.precoCentavos),
      idAntigo: grupoTamanho?.opcoes[k]?.id,
    })),
    adicionais: lido.adicionais.map((a, k) => ({
      chave: k, nome: a.nome, insumoId: a.componentes[0]?.insumoId ?? '', quantidade: a.componentes[0] ? dec(a.componentes[0].quantidade) : '',
      preco: centavosEmTexto(a.precoCentavos), resto: a.componentes.slice(1), idAntigo: grupoAdicionais?.opcoes[k]?.id,
    })),
    outras: p.ficha.grupos.filter((g) => !g.papel),
  };
}

/**
 * Fabricar produto › Fabrico na hora (prints fabricacao_novo-produto (5) a (8)): 4 passos — o produto, os tamanhos
 * (a unidade é o primeiro, cada um com a embalagem dele), a receita de uma unidade (com o "dá para tirar" e os
 * adicionais) e o preço de cada tamanho. Publicar grava só o produto, com a ficha de `montarFichaFabricoNaHora`; nada
 * sai do estoque agora. Pede o gerente antes de gravar, como o Produto pronto.
 *
 * `produtoId`: edita um montado (da aba Fabricação própria). Uma ficha que não veio do assistente abre como receita de
 * um tamanho só, e os grupos de escolha dela ficam como estão ("Outras escolhas", só para ver).
 */
export function FabricoNaHora({ produtoId = null, restaurando, aoVoltar, aoConcluir }: {
  produtoId?: string | null; restaurando: boolean; aoVoltar: () => void; aoConcluir: (recado: string) => void;
}) {
  const [passo, setPasso] = useState<Passo>(1);
  usePagina('Fabricar produto', () => (passo === 1 ? aoVoltar() : setPasso((passo - 1) as Passo)));
  const id = useId();
  const [insumos, setInsumos] = useState<Map<string, Insumo>>(new Map());
  const [custos, setCustos] = useState<Map<string, number>>(new Map());
  const [categorias, setCategorias] = useState<string[]>([]);
  const [original, setOriginal] = useState<Produto | null>(null);
  const [pronto, setPronto] = useState(produtoId === null);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState('');
  const [categoriaNova, setCategoriaNova] = useState(false);
  const [unidade, setUnidade] = useState<UnidadeTamanho>('ml');
  const [unidadeQtd, setUnidadeQtd] = useState('');
  const [tamanhos, setTamanhos] = useState<LinhaTamanho[]>([{ chave: 0, nome: '', quantidade: '', embalagem: '', qtdEmbalagem: '', preco: '' }]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [removiveis, setRemoviveis] = useState<ReadonlySet<string>>(new Set());
  const [adicionais, setAdicionais] = useState<LinhaAdicional[]>([]);
  const [tarjas, setTarjas] = useState<ReadonlySet<Tarja>>(new Set());
  const [outras, setOutras] = useState<GrupoEscolha[]>([]);
  const [atacado, setAtacado] = useState(false);
  const [atacadoDe, setAtacadoDe] = useState('');
  const [atacadoPreco, setAtacadoPreco] = useState('');
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [pedirGerente, setPedirGerente] = useState(false);
  const [pinGerente, setPinGerente] = useState('');
  const novoId = useRef(crypto.randomUUID());
  const proxima = useRef(100);
  const ocupado = useRef(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([window.api.listarInsumos(), window.api.custosBase(), window.api.listarProdutos()]).then(([is, cs, ps]) => {
      if (!vivo) return;
      setInsumos(new Map(is.map((i) => [i.id, i])));
      setCustos(new Map(Object.entries(cs)));
      const cats = [...new Set(ps.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      setCategorias(cats);
      if (produtoId === null) return;
      const p = ps.find((x) => x.id === produtoId);
      if (!p) { setErro('Produto não encontrado'); return; }
      const ini = lerProduto(p);
      setOriginal(p);
      setNome(ini.nome);
      setCategoria(ini.categoria);
      setCategoriaNova(ini.categoria !== '' && !cats.includes(ini.categoria));
      setUnidade(ini.unidade);
      setUnidadeQtd(ini.unidadeQtd);
      setTamanhos(ini.tamanhos);
      setLinhas(ini.linhas);
      setRemoviveis(new Set(ini.removiveis));
      setAdicionais(ini.adicionais);
      setTarjas(new Set(ini.tarjas));
      setOutras(ini.outras);
      setAtacado(ini.atacado);
      setAtacadoDe(ini.atacadoDe);
      setAtacadoPreco(ini.atacadoPreco);
      setPronto(true);
    }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [produtoId]);
  const pagina = useRef<HTMLDivElement>(null);
  useEffect(() => { pagina.current?.scrollIntoView?.({ block: 'start' }); }, [passo]);

  const q0 = positivo(unidadeQtd);
  const qs = tamanhos.map((t, k) => (k === 0 ? q0 : positivo(t.quantidade)));
  /** o nome do tamanho como a ficha vai gravar (vazio = "<quantidade> <unidade>") */
  const nomeTam = (k: number): string => tamanhos[k]!.nome.trim() || (Number.isNaN(qs[k]!) ? `Tamanho ${k + 1}` : nomePadraoDoTamanho(qs[k]!, unidade));
  const precos = tamanhos.map((t) => parseReais(t.preco));
  const deN = Number(atacadoDe.trim().replace(',', '.'));
  const atacadoCentavos = parseReais(atacadoPreco);
  const preco0 = precos[0] ?? null;

  const variasFaixas = (original?.faixasPreco.length ?? 0) > 1;
  /** ficha que já tem os grupos do assistente mas não lê (foi mexida fora dele): o assistente não grava por cima */
  const foraDoAssistente = outras.some((g) => g.papel || g.id === GRUPO_TAMANHO || g.id === GRUPO_ADICIONAIS) ? MSG_FORA : null;
  const falta1 = foraDoAssistente ?? (nome.trim() ? null : 'Dê um nome ao produto');
  const falta2 = falta1 ?? (Number.isNaN(q0) ? null : faltaNosTamanhos());
  function faltaNosTamanhos(): string | null {
    for (let k = 1; k < tamanhos.length; k++) if (Number.isNaN(qs[k]!)) return 'Informe a quantidade de cada tamanho';
    for (let k = 1; k < tamanhos.length; k++) if (!(qs[k]! > qs[k - 1]!)) return 'Os tamanhos devem crescer do menor para o maior';
    if (tamanhos.some((t) => t.embalagem !== '' && Number.isNaN(positivo(t.qtdEmbalagem)))) return 'Informe a quantidade da embalagem';
    return null;
  }
  const falta3 = Number.isNaN(q0) || linhas.length === 0 ? 'Escolha o que sai do estoque a cada venda'
    : quantidadesDe(linhas).some(Number.isNaN) ? 'Informe a quantidade de cada ingrediente'
    : adicionais.some((a) => a.nome.trim() === '') ? 'Dê um nome ao adicional'
    : adicionais.some((a) => a.insumoId !== '' && Number.isNaN(positivo(a.quantidade))) ? 'Informe a quantidade de cada adicional'
    : adicionais.some((a) => precoOpcional(a.preco) === null) ? 'Preço do adicional inválido' : null;
  const faltaPreco = precos.some((c, k) => tamanhos[k]!.preco.trim() === '' || c === null || c <= 0) ? 'Informe o preço de balcão'
    : precos.some((c) => c! < preco0!) ? 'O preço de um tamanho maior não pode ser menor que o do primeiro'
    : !atacado ? null
    : atacadoDe.trim() === '' || !Number.isInteger(deN) || deN < 2 ? 'A quantidade do atacado deve ser um número inteiro a partir de 2'
    : atacadoCentavos === null || atacadoCentavos <= 0 ? 'Informe o preço do atacado'
    : atacadoCentavos >= preco0! ? 'O preço do atacado deve ser menor que o de balcão' : null;
  const faltas = [falta1, falta2, falta3, faltaPreco].filter((f, k, l): f is string => f !== null && l.indexOf(f) === k);
  const falta4 = faltas[0] ?? null;

  /** a ficha que o assistente monta (com os ids que já existiam, as tarjas e as outras escolhas); lança o erro do core */
  function montar(precosCentavos: readonly number[]): { ficha: FichaTecnica; precoCentavos: number } {
    const r = montarFichaFabricoNaHora({
      unidade, quantidadeUnidade: q0, receita: componentesDe(linhas),
      removiveis: linhas.filter((l) => removiveis.has(l.insumoId)).map((l) => l.insumoId),
      tamanhos: tamanhos.map((t, k) => ({
        nome: t.nome, quantidade: qs[k]!, precoCentavos: precosCentavos[k] ?? 0,
        embalagem: t.embalagem === '' ? null : { insumoId: t.embalagem, quantidade: positivo(t.qtdEmbalagem) },
      })),
      adicionais: adicionais.map((a) => ({
        nome: a.nome, precoCentavos: precoOpcional(a.preco) ?? 0,
        componentes: [...(a.insumoId === '' ? [] : [{ insumoId: a.insumoId, quantidade: positivo(a.quantidade) }]), ...a.resto],
      })),
    });
    const novos = r.ficha.grupos.map((g) => (g.papel === 'tamanho' ? comIdsAntigos(g, tamanhos.map((t) => t.idAntigo))
      : g.papel === 'adicionais' ? comIdsAntigos(g, adicionais.map((a) => a.idAntigo)) : g)!);
    if (outras.some((o) => novos.some((g) => g.id === o.id))) throw new Error(MSG_FORA);
    const tj = tarjasEmOrdem(tarjas);
    return {
      ficha: { ...r.ficha, grupos: [...novos, ...outras], fabrico: { ...r.ficha.fabrico!, ...(tj.length > 0 ? { tarjas: tj } : {}) } },
      precoCentavos: r.precoCentavos,
    };
  }

  /** custo de cada tamanho: a ficha com aquele tamanho escolhido, sem adicionais (null enquanto a receita não fecha) */
  function custosPorTamanho(): (number | null)[] {
    if (falta2 !== null && falta2 !== falta1) return tamanhos.map(() => null);
    try {
      const { ficha } = montar(tamanhos.map(() => 0));
      const p = { ficha } as Produto;
      const g = ficha.grupos.find((x) => x.papel === 'tamanho');
      return tamanhos.map((_, k) => custoTeorico(p, g ? { [g.id]: [g.opcoes[k]!.id] } : {}, insumos, custos));
    } catch {
      return tamanhos.map(() => null);
    }
  }

  function ir(p: Passo) { setNota(null); setPasso(p); }
  function emConstrucao(o: string) { setNota(`${o}: em construção.`); }
  const mudarTamanho = (k: number, t: Partial<LinhaTamanho>) => setTamanhos((ts) => ts.map((x, i) => (i === k ? { ...x, ...t } : x)));
  const mudarAdicional = (k: number, a: Partial<LinhaAdicional>) => setAdicionais((as) => as.map((x, i) => (i === k ? { ...x, ...a } : x)));

  async function executar(fazer: () => Promise<void>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    try {
      await fazer();
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  }

  /** Cadastro pede o gerente, como no Produto pronto: com o operador gerente (ou sem gerente ativo na loja) grava direto. */
  async function publicar() {
    if (restaurando || falta4) return;
    await executar(async () => {
      const [operador, pessoas] = await Promise.all([window.api.operadorAtual(), window.api.listarPessoas()]);
      const gerenteAtivo = !!operador && pessoas.some((p) => p.id === operador.id && p.ativo && p.gerente);
      if (gerenteAtivo || !pessoas.some((p) => p.ativo && p.gerente)) await gravar();
      else setPedirGerente(true);
    });
  }

  async function comGerente() {
    if (restaurando || falta4 || pinGerente.trim() === '') return;
    await executar(async () => {
      try {
        const gerente = await window.api.entrarOperador(pinGerente.trim(), { exigirGerente: true });
        window.dispatchEvent(new CustomEvent(EVENTO_OPERADOR, { detail: gerente }));
      } finally {
        setPinGerente('');
      }
      setPedirGerente(false);
      await gravar();
    });
  }

  async function gravar() {
    const { ficha, precoCentavos } = montar(precos.map((c) => c ?? 0));
    // o atacado vale para o primeiro tamanho; com várias faixas (da tela Preço de atacado), elas ficam como estão
    const faixas: FaixaPreco[] = variasFaixas ? original!.faixasPreco
      : atacado && atacadoCentavos !== null ? [{ aPartirDe: deN, precoUnitarioCentavos: atacadoCentavos }] : [];
    const campos = { nome: nome.trim(), categoria: categoria.trim(), precoCentavos, faixasPreco: faixas, ficha, atualizadoEm: new Date().toISOString() };
    const produto: Produto = original ? { ...original, ...campos }
      : { id: novoId.current, lojaId: '', codigo: null, combo: null, promocao: null, ativo: true, ...campos };
    await window.api.salvarProduto(produto);
    aoConcluir(`${produto.nome}: publicado na vitrine.`);
  }

  const recados = (
    <>
      {nota && <p className="fab-nota">{nota}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </>
  );
  if (!pronto) return <div className="fab-pagina" ref={pagina}><CabecaFabricar titulo="Fabricar produto" subtitulo={SUBTITULO} />{recados}</div>;

  const avancar = (falta: string | null, proximo: Passo) => (
    <button type="button" className="primario" disabled={falta !== null} onClick={() => { if (!falta) ir(proximo); }}>Avançar<Icone nome="seta" /></button>
  );
  const voltar = (anterior: Passo) => <button type="button" className="fab-secundario" onClick={() => ir(anterior)}>Voltar</button>;
  const insumosAtivos = (atual: string) => [...insumos.values()]
    .filter((i) => i.ativo || i.id === atual).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const custosTam = passo === 4 ? custosPorTamanho() : [];

  return (
    <div className="fab-pagina" ref={pagina}>
      <CabecaFabricar titulo="Fabricar produto" subtitulo={SUBTITULO} />
      <Passos passos={PASSOS} atual={passo} />

      {passo === 1 ? (
        <section className="fab-cartao" aria-labelledby={`${id}-info`}>
          <h4 id={`${id}-info`}>Informações do produto</h4>
          <p className="fab-sub">O que você está fabricando.</p>
          <div className="fab-duas">
            <div className="fab-campo">
              <label className="fab-rotulo" htmlFor={`${id}-nome`}>Nome</label>
              <input id={`${id}-nome`} placeholder="Ex.: Produto pronto" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div className="fab-campo">
              <span className="fab-rotulo-linha">
                <label className="fab-rotulo" htmlFor={`${id}-cat`}>Categoria</label>
                {!categoriaNova && (
                  <button type="button" className="fab-link" onClick={() => { setCategoriaNova(true); setCategoria(''); }}>+ novo</button>
                )}
              </span>
              {categoriaNova ? (
                <input id={`${id}-cat`} placeholder="Nome da categoria" value={categoria} autoFocus onChange={(e) => setCategoria(e.target.value)} />
              ) : (
                <select id={`${id}-cat`} value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                  <option value="">Selecionar</option>
                  {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
            </div>
            <div className="fab-campo">
              <label className="fab-rotulo" htmlFor={`${id}-fab`}>Fabricante</label>
              <input id={`${id}-fab`} className="fab-so-leitura" readOnly value={FABRICANTE} />
            </div>
          </div>
        </section>
      ) : passo === 2 ? (
        <section className="fab-cartao" aria-labelledby={`${id}-tam`}>
          <h4 id={`${id}-tam`}>Tamanhos</h4>
          <p className="fab-sub">Quanto tem uma unidade: é a referência da receita e o primeiro tamanho à venda. Os outros saem dela. A embalagem mora aqui; os preços, na última etapa.</p>
          <div className="fab-tamanho">
            <select aria-label="Unidade do tamanho" value={unidade} onChange={(e) => setUnidade(e.target.value as UnidadeTamanho)}>
              <option value="ml">ml</option>
              <option value="g">g</option>
              <option value="un">un</option>
            </select>
            <div className="fab-campo">
              <label className="fab-rotulo fab-rotulo-p" htmlFor={`${id}-unidade`}>Quanto tem uma unidade</label>
              <input id={`${id}-unidade`} inputMode="decimal" className="fab-numero" value={unidadeQtd} onChange={(e) => setUnidadeQtd(e.target.value)} />
            </div>
          </div>
          <p className="fab-ajuda">O número abre a embalagem e os outros tamanhos.</p>
          {!Number.isNaN(q0) && (
            <>
              <ul className="fab-tamanhos" aria-label="Tamanhos à venda">
                {tamanhos.map((t, k) => (
                  <li key={t.chave}>
                    <span className="fab-tam-n">{k + 1}</span>
                    <input aria-label={`Nome do tamanho ${k + 1}`} placeholder={Number.isNaN(qs[k]!) ? '500 ml' : nomePadraoDoTamanho(qs[k]!, unidade)} value={t.nome}
                      onChange={(e) => mudarTamanho(k, { nome: e.target.value })} />
                    {k === 0 ? (
                      <span className="fab-tam-qtd fab-apagado">{`${unidadeQtd.trim()} ${unidade}`}</span>
                    ) : (
                      <span className="fab-com-unidade fab-tam-qtd">
                        <input aria-label={`Quantidade do tamanho ${k + 1}`} inputMode="decimal" className="fab-numero" placeholder="0" value={t.quantidade}
                          onChange={(e) => mudarTamanho(k, { quantidade: e.target.value })} />
                        <span>{unidade}</span>
                      </span>
                    )}
                    <select aria-label={`Embalagem do tamanho ${k + 1}`} value={t.embalagem}
                      onChange={(e) => mudarTamanho(k, { embalagem: e.target.value, qtdEmbalagem: e.target.value === '' ? '' : t.qtdEmbalagem || '1' })}>
                      <option value="">Sem embalagem</option>
                      {insumosAtivos(t.embalagem).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                    </select>
                    {t.embalagem !== '' ? (
                      <span className="fab-com-unidade">
                        <input aria-label={`Quantidade da embalagem do tamanho ${k + 1}`} inputMode="decimal" className="fab-numero fab-numero-p" value={t.qtdEmbalagem}
                          onChange={(e) => mudarTamanho(k, { qtdEmbalagem: e.target.value })} />
                        <span>{insumos.get(t.embalagem)?.unidade ?? ''}</span>
                      </span>
                    ) : <span />}
                    {k === 0 ? <span /> : (
                      <button type="button" className="fab-tirar" aria-label={`Tirar tamanho ${k + 1}`}
                        onClick={() => setTamanhos((ts) => ts.filter((_, i) => i !== k))}>×</button>
                    )}
                  </li>
                ))}
              </ul>
              <button type="button" className="fab-adicionar"
                onClick={() => setTamanhos((ts) => [...ts, { chave: proxima.current++, nome: '', quantidade: '', embalagem: '', qtdEmbalagem: '', preco: '' }])}>
                + Tamanho
              </button>
              <p className="fab-ajuda">Cada tamanho é maior que o anterior. O nome é opcional; em branco, vale a quantidade. A embalagem sai junto em cada venda do tamanho.</p>
            </>
          )}
        </section>
      ) : passo === 3 ? (
        <>
          <section className="fab-cartao" aria-label="Receita">
            <Ingredientes linhas={linhas} aoMudar={setLinhas} insumos={insumos} custos={custos} titulo="O que sai do estoque a cada venda"
              bloqueio={Number.isNaN(q0) ? 'Informe o tamanho de uma unidade para começar a receita' : null}
              marca={(l, n) => (
                <button type="button" className="fab-marca" aria-label={`Dá para tirar ${n}`} aria-pressed={removiveis.has(l.insumoId)}
                  onClick={() => setRemoviveis((s) => { const r = new Set(s); if (r.has(l.insumoId)) r.delete(l.insumoId); else r.add(l.insumoId); return r; })}>
                  dá para tirar
                </button>
              )}>
              {!Number.isNaN(q0) && <p className="fab-ajuda">{`Receita de uma unidade (${unidadeQtd.trim()} ${unidade}). Os outros tamanhos saem dela.`}</p>}
            </Ingredientes>
          </section>
          {!Number.isNaN(q0) && (
            <section className="fab-cartao" aria-labelledby={`${id}-adic`}>
              <h4 id={`${id}-adic`}>Adicionais</h4>
              <p className="fab-sub">O que o cliente pode acrescentar. Cada um tira do estoque o insumo dele e cobra o preço a mais.</p>
              {adicionais.length > 0 && (
                <ul className="fab-adicionais" aria-label="Adicionais">
                  {adicionais.map((a, k) => (
                    <li key={a.chave}>
                      <input aria-label={`Nome do adicional ${k + 1}`} placeholder="Nome" value={a.nome} onChange={(e) => mudarAdicional(k, { nome: e.target.value })} />
                      <select aria-label={`Insumo do adicional ${k + 1}`} value={a.insumoId} onChange={(e) => mudarAdicional(k, { insumoId: e.target.value })}>
                        <option value="">Sem insumo</option>
                        {insumosAtivos(a.insumoId).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                      </select>
                      <span className="fab-com-unidade">
                        <input aria-label={`Quantidade do adicional ${k + 1}`} inputMode="decimal" className="fab-numero fab-numero-p" placeholder="0" value={a.quantidade}
                          disabled={a.insumoId === ''} onChange={(e) => mudarAdicional(k, { quantidade: e.target.value })} />
                        <span>{insumos.get(a.insumoId)?.tipo === 'garrafa' ? 'ml' : insumos.get(a.insumoId)?.unidade ?? ''}</span>
                      </span>
                      <input aria-label={`Preço do adicional ${k + 1}`} inputMode="decimal" className="fab-numero fab-numero-p" placeholder="R$ 0,00" value={a.preco}
                        onChange={(e) => mudarAdicional(k, { preco: e.target.value })} />
                      <button type="button" className="fab-tirar" aria-label={`Tirar adicional ${k + 1}`}
                        onClick={() => setAdicionais((as) => as.filter((_, i) => i !== k))}>×</button>
                      {a.resto.length > 0 && <span className="fab-ajuda fab-adic-resto">{`E mais ${a.resto.length} ${a.resto.length === 1 ? 'insumo' : 'insumos'} da ficha, que ficam.`}</span>}
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="fab-adicionar"
                onClick={() => setAdicionais((as) => [...as, { chave: proxima.current++, nome: '', insumoId: '', quantidade: '', preco: '', resto: [] }])}>
                + Adicional
              </button>
            </section>
          )}
          {outras.length > 0 && (
            <section className="fab-cartao" aria-labelledby={`${id}-outras`}>
              <h4 id={`${id}-outras`}>Outras escolhas</h4>
              <p className="fab-sub">Já estavam na ficha e ficam como estão.</p>
              <ul className="fab-outras">
                {outras.map((g) => (
                  <li key={g.id}><strong>{g.nome}</strong><span>{g.opcoes.map((o) => o.nome).join(', ')}</span></li>
                ))}
              </ul>
            </section>
          )}
          <CartaoTarjas titulo="Tarjas do produto" sub="O que a receita garante. Marcada fica verde e aparece no card." marcadas={tarjas} aoMudar={setTarjas} />
        </>
      ) : (
        <>
          <section className="fab-cartao" aria-labelledby={`${id}-preco`}>
            <h4 id={`${id}-preco`}>Preço de venda</h4>
            <p className="fab-sub">Uma linha por tamanho: o custo, o balcão, a loja online e o atacado.</p>
            <table className="fab-precos">
              <thead><tr><th>TAMANHO</th><th>CUSTO</th><th>BALCÃO</th><th>LOJA ONLINE</th><th>ATACADO</th></tr></thead>
              <tbody>
                {tamanhos.map((t, k) => (
                  <tr key={t.chave}>
                    <td>{nomeTam(k)}</td>
                    <td>{(custosTam[k] ?? null) === null ? '—' : reais(custosTam[k]!)}</td>
                    <td>
                      <input aria-label={`Preço de balcão de ${nomeTam(k)}`} inputMode="decimal" placeholder="R$ 0,00" value={t.preco}
                        onChange={(e) => mudarTamanho(k, { preco: e.target.value })} />
                    </td>
                    <td><input aria-label={`Loja online de ${nomeTam(k)}`} disabled placeholder="em construção" title="Loja online: em construção." /></td>
                    <td>
                      {k === 0 && !variasFaixas && (
                        <label className="fab-liga">
                          <input type="checkbox" checked={atacado} onChange={(e) => setAtacado(e.target.checked)} />
                          <span>Atacado</span>
                        </label>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {atacado && (
              <div className="fab-atacado">
                <label htmlFor={`${id}-de`}>Atacado a partir de</label>
                <input id={`${id}-de`} inputMode="numeric" className="fab-numero" placeholder="0" value={atacadoDe} onChange={(e) => setAtacadoDe(e.target.value)} />
                <span>{`un de ${nomeTam(0)}, a`}</span>
                <input aria-label="Preço do atacado" inputMode="decimal" className="fab-numero" placeholder="R$ 0,00" value={atacadoPreco}
                  onChange={(e) => setAtacadoPreco(e.target.value)} />
                <span>cada</span>
              </div>
            )}
            {variasFaixas && (
              <p className="fab-nota">{`Este produto tem ${original!.faixasPreco.length} faixas de atacado, que ficam como estão. Mude em Produtos › Preço de atacado.`}</p>
            )}
            <p className="fab-ajuda">Balcão é o caixa. A loja online em branco vale o balcão; um valor diferente é o preço de lá. O atacado liga na própria linha: a partir de tantas unidades, outro preço.</p>
          </section>

          <p className="fab-rotulo">Assim o seu cliente vê</p>
          <div className="fab-imagem">
            <div className="fab-previa">
              <span className="fab-previa-foto">
                <span className="fab-previa-selo">{nomeTam(0)}</span>
                <button type="button" className="fab-link" onClick={() => emConstrucao('Foto do produto')}><Icone nome="imagem" />Escolher foto</button>
              </span>
              <span className="fab-previa-nome">{nome.trim() || 'Sem nome ainda'}</span>
              {preco0 !== null && preco0 > 0 && <span className="fab-previa-preco">{reais(preco0)}</span>}
              <span className="fab-previa-status">Fora do ar</span>
            </div>
            <div>
              <div className="fab-imagem-botoes">
                <button type="button" className="fab-secundario" onClick={() => emConstrucao('Foto do produto')}><Icone nome="busca" />Buscar na internet</button>
                <button type="button" className="fab-secundario" onClick={() => emConstrucao('Foto do produto')}><Icone nome="varinha" />Criar com IA</button>
              </div>
              <p className="fab-ajuda">Dê um nome ao produto e os dois caminhos abrem.</p>
            </div>
          </div>

          <section className="fab-cartao" aria-labelledby={`${id}-antes`}>
            <h4 id={`${id}-antes`}>Antes de publicar</h4>
            {faltas.length === 0 ? <p className="fab-ajuda">Tudo pronto para publicar.</p> : (
              <ul className="fab-pendencias">{faltas.map((f) => <li key={f}>{f}</li>)}</ul>
            )}
          </section>
          {pedirGerente && (
            <form className="fab-cartao fab-gerente" onSubmit={(e) => { e.preventDefault(); void comGerente(); }}>
              <h4>Gerente</h4>
              <p className="fab-sub">Cadastrar o produto precisa do PIN de um gerente.</p>
              <span className="fab-com-unidade">
                <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN do gerente" value={pinGerente} autoFocus
                  onChange={(e) => setPinGerente(e.target.value)} />
                <button type="submit" className="primario" disabled={salvando || pinGerente.trim() === ''}>Confirmar e publicar</button>
              </span>
            </form>
          )}
        </>
      )}
      {recados}
      {passo === 1 ? (
        <RodapeFabricar dica={falta1}>
          <button type="button" className="fab-secundario" onClick={aoVoltar}>Cancelar</button>
          {avancar(falta1, 2)}
        </RodapeFabricar>
      ) : passo === 2 ? (
        <RodapeFabricar dica={falta2}>{voltar(1)}{avancar(falta2, 3)}</RodapeFabricar>
      ) : passo === 3 ? (
        <RodapeFabricar dica={falta3}>{voltar(2)}{avancar(falta3, 4)}</RodapeFabricar>
      ) : (
        <RodapeFabricar dica={falta4}>
          {voltar(3)}
          <button type="button" className="primario" disabled={restaurando || salvando || falta4 !== null} onClick={() => void publicar()}>
            {restaurando ? MSG_RESTAURANDO : 'Publicar na vitrine'}
          </button>
        </RodapeFabricar>
      )}
    </div>
  );
}
