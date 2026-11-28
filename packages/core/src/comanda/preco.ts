import { promocaoVigente, regraVigente, retratoDe } from '../promocao';
import type { FaixaPreco, Produto, RegraLeveN } from '../tipos';
import type { EstadoComanda, ItemComanda } from './estado';
import type { RetratoPreco } from './tipos';

/** Uma unidade aberta: preço já com acréscimos; `reducaoCentavos` = soma dos descontos dela (nunca acima do preço). */
export interface UnidadeAberta { precoCentavos: number; reducaoCentavos: number; regra: string }
export interface LinhaConta {
  itemId: string; quantidadeAberta: number;
  /** na ordem em que o pagamento por itens consome (a 1ª é a primeira paga) */
  unidades: UnidadeAberta[];
  totalAbertoCentavos: number; totalPagoPorItemCentavos: number;
  /** @deprecated use unidades — preço (já com a redução) da primeira unidade aberta; 0 se não há */
  precoUnitarioCentavos: number;
}
export interface Conta {
  linhas: LinhaConta[]; totalCentavos: number; pagoCentavos: number; restanteCentavos: number; creditoCentavos: number;
  /** soma das reduções de desconto das unidades abertas */
  descontoCentavos: number;
}

function faixaAlcancada(produto: Produto, quantidade: number): FaixaPreco | null {
  let melhor: FaixaPreco | null = null;
  for (const f of produto.faixasPreco) {
    if (f.aPartirDe <= quantidade && (!melhor || f.aPartirDe > melhor.aPartirDe)) melhor = f;
  }
  return melhor;
}

/** Preço unitário (centavos) pela maior faixa com `aPartirDe` ≤ quantidade; sem faixa alcançada, o preço base. */
export function precoFaixa(produto: Produto, quantidadeTotal: number): number {
  return faixaAlcancada(produto, quantidadeTotal)?.precoUnitarioCentavos ?? produto.precoCentavos;
}

interface Unidade {
  item: ItemComanda; produto: Produto; retrato: RetratoPreco; combo: boolean;
  /** posição da unidade no item (as pagas vêm primeiro) */
  indice: number;
  /** preço congelado (líquido, já com o desconto), se paga */
  paga: number | null;
  /** preço base + acréscimos (ordena e reparte os grupos Leve N) */
  referencia: number;
  /** soma das reduções de desconto da posição (na paga, a parte do desconto que ela já levou) */
  reducao: number;
  emGrupo: boolean; precoCentavos: number; regra: string;
}

/** Quanto a unidade paga vale dentro de um grupo: o preço pago mais o desconto que ela levou (o preço cheio da parte dela). */
const cheiaDaPaga = (u: Unidade): number => (u.paga ?? 0) + u.reducao;

const instante = (iso: string): number => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

/** Mais cara primeiro; empate: lançada antes, depois id do item, depois a posição no item. */
function ordemDoGrupo(a: Unidade, b: Unidade): number {
  return b.referencia - a.referencia
    || instante(a.item.lancadoEm) - instante(b.item.lancadoEm)
    || (a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0)
    || a.indice - b.indice;
}

/** Quantas unidades (pagas ou abertas) de cada produto ainda estão fora de grupo; combos não contam. */
function contagemSemGrupo(unidades: Unidade[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const u of unidades) if (!u.emGrupo && !u.combo) m.set(u.produto.id, (m.get(u.produto.id) ?? 0) + 1);
  return m;
}

/**
 * Passos 3–4: atacado pelas unidades fora de grupo do mesmo produto, só se a faixa for mais barata que a
 * promoção vigente (ou o preço base); senão promoção do retrato; senão normal.
 */
function precoSemGrupo(u: Unidade, contagem: Map<string, number>): { precoCentavos: number; regra: string } {
  const acrescimo = u.retrato.acrescimoCentavos;
  const promocao = u.retrato.promocao && promocaoVigente(u.retrato.promocao, u.item.lancadoEm) ? u.retrato.promocao : null;
  const semFaixa = promocao ? promocao.precoCentavos : u.retrato.precoBaseCentavos;
  const faixa = faixaAlcancada(u.produto, contagem.get(u.produto.id) ?? 0);
  if (faixa && faixa.precoUnitarioCentavos < semFaixa) {
    return { precoCentavos: faixa.precoUnitarioCentavos + acrescimo, regra: `Atacado ${faixa.aPartirDe}+` };
  }
  return { precoCentavos: semFaixa + acrescimo, regra: promocao ? 'Promoção' : 'Normal' };
}

function precoCombo(u: Unidade): number {
  const r = u.retrato;
  const base = r.promocao && promocaoVigente(r.promocao, u.item.lancadoEm) ? r.promocao.precoCentavos : r.precoBaseCentavos;
  return base + r.acrescimoCentavos;
}

