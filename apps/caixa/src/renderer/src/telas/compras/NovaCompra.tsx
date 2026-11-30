import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  parseReais, totalDaCompra, validarCompra, type Aviso, type Fornecedor, type Insumo, type ItemCompra, type NotaLida,
} from '@origem/core';
import type { CodigoInsumo, LancamentoCompra } from '@origem/db';
import { fmtNum, msgErro, num, reais } from '@origem/ui';
import { MSG_RESTAURANDO } from '../../../../shared/api';
import { FormFornecedor } from '../fornecedores/FormFornecedor';
import { diaLocal } from '../Posicao';
import { InsumoNovo } from './InsumoNovo';
import { PerguntaCodigo } from './PerguntaCodigo';
import { BlocoPagamento, pagamentoDaNota, pagamentoInicial, paraCompra, type EstadoPagamento } from './BlocoPagamento';
import './compras.css';

/** O que `conferirNota` devolve: a nota lida e o que o caixa já sabe dela. */
export interface Conferencia {
  nota: NotaLida; fornecedor: Fornecedor | null; ligacoes: (CodigoInsumo | null)[]; jaLancadaEm: string | null;
}

interface Linha {
  chave: number;
  /** undefined: linha da nota ainda sem insumo; null: Não entra no estoque */
  insumoId: string | null | undefined;
  /** '' = unidade principal */
  embalagem: string;
  /** sem nota: o que o dono digita; na nota vêm fixos */
  quantidade: string; custo: string;
  descricao: string; codigoNota: string | null; ean: string | null;
  /** código bipado que o caixa ainda não conhecia: a ligação é aprendida ao lançar */
  aprenderEan: boolean;
  /** linha da nota: unidade comercial, quantidade e custo da nota e a ligação que já veio pronta */
  nota: { unidade: string; quantidade: number; custoCentavos: number; ligada: { insumoId: string | null; embalagem: string | null } | null } | null;
}

const NOVO = '__novo';
const FORA = '__fora';

const data = (dia: string): string => dia.slice(0, 10).split('-').reverse().join('/');
const semNbsp = (t: string) => t.replace(/ /g, ' ');
const unitarioFmt = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const rotuloUn = (i: Insumo): string => (i.tipo === 'garrafa' ? 'garrafa' : i.unidade);
const fatorDe = (i: Insumo | undefined, embalagem: string): number => i?.embalagens.find((e) => e.nome === embalagem)?.fator ?? 1;
const plural = (n: number, um: string, varios: string): string => `${fmtNum(n)} ${n === 1 ? um : varios}`;

let proxima = 0;

/** Linha da nota, já com a ligação aprendida (se a embalagem dela ainda existir no insumo). */
function linhaDaNota(item: NotaLida['itens'][number], ligada: CodigoInsumo | null, insumos: Map<string, Insumo>): Linha {
  let insumoId: Linha['insumoId'];
  let embalagem = '';
  if (ligada && (ligada.insumoId === null || insumos.has(ligada.insumoId))) {
    insumoId = ligada.insumoId;
    const ins = ligada.insumoId === null ? undefined : insumos.get(ligada.insumoId);
    embalagem = ins?.embalagens.some((e) => e.nome === ligada.embalagem) ? ligada.embalagem! : '';
  }
  return {
    chave: proxima++, insumoId, embalagem, quantidade: String(item.quantidade), custo: '', descricao: item.descricao,
    codigoNota: item.codigo, ean: item.ean, aprenderEan: false,
    nota: {
      unidade: item.unidade, quantidade: item.quantidade, custoCentavos: item.custoCentavos,
      ligada: ligada ? { insumoId: ligada.insumoId, embalagem: ligada.embalagem } : null,
    },
  };
}

