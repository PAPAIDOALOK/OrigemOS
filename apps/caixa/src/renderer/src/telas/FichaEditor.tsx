import { useEffect, useMemo, useState } from 'react';
import type { Insumo, Produto } from '@origem/core';
import { custoTeorico, parseReais } from '@origem/core';
import { fmtNum, msgErro, num, reais } from './formato';
import { ErroTela } from './comum';
import './telas.css';

type Comp = { insumoId: string; qtd: string };
type Opc = { id: string; nome: string; acresc: string; comps: Comp[] };
type Grp = { id: string; nome: string; min: string; max: string; opcoes: Opc[] };

const novoId = (): string => crypto.randomUUID();
const dec = (t: string) => (t === '' ? '' : String(t).replace('.', ','));
const paraComps = (cs: Produto['ficha']['fixos']): Comp[] => cs.map((c) => ({ insumoId: c.insumoId, qtd: dec(String(c.quantidade)) }));

function paraGrupos(p: Produto): Grp[] {
  return p.ficha.grupos.map((g) => ({
    id: g.id, nome: g.nome, min: String(g.min), max: String(g.max),
    opcoes: g.opcoes.map((o) => ({
      id: o.id, nome: o.nome, acresc: o.acrescimoCentavos ? dec((o.acrescimoCentavos / 100).toFixed(2)) : '', comps: paraComps(o.componentes),
    })),
  }));
}

const qtdValida = (t: string) => t.trim() !== '' && Number.isFinite(num(t)) && num(t) > 0;

/**
 * Converte o estado de edição em ficha. Em modo `estrito` devolve a mensagem do primeiro erro. O que a tela não edita
 * (removíveis, medidas do fabrico, papel do grupo) vem da ficha `original` e fica como estava.
 */
function montarFicha(
  original: Produto['ficha'], fixos: Comp[], grupos: Grp[], estrito: boolean,
): { ficha: Produto['ficha']; erro: string; errosGrupo: Record<string, string> } {
  let erro = '';
  const errosGrupo: Record<string, string> = {};
  const falha = (m: string) => { if (!erro) erro = m; };
  const comps = (cs: Comp[], onde: string) => {
    const out: { insumoId: string; quantidade: number }[] = [];
    for (const c of cs) {
      if (c.insumoId === '' || !qtdValida(c.qtd)) { falha(`Complete o insumo e a quantidade (maior que zero) em ${onde}`); continue; }
      out.push({ insumoId: c.insumoId, quantidade: num(c.qtd) });
    }
    return out;
  };
  const ficha: Produto['ficha'] = {
    ...original,
    fixos: comps(fixos, 'componentes fixos'),
    grupos: grupos.map((g, gi) => {
      const min = num(g.min);
      const max = num(g.max);
      if (!g.nome.trim()) falha(`Informe o nome do grupo ${gi + 1}`);
      if (g.min.trim() === '' || !Number.isInteger(min) || min < 0) falha(`Mínimo inválido no grupo ${gi + 1}`);
      else if (g.max.trim() === '' || !Number.isInteger(max) || max < 1) falha(`Máximo inválido no grupo ${gi + 1}`);
      else if (max < min) errosGrupo[g.id] = 'Máximo menor que o mínimo';
      else if (min > g.opcoes.length) errosGrupo[g.id] = g.opcoes.length === 0 ? 'Adicione opções neste grupo' : 'Mínimo maior que o número de opções';
      if (errosGrupo[g.id]) falha(`${errosGrupo[g.id]} (grupo ${gi + 1})`);
      return {
        ...original.grupos.find((x) => x.id === g.id),
        id: g.id, nome: g.nome.trim(), min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 1,
        opcoes: g.opcoes.map((o, oi) => {
          if (!o.nome.trim()) falha(`Informe o nome da opção ${gi + 1}.${oi + 1}`);
          const a = o.acresc.trim() === '' ? 0 : parseReais(o.acresc);
          if (a === null || a < 0) falha(`Acréscimo inválido na opção ${gi + 1}.${oi + 1}`);
          return { id: o.id, nome: o.nome.trim(), componentes: comps(o.comps, `opção ${gi + 1}.${oi + 1}`), acrescimoCentavos: a ?? 0 };
        }),
      };
    }),
  };
  return { ficha, erro: estrito ? erro : '', errosGrupo: estrito ? errosGrupo : {} };
}

