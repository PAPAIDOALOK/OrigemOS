import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { custoDaReceita, type Aviso, type Insumo, type ReceitaInsumo, type Unidade } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { diaLocal, fmtNum, msgErro, num, reais } from '../../formato';
import './fabricacao.css';

export type Modo = 'agora' | 'ja_tinha';

/** número para o campo de texto, com vírgula (1.5 → "1,5") */
export const dec = (n: number): string => String(n).replace('.', ',');
/** número positivo digitado em pt-BR, ou NaN */
export const positivo = (t: string): number => {
  const n = num(t);
  return t.trim() !== '' && Number.isFinite(n) && n > 0 ? n : NaN;
};
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Chapéu de chef do cabeçalho das telas de fabricar (no print é rosa; aqui a cor de destaque). */
export function IconeChef({ className = 'fab-chef' }: { className?: string }) {
  return (
    <svg className={`icone ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 13.9A4 4 0 0 1 7.4 6a5 5 0 0 1 9.2 0A4 4 0 0 1 18 13.9V21H6zM6 17h12" />
    </svg>
  );
}

/** Cabeçalho de página das telas de fabricar: chapéu, título grande e a linha de baixo. */
export function CabecaFabricar({ titulo, subtitulo }: { titulo: string; subtitulo: string }) {
  return (
    <header className="fab-cabeca">
      <h3><IconeChef />{titulo}</h3>
      <p>{subtitulo}</p>
    </header>
  );
}

/** Custo base por g/ml/un numa medida que se lê: por kg, por L ou por un. */
export function textoCustoUnidade(unidade: Unidade, porUnidadeCentavos: number): string {
  if (unidade === 'g') return `${reais(Math.round(porUnidadeCentavos * 1000))} / kg`;
  if (unidade === 'ml') return `${reais(Math.round(porUnidadeCentavos * 1000))} / L`;
  return `${reais(Math.round(porUnidadeCentavos))} / un`;
}

/** O custo de cada unidade do fabricado, pela receita, e o aviso dos ingredientes que ainda não têm custo. */
export function CustoDaReceita({ receita, unidade, insumos, custos }: {
  receita: ReceitaInsumo; unidade: Unidade; insumos: Map<string, Insumo>; custos: Map<string, number>;
}) {
  const { porUnidadeCentavos, semCusto } = custoDaReceita(receita, custos, insumos);
  const nomes = semCusto.map((id) => insumos.get(id)?.nome ?? id);
  return (
    <div className="fab-custo">
      <p className="fab-custo-linha"><span>Custo de cada unidade</span><strong>{textoCustoUnidade(unidade, porUnidadeCentavos)}</strong></p>
      {nomes.length > 0 && (
        <p className="fab-aviso">{`Sem custo ainda: ${nomes.join(', ')}. O custo de cada unidade sai sem ${nomes.length === 1 ? 'ele' : 'eles'}.`}</p>
      )}
    </div>
  );
}

/** O que `produzir` devolve e o recado usa. */
export interface ResultadoProducao { avisos: readonly Aviso[]; semCusto: readonly string[]; jaExecutado: boolean }

/**
 * Recado depois de produzir: o nome, os avisos de estoque (negativo nunca bloqueia, só avisa) e os ingredientes que
 * entraram sem custo. Repetir a mesma produção (`jaExecutado`) não grava de novo, e o recado diz isso.
 */
export function recadoDaProducao(nome: string, r: ResultadoProducao, insumos: Map<string, Insumo>): string {
  if (r.jaExecutado) return `${nome}: esta produção já estava registrada.`;
  const nomeDe = (id: string) => insumos.get(id)?.nome ?? id;
  const textos = r.avisos.map((a) => (a.tipo === 'insumo_inexistente' ? `Insumo não encontrado: ${nomeDe(a.insumoId)}.` : `Estoque de ${nomeDe(a.insumoId)} ficou negativo.`));
  if (r.semCusto.length > 0) {
    textos.push(`Sem custo ainda: ${r.semCusto.map(nomeDe).join(', ')}. O custo entrou sem ${r.semCusto.length === 1 ? 'ele' : 'eles'}.`);
  }
  return [`${nome}: produção registrada.`, ...textos].join(' ');
}

/** Valores do cartão "O que saiu desta vez"; `quantidade` e `fabricadoEm` como digitados. */
export interface ValoresProducao { modo: Modo; quantidade: string; fabricadoEm: string }
export const producaoInicial = (rendimento: number): ValoresProducao => ({ modo: 'agora', quantidade: dec(rendimento), fabricadoEm: diaLocal() });

/** O que falta no cartão de produção para poder produzir, ou null. */
export function faltaNaProducao(v: ValoresProducao): string | null {
  if (Number.isNaN(positivo(v.quantidade))) return 'Informe a quantidade produzida';
  if (!DATA.test(v.fabricadoEm)) return 'Informe a data de fabricação';
  return null;
}

/**
 * Cartão "O que saiu desta vez" (print fabricacao_novo-insumo (1)); no produto pronto o print chama de "Produção"
 * (`titulo`): Esta quantidade, a quantidade produzida e a data.
 */
export function CartaoProducao({ titulo = 'O que saiu desta vez', unidade, valores, aoMudar, children }: {
  titulo?: string; unidade: Unidade; valores: ValoresProducao; aoMudar: (v: ValoresProducao) => void; children?: ReactNode;
}) {
  const hoje = diaLocal();
  const id = useId();
  const opcao = (modo: Modo, titulo: string, texto: string) => (
    <label className={`fab-opcao${valores.modo === modo ? ' ativa' : ''}`}>
      <input type="radio" name="fab-modo" checked={valores.modo === modo} onChange={() => aoMudar({ ...valores, modo })} />
      <strong>{titulo}</strong>{' '}
      <span>{texto}</span>
    </label>
  );
  return (
    <section className="fab-cartao" aria-labelledby="fab-saiu">
      <h4 id="fab-saiu">{titulo}</h4>
      <p className="fab-sub">Quanto saiu e até quando vale.</p>
      <p className="fab-rotulo" id="fab-modo">Esta quantidade</p>
      <div className="fab-opcoes" role="radiogroup" aria-labelledby="fab-modo">
        {opcao('agora', 'Produzi agora', 'Baixa os insumos')}
        {opcao('ja_tinha', 'Já tinha pronto', 'Não baixa nada')}
      </div>
      <div className="fab-campos">
        <div className="fab-campo">
          <label className="fab-rotulo" htmlFor={`${id}-qtd`}>Quantidade produzida</label>
          <span className="fab-com-unidade">
            <input id={`${id}-qtd`} inputMode="decimal" className="fab-numero" placeholder="0" value={valores.quantidade}
              onChange={(e) => aoMudar({ ...valores, quantidade: e.target.value })} />
            <span>{unidade}</span>
          </span>
        </div>
        <div className="fab-campo">
          <label className="fab-rotulo" htmlFor={`${id}-data`}>Data de fabricação</label>
          <span className="fab-com-unidade">
            <input id={`${id}-data`} type="date" max={hoje} value={valores.fabricadoEm}
              onChange={(e) => aoMudar({ ...valores, fabricadoEm: e.target.value })} />
            {valores.fabricadoEm === hoje && <span>Hoje</span>}
          </span>
        </div>
      </div>
      {children}
    </section>
  );
}

/** Rodapé de ação das telas de fabricar: a dica à esquerda, os botões à direita. */
export function RodapeFabricar({ dica, children }: { dica: string | null; children: ReactNode }) {
  return (
    <footer className="fab-rodape">
      <p className="fab-dica">{dica ?? ''}</p>
      <div className="fab-botoes">{children}</div>
    </footer>
  );
}

/**
 * Produzir de novo: só o passo Produção, para o próximo lote de um insumo com receita. O `producaoId` nasce uma vez
 * por abertura da tela e se repete na nova tentativa (repetir não produz duas vezes). Exige o operador (o Estoque pede o PIN).
 */
export function Produzir({ insumoId, restaurando, aoVoltar, aoConcluir }: {
  insumoId: string; restaurando: boolean; aoVoltar: () => void; aoConcluir: (recado: string) => void;
}) {
  usePagina('Produzir', aoVoltar);
  const [insumos, setInsumos] = useState<Map<string, Insumo> | null>(null);
  const [custos, setCustos] = useState<Map<string, number>>(new Map());
  const [valores, setValores] = useState<ValoresProducao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const producaoId = useRef(crypto.randomUUID());
  const ocupado = useRef(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([window.api.listarInsumos(), window.api.custosBase()]).then(([is, cs]) => {
      if (!vivo) return;
      const mapa = new Map(is.map((i) => [i.id, i]));
      setInsumos(mapa);
      setCustos(new Map(Object.entries(cs)));
      const i = mapa.get(insumoId);
      if (!i?.receita) setErro(i ? 'Insumo sem receita' : 'Insumo não encontrado');
      else setValores(producaoInicial(i.receita.rendimento));
    }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [insumoId]);

  const insumo = insumos?.get(insumoId);
  const receita = insumo?.receita;
  if (!insumos || !insumo || !receita || !valores) return erro ? <p className="erro" role="alert">{erro}</p> : null;

  const falta = faltaNaProducao(valores);
  async function produzir() {
    if (ocupado.current || restaurando || falta || !insumo || !insumos || !valores) return;
    ocupado.current = true;
    setSalvando(true);
    setErro(null);
    try {
      const r = await window.api.produzir({
        producaoId: producaoId.current, insumoId, quantidade: positivo(valores.quantidade), modo: valores.modo, fabricadoEm: valores.fabricadoEm,
      });
      aoConcluir(recadoDaProducao(insumo.nome, r, insumos));
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  }

  return (
    <div className="fab-pagina">
      <CabecaFabricar titulo="Produzir" subtitulo={`${insumo.nome} · rende ${fmtNum(receita.rendimento)} ${insumo.unidade}`} />
      <CartaoProducao unidade={insumo.unidade} valores={valores} aoMudar={setValores}>
        <CustoDaReceita receita={receita} unidade={insumo.unidade} insumos={insumos} custos={custos} />
      </CartaoProducao>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <RodapeFabricar dica={falta}>
        <button type="button" className="fab-secundario" onClick={aoVoltar}>Voltar</button>
        <button type="button" className="primario" disabled={restaurando || salvando || falta !== null} onClick={() => void produzir()}>
          {restaurando ? MSG_RESTAURANDO : 'Produzir'}
        </button>
      </RodapeFabricar>
    </div>
  );
}
