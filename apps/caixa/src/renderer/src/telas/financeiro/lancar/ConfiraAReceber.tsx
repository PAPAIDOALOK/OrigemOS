import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CATEGORIA_VENDAS, createMenuSearch, MSG_PRODUTO_NAO_LANCA, parseReais, produtoLancaNoFinanceiro, somarMeses, validarLancamento,
  vencimentoNoMes, type ComprovanteLancamento, type ItemFinanceiro, type NovoLancamento, type Parcela, type Produto,
} from '@origem/core';
import { BuscaProdutos, msgErro, reais } from '@origem/ui';
import { ParaQuemFicaAConta } from '../../clientes/ParaQuemFicaAConta';
import { semMoeda } from '../../compras/BlocoPagamento';
import { diaLocal } from '../../formato';
import { produtoDoCodigo } from '../../pdv/AreaVenda';
import { Cabeca, Campo, EscolhaCategoria, MSG_VALOR_DO_ITEM, PainelTotal, PilulaTipo, Traco, TRACOS_LANCAR, useDadosDoLancar, VoltarLink } from './comum';

/** Linha do "O que ela está levando": produto do estoque (preço do balcão) ou valor avulso (o que é e quanto). */
type Linha =
  | { chave: number; tipo: 'produto'; produto: Produto; quantidade: string }
  | { chave: number; tipo: 'avulso'; descricao: string; valor: string };
interface LinhaParcela { vencimento: string; valor: string }

let proxima = 0;

/** As duas chaves do comprovante, lembradas neste aparelho (padrão: as duas ligadas, como no print). */
export const CHAVE_COMPROVANTE = 'origem.financeiro.comprovante';
function lerComprovante(): ComprovanteLancamento {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_COMPROVANTE) ?? 'null') as Partial<ComprovanteLancamento> | null;
    return { imprimir: v?.imprimir !== false, duasVias: v?.duasVias !== false };
  } catch {
    return { imprimir: true, duasVias: true };
  }
}

const PRAZOS = [7, 15, 30] as const;
const emDias = (n: number): string => diaLocal(-n);
/** "02/01/2027" a partir de AAAA-MM-DD */
const dataLonga = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** N parcelas mensais: a primeira em `primeiro`, as outras no mesmo dia dos meses seguintes; o total dividido igual, a sobra na última. */
export function parcelasMensais(totalCentavos: number, n: number, primeiro: string): LinhaParcela[] {
  const cada = Math.floor(totalCentavos / n);
  const dia = Number(primeiro.slice(8, 10));
  return Array.from({ length: n }, (_, k) => {
    const v = k === n - 1 ? totalCentavos - cada * (n - 1) : cada;
    return { vencimento: vencimentoNoMes(somarMeses(primeiro.slice(0, 7), k), dia), valor: v > 0 ? semMoeda(v) : '' };
  });
}

/** O item da linha, ou o que falta nela. */
function lerLinha(l: Linha, categoria: string): ItemFinanceiro | { erro: string } {
  if (l.tipo === 'produto') {
    const q = Number(l.quantidade.trim());
    if (!/^\d+$/.test(l.quantidade.trim()) || q < 1) return { erro: 'Quantidade inválida' };
    return { descricao: l.produto.nome, quantidade: q, valorUnitarioCentavos: l.produto.precoCentavos, categoria, produtoId: l.produto.id };
  }
  if (l.descricao.trim() === '') return { erro: 'Informe o que é cada item.' };
  if (l.valor.trim() === '') return { erro: MSG_VALOR_DO_ITEM };
  const v = parseReais(l.valor);
  if (v === null || v < 0) return { erro: 'Valor inválido' };
  if (v === 0) return { erro: MSG_VALOR_DO_ITEM };
  return { descricao: l.descricao.trim(), quantidade: 1, valorUnitarioCentavos: v, categoria };
}

const totalDaLinha = (l: Linha): number => {
  const i = lerLinha(l, CATEGORIA_VENDAS);
  return 'erro' in i ? 0 : Math.round(i.quantidade * i.valorUnitarioCentavos);
};