function LinhaComponente(props: {
  rotuloInsumo: string; rotuloQtd: string; comp: Comp; insumos: Insumo[];
  aoMudar: (c: Comp) => void; aoRemover: () => void;
}) {
  const { comp, insumos } = props;
  const ins = insumos.find((i) => i.id === comp.insumoId);
  const opcoes = insumos.filter((i) => i.ativo || i.id === comp.insumoId);
  const unidade = ins ? (ins.tipo === 'garrafa' ? 'ml' : ins.unidade) : '';
  return (
    <div className="linha">
      <select aria-label={props.rotuloInsumo} value={comp.insumoId} onChange={(e) => props.aoMudar({ ...comp, insumoId: e.target.value })}>
        <option value="">Escolha o insumo</option>
        {opcoes.map((i) => <option key={i.id} value={i.id}>{i.ativo ? i.nome : `${i.nome} (inativo)`}</option>)}
      </select>
      <input aria-label={props.rotuloQtd} inputMode="decimal" size={6} value={comp.qtd} onChange={(e) => props.aoMudar({ ...comp, qtd: e.target.value })} />
      <span>{unidade}</span>
      <button type="button" aria-label={`Remover ${props.rotuloInsumo}`} onClick={props.aoRemover}>Remover</button>
    </div>
  );
}

const troca = <T,>(l: T[], i: number, v: T): T[] => l.map((x, k) => (k === i ? v : x));
const tira = <T,>(l: T[], i: number): T[] => l.filter((_, k) => k !== i);

