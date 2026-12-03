import { useId, useRef, useState } from 'react';
import {
  parseReais, somarDias, totalDosItens, validarLancamento, type FormaPagamentoCompra, type ItemFinanceiro, type NovoLancamento, type Parcela,
} from '@origem/core';
import { msgErro, num, reais } from '@origem/ui';
import { MSG_CAIXA_SO_HOJE, MSG_PAGO_NO_FUTURO } from '../../../../../shared/api';
import { semMoeda } from '../../compras/BlocoPagamento';
import { diaLocal } from '../../formato';
import {
  Cabeca, Campo, CampoFornecedor, EscolhaCategoria, ligarFornecedor, MSG_VALOR_DO_ITEM, PainelTotal, PilulaTipo, SelectForma, Traco, TRACOS_LANCAR, useDadosDoLancar, VoltarLink,
  type FornecedorEscolhido,
} from './comum';

interface LinhaItem { chave: number; descricao: string; quantidade: string; valor: string; categoria: string }
interface LinhaParcela { vencimento: string; valor: string }

let proxima = 0;
const novoItem = (categoria = ''): LinhaItem => ({ chave: proxima++, descricao: '', quantidade: '1', valor: '', categoria });

/** N parcelas: a primeira em `primeiro`, as outras a cada 30 dias; o total dividido igual e a sobra na última. */
export function parcelasIguais(totalCentavos: number, n: number, primeiro: string): LinhaParcela[] {
  const cada = Math.floor(totalCentavos / n);
  return Array.from({ length: n }, (_, k) => {
    const v = k === n - 1 ? totalCentavos - cada * (n - 1) : cada;
    return { vencimento: somarDias(primeiro, 30 * k), valor: v > 0 ? semMoeda(v) : '' };
  });
}

/** Quantidade e valor unitário do item, ou o que está errado nele. */
function lerItem(i: LinhaItem): Omit<ItemFinanceiro, 'descricao' | 'categoria'> | { erro: string } {
  const q = num(i.quantidade);
  if (i.quantidade.trim() === '' || !Number.isFinite(q) || q <= 0) return { erro: 'Quantidade inválida' };
  if (i.valor.trim() === '') return { erro: MSG_VALOR_DO_ITEM };
  const v = parseReais(i.valor);
  if (v === null || v < 0) return { erro: 'Valor inválido' };
  if (v === 0) return { erro: MSG_VALOR_DO_ITEM };
  return { quantidade: q, valorUnitarioCentavos: v };
}

const totalDaLinha = (i: LinhaItem): number => {
  const v = lerItem(i);
  return 'erro' in v ? 0 : Math.round(v.quantidade * v.valorUnitarioCentavos);
};

/**
 * "Confira e lance" do A pagar e do Pago (print 4): fornecedor (cadastrado ou digitado), forma, emissão, "Vence em"
 * (A pagar) ou "Pago em" (Pago, até hoje), Uma vez só | Parcelado (só A pagar), observação, a categoria de tudo, os
 * itens com a categoria de cada um e o painel TOTAL. Lança tudo numa chamada (um lançamento por categoria, no main);
 * o `lancamentoId` nasce com a tela, então tentar de novo não lança duas vezes.
 */