/** Quantidade e custo de uma linha sem nota, ou o erro dela. */
function valoresDaLinha(l: Linha): { quantidade: number; custoCentavos: number } | { erro: string; campo: 'quantidade' | 'custo' } {
  if (l.nota) return { quantidade: l.nota.quantidade, custoCentavos: l.nota.custoCentavos };
  const q = num(l.quantidade);
  if (l.quantidade.trim() === '' || !Number.isFinite(q) || q <= 0) return { erro: 'Quantidade inválida', campo: 'quantidade' };
  if (l.custo.trim() === '') return { erro: 'Informe o custo total', campo: 'custo' };
  const c = parseReais(l.custo);
  if (c === null || c < 0) return { erro: 'Valor inválido', campo: 'custo' };
  return { quantidade: q, custoCentavos: c };
}

/**
 * Nova compra sem nota (print compras-sem-nota) e a conferência da nota (`nota`): fornecedor, linhas com insumo,
 * embalagem, quantidade e custo total (unitário calculado, como a Entrada antiga), pagamento e o rodapé com o total.
 * O `compraId` nasce com a tela e fica o mesmo nas novas tentativas: lancarCompra não lança duas vezes.
 */
export function NovaCompra({ nota, restaurando = false, aoLancar, aoVoltar }: {
  nota?: Conferencia; restaurando?: boolean; aoLancar: (avisos: Aviso[]) => void; aoVoltar: () => void;
}) {
  const [insumos, setInsumos] = useState<Insumo[] | null>(null);
  const [fornecedores, setFornecedores] = useState<Fornecedor[] | null>(null);
  const [fornecedorId, setFornecedorId] = useState(nota?.fornecedor?.id ?? '');
  const [numeroPedido, setNumeroPedido] = useState('');
  const [dataEntrada, setDataEntrada] = useState(diaLocal());
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [pagamento, setPagamento] = useState<EstadoPagamento>(() => (nota ? pagamentoDaNota(nota.nota.duplicatas) : pagamentoInicial()));
  const [busca, setBusca] = useState('');
  const [desconhecido, setDesconhecido] = useState<string | null>(null);
  const [novoFornecedor, setNovoFornecedor] = useState(false);
  const [insumoNovoPara, setInsumoNovoPara] = useState<Linha | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [lancando, setLancando] = useState(false);
  const compraId = useRef(crypto.randomUUID());
  const trava = useRef(false);
  const idFornecedor = useId();
  const idPedido = useId();
  const idData = useId();

  useEffect(() => {
    let vivo = true;
    Promise.resolve()
      .then(() => Promise.all([window.api.listarInsumos(), window.api.listarFornecedores()]))
      .then(([i, f]) => {
        if (!vivo) return;
        setInsumos(i);
        setFornecedores(f);
        if (nota) {
          const mapa = new Map(i.map((x) => [x.id, x]));
          setLinhas(nota.nota.itens.map((item, k) => linhaDaNota(item, nota.ligacoes[k] ?? null, mapa)));
        }
      }, (e: unknown) => { if (vivo) setErro(msgErro(e)); });
    return () => { vivo = false; };
  }, [nota]);

  if (!insumos || !fornecedores) {
    return erro
      ? <div><p className="erro" role="alert">{erro}</p><button type="button" onClick={aoVoltar}>Voltar</button></div>
      : <p>Carregando…</p>;
  }

  const porId = new Map(insumos.map((i) => [i.id, i]));
  const ativos = insumos.filter((i) => i.ativo);
  const termo = busca.trim().toLowerCase();
  const resultados = termo === '' || /^\d+$/.test(termo) ? [] : ativos.filter((i) => i.nome.toLowerCase().includes(termo)).slice(0, 8);

  const mudarLinha = (chave: number, m: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...m } : l)));

  /** Põe o insumo na compra; o mesmo insumo e embalagem de novo (bipando outra vez) soma 1 na quantidade. */
  function adicionar(i: Insumo, embalagem: string, ean: string | null, aprenderEan = false) {
    setLinhas((ls) => {
      const igual = ls.find((l) => !l.nota && l.insumoId === i.id && l.embalagem === embalagem);
      if (igual) {
        const q = num(igual.quantidade);
        const quantidade = Number.isFinite(q) ? String(q + 1).replace('.', ',') : igual.quantidade;
        // a linha já existia sem código: o código bipado agora (e o aprender dele) vai junto
        const codigo = igual.ean === null && ean !== null ? { ean, aprenderEan } : {};
        return ls.map((l) => (l === igual ? { ...l, quantidade, ...codigo } : l));
      }
      return [...ls, {
        chave: proxima++, insumoId: i.id, embalagem, quantidade: '1', custo: '', descricao: i.nome, codigoNota: null, ean, aprenderEan, nota: null,
      }];
    });
    setBusca('');
  }

  async function bipar(codigo: string) {
    setBusca('');
    setErro(null);
    try {
      const c = await window.api.acharCodigoBarras(codigo);
      const i = c?.insumoId ? porId.get(c.insumoId) : undefined;
      if (c && i) adicionar(i, i.embalagens.some((e) => e.nome === c.embalagem) ? c.embalagem! : '', codigo);
      else setDesconhecido(codigo);
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  function teclaBusca(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const t = busca.trim();
    if (/^\d+$/.test(t)) void bipar(t);
    else if (resultados[0]) adicionar(resultados[0], '', null);
  }

  /** Insumo da linha da nota: um existente, Insumo novo (abre o cadastro curto) ou Não entra no estoque. */
  function escolherInsumo(l: Linha, valor: string) {
    if (valor === NOVO) { setInsumoNovoPara(l); return; }
    if (valor === FORA) { mudarLinha(l.chave, { insumoId: null, embalagem: '' }); return; }
    if (valor === '') { mudarLinha(l.chave, { insumoId: undefined, embalagem: '' }); return; }
    const i = porId.get(valor);
    // a embalagem com o nome da unidade da nota (CX, FD...) já vem escolhida
    const mesma = i?.embalagens.find((e) => e.nome.toLowerCase() === l.nota?.unidade.toLowerCase());
    mudarLinha(l.chave, { insumoId: valor, embalagem: mesma?.nome ?? '' });
  }

  // ---------- o que vai para lancarCompra, ou o que ainda falta ----------
  const totalCentavos = linhas.reduce((t, l) => {
    const v = valoresDaLinha(l);
    return 'erro' in v ? t : t + v.custoCentavos;
  }, 0);
  const unidades = linhas.reduce((t, l) => {
    const q = l.nota ? l.nota.quantidade : num(l.quantidade);
    return Number.isFinite(q) && q > 0 ? t + q : t;
  }, 0);

  function montar(): LancamentoCompra | { pendencia: string } {
    if (linhas.length === 0) return { pendencia: 'Bipe ou pesquise os produtos da compra.' };
    const itens: ItemCompra[] = [];
    const aprender: LancamentoCompra['aprender'] = [];
    for (const l of linhas) {
      if (l.insumoId === undefined) return { pendencia: 'Escolha o insumo de todas as linhas.' };
      const v = valoresDaLinha(l);
      if ('erro' in v) return { pendencia: v.erro };
      const embalagem = l.insumoId === null || l.embalagem === '' ? null : l.embalagem;
      itens.push({
        insumoId: l.insumoId, embalagem, quantidade: v.quantidade, custoTotalCentavos: v.custoCentavos,
        descricao: l.descricao, codigoNota: l.codigoNota, ean: l.ean,
      });
      if (l.aprenderEan && l.ean) aprender.push({ tipo: 'ean', codigo: l.ean, insumoId: l.insumoId, embalagem });
      if (nota && l.nota && (l.nota.ligada?.insumoId !== l.insumoId || (l.nota.ligada?.embalagem ?? null) !== embalagem)) {
        if (l.ean) aprender.push({ tipo: 'ean', codigo: l.ean, insumoId: l.insumoId, embalagem });
        else if (nota.nota.emitente.cnpj !== '') {
          aprender.push({ tipo: 'fornecedor', codigo: `${nota.nota.emitente.cnpj}:${l.codigoNota}`, insumoId: l.insumoId, embalagem });
        }
      }
    }
    const pag = paraCompra(pagamento, totalDaCompra(itens));
    if ('pendencia' in pag) return pag;
    const compra: LancamentoCompra = {
      compraId: compraId.current, fornecedorId: fornecedorId === '' ? null : fornecedorId,
      numeroPedido: nota || numeroPedido.trim() === '' ? null : numeroPedido.trim(),
      nota: nota ? { chave: nota.nota.chave, numero: nota.nota.numero, serie: nota.nota.serie, emitidaEm: nota.nota.emitidaEm } : null,
      dataEntrada, itens, pagamento: pag, emitente: nota ? nota.nota.emitente : null, aprender,
    };
    try {
      validarCompra(compra);
    } catch (e) {
      return { pendencia: msgErro(e) };
    }
    return compra;
  }

  const pronto = montar();
  const bloqueada = nota?.jaLancadaEm != null;

  async function lancar() {
    if (trava.current || restaurando || bloqueada || 'pendencia' in pronto) return;
    trava.current = true;
    setLancando(true);
    setErro(null);
    try {
      const r = await window.api.lancarCompra(pronto);
      aoLancar(r.avisos);
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      trava.current = false;
      setLancando(false);
    }
  }

  const titulo = nota ? 'Lançar nota' : 'Nova compra sem nota';
  return (
    <div className="cmp-nova">
      <div className="cmp-voltar">
        <button type="button" className="cmp-voltar-botao" aria-label="Voltar" onClick={aoVoltar}>‹</button>
        <span>{titulo}</span>
      </div>

      {nota ? (
        <header className="cmp-titulo">
          <h3>Conferir a nota</h3>
          <p>Confira os produtos e ligue cada linha a um insumo.</p>
        </header>
      ) : (
        <header className="cmp-titulo">
          <h3>Nova compra sem nota</h3>
          <p>Dá entrada no estoque dos produtos que você já tem.</p>
        </header>
      )}

      {bloqueada && <p className="cmp-erro-nota" role="alert">{`Esta nota já foi lançada em ${nota!.jaLancadaEm}.`}</p>}

      <section className="cmp-cartao">
        {nota ? (
          <div className="cmp-nota-topo">
            <div className="cmp-campo">
              <span className="cmp-rotulo">Fornecedor</span>
              <span className="cmp-nota-forn">
                <strong>{nota.fornecedor?.nome ?? nota.nota.emitente.nome}</strong>
                {!nota.fornecedor && <span className="cli-selo cli-selo-cor">novo</span>}
              </span>
            </div>
            <div className="cmp-campo">
              <span className="cmp-rotulo">Nota</span>
              <span>{`NF ${nota.nota.numero} · série ${nota.nota.serie}`}</span>
            </div>
            <div className="cmp-campo">
              <span className="cmp-rotulo">Emissão</span>
              <span>{data(nota.nota.emitidaEm)}</span>
            </div>
            <div className="cmp-campo">
              <span className="cmp-rotulo">Total da nota</span>
              <strong>{reais(nota.nota.totalCentavos)}</strong>
            </div>
          </div>
        ) : (
          <div className="cmp-campo">
            <label className="cmp-rotulo" htmlFor={idFornecedor}>Fornecedor</label>
            <div className="cmp-fornecedor">
              <select id={idFornecedor} value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
                <option value="">Sem fornecedor</option>
                {fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
              <button type="button" onClick={() => setNovoFornecedor(true)}>+ Novo fornecedor</button>
            </div>
          </div>
        )}
        <div className="cmp-linha-campos">
          {!nota && (
            <div className="cmp-campo">
              <label className="cmp-rotulo" htmlFor={idPedido}>Nº do pedido</label>
              <input id={idPedido} type="text" placeholder="Opcional" value={numeroPedido} onChange={(e) => setNumeroPedido(e.target.value)} />
            </div>
          )}
          <div className="cmp-campo">
            <label className="cmp-rotulo" htmlFor={idData}>Data de entrada</label>
            <input id={idData} type="date" value={dataEntrada} onChange={(e) => setDataEntrada(e.target.value)} />
          </div>
        </div>
      </section>

      {!nota && (
        <div className="cmp-busca-linha">
          <div className="cmp-busca-ancora">
            <label className="cmp-busca">
              <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-4.3-4.3" /></svg>
              <input type="search" aria-label="Bipe o produto ou pesquise pelo nome" placeholder="Bipe o produto ou pesquise pelo nome" autoFocus
                value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={teclaBusca} />
            </label>
            {resultados.length > 0 && (
              <div className="cmp-resultados" role="listbox" aria-label="Insumos encontrados">
                {resultados.map((i) => (
                  <button key={i.id} type="button" role="option" aria-selected="false" onClick={() => adicionar(i, '', null)}>{i.nome}</button>
                ))}
              </div>
            )}
          </div>
          <button type="button" className="cmp-arquivo" disabled title="Em breve">
            <span>Enviar foto ou arquivo</span> <small>PNG, JPG, PDF</small>
          </button>
        </div>
      )}

      {desconhecido && (
        <PerguntaCodigo codigo={desconhecido} insumos={ativos}
          aoEscolher={(i, embalagem) => { adicionar(i, embalagem, desconhecido, true); setDesconhecido(null); }}
          aoCancelar={() => setDesconhecido(null)} />
      )}

      {linhas.length === 0 ? (
        <section className="cmp-cartao cmp-vazio"><p>Bipe os produtos acima ou pesquise pelo nome.</p></section>
      ) : (
        <ul className="cmp-linhas">
          {linhas.map((l) => (
            <LinhaCompra key={l.chave} linha={l} insumos={ativos} porId={porId}
              aoMudar={(m) => mudarLinha(l.chave, m)} aoEscolherInsumo={(v) => escolherInsumo(l, v)}
              aoTirar={() => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave))} />
          ))}
        </ul>
      )}

      <BlocoPagamento valor={pagamento} totalCentavos={totalCentavos} aoMudar={setPagamento} />

      <footer className="cmp-cartao cmp-rodape">
        <div>
          <p className="cmp-contagem">{`${plural(linhas.length, 'produto', 'produtos')} · ${plural(unidades, 'unidade', 'unidades')}`}</p>
          <p className="cmp-total">{reais(totalCentavos)}</p>
          {'pendencia' in pronto && !bloqueada && <p className="cmp-pendencia">{pronto.pendencia}</p>}
          {erro && <p className="erro" role="alert">{erro}</p>}
        </div>
        <button type="button" className="primario" disabled={restaurando || bloqueada || lancando || 'pendencia' in pronto} onClick={() => void lancar()}>
          {restaurando ? MSG_RESTAURANDO : nota ? 'Lançar a nota' : 'Lançar a compra'}
        </button>
      </footer>

      {novoFornecedor && (
        <FormFornecedor aoFechar={() => setNovoFornecedor(false)}
          aoSalvar={(f) => { setFornecedores((fs) => [...(fs ?? []), f]); setFornecedorId(f.id); setNovoFornecedor(false); }} />
      )}
      {insumoNovoPara && (
        <InsumoNovo descricao={insumoNovoPara.descricao} unidadeNota={insumoNovoPara.nota?.unidade ?? ''} aoFechar={() => setInsumoNovoPara(null)}
          aoSalvar={(i) => {
            setInsumos((is) => [...(is ?? []), i]);
            mudarLinha(insumoNovoPara.chave, { insumoId: i.id, embalagem: i.embalagens[0]?.nome ?? '' });
            setInsumoNovoPara(null);
          }} />
      )}
    </div>
  );
}

