import { useEffect, useId, useRef, useState } from 'react';
import { normalize, type Insumo, type ReceitaInsumo, type Tarja, type Unidade } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { msgErro, num, reais } from '../../formato';
import {
  CabecaFabricar, CartaoProducao, CustoDaReceita, dec, faltaNaProducao, IconeChef, positivo, producaoInicial, recadoDaProducao, RodapeFabricar,
  type ValoresProducao,
} from './Produzir';
import './fabricacao.css';

const PASSOS = ['O insumo e a receita', 'Produção'] as const;
const TARJAS: readonly { id: Tarja; rotulo: string }[] = [
  { id: 'zero_acucar', rotulo: 'ZERO AÇÚCAR' }, { id: 'zero_gluten', rotulo: 'ZERO GLÚTEN' }, { id: 'zero_lactose', rotulo: 'ZERO LACTOSE' },
];
const ICONE = {
  mais: 'M12 5v14M5 12h14',
  seta: 'M5 12h14M13 6l6 6-6 6',
  check: 'M5 12l5 5L20 7',
  folha: 'M11 20A7 7 0 0 1 4 13c0-6 7-9 16-9 0 9-3 16-9 16zM4 21c3-6 7-9 11-11',
  imagem: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  busca: 'M4 5h10v8H4zM4 11l3-3 3 3M17 17l4 4M14.5 18.5a3 3 0 1 0 0-.01',
  varinha: 'M4 20L16 8M14 4v2M18 6h2M19 2v2M20 10v2',
  sino: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
} as const;
function Icone({ nome }: { nome: keyof typeof ICONE }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONE[nome]} /></svg>;
}

interface Linha { chave: number; insumoId: string; quantidade: string }
/** garrafa entra na receita em ml; os outros, na unidade do insumo */
const unidadeNaReceita = (i: Insumo | undefined): string => (i?.tipo === 'garrafa' ? 'ml' : i?.unidade ?? '');

/**
 * Fabricar insumo (prints fabricacao_novo-insumo e (1)), em 2 passos: o insumo e a receita, depois a produção.
 * Fabricar grava o insumo com a receita, as tarjas e o aviso de reposição (`estoqueMinimo`) e então produz. O id do
 * insumo e o `producaoId` nascem uma vez por abertura: se produzir falhar, tentar de novo regrava o mesmo insumo e
 * repete a mesma produção (não duplica). O "‹" do topo volta um passo; no primeiro, sai.
 */
