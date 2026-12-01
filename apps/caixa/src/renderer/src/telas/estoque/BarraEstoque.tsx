import type { ReactNode } from 'react';

/** Traços dos ícones do Estoque (mesmo estilo dos da casca: 24×24, só contorno). */
export const TRACOS = {
  busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3',
  mais: 'M12 5v14M5 12h14',
  exportar: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  contagem: 'M9 3h6v3H9zM7 5H5v16h14V5h-2M9 11h6M9 15h4',
  etiqueta: 'M3 12V3h9l9 9-9 9-9-9zM7.5 7.5h.01',
  engrenagem: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  cartoes: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  fabricar: 'M2 20h20M4 20V9l5 3V9l5 3V5h6v15',
  perda: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5',
  devolver: 'M9 14l-5-5 5-5M4 9h11a5 5 0 0 1 0 10h-3',
  calendario: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
} as const;

export function IconeEst({ nome }: { nome: keyof typeof TRACOS }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={TRACOS[nome]} /></svg>;
}

export type FiltroCusto = 'todos' | 'com' | 'sem';
export type Vista = 'cartoes' | 'lista';

/** Um filtro em chip, como no print: rótulo pequeno em cima e o valor escolhido embaixo. */
function Chip({ rotulo, valor, opcoes, aoMudar }: {
  rotulo: string; valor: string; opcoes: readonly { valor: string; texto: string }[]; aoMudar: (v: string) => void;
}) {
  return (
    <label className="est-chip">
      <span className="est-chip-rotulo">{rotulo}</span>
      <select aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)}>
        {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
      </select>
    </label>
  );
}

const CUSTOS = [
  { valor: 'todos', texto: 'Todos' },
  { valor: 'com', texto: 'Com custo' },
  { valor: 'sem', texto: 'Sem custo' },
] as const;

/**
 * Barra das abas Produtos / Insumos / Fabricação própria (prints do Estoque): busca, filtros Categoria e Custo,
 * ações (cada aba mostra as suas), engrenagem e, embaixo, o contador e a escolha Cartões / Lista.
 * Uma ação sem função (`undefined`) não aparece; `categorias` ou `custo` nulos escondem o filtro.
 */
export function BarraEstoque(props: {
  busca: string; aoBuscar: (t: string) => void;
  categorias: readonly string[] | null; categoria: string; aoCategoria: (c: string) => void;
  custo: FiltroCusto | null; aoCusto: (c: FiltroCusto) => void;
  aoExportar?: () => void; aoContagem?: () => void; aoEtiquetas?: () => void; aoConfig: () => void;
  contador: string; vista: Vista; aoVista: (v: Vista) => void; placeholder?: string;
}) {
  const acao = (rotulo: string, icone: keyof typeof TRACOS, fazer: (() => void) | undefined): ReactNode => fazer && (
    <button type="button" className="est-acao" onClick={fazer}><IconeEst nome={icone} />{rotulo}</button>
  );
  return (
    <>
      <div className="est-barra">
        <label className="est-busca">
          <IconeEst nome="busca" />
          <input type="search" aria-label="Buscar" placeholder={props.placeholder ?? 'Nome, código da unidade ou do pacote'} value={props.busca}
            onChange={(e) => props.aoBuscar(e.target.value)} />
        </label>
        {props.categorias !== null && (
          <Chip rotulo="Categoria" valor={props.categoria} aoMudar={props.aoCategoria}
            opcoes={[{ valor: '', texto: 'Todas' }, ...props.categorias.map((c) => ({ valor: c, texto: c }))]} />
        )}
        {props.custo !== null && (
          <Chip rotulo="Custo" valor={props.custo} opcoes={CUSTOS} aoMudar={(v) => props.aoCusto(v as FiltroCusto)} />
        )}
        {acao('Exportar', 'exportar', props.aoExportar)}
        {acao('Contagem', 'contagem', props.aoContagem)}
        {acao('Etiquetas de preço', 'etiqueta', props.aoEtiquetas)}
        <button type="button" className="est-engrenagem" aria-label="Configurações do Estoque" title="Configurações do Estoque" onClick={props.aoConfig}>
          <IconeEst nome="engrenagem" />
        </button>
      </div>
      <div className="est-linha-contador">
        <span className="est-contador">{props.contador}</span>
        <div className="est-vista" role="group" aria-label="Apresentação">
          <button type="button" aria-pressed={props.vista === 'cartoes'} className={props.vista === 'cartoes' ? 'ativa' : ''} onClick={() => props.aoVista('cartoes')}>
            <IconeEst nome="cartoes" />Cartões
          </button>
          <button type="button" aria-pressed={props.vista === 'lista'} className={props.vista === 'lista' ? 'ativa' : ''} onClick={() => props.aoVista('lista')}>
            <IconeEst nome="lista" />Lista
          </button>
        </div>
      </div>
    </>
  );
}

/** Sub-abas em pílula (Tudo / Produtos / Insumos…, Cliente / Fornecedor): botões com aria-pressed, para não se confundirem com as abas do Estoque. */
export function SubAbas<T extends string>({ rotulo, opcoes, valor, aoMudar }: {
  rotulo: string; opcoes: readonly T[]; valor: T; aoMudar: (v: T) => void;
}) {
  return (
    <div className="est-subabas" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button key={o} type="button" aria-pressed={o === valor} className={`aba${o === valor ? ' ativa' : ''}`} onClick={() => aoMudar(o)}>{o}</button>
      ))}
    </div>
  );
}
