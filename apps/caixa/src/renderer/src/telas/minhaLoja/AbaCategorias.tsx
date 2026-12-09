import { useCallback, useMemo, useRef, useState } from 'react';
import { OUTROS_DEPARTAMENTOS, type DepartamentoListado } from '@origem/core';
import { msgErro } from '@origem/ui';
import type { CategoriasDaLoja } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { ComGerente, Dialogo } from '../financeiro/Dialogos';
import { Traco, TRACOS, useRecarregar } from '../financeiro/pecas';

export const MSG_CATEGORIA_JA_EXISTE = 'Essa categoria já existe';
export const MSG_DEPARTAMENTO_JA_EXISTE = 'Esse departamento já existe';
export const MSG_SO_VAZIA = 'Só dá para apagar a categoria vazia';
const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const nomeValido = (t: string): boolean => t.trim() !== '' && [...t.trim()].length <= 40;
const limpar = (t: string): string => t.trim().replace(/\s+/g, ' ');

const ICONES = {
  lixeira: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  chevron: TRACOS.avancar,
  mais: TRACOS.mais,
  busca: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
};

type Janela =
  | { tipo: 'departamento' } | { tipo: 'categoria' }
  | { tipo: 'renomear'; categoria: string } | { tipo: 'apagar'; categoria: string } | { tipo: 'vazias' };
/** o que está sendo arrastado: uma categoria (e de qual departamento) ou um departamento inteiro */
type Arrasto = { tipo: 'categoria'; nome: string } | { tipo: 'departamento'; nome: string };

/** A organização que o comando grava: a lista atual, mais quais categorias estão vazias (para não sumirem). */
const organizacao = (deps: DepartamentoListado[]) => ({
  departamentos: deps.map((d) => ({ nome: d.nome, categorias: d.categorias.map((c) => c.nome) })),
  vazias: deps.flatMap((d) => d.categorias.filter((c) => c.produtos === 0).map((c) => c.nome)),
});

/**
 * A aba Categorias (print do 360giro, na paleta do Origem): "Categorias da loja", a busca (pelo nome da categoria ou do
 * produto), `Apagar as vazias N`, `+ Departamento` e `+ Categoria`; a lista agrupada por departamento, com cada categoria
 * em maiúsculas e o número de produtos. Arrastar ordena (essa é a ordem do cardápio); aberta, a categoria mostra os
 * produtos e deixa renomear, mover de departamento e apagar (só vazia, só com o PIN de um gerente).
 */