/** Próximo grupo da regra (as N mais caras ainda sem grupo) e quanto ele economiza; null se não fecha. */
function proximoGrupo(r: RegraLeveN, unidades: Unidade[], contagem: Map<string, number>): { grupo: Unidade[]; economia: number } | null {
  if (!Number.isInteger(r.n) || r.n < 2 || !Number.isInteger(r.precoGrupoCentavos) || r.precoGrupoCentavos < 0) return null;
  const candidatas = unidades
    .filter((u) => !u.emGrupo && !u.combo && r.categorias.includes(u.produto.categoria) && regraVigente(r, u.item.lancadoEm))
    .sort(ordemDoGrupo);
  if (candidatas.length < r.n) return null;
  const grupo = candidatas.slice(0, r.n);
  const pagariam = grupo.reduce((s, u) => s + (u.paga !== null ? cheiaDaPaga(u) : precoSemGrupo(u, contagem).precoCentavos), 0);
  const economia = pagariam - r.precoGrupoCentavos;
  return economia > 0 ? { grupo, economia } : null;
}

/** Reparte o preço do grupo entre as abertas (descontadas as pagas), proporcional à referência; centavos na última. */
function fecharGrupo(r: RegraLeveN, grupo: Unidade[]): void {
  const regra = `Leve N: ${r.nome}`;
  for (const u of grupo) {
    u.emGrupo = true;
    u.regra = regra;
  }
  const abertas = grupo.filter((u) => u.paga === null);
  if (abertas.length === 0) return;
  // a paga conta pelo preço cheio dela: o desconto que levou não volta a ser cobrado das abertas
  const pagas = grupo.reduce((s, u) => s + (u.paga !== null ? cheiaDaPaga(u) : 0), 0);
  const alvo = Math.max(0, r.precoGrupoCentavos - pagas);
  const somaReferencia = abertas.reduce((s, u) => s + u.referencia, 0);
  let resto = alvo;
  abertas.forEach((u, k) => {
    if (k === abertas.length - 1) {
      u.precoCentavos = resto;
      return;
    }
    u.precoCentavos = somaReferencia > 0
      ? Math.floor((alvo * u.referencia) / somaReferencia)
      : Math.floor(alvo / abertas.length);
    resto -= u.precoCentavos;
  });
}

const maisAntiga = (a: RegraLeveN, b: RegraLeveN): number =>
  instante(a.atualizadoEm) - instante(b.atualizadoEm) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Regra cujo próximo grupo economiza mais; empate: a atualizada há mais tempo, depois o id. */
function melhorGrupo(regras: RegraLeveN[], unidades: Unidade[]): { regra: RegraLeveN; grupo: Unidade[] } | null {
  const contagem = contagemSemGrupo(unidades);
  let melhor: { regra: RegraLeveN; grupo: Unidade[]; economia: number } | null = null;
  for (const r of regras) {
    const g = proximoGrupo(r, unidades, contagem);
    if (!g) continue;
    if (!melhor || g.economia > melhor.economia || (g.economia === melhor.economia && maisAntiga(r, melhor.regra) < 0)) {
      melhor = { regra: r, ...g };
    }
  }
  return melhor;
}

type Grupo = { regra: RegraLeveN; grupo: Unidade[] };

/** Preço de todas as unidades abertas com só estes grupos fechados (passos 2–5); devolve o total aberto líquido. */
function precificar(unidades: Unidade[], grupos: Grupo[]): number {
  for (const u of unidades) Object.assign(u, { emGrupo: false, precoCentavos: 0, regra: '' });
  for (const g of grupos) fecharGrupo(g.regra, g.grupo);
  const contagem = contagemSemGrupo(unidades);
  let total = 0;
  for (const u of unidades) {
    if (u.paga !== null) continue;
    if (!u.emGrupo) {
      if (u.combo) Object.assign(u, { precoCentavos: precoCombo(u), regra: 'Combo' });
      else Object.assign(u, precoSemGrupo(u, contagem));
    }
    total += u.precoCentavos - Math.min(u.reducao, u.precoCentavos);
  }
  return total;
}

function contaGravada(c: EstadoComanda, final: NonNullable<EstadoComanda['final']>): Conta {
  let descontoCentavos = 0;
  const linhas = final.linhas.map((l): LinhaConta => {
    const item = c.itens.find((i) => i.id === l.itemId);
    const quantidadePaga = Math.min(l.unidades.length, item ? item.pagas.reduce((s, p) => s + p.quantidade, 0) : 0);
    const liquido = (u: { precoCentavos: number; reducaoCentavos?: number }) => u.precoCentavos - (u.reducaoCentavos ?? 0);
    const unidades = l.unidades.slice(quantidadePaga)
      .map((u) => ({ precoCentavos: u.precoCentavos, reducaoCentavos: u.reducaoCentavos ?? 0, regra: u.regra }));
    // fechada: o desconto de todas as unidades, pagas inclusive
    descontoCentavos += l.unidades.reduce((s, u) => s + (u.reducaoCentavos ?? 0), 0);
    return {
      itemId: l.itemId, quantidadeAberta: unidades.length, unidades,
      totalAbertoCentavos: unidades.reduce((s, u) => s + liquido(u), 0),
      totalPagoPorItemCentavos: l.unidades.slice(0, quantidadePaga).reduce((s, u) => s + liquido(u), 0),
      precoUnitarioCentavos: unidades[0] ? liquido(unidades[0]) : 0,
    };
  });
  return fecharConta(c, linhas, final.totalCentavos, descontoCentavos);
}

