import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Combinacao, GrupoEscolha, Insumo, Produto } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { EVENTO_OPERADOR } from '../../comum';
import { msgErro } from '../../formato';
import {
  chaveDoOpcional, faltaNaCombinacao, lerCombinacao, montarFichaCombinacao, puxarDosSabores, telaVazia, type LinhaInsumo,
  type LinhaOpcional, type TelaCombinacao, type Tirados,
} from './combinacaoTela';
import { InsumosDaCombinacao } from './InsumosDaCombinacao';
import { RodapeFabricar } from './Produzir';
import { Icone } from './Receita';
import './fabricacao.css';

/** O texto de cada número de partes (o de 2 é o do print; 3 e 4 seguem o mesmo molde). */
const TEXTO_PARTES: Record<Combinacao['partes'], [string, string]> = {
  2: ['Duas metades:', ' cada uma traz metade da receita do seu sabor.'],
  3: ['Três terços:', ' cada um traz um terço da receita do seu sabor.'],
  4: ['Quatro quartos:', ' cada um traz um quarto da receita do seu sabor.'],
};
const PRECOS: readonly { id: Combinacao['preco']; titulo: string; sub: string }[] = [
  { id: 'mais_cara', titulo: 'A parte mais cara', sub: 'nunca sai no prejuízo' },
  { id: 'media', titulo: 'A média das partes', sub: 'o meio do caminho' },
];

/** Uma seção numerada, como no print: o número num círculo, o título e a linha pequena ao lado. */
function Secao({ n, titulo, sub, children }: { n: number; titulo: string; sub?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="fab-cartao cmb-secao" aria-labelledby={id}>
      <h4 id={id} className="cmb-titulo"><span className="cmb-n" aria-hidden="true">{n}</span>{titulo}{sub && <span className="cmb-titulo-sub">{sub}</span>}</h4>
      {children}
    </section>
  );
}

/**
 * Nova combinação (print fabricacao_combinar_novo): uma página só com 6 seções — Informações, As partes, O preço,
 * Embalagem, Opcionais e Utensílios. Marcar uma categoria puxa a embalagem (do primeiro tamanho do Fabrico na hora) e
 * os adicionais dos sabores dela, sem repetir; o que o dono tirar nesta tela não volta. Grava o produto da combinação
 * (preço 0, sem atacado; ver `montarFichaCombinacao`), pedindo o gerente antes, como os outros cadastros.
 *
 * `produtoId`: edita uma combinação (título "Editar combinação"); os ids do produto, dos grupos e das opções ficam.
 */