export function AbaCategorias() {
  const [dados, setDados] = useState<CategoriasDaLoja | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [abertas, setAbertas] = useState<ReadonlySet<string>>(new Set());
  const [janela, setJanela] = useState<Janela | null>(null);
  const arrasto = useRef<Arrasto | null>(null);

  const carregar = useCallback(async () => {
    try {
      setDados(await window.api.categoriasDaLoja());
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, []);
  const recarregar = useRecarregar(carregar, null);

  const deps = dados?.departamentos ?? [];
  const total = deps.reduce((t, d) => t + d.categorias.length, 0);
  const produtosDe = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const p of dados?.produtos ?? []) m.set(p.categoria, [...(m.get(p.categoria) ?? []), p.nome]);
    return m;
  }, [dados]);

  /** grava a organização nova e relê (o erro aparece na tela e a lista volta ao que o caixa tem) */
  async function gravar(novos: DepartamentoListado[]) {
    try {
      await window.api.organizarCategorias({ orgId: crypto.randomUUID(), ...organizacao(novos) });
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
    await recarregar();
  }

  const q = norm(busca.trim());
  const casa = (c: { nome: string }, d: DepartamentoListado): { categoria: boolean; produtos: string[] } => {
    if (q === '') return { categoria: true, produtos: [] };
    const porProduto = (produtosDe.get(c.nome) ?? []).filter((n) => norm(n).includes(q));
    return { categoria: norm(c.nome).includes(q) || norm(d.nome).includes(q) || porProduto.length > 0, produtos: porProduto };
  };
  const visiveis = deps.map((d) => ({ d, categorias: d.categorias.filter((c) => casa(c, d).categoria) })).filter((x) => q === '' || x.categorias.length > 0);

  function alternar(nome: string) {
    setAbertas((a) => { const n = new Set(a); if (n.has(nome)) n.delete(nome); else n.add(nome); return n; });
  }

  /** move a categoria para o departamento `para`, antes de `antes` (ou no fim) */
  function mover(nome: string, para: string, antes: string | null = null) {
    if (nome === antes) return;
    const sem = deps.map((d) => ({ ...d, categorias: d.categorias.filter((c) => c.nome !== nome) }));
    const original = deps.flatMap((d) => d.categorias).find((c) => c.nome === nome);
    if (!original) return;
    const novos = sem.map((d) => {
      if (d.nome !== para) return d;
      const k = antes === null ? -1 : d.categorias.findIndex((c) => c.nome === antes);
      const lista = [...d.categorias];
      lista.splice(k < 0 ? lista.length : k, 0, original);
      return { ...d, categorias: lista };
    });
    void gravar(novos);
  }
  function moverDepartamento(nome: string, antes: string) {
    if (nome === antes) return;
    const de = deps.find((d) => d.nome === nome);
    if (!de) return;
    const resto = deps.filter((d) => d.nome !== nome);
    const k = resto.findIndex((d) => d.nome === antes);
    resto.splice(k < 0 ? resto.length : k, 0, de);
    void gravar(resto);
  }
  function soltar(e: { preventDefault: () => void }, alvo: { departamento: string; categoria?: string }) {
    e.preventDefault();
    const a = arrasto.current;
    arrasto.current = null;
    if (!a) return;
    if (a.tipo === 'departamento') moverDepartamento(a.nome, alvo.departamento);
    else mover(a.nome, alvo.departamento, alvo.categoria ?? null);
  }
  const sobre = (e: { preventDefault: () => void }) => { if (arrasto.current) e.preventDefault(); };

  const vazias = dados?.vazias ?? 0;
  const nomesVazios = deps.flatMap((d) => d.categorias.filter((c) => c.produtos === 0).map((c) => c.nome));
  const todasAsCategorias = new Set(deps.flatMap((d) => d.categorias.map((c) => c.nome)));

  return (
    <section className="mloja-bloco mloja-categorias" aria-labelledby="mloja-categorias-titulo">
      <div className="mloja-cat-topo">
        <div className="mloja-cat-titulo">
          <h2 id="mloja-categorias-titulo" className="mloja-bloco-titulo">Categorias da loja</h2>
          <p className="mloja-bloco-sub">{`${total} categoria(s), as mesmas em todos os módulos.`}</p>
        </div>
        <label className="rel-busca mloja-cat-busca">
          <input type="search" aria-label="Buscar categoria ou o que entra nela" placeholder="Buscar categoria ou o que entra nela" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
        <button type="button" className="mloja-cat-botao" disabled={vazias === 0} onClick={() => setJanela({ tipo: 'vazias' })}>
          <Traco d={ICONES.lixeira} />Apagar as vazias <span className="mloja-cat-conta">{vazias}</span>
        </button>
        <button type="button" className="mloja-cat-botao" aria-label="+ Departamento" onClick={() => setJanela({ tipo: 'departamento' })}><Traco d={ICONES.mais} />Departamento</button>
        <button type="button" className="primario mloja-cat-botao" aria-label="+ Categoria" onClick={() => setJanela({ tipo: 'categoria' })}><Traco d={ICONES.mais} />Categoria</button>
      </div>
      <ErroTela erro={erro} />
      {dados === null && !erro && <p className="mloja-apagado">Carregando…</p>}
      {dados !== null && visiveis.length === 0 && <p className="mloja-apagado">{q === '' ? 'Nenhuma categoria ainda.' : 'Nenhuma categoria encontrada.'}</p>}
      <div className="mloja-cat-lista">
        {visiveis.map(({ d, categorias }) => (
          <div key={d.nome} className="mloja-depto">
            <div className="mloja-depto-titulo" draggable data-departamento={d.nome}
              onDragStart={(e) => { arrasto.current = { tipo: 'departamento', nome: d.nome }; e.dataTransfer?.setData('text/plain', d.nome); }}
              onDragEnd={() => { arrasto.current = null; }} onDragOver={sobre} onDrop={(e) => soltar(e, { departamento: d.nome })}>
              <span>{d.nome}</span>
              <span className="mloja-apagado">{d.categorias.length}</span>
            </div>
            {categorias.map((c) => {
              const { produtos: achados } = casa(c, d);
              const aberta = abertas.has(c.nome) || (q !== '' && achados.length > 0);
              const nomes = produtosDe.get(c.nome) ?? [];
              return (
                <div key={c.nome} className="mloja-cat" data-categoria={c.nome}>
                  <div className="mloja-cat-linha" draggable onDragOver={sobre} onDrop={(e) => soltar(e, { departamento: d.nome, categoria: c.nome })}
                    onDragStart={(e) => { arrasto.current = { tipo: 'categoria', nome: c.nome }; e.dataTransfer?.setData('text/plain', c.nome); }}
                    onDragEnd={() => { arrasto.current = null; }}>
                    <button type="button" className="mloja-cat-abrir" aria-expanded={aberta} aria-label={`${c.nome}, ${c.produtos} produto(s)`} onClick={() => alternar(c.nome)}>
                      <span className={`mloja-cat-seta${aberta ? ' aberta' : ''}`}><Traco d={ICONES.chevron} /></span>
                      <span className="mloja-cat-nome">{c.nome}</span>
                      <span className="mloja-cat-qtd">{c.produtos}</span>
                    </button>
                  </div>
                  {aberta && (
                    <div className="mloja-cat-aberta">
                      {nomes.length === 0
                        ? <p className="mloja-apagado">Nenhum produto nesta categoria.</p>
                        : <ul className="mloja-cat-produtos">{nomes.map((n, k) => <li key={`${n}${k}`} className={achados.includes(n) ? 'achado' : ''}>{n}</li>)}</ul>}
                      <div className="mloja-cat-acoes">
                        <button type="button" onClick={() => setJanela({ tipo: 'renomear', categoria: c.nome })}>Renomear</button>
                        <label className="mloja-cat-mover">
                          <span>Departamento</span>
                          <select aria-label={`Departamento de ${c.nome}`} value={d.nome} onChange={(e) => mover(c.nome, e.target.value)}>
                            {deps.map((x) => <option key={x.nome} value={x.nome}>{x.nome}</option>)}
                          </select>
                        </label>
                        <button type="button" className="perigo" disabled={c.produtos > 0} title={c.produtos > 0 ? MSG_SO_VAZIA : undefined}
                          onClick={() => setJanela({ tipo: 'apagar', categoria: c.nome })}>Apagar</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {janela?.tipo === 'departamento' && (
        <NovoNome titulo="Novo departamento" rotulo="Nome do departamento" botao="Criar"
          conferir={(n) => (deps.some((d) => norm(d.nome) === norm(n)) ? MSG_DEPARTAMENTO_JA_EXISTE : null)}
          aoSalvar={async (n) => { await gravar([...deps, { nome: n, categorias: [] }]); setJanela(null); }} aoFechar={() => setJanela(null)} />
      )}
      {janela?.tipo === 'categoria' && (
        <NovoNome titulo="Nova categoria" rotulo="Nome da categoria" botao="Criar" departamentos={deps.length > 0 ? deps.map((d) => d.nome) : [OUTROS_DEPARTAMENTOS]}
          conferir={(n) => (todasAsCategorias.has(n) ? MSG_CATEGORIA_JA_EXISTE : null)}
          aoSalvar={async (n, depto) => {
            const base = deps.some((d) => d.nome === depto) ? deps : [...deps, { nome: depto, categorias: [] }];
            await gravar(base.map((d) => (d.nome === depto ? { ...d, categorias: [...d.categorias, { nome: n, produtos: 0 }] } : d)));
            setJanela(null);
          }} aoFechar={() => setJanela(null)} />
      )}
      {janela?.tipo === 'renomear' && (
        <NovoNome titulo="Renomear categoria" rotulo="Novo nome" botao="Renomear" inicial={janela.categoria}
          linha="Muda a categoria de todos os produtos dela."
          conferir={(n) => (n === janela.categoria ? 'Escolha outro nome' : null)}
          aoSalvar={async (n) => {
            await window.api.renomearCategoria({ de: janela.categoria, para: n, comandoId: crypto.randomUUID() });
            setJanela(null);
            await recarregar();
          }} aoFechar={() => setJanela(null)} />
      )}
      {janela?.tipo === 'apagar' && (
        <ComGerente titulo={`Apagar a categoria ${janela.categoria}?`} linha="Só categoria vazia. Digite o PIN de um gerente." botao="Apagar" motivo={false}
          fazer={async (_m, pin) => { await window.api.apagarCategorias({ categorias: [janela.categoria], comandoId: crypto.randomUUID() }, pin); }}
          aoConcluir={async () => { setJanela(null); await recarregar(); }} aoFechar={() => setJanela(null)} />
      )}
      {janela?.tipo === 'vazias' && (
        <ComGerente titulo="Apagar as categorias vazias?" linha={`${nomesVazios.length} categoria(s) sem produto saem da lista. Digite o PIN de um gerente.`} botao="Apagar" motivo={false}
          fazer={async (_m, pin) => { await window.api.apagarCategorias({ categorias: nomesVazios, comandoId: crypto.randomUUID() }, pin); }}
          aoConcluir={async () => { setJanela(null); await recarregar(); }} aoFechar={() => setJanela(null)} />
      )}
    </section>
  );
}

/** Pede um nome (e, se `departamentos`, o departamento) de 1 a 40 letras. */
function NovoNome({ titulo, rotulo, botao, linha, inicial = '', departamentos, conferir, aoSalvar, aoFechar }: {
  titulo: string; rotulo: string; botao: string; linha?: string; inicial?: string; departamentos?: string[];
  conferir: (nome: string) => string | null; aoSalvar: (nome: string, departamento: string) => Promise<void>; aoFechar: () => void;
}) {
  const [nome, setNome] = useState(inicial);
  const [depto, setDepto] = useState(departamentos?.[0] ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar() {
    const n = limpar(nome);
    if (!nomeValido(n)) { setErro('Dê um nome de 1 a 40 letras'); return; }
    const problema = conferir(n);
    if (problema) { setErro(problema); return; }
    setErro(null);
    setOcupado(true);
    try {
      await aoSalvar(n, depto);
    } catch (e) {
      setErro(msgErro(e));
      setOcupado(false);
    }
  }
  return (
    <Dialogo titulo={titulo} linha={linha} aoEnviar={() => void enviar()}>
      <label className="cli-campo">
        <span className="cli-rotulo">{rotulo}</span>
        <input type="text" autoFocus maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      {departamentos && (
        <label className="cli-campo">
          <span className="cli-rotulo">Departamento</span>
          <select value={depto} onChange={(e) => setDepto(e.target.value)}>{departamentos.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </label>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="cli-botoes">
        <button type="button" onClick={aoFechar}>Cancelar</button>
        <button type="submit" className="primario" disabled={ocupado}>{botao}</button>
      </div>
    </Dialogo>
  );
}