function fecharConta(c: EstadoComanda, linhas: LinhaConta[], totalCentavos: number, descontoCentavos: number): Conta {
  const pagoCentavos = c.pagamentos.filter((p) => !p.estornado).reduce((s, p) => s + p.valorCentavos, 0);
  return {
    linhas, totalCentavos, pagoCentavos,
    restanteCentavos: Math.max(0, totalCentavos - pagoCentavos),
    creditoCentavos: Math.max(0, pagoCentavos - totalCentavos),
    descontoCentavos,
  };
}

/**
 * Motor de preço. Ordem fixa: grupos Leve N → atacado (nas unidades que sobraram) → promoção → normal;
 * combo tem preço próprio e fica fora de Leve N e atacado. Unidades pagas ficam congeladas, mas contam
 * para formar grupos e faixas. Promoção e Leve N valem pela hora de lançamento do item. Uma promoção
 * nunca encarece a conta: dos grupos Leve N, ficam os primeiros k que dão o menor total. Descontos
 * (reduções por unidade) saem do preço de cada unidade aberta, sem deixá-la negativa.
 * Comanda fechada com valores gravados (`c.final`) é lida deles, nunca recalculada.
 */
export function calcularConta(c: EstadoComanda, produtos: Map<string, Produto>, regras: RegraLeveN[]): Conta {
  if (c.final) return contaGravada(c, c.final);

  const ativos = c.itens.filter((i) => !i.cancelado);
  const porItem = new Map<string, Unidade[]>();
  const unidades: Unidade[] = [];
  for (const item of ativos) {
    const produto = produtos.get(item.produtoId);
    if (!produto) throw new Error(`Produto não encontrado: ${item.produtoId}`);
    // eventos antigos não têm retrato: usa o produto atual na hora do lançamento
    const retrato = item.retrato ?? retratoDe(produto, item.escolhas, item.escolhasCombo ?? null, produtos, item.lancadoEm);
    const precosPagos = item.pagas.flatMap((p) => Array<number>(p.quantidade).fill(p.precoUnitarioCentavos));
    const lista: Unidade[] = [];
    for (let indice = 0; indice < item.quantidade; indice++) {
      lista.push({
        item, produto, retrato, combo: retrato.combo != null, indice, paga: precosPagos[indice] ?? null,
        referencia: retrato.precoBaseCentavos + retrato.acrescimoCentavos,
        reducao: Math.max(0, (item.reducoes?.[indice] ?? []).reduce((t, r) => t + r.centavos, 0)),
        emGrupo: false, precoCentavos: 0, regra: '',
      });
    }
    porItem.set(item.id, lista);
    unidades.push(...lista);
  }

  // passo 2: sequência de grupos Leve N, um por vez, sempre o que mais economiza naquele momento
  const sequencia: Grupo[] = [];
  for (let g = melhorGrupo(regras, unidades); g; g = melhorGrupo(regras, unidades)) {
    fecharGrupo(g.regra, g.grupo);
    sequencia.push(g);
  }
  // promoção nunca encarece: fica com os k primeiros grupos de menor total (empate: mais grupos)
  let melhorK = 0;
  let menorTotal = Infinity;
  for (let k = 0; k <= sequencia.length; k++) {
    const total = precificar(unidades, sequencia.slice(0, k));
    if (total <= menorTotal) {
      menorTotal = total;
      melhorK = k;
    }
  }
  precificar(unidades, sequencia.slice(0, melhorK));

  const linhas: LinhaConta[] = [];
  let totalCentavos = 0;
  let descontoCentavos = 0;
  for (const item of ativos) {
    const abertas = porItem.get(item.id)!.filter((u) => u.paga === null).map((u): UnidadeAberta => (
      { precoCentavos: u.precoCentavos, reducaoCentavos: Math.min(u.reducao, u.precoCentavos), regra: u.regra }));
    const totalAbertoCentavos = abertas.reduce((s, u) => s + u.precoCentavos - u.reducaoCentavos, 0);
    const totalPagoPorItemCentavos = item.pagas.reduce((s, p) => s + p.quantidade * p.precoUnitarioCentavos, 0);
    descontoCentavos += abertas.reduce((s, u) => s + u.reducaoCentavos, 0);
    linhas.push({
      itemId: item.id, quantidadeAberta: abertas.length, unidades: abertas, totalAbertoCentavos, totalPagoPorItemCentavos,
      precoUnitarioCentavos: abertas[0] ? abertas[0].precoCentavos - abertas[0].reducaoCentavos : 0,
    });
    totalCentavos += totalAbertoCentavos + totalPagoPorItemCentavos;
  }
  return fecharConta(c, linhas, totalCentavos, descontoCentavos);
}