export function FichaEditor({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [custos, setCustos] = useState<Record<string, number>>({});
  const [fixos, setFixos] = useState<Comp[]>(() => paraComps(produto.ficha.fixos));
  const [grupos, setGrupos] = useState<Grp[]>(() => paraGrupos(produto));
  const [errosGrupo, setErrosGrupo] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    window.api.listarInsumos().then((l) => setInsumos(l), (e: unknown) => setMsg({ ok: false, texto: msgErro(e) }));
    window.api.custosBase().then(setCustos, (e: unknown) => setMsg({ ok: false, texto: msgErro(e) }));
  }, []);

  const { custo, margem } = useMemo(() => {
    const { ficha } = montarFicha(produto.ficha, fixos, grupos, false);
    const p: Produto = { ...produto, ficha };
    const escolhas: Record<string, string[]> = {};
    for (const g of ficha.grupos) if (g.opcoes[0]) escolhas[g.id] = [g.opcoes[0].id];
    const mapaInsumos = new Map(insumos.map((i) => [i.id, i]));
    const c = custoTeorico(p, escolhas, mapaInsumos, new Map(Object.entries(custos)));
    return { custo: c, margem: produto.precoCentavos - c };
  }, [produto, fixos, grupos, insumos, custos]);

  async function salvar() {
    const { ficha, erro, errosGrupo: eg } = montarFicha(produto.ficha, fixos, grupos, true);
    setErrosGrupo(eg);
    if (erro) { setMsg({ ok: false, texto: erro }); return; }
    try {
      await window.api.salvarProduto({ ...produto, ficha, atualizadoEm: new Date().toISOString() });
      setMsg({ ok: true, texto: 'Ficha salva' });
    } catch (e) {
      setMsg({ ok: false, texto: msgErro(e) });
    }
  }

  const pct = produto.precoCentavos > 0 ? ` (${fmtNum(Math.round((margem / produto.precoCentavos) * 100))}%)` : '';

  return (
    <section className="tela ficha">
      <div className="acoes">
        <button type="button" onClick={aoFechar}>Voltar</button>
      </div>
      <h3>{produto.nome}</h3>
      <p>Preço: {reais(produto.precoCentavos)}</p>
      <p className="resumo">Custo teórico: {reais(custo)}</p>
      <p className="resumo">Margem: {reais(margem)}{pct}</p>

      <fieldset>
        <legend>Componentes fixos</legend>
        {fixos.map((c, i) => (
          <LinhaComponente
            key={i} comp={c} insumos={insumos} rotuloInsumo={`Insumo fixo ${i + 1}`} rotuloQtd={`Quantidade fixo ${i + 1}`}
            aoMudar={(n) => setFixos(troca(fixos, i, n))} aoRemover={() => setFixos(tira(fixos, i))}
          />
        ))}
        <button type="button" onClick={() => setFixos([...fixos, { insumoId: '', qtd: '' }])}>Adicionar componente fixo</button>
      </fieldset>

      {grupos.map((g, gi) => {
        const n = gi + 1;
        const mudaG = (v: Grp) => setGrupos(troca(grupos, gi, v));
        return (
          <fieldset key={g.id}>
            <legend>Grupo {n}</legend>
            <div className="linha">
              <input aria-label={`Nome do grupo ${n}`} placeholder="Nome do grupo" value={g.nome} onChange={(e) => mudaG({ ...g, nome: e.target.value })} />
              <label>Mín. <input aria-label={`Mínimo do grupo ${n}`} inputMode="numeric" size={3} value={g.min} onChange={(e) => mudaG({ ...g, min: e.target.value })} /></label>
              <label>Máx. <input aria-label={`Máximo do grupo ${n}`} inputMode="numeric" size={3} value={g.max} onChange={(e) => mudaG({ ...g, max: e.target.value })} /></label>
              <button type="button" aria-label={`Remover grupo ${n}`} onClick={() => setGrupos(tira(grupos, gi))}>Remover grupo</button>
            </div>
            {errosGrupo[g.id] && <p className="erro">{errosGrupo[g.id]}</p>}
            {g.opcoes.map((o, oi) => {
              const m = `${n}.${oi + 1}`;
              const mudaO = (v: Opc) => mudaG({ ...g, opcoes: troca(g.opcoes, oi, v) });
              return (
                <div className="opcao" key={o.id}>
                  <div className="linha">
                    <input aria-label={`Nome da opção ${m}`} placeholder="Nome da opção" value={o.nome} onChange={(e) => mudaO({ ...o, nome: e.target.value })} />
                    <label>Acréscimo R$ <input aria-label={`Acréscimo da opção ${m}`} inputMode="decimal" size={6} placeholder="0,00" value={o.acresc} onChange={(e) => mudaO({ ...o, acresc: e.target.value })} /></label>
                    <button type="button" aria-label={`Remover opção ${m}`} onClick={() => mudaG({ ...g, opcoes: tira(g.opcoes, oi) })}>Remover opção</button>
                  </div>
                  {o.comps.map((c, ci) => (
                    <LinhaComponente
                      key={ci} comp={c} insumos={insumos} rotuloInsumo={`Insumo da opção ${m}.${ci + 1}`} rotuloQtd={`Quantidade da opção ${m}.${ci + 1}`}
                      aoMudar={(nv) => mudaO({ ...o, comps: troca(o.comps, ci, nv) })} aoRemover={() => mudaO({ ...o, comps: tira(o.comps, ci) })}
                    />
                  ))}
                  <button type="button" onClick={() => mudaO({ ...o, comps: [...o.comps, { insumoId: '', qtd: '' }] })}>{`Adicionar componente à opção ${m}`}</button>
                </div>
              );
            })}
            <button type="button" onClick={() => mudaG({ ...g, opcoes: [...g.opcoes, { id: novoId(), nome: '', acresc: '', comps: [] }] })}>{`Adicionar opção ao grupo ${n}`}</button>
          </fieldset>
        );
      })}
      <div className="acoes">
        <button type="button" onClick={() => setGrupos([...grupos, { id: novoId(), nome: '', min: '0', max: '1', opcoes: [] }])}>Adicionar grupo</button>
        <button type="button" className="primario" onClick={() => void salvar()}>Salvar ficha</button>
      </div>
      {msg && (msg.ok ? <p className="ok" role="status">{msg.texto}</p> : <ErroTela erro={msg.texto} papel="status" />)}
    </section>
  );
}