export function FabricarInsumo({ restaurando, aoVoltar, aoConcluir }: {
  restaurando: boolean; aoVoltar: () => void; aoConcluir: (recado: string) => void;
}) {
  const [passo, setPasso] = useState<1 | 2>(1);
  usePagina('Fabricar insumo', () => (passo === 2 ? setPasso(1) : aoVoltar()));
  const id = useId();
  const [insumos, setInsumos] = useState<Map<string, Insumo>>(new Map());
  const [custos, setCustos] = useState<Map<string, number>>(new Map());
  const [nome, setNome] = useState('');
  const [unidade, setUnidade] = useState<Unidade>('g');
  const [rendimento, setRendimento] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [escolhendo, setEscolhendo] = useState(false);
  const [busca, setBusca] = useState('');
  const [tarjas, setTarjas] = useState<ReadonlySet<Tarja>>(new Set());
  const [producao, setProducao] = useState<ValoresProducao>(() => ({ ...producaoInicial(0), quantidade: '' }));
  const [minimo, setMinimo] = useState('');
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const proxima = useRef(0);
  const quantidadeMexida = useRef(false);
  const insumoId = useRef(crypto.randomUUID());
  const producaoId = useRef(crypto.randomUUID());
  const ocupado = useRef(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([window.api.listarInsumos(), window.api.custosBase()]).then(([is, cs]) => {
      if (!vivo) return;
      setInsumos(new Map(is.map((i) => [i.id, i])));
      setCustos(new Map(Object.entries(cs)));
    }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, []);
  // trocar de passo leva ao topo da página (o passo novo começa no cabeçalho, não no meio)
  const pagina = useRef<HTMLDivElement>(null);
  useEffect(() => { pagina.current?.scrollIntoView?.({ block: 'start' }); }, [passo]);

  const rend = positivo(rendimento);
  const qtds = linhas.map((l) => positivo(l.quantidade));
  const falta1 = !nome.trim() ? 'Dê um nome ao insumo'
    : Number.isNaN(rend) ? 'Informe quanto esta produção rende'
    : linhas.length === 0 ? 'Adicione um ingrediente'
    : qtds.some(Number.isNaN) ? 'Informe a quantidade de cada ingrediente' : null;
  const minimoNum = minimo.trim() === '' ? 0 : num(minimo);
  const falta2 = faltaNaProducao(producao) ?? (Number.isFinite(minimoNum) && minimoNum >= 0 ? null : 'Aviso de reposição inválido');
  // o custo conta só as linhas já com quantidade
  const receita: ReceitaInsumo = {
    componentes: linhas.flatMap((l, k) => (Number.isNaN(qtds[k]!) ? [] : [{ insumoId: l.insumoId, quantidade: qtds[k]! }])),
    rendimento: Number.isNaN(rend) ? 0 : rend,
  };
  const escolhidos = new Set(linhas.map((l) => l.insumoId));
  const termo = normalize(busca.trim());
  const candidatos = [...insumos.values()]
    .filter((i) => i.ativo && !escolhidos.has(i.id) && (termo === '' || normalize(i.nome).includes(termo)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  function adicionar(i: Insumo) {
    setLinhas((ls) => [...ls, { chave: proxima.current++, insumoId: i.id, quantidade: '' }]);
    setEscolhendo(false);
    setBusca('');
  }
  function avancar() {
    if (falta1) return;
    if (!quantidadeMexida.current) setProducao((p) => ({ ...p, quantidade: dec(rend) }));
    setNota(null);
    setPasso(2);
  }
  function mudarProducao(v: ValoresProducao) {
    if (v.quantidade !== producao.quantidade) quantidadeMexida.current = true;
    setProducao(v);
  }
  function emConstrucao(o: string) { setNota(`${o}: em construção.`); }

  async function fabricar() {
    if (ocupado.current || restaurando || falta1 || falta2) return;
    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    try {
      const insumo: Insumo = {
        id: insumoId.current, lojaId: '', nome: nome.trim(), unidade, tipo: 'simples', volumeMl: null, embalagens: [],
        estoqueMinimo: minimoNum, ativo: true, atualizadoEm: new Date().toISOString(),
        receita, tarjas: TARJAS.filter((t) => tarjas.has(t.id)).map((t) => t.id),
      };
      await window.api.salvarInsumo(insumo);
      const r = await window.api.produzir({
        producaoId: producaoId.current, insumoId: insumo.id, quantidade: positivo(producao.quantidade), modo: producao.modo, fabricadoEm: producao.fabricadoEm,
      });
      aoConcluir(recadoDaProducao(insumo.nome, r.avisos, insumos));
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  }

  return (
    <div className="fab-pagina" ref={pagina}>
      <CabecaFabricar titulo="Fabricar insumo" subtitulo="Etapa da produção. Não vai para a vitrine." />
      <ol className="fab-passos" aria-label="Passos">
        {PASSOS.map((t, k) => (
          <li key={t} className={passo === k + 1 ? 'atual' : passo > k + 1 ? 'feito' : ''} aria-current={passo === k + 1 ? 'step' : undefined}>
            <span className="fab-passo"><span className="fab-passo-n">{passo > k + 1 ? <Icone nome="check" /> : k + 1}</span>{t}</span>
          </li>
        ))}
      </ol>

      {passo === 1 ? (
        <>
          <section className="fab-cartao" aria-labelledby={`${id}-info`}>
            <h4 id={`${id}-info`}>Informações do insumo</h4>
            <p className="fab-sub">O que você está fabricando.</p>
            <div className="fab-duas">
              <div className="fab-campo">
                <label className="fab-rotulo" htmlFor={`${id}-nome`}>Nome</label>
                <input id={`${id}-nome`} placeholder="Ex.: Massa base" value={nome} onChange={(e) => setNome(e.target.value)} />
              </div>
              <div className="fab-campo">
                <span className="fab-rotulo-linha">
                  <label className="fab-rotulo" htmlFor={`${id}-cat`}>Categoria</label>
                  <button type="button" className="fab-link" onClick={() => emConstrucao('Categoria de insumo')}>+ novo</button>
                </span>
                {/* insumo ainda não tem categoria no Origem: o campo fica no lugar, sem escolha */}
                <select id={`${id}-cat`} disabled value=""><option value="">Selecionar</option></select>
              </div>
            </div>
          </section>

          <section className="fab-cartao" aria-label="Receita">
            <div className="fab-rende">
              <div className="fab-campo">
                <label className="fab-rotulo" htmlFor={`${id}-rende`}>Quanto esta produção rende</label>
                <span className="fab-com-unidade">
                  <input id={`${id}-rende`} inputMode="decimal" className="fab-numero" placeholder="0" value={rendimento}
                    onChange={(e) => setRendimento(e.target.value)} />
                  <select aria-label="Unidade do rendimento" value={unidade} onChange={(e) => setUnidade(e.target.value as Unidade)}>
                    <option value="g">g</option>
                    <option value="ml">ml</option>
                    <option value="un">un</option>
                  </select>
                </span>
              </div>
              <p className="fab-ajuda">É este número que divide o custo dos ingredientes e dá o custo de cada unidade.</p>
            </div>
            <h5 className="fab-titulo-receita"><IconeChef className="fab-chef-p" />O que foi usado para fabricar</h5>
            {linhas.length === 0 ? (
              <p className="fab-vazio">Nenhum insumo ainda. O custo do produto sai da soma do que você usar aqui.</p>
            ) : (
              <ul className="fab-ingredientes" aria-label="Ingredientes">
                {linhas.map((l, k) => {
                  const i = insumos.get(l.insumoId);
                  const n = i?.nome ?? l.insumoId;
                  const c = custos.get(l.insumoId) ?? 0;
                  const q = qtds[k]!;
                  return (
                    <li key={l.chave}>
                      <span className="fab-ing-nome">{n}</span>
                      <span className="fab-com-unidade">
                        <input aria-label={`Quantidade de ${n}`} inputMode="decimal" className="fab-numero" placeholder="0" value={l.quantidade}
                          onChange={(e) => setLinhas(linhas.map((x) => (x.chave === l.chave ? { ...x, quantidade: e.target.value } : x)))} />
                        <span>{unidadeNaReceita(i)}</span>
                      </span>
                      <span className="fab-ing-custo">{c > 0 ? (Number.isNaN(q) ? '' : reais(Math.round(q * c))) : 'Sem custo'}</span>
                      <button type="button" className="fab-tirar" aria-label={`Tirar ${n}`}
                        onClick={() => setLinhas(linhas.filter((x) => x.chave !== l.chave))}>×</button>
                    </li>
                  );
                })}
              </ul>
            )}
            {escolhendo ? (
              <div className="fab-escolha">
                <input aria-label="Buscar ingrediente" placeholder="Nome do insumo" value={busca} autoFocus onChange={(e) => setBusca(e.target.value)} />
                {candidatos.length === 0 ? <p className="fab-ajuda">Nenhum insumo para escolher.</p> : (
                  <ul aria-label="Escolher ingrediente">
                    {candidatos.map((i) => (
                      <li key={i.id}><button type="button" onClick={() => adicionar(i)}>{i.nome}</button></li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <button type="button" className="fab-adicionar" onClick={() => setEscolhendo(true)}>
                <Icone nome="mais" />Adicionar ingrediente · clique para escolher
              </button>
            )}
            {receita.componentes.length > 0 && receita.rendimento > 0 && (
              <CustoDaReceita receita={receita} unidade={unidade} insumos={insumos} custos={custos} />
            )}
          </section>

          <section className="fab-cartao" aria-labelledby={`${id}-tarjas`}>
            <h4 id={`${id}-tarjas`}>Tarjas do insumo</h4>
            <p className="fab-sub">O que a receita garante. Marcada fica verde.</p>
            <div className="fab-tarjas">
              {TARJAS.map((t) => (
                <label key={t.id} className={`fab-tarja${tarjas.has(t.id) ? ' marcada' : ''}`}>
                  <input type="checkbox" checked={tarjas.has(t.id)} onChange={() => setTarjas((s) => {
                    const novo = new Set(s);
                    if (novo.has(t.id)) novo.delete(t.id); else novo.add(t.id);
                    return novo;
                  })} />
                  <span className="fab-selo"><Icone nome="folha" />{t.rotulo}</span>
                </label>
              ))}
            </div>
          </section>
          {nota && <p className="fab-nota">{nota}</p>}
          <RodapeFabricar dica={falta1}>
            <button type="button" className="fab-secundario" onClick={aoVoltar}>Cancelar</button>
            <button type="button" className="primario" disabled={falta1 !== null} onClick={avancar}>Avançar<Icone nome="seta" /></button>
          </RodapeFabricar>
        </>
      ) : (
        <>
          <CartaoProducao unidade={unidade} valores={producao} aoMudar={mudarProducao}>
            <CustoDaReceita receita={receita} unidade={unidade} insumos={insumos} custos={custos} />
            <p className="fab-rotulo">Imagem do insumo</p>
            <div className="fab-imagem">
              <span className="fab-sem-imagem"><Icone nome="imagem" />sem imagem</span>
              <div>
                <div className="fab-imagem-botoes">
                  <button type="button" className="fab-secundario" onClick={() => emConstrucao('Imagem do insumo')}><Icone nome="busca" />Buscar na internet</button>
                  <button type="button" className="fab-secundario" onClick={() => emConstrucao('Imagem do insumo')}><Icone nome="varinha" />Criar com IA</button>
                </div>
                <p className="fab-ajuda">É assim que ele aparece no card do estoque.</p>
              </div>
            </div>
          </CartaoProducao>

          <section className="fab-cartao" aria-labelledby={`${id}-aviso`}>
            <h4 id={`${id}-aviso`}>O aviso de reposição</h4>
            <p className="fab-sub">Quando o sino deve avisar.</p>
            <label className="fab-rotulo fab-sino" htmlFor={`${id}-minimo`}><Icone nome="sino" />Me avise quando restarem</label>
            <span className="fab-com-unidade">
              <input id={`${id}-minimo`} inputMode="decimal" className="fab-numero" placeholder="0" value={minimo} onChange={(e) => setMinimo(e.target.value)} />
              <span>{`${unidade} ou menos`}</span>
            </span>
            <p className="fab-ajuda">Deixe vazio para não ser avisado deste produto.</p>
          </section>
          {nota && <p className="fab-nota">{nota}</p>}
          {erro && <p className="erro" role="alert">{erro}</p>}
          <RodapeFabricar dica={falta2}>
            <button type="button" className="fab-secundario" onClick={() => setPasso(1)}>Voltar</button>
            <button type="button" className="primario" disabled={restaurando || salvando || falta2 !== null} onClick={() => void fabricar()}>
              {restaurando ? MSG_RESTAURANDO : 'Fabricar'}
            </button>
          </RodapeFabricar>
        </>
      )}
      {passo === 1 && erro && <p className="erro" role="alert">{erro}</p>}
    </div>
  );
}