export function NovaCombinacao({ produtoId = null, restaurando, aoVoltar, aoConcluir }: {
  produtoId?: string | null; restaurando: boolean; aoVoltar: () => void; aoConcluir: (recado: string) => void;
}) {
  const editando = produtoId !== null;
  usePagina(editando ? 'Editar combinação' : 'Nova combinação', aoVoltar);
  const id = useId();
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [insumos, setInsumos] = useState<Map<string, Insumo>>(new Map());
  const [original, setOriginal] = useState<Produto | null>(null);
  const [pronto, setPronto] = useState(!editando);
  const [tela, setTela] = useState<TelaCombinacao>(telaVazia);
  const [categoriaNova, setCategoriaNova] = useState(false);
  const [tirados, setTirados] = useState<Tirados>({ embalagens: new Set(), opcionais: new Set() });
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [pedirGerente, setPedirGerente] = useState(false);
  const [pinGerente, setPinGerente] = useState('');
  const novoId = useRef(crypto.randomUUID());
  const proxima = useRef(0);
  const chave = () => proxima.current++;
  const ocupado = useRef(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([window.api.listarProdutos(), window.api.listarInsumos()]).then(([ps, is]) => {
      if (!vivo) return;
      setProdutos(ps);
      setInsumos(new Map(is.map((i) => [i.id, i])));
      if (produtoId === null) return;
      const p = ps.find((x) => x.id === produtoId);
      if (!p?.ficha.combinacao) { setErro('Produto não encontrado'); return; }
      setOriginal(p);
      setTela(lerCombinacao(p, chave));
      setCategoriaNova(p.categoria !== '' && !ps.some((x) => x.id !== p.id && x.categoria === p.categoria));
      setPronto(true);
    }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [produtoId]);

  /** as categorias do catálogo do Origem (sem a da própria combinação, a não ser que outro produto também a use) e as já marcadas */
  const categoriasCatalogo = [...new Set([
    ...produtos.filter((p) => !p.ficha.combinacao).map((p) => p.categoria).filter(Boolean), ...tela.categorias,
  ])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const categoriasProduto = [...new Set(produtos.map((p) => p.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const falta = faltaNaCombinacao(tela, produtos);
  const mudar = (t: Partial<TelaCombinacao>) => setTela((x) => ({ ...x, ...t }));

  function marcar(cat: string) {
    setTela((t) => {
      if (t.categorias.includes(cat)) return { ...t, categorias: t.categorias.filter((c) => c !== cat) };
      const categorias = categoriasCatalogo.filter((c) => c === cat || t.categorias.includes(c));
      // a categoria do produto, enquanto vazia, vem da primeira categoria marcada
      const marcada = { ...t, categorias, categoria: t.categoria.trim() === '' && !categoriaNova ? cat : t.categoria };
      return puxarDosSabores(marcada, produtos, tirados, chave);
    });
  }
  const mudarLinha = (lista: 'embalagens' | 'utensilios', k: number, quantidade: string) =>
    setTela((t) => ({ ...t, [lista]: t[lista].map((l) => (l.chave === k ? { ...l, quantidade } : l)) }));
  const adicionarLinha = (lista: 'embalagens' | 'utensilios', insumoId: string) =>
    setTela((t) => ({ ...t, [lista]: [...t[lista], { chave: chave(), insumoId, quantidade: '1' }] }));
  function tirarEmbalagem(l: LinhaInsumo) {
    setTirados((s) => ({ ...s, embalagens: new Set([...s.embalagens, l.insumoId]) }));
    setTela((t) => ({ ...t, embalagens: t.embalagens.filter((x) => x.chave !== l.chave) }));
  }
  const mudarOpcional = (k: number, o: Partial<LinhaOpcional>) =>
    setTela((t) => ({ ...t, opcionais: t.opcionais.map((x) => (x.chave === k ? { ...x, ...o } : x)) }));
  function tirarOpcional(o: LinhaOpcional) {
    setTirados((s) => ({ ...s, opcionais: new Set([...s.opcionais, chaveDoOpcional(o)]) }));
    setTela((t) => ({ ...t, opcionais: t.opcionais.filter((x) => x.chave !== o.chave) }));
  }
  const naTela = new Set([...tela.embalagens, ...tela.utensilios].map((l) => l.insumoId));
  const insumosAtivos = (atual: string) => [...insumos.values()]
    .filter((i) => i.ativo || i.id === atual).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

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

  /** Cadastro pede o gerente: com o operador gerente (ou sem gerente ativo na loja) grava direto. */
  async function criar() {
    if (restaurando || falta) return;
    await executar(async () => {
      const [operador, pessoas] = await Promise.all([window.api.operadorAtual(), window.api.listarPessoas()]);
      const gerenteAtivo = !!operador && pessoas.some((p) => p.id === operador.id && p.ativo && p.gerente);
      if (gerenteAtivo || !pessoas.some((p) => p.ativo && p.gerente)) await gravar();
      else setPedirGerente(true);
    });
  }

  async function comGerente() {
    if (restaurando || falta || pinGerente.trim() === '') return;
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
    const antigos: readonly GrupoEscolha[] = original?.ficha.grupos ?? [];
    const campos = {
      nome: tela.nome.trim(), categoria: tela.categoria.trim(), precoCentavos: 0, faixasPreco: [],
      ficha: montarFichaCombinacao(tela, antigos), atualizadoEm: new Date().toISOString(),
    };
    const produto: Produto = original ? { ...original, ...campos }
      : { id: novoId.current, lojaId: '', codigo: null, combo: null, promocao: null, ativo: true, ...campos };
    await window.api.salvarProduto(produto);
    aoConcluir(`${produto.nome}: ${original ? 'combinação salva' : 'combinação criada'}.`);
  }

  const recados = (
    <>
      {nota && <p className="fab-nota">{nota}</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
    </>
  );
  const banner = (
    <div className="cmb-banner">
      <h4>Cadastre como um produto novo</h4>
      <p>A embalagem e os opcionais são os desta tela. A única coisa que vem dos sabores escolhidos na hora é a receita, e vem só ela: a embalagem e os opcionais cadastrados naquele produto ficam de fora.</p>
    </div>
  );
  if (!pronto) return <div className="fab-pagina cmb-pagina">{banner}{recados}</div>;
  const [forte, resto] = TEXTO_PARTES[tela.partes];

  return (
    <div className="fab-pagina cmb-pagina">
      {banner}

      <Secao n={1} titulo="Informações" sub="o que o cliente vê no card">
        <div className="fab-duas">
          <div className="fab-campo">
            <label className="fab-rotulo" htmlFor={`${id}-nome`}>Nome</label>
            <input id={`${id}-nome`} placeholder="Dois sabores" value={tela.nome} onChange={(e) => mudar({ nome: e.target.value })} />
          </div>
          <div className="fab-campo">
            <label className="fab-rotulo" htmlFor={`${id}-exp`}>Uma linha de explicação</label>
            <input id={`${id}-exp`} placeholder="Metade de um, metade de outro" value={tela.explicacao} onChange={(e) => mudar({ explicacao: e.target.value })} />
          </div>
          <div className="fab-campo">
            <span className="fab-rotulo-linha">
              <label className="fab-rotulo" htmlFor={`${id}-cat`}>Categoria</label>
              {!categoriaNova && (
                <button type="button" className="fab-link" onClick={() => { setCategoriaNova(true); mudar({ categoria: '' }); }}>+ novo</button>
              )}
            </span>
            {categoriaNova ? (
              <input id={`${id}-cat`} placeholder="Nome da categoria" value={tela.categoria} onChange={(e) => mudar({ categoria: e.target.value })} />
            ) : (
              <select id={`${id}-cat`} value={tela.categoria} onChange={(e) => mudar({ categoria: e.target.value })}>
                <option value="">Selecionar</option>
                {categoriasProduto.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
          </div>
        </div>
        <p className="fab-rotulo">Imagem do card</p>
        <div className="fab-imagem">
          <span className="fab-sem-imagem"><Icone nome="imagem" />sem imagem</span>
          <div>
            <div className="fab-imagem-botoes">
              <button type="button" className="fab-secundario" onClick={() => setNota('Imagem do card: em construção.')}><Icone nome="busca" />Buscar na internet</button>
              <button type="button" className="fab-secundario" onClick={() => setNota('Imagem do card: em construção.')}><Icone nome="varinha" />Criar com IA</button>
            </div>
            <p className="fab-ajuda">É assim que ela aparece no caixa e na vitrine.</p>
          </div>
        </div>
      </Secao>

      <Secao n={2} titulo="As partes" sub="de onde o cliente escolhe">
        <p className="fab-rotulo" id={`${id}-cats`}>Categorias dos sabores</p>
        <div className="cmb-chips" role="group" aria-labelledby={`${id}-cats`}>
          {categoriasCatalogo.map((c) => (
            <button key={c} type="button" className="cmb-chip" aria-pressed={tela.categorias.includes(c)} onClick={() => marcar(c)}>{c}</button>
          ))}
        </div>
        <p className="fab-ajuda">Pode marcar mais de uma. Entram os produtos ativos dessas categorias.</p>
        <p className="fab-rotulo" id={`${id}-partes`}>Em quantas partes</p>
        <div className="cmb-partes" role="group" aria-labelledby={`${id}-partes`}>
          {([2, 3, 4] as const).map((n) => (
            <button key={n} type="button" className="cmb-chip" aria-pressed={tela.partes === n} onClick={() => mudar({ partes: n })}>{`${n} partes`}</button>
          ))}
        </div>
        <p className="cmb-partes-texto"><strong>{forte}</strong>{resto}</p>
        <p className="fab-ajuda">Cada parte é um sabor diferente: o que o cliente escolher sai da lista da parte seguinte. Para a unidade inteira de um sabor só, ele compra o produto dele.</p>
      </Secao>

      <Secao n={3} titulo="O preço" sub="quando as partes custam diferente">
        <div className="fab-opcoes">
          {PRECOS.map((p) => (
            <label key={p.id} className={`fab-opcao cmb-preco${tela.preco === p.id ? ' ativa' : ''}`}>
              <input type="radio" name={`${id}-preco`} checked={tela.preco === p.id} onChange={() => mudar({ preco: p.id })} />
              <strong>{p.titulo}</strong>
              <span>{p.sub}</span>
            </label>
          ))}
        </div>
        <p className="fab-ajuda">Vale nos dois canais, cada um pelo preço dele: no caixa manda o preço de balcão do sabor, e na loja online o de vitrine. Sabor sem preço próprio na vitrine usa o do balcão. Os opcionais são cobrados por fora, e quem faz a conta da venda é o servidor.</p>
      </Secao>

      <Secao n={4} titulo="Embalagem" sub="1 por unidade, não divide">
        <p className="fab-ajuda">Puxada dos sabores que você marcou, sem repetir: duas pizzas numa caixa só. Tire o que não usar.</p>
        <InsumosDaCombinacao nome="embalagem" artigo="da" rotuloLista="Embalagens" linhas={tela.embalagens} ocupados={naTela} insumos={insumos}
          vazio="Nenhuma ainda. A caixa, o suporte, o saco: o que vai junto em toda unidade, qualquer que seja a dupla de sabores."
          aoAdicionar={(i) => adicionarLinha('embalagens', i)} aoMudar={(k, q) => mudarLinha('embalagens', k, q)} aoTirar={tirarEmbalagem} />
      </Secao>

      <Secao n={5} titulo="Opcionais">
        <p className="fab-ajuda">Cada categoria ("Gelo", "Energético") é uma escolha separada para o cliente, com as opções dentro dela. O que ele levar sai do estoque.</p>
        {tela.opcionais.length > 0 && (
          <ul className="fab-adicionais cmb-opcionais" aria-label="Opcionais">
            {tela.opcionais.map((o, k) => (
              <li key={o.chave}>
                <input aria-label={`Categoria do opcional ${k + 1}`} placeholder="Borda" value={o.categoria} onChange={(e) => mudarOpcional(o.chave, { categoria: e.target.value })} />
                <input aria-label={`Nome do opcional ${k + 1}`} placeholder="Nome" value={o.nome} onChange={(e) => mudarOpcional(o.chave, { nome: e.target.value })} />
                <select aria-label={`Insumo do opcional ${k + 1}`} value={o.insumoId} onChange={(e) => mudarOpcional(o.chave, { insumoId: e.target.value })}>
                  <option value="">Sem insumo</option>
                  {insumosAtivos(o.insumoId).map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                </select>
                <span className="fab-com-unidade">
                  <input aria-label={`Quantidade do opcional ${k + 1}`} inputMode="decimal" className="fab-numero fab-numero-p" placeholder="0" value={o.quantidade}
                    disabled={o.insumoId === ''} onChange={(e) => mudarOpcional(o.chave, { quantidade: e.target.value })} />
                  <span>{insumos.get(o.insumoId)?.tipo === 'garrafa' ? 'ml' : insumos.get(o.insumoId)?.unidade ?? ''}</span>
                </span>
                <input aria-label={`Preço do opcional ${k + 1}`} inputMode="decimal" className="fab-numero fab-numero-p" placeholder="R$ 0,00" value={o.preco}
                  onChange={(e) => mudarOpcional(o.chave, { preco: e.target.value })} />
                <button type="button" className="fab-tirar" aria-label={`Tirar opcional ${k + 1}`} onClick={() => tirarOpcional(o)}>×</button>
                {o.resto.length > 0 && <span className="fab-ajuda fab-adic-resto">{`E mais ${o.resto.length} ${o.resto.length === 1 ? 'insumo' : 'insumos'} da ficha, que ficam.`}</span>}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="fab-adicionar cmb-adicionar"
          onClick={() => setTela((t) => ({ ...t, opcionais: [...t.opcionais, { chave: chave(), categoria: '', nome: '', insumoId: '', quantidade: '', preco: '', resto: [] }] }))}>
          + Adicionar opcional
        </button>
        <p className="fab-ajuda">Os opcionais dos sabores marcados entram aqui sozinhos, juntados por nome. O opcional vale para a unidade inteira, não para a metade: a borda é uma borda, e meia mais meia é uma pizza.</p>
      </Secao>

      <Secao n={6} titulo="Utensílios" sub="o que vai junto e não se cobra">
        <InsumosDaCombinacao nome="utensílio" artigo="do" rotuloLista="Utensílios" linhas={tela.utensilios} ocupados={naTela} insumos={insumos}
          vazio="Nenhum. O garfo, o guardanapo, a mesinha: o que acompanha e não entra na conta do cliente."
          aoAdicionar={(i) => adicionarLinha('utensilios', i)} aoMudar={(k, q) => mudarLinha('utensilios', k, q)}
          aoTirar={(l) => setTela((t) => ({ ...t, utensilios: t.utensilios.filter((x) => x.chave !== l.chave) }))} />
        <p className="fab-ajuda">Vêm dos sabores marcados, sem repetir. Um por unidade, qualquer que seja a dupla.</p>
      </Secao>

      {pedirGerente && (
        <form className="fab-cartao fab-gerente" onSubmit={(e) => { e.preventDefault(); void comGerente(); }}>
          <h4>Gerente</h4>
          <p className="fab-sub">Cadastrar o produto precisa do PIN de um gerente.</p>
          <span className="fab-com-unidade">
            <input type="password" inputMode="numeric" autoComplete="off" aria-label="PIN do gerente" value={pinGerente} autoFocus
              onChange={(e) => setPinGerente(e.target.value)} />
            <button type="submit" className="primario" disabled={salvando || pinGerente.trim() === ''}>{editando ? 'Confirmar e salvar' : 'Confirmar e criar'}</button>
          </span>
        </form>
      )}
      {recados}
      <RodapeFabricar dica={falta}>
        <button type="button" className="fab-secundario" onClick={aoVoltar}>Cancelar</button>
        <button type="button" className="primario" disabled={restaurando || salvando || falta !== null} onClick={() => void criar()}>
          {restaurando ? MSG_RESTAURANDO : editando ? 'Salvar combinação' : 'Criar combinação'}
        </button>
      </RodapeFabricar>
    </div>
  );
}