/** A chave liga/desliga do print (título, texto e o botão à direita). */
function Chave({ titulo, texto, ligada, desligada = false, aoMudar }: {
  titulo: string; texto: string; ligada: boolean; desligada?: boolean; aoMudar: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="lan-chave">
      <div>
        <strong id={id}>{titulo}</strong>
        <p className="lan-nota">{texto}</p>
      </div>
      <button type="button" role="switch" aria-checked={ligada} aria-labelledby={id} disabled={desligada}
        className={`lan-interruptor${ligada ? ' ligado' : ''}`} onClick={() => aoMudar(!ligada)}>
        <span />
      </button>
    </div>
  );
}

/**
 * "Confira e lance" do A receber (print 1): o que ela está levando (a busca/bipe do PDV, preço do balcão; produto que
 * a baixa recusa fica de fora com a mesma mensagem; `Valor avulso`), quem vai pagar (o Vincular cliente do Caixa),
 * prazo (7/15/30 dias e a data; Uma vez só | Parcelado mensal), categoria ("Vendas") e observação, as chaves do
 * comprovante (lembradas neste aparelho) e o painel TOTAL. Lança (o `lancamentoId` nasce com a tela: tentar de novo não
 * lança duas vezes) e, com a chave ligada, põe o comprovante na fila do caixa; se a fila falhar o lançamento fica e
 * `aoLancado` recebe o aviso.
 */
