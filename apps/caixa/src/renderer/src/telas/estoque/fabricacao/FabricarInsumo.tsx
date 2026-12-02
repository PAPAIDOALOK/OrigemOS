import { useEffect, useId, useRef, useState } from 'react';
import type { Insumo, ReceitaInsumo, Tarja, Unidade } from '@origem/core';
import { MSG_RESTAURANDO } from '../../../../../shared/api';
import { usePagina } from '../../../casca/navegacao';
import { msgErro, num } from '../../formato';
import {
  CabecaFabricar, CartaoProducao, CustoDaReceita, dec, faltaNaProducao, positivo, producaoInicial, recadoDaProducao, RodapeFabricar,
  type ValoresProducao,
} from './Produzir';
import { CartaoTarjas, componentesDe, Icone, Ingredientes, Passos, quantidadesDe, tarjasEmOrdem, type Linha } from './Receita';
import './fabricacao.css';

const PASSOS = ['O insumo e a receita', 'Produção'] as const;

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
  const [tarjas, setTarjas] = useState<ReadonlySet<Tarja>>(new Set());
  const [producao, setProducao] = useState<ValoresProducao>(() => ({ ...producaoInicial(0), quantidade: '' }));
  const [minimo, setMinimo] = useState('');
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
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
  const qtds = quantidadesDe(linhas);
  const falta1 = !nome.trim() ? 'Dê um nome ao insumo'
    : Number.isNaN(rend) ? 'Informe quanto esta produção rende'
    : linhas.length === 0 ? 'Adicione um ingrediente'
    : qtds.some(Number.isNaN) ? 'Informe a quantidade de cada ingrediente' : null;
  const minimoNum = minimo.trim() === '' ? 0 : num(minimo);
  const falta2 = faltaNaProducao(producao) ?? (Number.isFinite(minimoNum) && minimoNum >= 0 ? null : 'Aviso de reposição inválido');
  // o custo conta só as linhas já com quantidade
  const receita: ReceitaInsumo = { componentes: componentesDe(linhas), rendimento: Number.isNaN(rend) ? 0 : rend };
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
        receita, tarjas: tarjasEmOrdem(tarjas),
      };
      await window.api.salvarInsumo(insumo);
      const r = await window.api.produzir({
        producaoId: producaoId.current, insumoId: insumo.id, quantidade: positivo(producao.quantidade), modo: producao.modo, fabricadoEm: producao.fabricadoEm,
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
    <div className="fab-pagina" ref={pagina}>
      <CabecaFabricar titulo="Fabricar insumo" subtitulo="Etapa da produção. Não vai para a vitrine." />
      <Passos passos={PASSOS} atual={passo} />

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
            <Ingredientes linhas={linhas} aoMudar={setLinhas} insumos={insumos} custos={custos}>
              {receita.componentes.length > 0 && receita.rendimento > 0 && (
                <CustoDaReceita receita={receita} unidade={unidade} insumos={insumos} custos={custos} />
              )}
            </Ingredientes>
          </section>

          <CartaoTarjas titulo="Tarjas do insumo" sub="O que a receita garante. Marcada fica verde." marcadas={tarjas} aoMudar={setTarjas} />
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