/** Uma linha da compra: sem nota, quantidade e custo digitados; da nota, o insumo ligado e o que entra no estoque. */
function LinhaCompra({ linha: l, insumos, porId, aoMudar, aoEscolherInsumo, aoTirar }: {
  linha: Linha; insumos: Insumo[]; porId: Map<string, Insumo>;
  aoMudar: (m: Partial<Linha>) => void; aoEscolherInsumo: (valor: string) => void; aoTirar: () => void;
}) {
  const idInsumo = useId();
  const idEmb = useId();
  const idQtd = useId();
  const idCusto = useId();
  const ins = l.insumoId ? porId.get(l.insumoId) : undefined;
  const fator = fatorDe(ins, l.embalagem);
  const v = valoresDaLinha(l);
  const custoErrado = !l.nota && 'erro' in v && v.campo === 'custo' && l.custo.trim() !== '' ? v.erro : null;
  // unitário exato (gelo: R$ 0,004 por g); até 4 casas só para mostrar
  const unitario = ins && !('erro' in v) && v.quantidade > 0
    ? semNbsp(`${unitarioFmt.format(v.custoCentavos / (v.quantidade * fator) / 100)} por ${rotuloUn(ins)}`)
    : null;

  const embalagem = ins && (
    <div className="cmp-campo">
      <label className="cmp-rotulo" htmlFor={idEmb}>Embalagem</label>
      <select id={idEmb} value={l.embalagem} onChange={(e) => aoMudar({ embalagem: e.target.value })}>
        <option value="">{ins.unidade === 'un' ? 'Unidade' : ins.unidade}</option>
        {ins.embalagens.map((e) => <option key={e.nome} value={e.nome}>{`${e.nome} (${fmtNum(e.fator)} ${ins.unidade})`}</option>)}
      </select>
    </div>
  );

  if (l.nota) {
    const valorSelect = l.insumoId === undefined ? '' : l.insumoId === null ? FORA : l.insumoId;
    return (
      <li className={`cmp-linha cmp-linha-nota${l.insumoId === undefined ? ' pendente' : ''}`} aria-label={l.descricao}>
        <div className="cmp-linha-cabeca">
          <div>
            <strong className="cmp-linha-nome">{l.descricao}</strong>
            <p className="cmp-apagado">{`Cód. ${l.codigoNota ?? '—'} · ${fmtNum(l.nota.quantidade)} ${l.nota.unidade}`}</p>
          </div>
          <strong>{reais(l.nota.custoCentavos)}</strong>
        </div>
        <div className="cmp-linha-campos">
          <div className="cmp-campo cmp-campo-insumo">
            <label className="cmp-rotulo" htmlFor={idInsumo}>Insumo</label>
            <select id={idInsumo} value={valorSelect} onChange={(e) => aoEscolherInsumo(e.target.value)}>
              <option value="" disabled>Escolha o insumo</option>
              {insumos.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
              <option value={NOVO}>Insumo novo</option>
              <option value={FORA}>Não entra no estoque</option>
            </select>
          </div>
          {embalagem}
        </div>
        <p className="cmp-linha-pe">
          {l.insumoId === undefined ? <span className="cmp-pendente">Escolha o insumo</span>
            : ins ? <span>{`Entra no estoque: ${fmtNum(l.nota.quantidade * fator)} ${ins.unidade}`}</span>
            : <span className="cmp-apagado">Não entra no estoque</span>}
          {unitario && <span className="cmp-unitario">{unitario}</span>}
        </p>
      </li>
    );
  }

  return (
    <li className="cmp-linha" aria-label={l.descricao}>
      <div className="cmp-linha-cabeca">
        <strong className="cmp-linha-nome">{l.descricao}</strong>
        <button type="button" className="cmp-tirar" aria-label={`Tirar ${l.descricao}`} onClick={aoTirar}>×</button>
      </div>
      <div className="cmp-linha-campos">
        {embalagem}
        <div className="cmp-campo">
          <label className="cmp-rotulo" htmlFor={idQtd}>Quantidade</label>
          <input id={idQtd} type="text" inputMode="decimal" value={l.quantidade} onChange={(e) => aoMudar({ quantidade: e.target.value })} />
        </div>
        <div className="cmp-campo">
          <label className="cmp-rotulo" htmlFor={idCusto}>Custo total</label>
          <input id={idCusto} type="text" inputMode="decimal" placeholder="0,00" value={l.custo} onChange={(e) => aoMudar({ custo: e.target.value })} />
          {custoErrado && <p className="erro">{custoErrado}</p>}
        </div>
      </div>
      {unitario && <p className="cmp-linha-pe"><span className="cmp-unitario">{unitario}</span></p>}
    </li>
  );
}