export function ConfiraAReceber({ aoTrocar, aoVoltar, aoLancado }: {
  aoTrocar: () => void; aoVoltar: () => void; aoLancado: (aviso?: string) => void;
}) {
  const { categorias, criarCategoria, erro: erroDados } = useDadosDoLancar();
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [texto, setTexto] = useState('');
  const [erroBusca, setErroBusca] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [cliente, setCliente] = useState<{ id: string; nome: string } | null>(null);
  const [janelaCliente, setJanelaCliente] = useState(false);
  const [erroCliente, setErroCliente] = useState<string | null>(null);
  const [data, setData] = useState(() => emDias(30));
  const [parcelado, setParcelado] = useState(false);
  const [numero, setNumero] = useState('2');
  /** null: as parcelas seguem o total, o número e a data; mexeu numa, ficam como o dono deixou */
  const [editadas, setEditadas] = useState<LinhaParcela[] | null>(null);
  const [categoria, setCategoria] = useState(CATEGORIA_VENDAS);
  const [observacao, setObservacao] = useState('');
  const [comprovante, setComprovante] = useState(lerComprovante);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lancamentoId = useRef(crypto.randomUUID());
  const ids = { data: useId(), numero: useId(), categoria: useId(), obs: useId() };

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.listarProdutos())
      .then((ps) => { if (vivo) setProdutos(ps.filter((p) => p.ativo)); }, (e: unknown) => { if (vivo) setErroBusca(msgErro(e)); });
    return () => { vivo = false; };
  }, []);
  /** a mesma busca do Catálogo do PDV, para o Enter lançar quando só um produto aparece */
  const buscaCatalogo = useMemo(() => {
    const porCategoria = new Map<string, Produto[]>();
    for (const p of produtos) porCategoria.set(p.categoria, [...(porCategoria.get(p.categoria) ?? []), p]);
    return createMenuSearch([...porCategoria].map(([name, items]) => ({ name, items })), { mode: 'pdv', fields: { name: 'nome', code: 'codigo' } });
  }, [produtos]);

  const mudarComprovante = (c: ComprovanteLancamento) => {
    setComprovante(c);
    try { localStorage.setItem(CHAVE_COMPROVANTE, JSON.stringify(c)); } catch { /* sem Storage */ }
  };

  function adicionar(p: Produto) {
    setErroBusca(null);
    if (!produtoLancaNoFinanceiro(p)) { setErroBusca(MSG_PRODUTO_NAO_LANCA); return; }
    setTexto('');
    setLinhas((ls) => {
      const ja = ls.find((l) => l.tipo === 'produto' && l.produto.id === p.id);
      if (!ja || ja.tipo !== 'produto') return [...ls, { chave: proxima++, tipo: 'produto', produto: p, quantidade: '1' }];
      const q = Number(ja.quantidade);
      return ls.map((l) => (l === ja ? { ...ja, quantidade: String(Number.isFinite(q) ? q + 1 : 1) } : l));
    });
  }

  /** Enter na busca: o código exato (bipe); senão, o produto se só um aparece */
  function bipar() {
    if (texto.trim() === '') return;
    const exato = produtoDoCodigo(produtos, texto);
    if (exato) { adicionar(exato); return; }
    const achados = buscaCatalogo.search(texto).categories.flatMap((c) => c.items as Produto[]);
    if (achados.length === 1) adicionar(achados[0]!);
    else if (achados.length === 0) setErroBusca('Produto não encontrado');
  }

  const mudarLinha = (chave: number, m: Partial<{ quantidade: string; descricao: string; valor: string }>) =>
    setLinhas((ls) => ls.map((l) => (l.chave === chave ? ({ ...l, ...m } as Linha) : l)));

  async function vincular(id: string) {
    setErroCliente(null);
    try {
      const c = (await window.api.listarClientes()).find((x) => x.id === id);
      setCliente({ id, nome: c?.nome ?? 'Cliente' });
      setJanelaCliente(false);
    } catch (e) {
      setErroCliente(msgErro(e));
    }
  }

  const totalCentavos = linhas.reduce((t, l) => t + totalDaLinha(l), 0);
  const n = Number(numero);
  const numeroOk = /^\d+$/.test(numero.trim()) && n >= 2 && n <= 60;
  const dataOk = /^\d{4}-\d{2}-\d{2}$/.test(data);
  const parcelas = !parcelado ? [] : editadas ?? (numeroOk && dataOk ? parcelasMensais(totalCentavos, n, data) : []);
  const mudarParcela = (k: number, m: Partial<LinhaParcela>) => setEditadas(parcelas.map((p, j) => (j === k ? { ...p, ...m } : p)));

  function montar(): NovoLancamento | { pendencia: string } {
    if (linhas.length === 0) return { pendencia: 'Adicione um produto ou um valor avulso.' };
    if (categoria.trim() === '') return { pendencia: 'Escolha a categoria' };
    const itens: ItemFinanceiro[] = [];
    for (const l of linhas) {
      const i = lerLinha(l, categoria);
      if ('erro' in i) return { pendencia: i.erro };
      itens.push(i);
    }
    if (!dataOk) return { pendencia: 'Informe a data do recebimento.' };
    let ps: Parcela[];
    if (!parcelado) ps = [{ numero: 1, vencimento: data, valorCentavos: totalCentavos }];
    else {
      if (!numeroOk) return { pendencia: 'Informe o número de parcelas (de 2 a 60).' };
      ps = [];
      for (const [k, p] of parcelas.entries()) {
        const v = parseReais(p.valor);
        if (v === null || v <= 0) return { pendencia: `Valor inválido na parcela ${k + 1}` };
        ps.push({ numero: k + 1, vencimento: p.vencimento, valorCentavos: v });
      }
    }
    const l: NovoLancamento = {
      lancamentoId: lancamentoId.current, natureza: 'a_receber', clienteId: cliente?.id ?? null, emitidoEm: diaLocal(),
      observacao: observacao.trim(), itens, parcelas: ps, comprovante,
    };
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
    let r: Awaited<ReturnType<typeof window.api.lancarFinanceiro>>;
    try {
      r = await window.api.lancarFinanceiro(pronto);
    } catch (e) {
      setErro(msgErro(e));
      setOcupado(false);
      return;
    }
    let aviso: string | undefined;
    if (pronto.comprovante?.imprimir) {
      try {
        await window.api.imprimirComprovanteAReceber(r.lancamentos[0]?.lancamentoId ?? pronto.lancamentoId, pronto.comprovante.duasVias);
      } catch (e) {
        aviso = `O comprovante não foi para a impressora: ${msgErro(e)}`;
      }
    }
    aoLancado(aviso);
  }

  const quantasLinhas = linhas.length;
  const resumo = [
    ['Itens', quantasLinhas === 0 ? 'nenhum' : quantasLinhas === 1 ? '1 item' : `${quantasLinhas} itens`],
    ['Cliente', cliente?.nome ?? 'sem cliente'],
    ['Prazo', parcelado ? `${numeroOk ? n : '?'} vezes` : `Uma vez só · ${dataOk ? dataLonga(data) : '—'}`],
    ['Comprovante', !comprovante.imprimir ? 'não imprime' : comprovante.duasVias ? '2 vias' : '1 via'],
  ] as const;
  const achando = texto.trim() !== '' && !/^\d+$/.test(texto.trim());

  return (
    <div className="lan">
      <VoltarLink aoVoltar={aoVoltar} />
      <Cabeca titulo="Confira e lance" texto="Como no Caixa: o que ela leva, quem paga, quanto e quando." />
      <div><PilulaTipo tipo="a_receber" aoTrocar={aoTrocar} /></div>
      {erroDados && <p className="erro" role="alert">{erroDados}</p>}

      <div className="lan-confira">
        <div className="lan-coluna">
          <section className="lan-bloco" aria-label="O que ela está levando">
            <header className="lan-bloco-cabeca">
              <h3>O que ela está levando</h3>
              <p>Produto do estoque baixa o estoque e conta como venda, igual ao Caixa. O avulso é só o valor: serviço, frete, o que você combinar.</p>
            </header>
            <div className="lan-busca">
              <span className="lan-busca-campo">
                <Traco d={TRACOS_LANCAR.lupa} />
                <input type="text" aria-label="Buscar produto ou bipar" placeholder="Buscar produto ou bipar" autoComplete="off" autoFocus
                  value={texto} onChange={(e) => { setTexto(e.target.value); setErroBusca(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); bipar(); } }} />
              </span>
              {achando && (
                <div className="lan-sugestoes lan-produtos">
                  <BuscaProdutos produtos={produtos} consulta={texto} aoEscolher={adicionar} />
                </div>
              )}
            </div>
            {erroBusca && <p className="erro" role="alert">{erroBusca}</p>}
            {linhas.length > 0 && (
              <ul className="lan-levando">
                {linhas.map((l, k) => (l.tipo === 'produto' ? (
                  <li key={l.chave} className="lan-levando-linha" aria-label={l.produto.nome}>
                    <span className="lan-levando-nome">{l.produto.nome}</span>
                    <input type="text" inputMode="numeric" aria-label="Quantidade" className="lan-qtd" value={l.quantidade}
                      onChange={(e) => mudarLinha(l.chave, { quantidade: e.target.value })} />
                    <output className="lan-dinheiro lan-preco" aria-label="Preço">{reais(l.produto.precoCentavos)}</output>
                    <output className="lan-dinheiro lan-item-total" aria-label="Total do item">{reais(totalDaLinha(l))}</output>
                    <button type="button" className="lan-lixeira" aria-label={`Tirar ${l.produto.nome}`}
                      onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                      <Traco d={TRACOS_LANCAR.lixeira} />
                    </button>
                  </li>
                ) : (
                  <li key={l.chave} className="lan-levando-linha lan-levando-avulso" aria-label={`Avulso ${linhas.slice(0, k + 1).filter((x) => x.tipo === 'avulso').length}`}>
                    <input type="text" aria-label="O que é" placeholder="O que é" autoFocus value={l.descricao}
                      onChange={(e) => mudarLinha(l.chave, { descricao: e.target.value })} />
                    <span className="lan-dinheiro">
                      <span aria-hidden="true">R$</span>
                      <input type="text" inputMode="decimal" aria-label="Valor" placeholder="0,00" value={l.valor}
                        onChange={(e) => mudarLinha(l.chave, { valor: e.target.value })} />
                    </span>
                    <button type="button" className="lan-lixeira" aria-label={`Tirar ${l.descricao.trim() || 'o avulso'}`}
                      onClick={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))}>
                      <Traco d={TRACOS_LANCAR.lixeira} />
                    </button>
                  </li>
                )))}
              </ul>
            )}
            <div className="lan-avulso">
              <button type="button" onClick={() => setLinhas((ls) => [...ls, { chave: proxima++, tipo: 'avulso', descricao: '', valor: '' }])}>
                <Traco d={TRACOS_LANCAR.mais} />Valor avulso
              </button>
              <p className="lan-nota">Só valor avulso, sem produto, é o lançamento de hoje: o que é e quanto.</p>
            </div>
          </section>

          <section className="lan-bloco" aria-label="Quem vai pagar">
            <header className="lan-bloco-cabeca">
              <h3>Quem vai pagar</h3>
              <p>O mesmo Vincular cliente do Caixa: busca por nome, telefone ou CPF, e cadastra na hora.</p>
            </header>
            <div className="lan-campo">
              <span className="lan-rotulo">Cliente</span>
              {cliente ? (
                <div className="lan-cliente">
                  <Traco d={TRACOS_LANCAR.pessoa} />
                  <strong>{cliente.nome}</strong>
                  <button type="button" onClick={() => setJanelaCliente(true)}>Trocar</button>
                  <button type="button" className="lan-lixeira" aria-label="Tirar o cliente" onClick={() => setCliente(null)}>
                    <Traco d={TRACOS_LANCAR.fechar} />
                  </button>
                </div>
              ) : (
                <button type="button" className="lan-vincular" onClick={() => setJanelaCliente(true)}>
                  <Traco d={TRACOS_LANCAR.pessoa} />Vincular cliente
                </button>
              )}
              <p className="lan-nota">Com cliente, vira uma venda a prazo no nome dele, com Cobrar no WhatsApp e o histórico no perfil. Sem cliente, fica em Outros a receber, como hoje.</p>
            </div>
          </section>

          <section className="lan-bloco" aria-label="Prazo">
            <header className="lan-bloco-cabeca">
              <h3>Prazo</h3>
              <p>Quando vence, e se é de uma vez ou parcelado.</p>
            </header>
            <div className="lan-campo">
              <label className="lan-rotulo" htmlFor={ids.data}>Receber em</label>
              <div className="lan-chips">
                {PRAZOS.map((d) => {
                  const ativo = data === emDias(d);
                  return (
                    <button key={d} type="button" aria-pressed={ativo} className={ativo ? 'ativa' : ''}
                      onClick={() => { setData(emDias(d)); setEditadas(null); }}>{`${d} dias`}</button>
                  );
                })}
              </div>
              <input id={ids.data} type="date" aria-label="Data do recebimento" value={data}
                onChange={(e) => { setData(e.target.value); setEditadas(null); }} />
            </div>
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
          </section>

          <section className="lan-bloco" aria-label="Categoria e observação">
            <header className="lan-bloco-cabeca"><h3>Categoria e observação</h3></header>
            <div className="lan-grade">
              <Campo rotulo="Categoria" para={ids.categoria}>
                <EscolhaCategoria id={ids.categoria} valor={categoria} categorias={categorias} vazio="Sem categoria"
                  aoMudar={setCategoria} aoCriar={criarCategoria} />
              </Campo>
              <Campo rotulo="Observação" para={ids.obs}>
                <textarea id={ids.obs} rows={3} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
              </Campo>
            </div>
          </section>

          <section className="lan-bloco" aria-label="Comprovante">
            <header className="lan-bloco-cabeca"><h3>Comprovante</h3></header>
            <Chave titulo="Imprimir o comprovante ao lançar" ligada={comprovante.imprimir}
              texto="O cupom da venda, com os itens e o bloco A prazo, igual ao do Caixa. Dá para tirar de novo depois, no A receber."
              aoMudar={(v) => mudarComprovante({ ...comprovante, imprimir: v })} />
            <Chave titulo="2 vias, uma para o cliente assinar" ligada={comprovante.duasVias} desligada={!comprovante.imprimir}
              texto="A 1ª via fica com a loja, assinada. A 2ª vai com o cliente. As duas chaves lembram a última escolha neste aparelho."
              aoMudar={(v) => mudarComprovante({ ...comprovante, duasVias: v })} />
          </section>
        </div>

        <PainelTotal totalTexto={reais(totalCentavos)} botao={comprovante.imprimir ? 'Lançar e imprimir' : 'Lançar'}
          icone={comprovante.imprimir ? TRACOS_LANCAR.imprimir : TRACOS_LANCAR.salvar} linhas={resumo}
          rodape={cliente ? null : 'Sem cliente, entra em Outros a receber, como o lançamento de hoje.'}
          pendencia={'pendencia' in pronto ? pronto.pendencia : null} erro={erro} ocupado={ocupado} aoLancar={() => void lancar()} />
      </div>

      {janelaCliente && (
        <ParaQuemFicaAConta somenteCliente ocupado={false} erro={erroCliente}
          aoEscolher={(d) => { if (d.tipo === 'cliente' && d.id) void vincular(d.id); }}
          aoFechar={() => { setJanelaCliente(false); setErroCliente(null); }} />
      )}
    </div>
  );
}