export function ConfiraAPagar({ natureza, aoTrocar, aoVoltar, aoLancado }: {
  natureza: 'a_pagar' | 'pago'; aoTrocar: () => void; aoVoltar: () => void; aoLancado: (quantos: number) => void;
}) {
  const pago = natureza === 'pago';
  const { fornecedores, categorias, criarCategoria, erro: erroDados } = useDadosDoLancar();
  const [fornecedor, setFornecedor] = useState<FornecedorEscolhido>({ id: null, nome: '' });
  const [forma, setForma] = useState<FormaPagamentoCompra>('dinheiro');
  const [emitidoEm, setEmitidoEm] = useState(diaLocal());
  const [data, setData] = useState(diaLocal());
  const [parcelado, setParcelado] = useState(false);
  const [numero, setNumero] = useState('2');
  /** null: as parcelas seguem o total, o número e o vencimento; mexeu numa, ficam como o dono deixou */
  const [editadas, setEditadas] = useState<LinhaParcela[] | null>(null);
  const [observacao, setObservacao] = useState('');
  const [categoriaDeTudo, setCategoriaDeTudo] = useState('');
  const [itens, setItens] = useState<LinhaItem[]>(() => [novoItem()]);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lancamentoId = useRef(crypto.randomUUID());
  const ids = { fornecedor: useId(), forma: useId(), emissao: useId(), data: useId(), numero: useId(), obs: useId(), tudo: useId() };

  const totalCentavos = itens.reduce((t, i) => t + totalDaLinha(i), 0);
  const n = Number(numero);
  const numeroOk = /^\d+$/.test(numero.trim()) && n >= 2 && n <= 60;
  const parcelas = !parcelado || pago ? [] : editadas ?? (numeroOk ? parcelasIguais(totalCentavos, n, data) : []);

  const mudarItem = (chave: number, m: Partial<LinhaItem>) => setItens((is) => is.map((i) => (i.chave === chave ? { ...i, ...m } : i)));
  const mudarParcela = (k: number, m: Partial<LinhaParcela>) => setEditadas(parcelas.map((p, j) => (j === k ? { ...p, ...m } : p)));
  const mudarCategoriaDeTudo = (c: string) => {
    setCategoriaDeTudo(c);
    if (c !== '') setItens((is) => is.map((i) => ({ ...i, categoria: c })));
  };

  function montar(): NovoLancamento | { pendencia: string } {
    if (itens.length === 0) return { pendencia: 'Adicione um item.' };
    const prontos: ItemFinanceiro[] = [];
    for (const i of itens) {
      if (i.descricao.trim() === '') return { pendencia: 'Informe o que é cada item.' };
      const v = lerItem(i);
      if ('erro' in v) return { pendencia: v.erro };
      prontos.push({ descricao: i.descricao.trim(), ...v, categoria: i.categoria });
    }
    const total = totalDosItens(prontos);
    if (total <= 0) return { pendencia: 'O total precisa ser maior que zero.' };
    if (prontos.some((i) => i.categoria.trim() === '')) return { pendencia: 'Escolha a categoria de todos os itens.' };
    const base = {
      lancamentoId: lancamentoId.current, ...ligarFornecedor(fornecedor, fornecedores), forma, emitidoEm,
      observacao: observacao.trim(), itens: prontos,
    };
    let l: NovoLancamento;
    if (pago) {
      if (data > diaLocal()) return { pendencia: MSG_PAGO_NO_FUTURO };
      if (forma === 'dinheiro_caixa' && data !== diaLocal()) return { pendencia: MSG_CAIXA_SO_HOJE };
      l = { ...base, natureza: 'pago', pagoEm: data };
    } else {
      let ps: Parcela[];
      if (!parcelado) ps = [{ numero: 1, vencimento: data, valorCentavos: total }];
      else {
        if (!numeroOk) return { pendencia: 'Informe o número de parcelas (de 2 a 60).' };
        ps = [];
        for (const [k, p] of parcelas.entries()) {
          const v = parseReais(p.valor);
          if (v === null || v <= 0) return { pendencia: `Valor inválido na parcela ${k + 1}` };
          ps.push({ numero: k + 1, vencimento: p.vencimento, valorCentavos: v });
        }
      }
      l = { ...base, natureza: 'a_pagar', parcelas: ps };
    }
    try {
      validarLancamento(l);
    } catch (e) {
      return { pendencia: msgErro(e) };
    }
    return l;
  }

  const pronto = montar();

  async function lancar() {
    if (ocupado || 'pendencia' in pronto) return;
    setOcupado(true);
    setErro(null);
    try {
      const r = await window.api.lancarFinanceiro(pronto);
      aoLancado(r.lancamentos.length);
    } catch (e) {
      setErro(msgErro(e));
      setOcupado(false);
    }
  }

  return (
    <div className="lan">
      <VoltarLink aoVoltar={aoVoltar} />
      <Cabeca titulo="Confira e lance" texto="Confira os valores e diga a categoria. Um lançamento por categoria." />
      <div><PilulaTipo tipo={natureza} aoTrocar={aoTrocar} /></div>
      {erroDados && <p className="erro" role="alert">{erroDados}</p>}

      <div className="lan-confira">
        <div className="lan-coluna">
          <section className="lan-bloco">
            <div className="lan-grade">
              <Campo rotulo="Fornecedor" para={ids.fornecedor}>
                <CampoFornecedor id={ids.fornecedor} valor={fornecedor} fornecedores={fornecedores} aoMudar={setFornecedor} />
              </Campo>
              <Campo rotulo="Forma de pagamento" para={ids.forma}>
                <SelectForma id={ids.forma} valor={forma} aoMudar={setForma} comCaixa={pago && data === diaLocal()} />
              </Campo>
              <Campo rotulo="Data de emissão" para={ids.emissao}>
                <input id={ids.emissao} type="date" value={emitidoEm} onChange={(e) => setEmitidoEm(e.target.value)} />
              </Campo>
              {pago ? (
                <Campo rotulo="Pago em" para={ids.data}>
                  <input id={ids.data} type="date" max={diaLocal()} value={data} onChange={(e) => {
                    setData(e.target.value);
                    if (e.target.value !== diaLocal() && forma === 'dinheiro_caixa') setForma('dinheiro');
                  }} />
                </Campo>
              ) : (
                <Campo rotulo="Vence em" para={ids.data} nota="É nesta data que o aviso chega.">
                  <input id={ids.data} type="date" value={data} onChange={(e) => { setData(e.target.value); setEditadas(null); }} />
                </Campo>
              )}
            </div>

            {!pago && (
              <div className="lan-campo">
                <span className="lan-rotulo">Em quantas vezes</span>
                <div className="lan-alternador">
                  <button type="button" aria-pressed={!parcelado} className={!parcelado ? 'ativa' : ''} onClick={() => setParcelado(false)}>Uma vez só</button>
                  <button type="button" aria-pressed={parcelado} className={parcelado ? 'ativa' : ''} onClick={() => setParcelado(true)}>Parcelado</button>
                </div>
                {parcelado && (
                  <div className="lan-parcelas">
                    <label className="lan-numero">
                      <span className="lan-rotulo">Número de parcelas</span>
                      <input id={ids.numero} type="number" min={2} max={60} inputMode="numeric" value={numero}
                        onChange={(e) => { setNumero(e.target.value); setEditadas(null); }} />
                    </label>
                    <ul>
                      {parcelas.map((p, k) => (
                        <li key={k} className="lan-parcela">
                          <span className="lan-parcela-numero">{`${k + 1}ª`}</span>
                          <input type="date" aria-label={`Vencimento da parcela ${k + 1}`} value={p.vencimento}
                            onChange={(e) => mudarParcela(k, { vencimento: e.target.value })} />
                          <span className="lan-dinheiro">
                            <span aria-hidden="true">R$</span>
                            <input type="text" inputMode="decimal" aria-label={`Valor da parcela ${k + 1}`} placeholder="0,00" value={p.valor}
                              onChange={(e) => mudarParcela(k, { valor: e.target.value })} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <Campo rotulo="Observação" para={ids.obs}>
              <textarea id={ids.obs} rows={3} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
            </Campo>
          </section>

          <section className="lan-bloco">
            <Campo rotulo="Categoria de tudo" para={ids.tudo} nota="Marca todos os itens de uma vez. Dá para trocar um ou outro abaixo.">
              <EscolhaCategoria id={ids.tudo} valor={categoriaDeTudo} categorias={categorias} vazio="Escolha a categoria"
                aoMudar={mudarCategoriaDeTudo} aoCriar={criarCategoria} />
            </Campo>
          </section>

          <section className="lan-bloco lan-itens" aria-label="Itens">
            <div className="lan-itens-cabeca">
              <strong>{`Itens (${itens.length})`}</strong>
              <button type="button" onClick={() => setItens((is) => [...is, novoItem(categoriaDeTudo)])}>
                <Traco d={TRACOS_LANCAR.mais} />Adicionar item
              </button>
            </div>
            <ul>
              {itens.map((i, k) => (
                <li key={i.chave} className="lan-item" aria-label={`Item ${k + 1}`}>
                  <div className="lan-item-linha">
                    <input type="text" aria-label="O que é" placeholder="O que é" value={i.descricao}
                      onChange={(e) => mudarItem(i.chave, { descricao: e.target.value })} />
                    <input type="text" inputMode="decimal" aria-label="Quantidade" className="lan-qtd" value={i.quantidade}
                      onChange={(e) => mudarItem(i.chave, { quantidade: e.target.value })} />
                    <span className="lan-dinheiro">
                      <span aria-hidden="true">R$</span>
                      <input type="text" inputMode="decimal" aria-label="Valor unitário" placeholder="0,00" value={i.valor}
                        onChange={(e) => mudarItem(i.chave, { valor: e.target.value })} />
                    </span>
                    <output className="lan-dinheiro lan-item-total" aria-label="Total do item">{reais(totalDaLinha(i))}</output>
                    <button type="button" className="lan-lixeira" aria-label={`Tirar o item ${k + 1}`}
                      onClick={() => setItens((is) => is.filter((x) => x.chave !== i.chave))}>
                      <Traco d={TRACOS_LANCAR.lixeira} />
                    </button>
                  </div>
                  <EscolhaCategoria rotulo="Categoria do item" valor={i.categoria} categorias={categorias} vazio="Sem categoria"
                    aoMudar={(c) => mudarItem(i.chave, { categoria: c })} aoCriar={criarCategoria} />
                </li>
              ))}
            </ul>
          </section>
        </div>

        <PainelTotal totalTexto={reais(totalCentavos)} botao={pago ? 'Lançar em Pagos' : 'Lançar em A pagar'}
          pendencia={'pendencia' in pronto ? pronto.pendencia : null} erro={erro} ocupado={ocupado} aoLancar={() => void lancar()} />
      </div>
    </div>
  );
}
