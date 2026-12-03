import { atacadoValeEm, normalizarRegraLeveN, promocaoVigente, regraVigente, retratoDe } from '../promocao';
import type { ConfigAtacado, FaixaPreco, Produto, RegraLeveN } from '../tipos';
import type { EstadoComanda, ItemComanda } from './estado';
import type { RetratoPreco } from './tipos';

/** Uma unidade aberta: preço já com acréscimos; `reducaoCentavos` = soma dos descontos dela (nunca acima do preço). */
export interface UnidadeAberta {
  precoCentavos: number; reducaoCentavos: number; regra: string;
  /** só nas unidades de um grupo Leve N: a regra e o grupo (um id por grupo fechado) */
  regraId?: string; grupoId?: string;
}
export interface LinhaConta {
  itemId: string; quantidadeAberta: number;
  /** na ordem em que o pagamento por itens consome (a 1ª é a primeira paga) */
  unidades: UnidadeAberta[];
  totalAbertoCentavos: number; totalPagoPorItemCentavos: number;
  /** @deprecated use unidades — preço (já com a redução) da primeira unidade aberta; 0 se não há */
  precoUnitarioCentavos: number;
  /** grupo Leve N de cada unidade já paga (na ordem das pagas); só existe se alguma está em grupo */
  pagasEmGrupo?: ({ regraId: string; grupoId: string } | null)[];
}
/** Um grupo Leve N fechado (com unidades pagas ou abertas). */
export interface GrupoFechado { grupoId: string; regraId: string }
export interface Conta {
  /** todo grupo Leve N que o motor formou, inclusive os que têm unidades pagas; na conta fechada, o gravado */
  grupos: GrupoFechado[];
  linhas: LinhaConta[]; totalCentavos: number; pagoCentavos: number; restanteCentavos: number; creditoCentavos: number;
  /** soma das reduções de desconto de todas as unidades (pagas inclusive), aberta ou fechada */
  descontoCentavos: number;
}

/** Soma das reduções de desconto do item, em todas as unidades (pagas inclusive). */
export function reducoesDoItem(item: ItemComanda): number {
  return (item.reducoes ?? []).reduce((t, slot) => t + slot.reduce((u, r) => u + r.centavos, 0), 0);
}

/**
 * Valor bruto da linha (antes dos descontos): o que ela custa hoje (abertas + pagas) mais as reduções do item.
 * Na tela, as linhas mostram o bruto e as linhas de desconto subtraem: Σ brutos − Σ descontos = total.
 */
export function brutoDaLinha(item: ItemComanda, linha: LinhaConta): number {
  return linha.totalAbertoCentavos + linha.totalPagoPorItemCentavos + reducoesDoItem(item);
}

/**
 * O atacado do fabrico na hora vale só para o primeiro tamanho: num produto com grupo `papel: 'tamanho'`, só a unidade
 * que escolheu a primeira opção (ou nenhuma) conta para a faixa e pode pegar o preço dela. Sem esse grupo, todas contam.
 */
function tamanhoTemAtacado(produto: Produto, escolhas: Record<string, string[]>): boolean {
  const g = produto.ficha.grupos.find((x) => x.papel === 'tamanho');
  if (!g) return true;
  const ids = escolhas[g.id] ?? [];
  return ids.length === 0 || ids.every((id) => id === g.opcoes[0]?.id);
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
  /** lançada dentro da janela do atacado (conta para a faixa e pode receber o preço dela) */
  atacado: boolean;
  emGrupo: boolean; precoCentavos: number; regra: string; regraId?: string; grupoId?: string;
  /** grupo Leve N gravado no pagamento (só unidades pagas) */
  pagaGrupo?: { regraId: string; grupoId: string };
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

/**
 * Quantas unidades (pagas ou abertas) de cada produto ainda estão fora de grupo e foram lançadas na janela do
 * atacado (no fabrico na hora, só as do primeiro tamanho); combos não contam.
 */
function contagemSemGrupo(unidades: Unidade[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const u of unidades) if (!u.emGrupo && !u.combo && u.atacado) m.set(u.produto.id, (m.get(u.produto.id) ?? 0) + 1);
  return m;
}

/**
 * Passos 3–4: atacado pelas unidades fora de grupo do mesmo produto, só se a faixa for mais barata que a
 * promoção vigente (ou o preço base); senão promoção do retrato; senão normal.
 */
/** Acréscimo da unidade: o do produto mais, no combo, o das escolhas dos componentes daquela unidade de combo. */
function acrescimoDa(retrato: RetratoPreco, indice: number): number {
  return retrato.acrescimoCentavos + (retrato.acrescimosPorUnidadeCentavos?.[indice] ?? 0);
}

/** Preço base da unidade: na combinação, o dos sabores dela (gravado no retrato); nos outros, o do retrato. */
function baseDa(retrato: RetratoPreco, indice: number): number {
  return retrato.precosBasePorUnidadeCentavos?.[indice] ?? retrato.precoBaseCentavos;
}

function precoSemGrupo(u: Unidade, contagem: Map<string, number>): { precoCentavos: number; regra: string } {
  const acrescimo = acrescimoDa(u.retrato, u.indice);
  // combinação e item por quilo: sem atacado (o preço já está no retrato; no por quilo, com a promoção, se valeu)
  if (u.retrato.precosBasePorUnidadeCentavos) {
    const promocao = u.item.pesoGramas !== undefined && u.retrato.promocao !== null;
    return { precoCentavos: baseDa(u.retrato, u.indice) + acrescimo, regra: promocao ? 'Promoção' : 'Normal' };
  }
  const promocao = u.retrato.promocao && promocaoVigente(u.retrato.promocao, u.item.lancadoEm) ? u.retrato.promocao : null;
  const semFaixa = promocao ? promocao.precoCentavos : u.retrato.precoBaseCentavos;
  const faixa = u.atacado ? faixaAlcancada(u.produto, contagem.get(u.produto.id) ?? 0) : null;
  if (faixa && faixa.precoUnitarioCentavos < semFaixa) {
    return { precoCentavos: faixa.precoUnitarioCentavos + acrescimo, regra: `Atacado ${faixa.aPartirDe}+` };
  }
  return { precoCentavos: semFaixa + acrescimo, regra: promocao ? 'Promoção' : 'Normal' };
}

function precoCombo(u: Unidade): number {
  const r = u.retrato;
  const base = r.promocao && promocaoVigente(r.promocao, u.item.lancadoEm) ? r.promocao.precoCentavos : r.precoBaseCentavos;
  return base + acrescimoDa(r, u.indice);
}

/** Reparte o preço do grupo entre as abertas (descontadas as pagas), proporcional à referência; centavos na última. */
function fecharGrupo(r: RegraLeveN, grupo: Unidade[]): void {
  const regra = `Leve N: ${r.nome}`;
  // a 1ª unidade (a mais cara, ordem estável) dá nome ao grupo
  // (se já há paga no grupo, vale o id gravado nela, que não muda quando o grupo ganha ou perde unidades)
  const grupoId = grupo.find((u) => u.pagaGrupo)?.pagaGrupo?.grupoId ?? `${r.id}:${grupo[0]!.item.id}#${grupo[0]!.indice}`;
  for (const u of grupo) {
    u.emGrupo = true;
    u.regra = regra;
    u.regraId = r.id;
    u.grupoId = grupoId;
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

const regraUtil = (r: RegraLeveN): boolean =>
  Number.isInteger(r.n) && r.n >= 2 && Number.isInteger(r.precoGrupoCentavos) && r.precoGrupoCentavos >= 0;

/** Candidata da regra: fora de combo e de item por quilo, lançada na vigência, com o produto ou a categoria atual na lista. */
const candidata = (r: RegraLeveN, u: Unidade): boolean =>
  !u.combo && u.item.pesoGramas === undefined && regraVigente(r, u.item.lancadoEm) && (r.produtos.includes(u.produto.id) || r.categorias.includes(u.produto.categoria));

/** Regras com o mesmo conjunto de unidades candidatas (o inicial; as que já estão em grupo saem na hora). */
interface Familia { regras: RegraLeveN[]; unidades: Unidade[]; maisAntiga: RegraLeveN }

function familias(regras: RegraLeveN[], unidades: Unidade[]): Familia[] {
  const porChave = new Map<string, Familia>();
  for (const r of regras) {
    const lista = unidades.filter((u) => candidata(r, u));
    if (lista.length === 0) continue;
    const chave = lista.map((u) => `${u.item.id}#${u.indice}`).sort().join('|');
    const f = porChave.get(chave);
    if (!f) porChave.set(chave, { regras: [r], unidades: lista, maisAntiga: r });
    else {
      f.regras.push(r);
      if (maisAntiga(r, f.maisAntiga) < 0) f.maisAntiga = r;
    }
  }
  return [...porChave.values()];
}

type Grupo = { regra: RegraLeveN; grupo: Unidade[] };
/** Uma combinação de grupos sobre as unidades livres ordenadas; `inicio` = posição da 1ª unidade do grupo. */
interface Plano { economia: number; grupos: { regra: RegraLeveN; inicio: number }[] }

/** Maior economia; empate: menos grupos, depois o grupo maior, depois as regras mais antigas. */
function comparaPlanos(a: Plano, b: Plano): number {
  if (a.economia !== b.economia) return b.economia - a.economia;
  if (a.grupos.length !== b.grupos.length) return a.grupos.length - b.grupos.length;
  const tamanhos = (p: Plano) => p.grupos.map((g) => g.regra.n).sort((x, y) => y - x);
  const ta = tamanhos(a);
  const tb = tamanhos(b);
  for (let k = 0; k < ta.length; k++) if (ta[k] !== tb[k]) return tb[k]! - ta[k]!;
  for (let k = 0; k < a.grupos.length; k++) {
    const d = maisAntiga(a.grupos[k]!.regra, b.grupos[k]!.regra);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Programação dinâmica sobre as unidades livres da família, da mais cara para a mais barata: os grupos cobrem as
 * `i` primeiras em blocos seguidos, de qualquer regra da família, e cada grupo só entra se economizar contra o
 * que aquelas unidades pagariam nos passos 3–4. Devolve a combinação de maior economia; null se nenhuma economiza.
 */
function melhorPlano(f: Familia, livres: Unidade[], contagem: Map<string, number>): Plano | null {
  const acumulado = [0];
  for (const u of livres) {
    const pagaria = u.paga !== null ? cheiaDaPaga(u) : precoSemGrupo(u, contagem).precoCentavos;
    acumulado.push(acumulado[acumulado.length - 1]! + pagaria);
  }
  const porTamanho: (Plano | null)[] = [{ economia: 0, grupos: [] }];
  let melhor: Plano | null = null;
  for (let i = 1; i <= livres.length; i++) {
    let atual: Plano | null = null;
    for (const r of f.regras) {
      const antes = i >= r.n ? porTamanho[i - r.n] : null;
      if (!antes) continue;
      const economiaGrupo = acumulado[i]! - acumulado[i - r.n]! - r.precoGrupoCentavos;
      if (economiaGrupo <= 0) continue;
      const plano = { economia: antes.economia + economiaGrupo, grupos: [...antes.grupos, { regra: r, inicio: i - r.n }] };
      if (!atual || comparaPlanos(plano, atual) < 0) atual = plano;
    }
    porTamanho.push(atual);
    if (atual && (!melhor || comparaPlanos(atual, melhor) < 0)) melhor = atual;
  }
  return melhor;
}

/**
 * Próximo grupo a fechar: a família cuja melhor combinação economiza mais (empate: a da regra mais antiga) fecha o
 * 1º grupo dela (as unidades mais caras); no passo seguinte tudo é refeito sem as unidades já usadas.
 */
function proximoGrupo(fs: Familia[], unidades: Unidade[]): Grupo | null {
  const contagem = contagemSemGrupo(unidades);
  let melhor: { familia: Familia; livres: Unidade[]; plano: Plano } | null = null;
  for (const f of fs) {
    const livres = f.unidades.filter((u) => !u.emGrupo).sort(ordemDoGrupo);
    const plano = melhorPlano(f, livres, contagem);
    if (!plano) continue;
    const d = melhor ? comparaPlanos(plano, melhor.plano) : -1;
    if (d < 0 || (d === 0 && maisAntiga(f.maisAntiga, melhor!.familia.maisAntiga) < 0)) melhor = { familia: f, livres, plano };
  }
  if (!melhor) return null;
  const { regra, inicio } = melhor.plano.grupos[0]!;
  return { regra, grupo: melhor.livres.slice(inicio, inicio + regra.n) };
}

/** Grupos cujas `n` unidades estão todas pagas, reconhecidos pelo id gravado no pagamento (e a regra ainda existir). */
function gruposTodosPagos(regras: RegraLeveN[], unidades: Unidade[]): Grupo[] {
  const porId = new Map<string, Unidade[]>();
  for (const u of unidades) {
    if (!u.pagaGrupo) continue;
    const lista = porId.get(u.pagaGrupo.grupoId);
    if (lista) lista.push(u);
    else porId.set(u.pagaGrupo.grupoId, [u]);
  }
  const fechados: Grupo[] = [];
  for (const lista of porId.values()) {
    const regra = regras.find((r) => r.id === lista[0]!.pagaGrupo!.regraId);
    if (regra && lista.length >= regra.n) fechados.push({ regra, grupo: lista.sort(ordemDoGrupo) });
  }
  return fechados;
}

/** Preço de todas as unidades abertas com só estes grupos fechados (passos 2–5); devolve o total aberto líquido. */
function precificar(unidades: Unidade[], grupos: Grupo[]): number {
  for (const u of unidades) Object.assign(u, { emGrupo: false, precoCentavos: 0, regra: '', regraId: undefined, grupoId: undefined });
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
      .map((u) => ({ precoCentavos: u.precoCentavos, reducaoCentavos: u.reducaoCentavos ?? 0, regra: u.regra,
        ...(u.regraId && u.grupoId ? { regraId: u.regraId, grupoId: u.grupoId } : {}) }));
    const pagasEmGrupo = l.unidades.slice(0, quantidadePaga).map((u) => (u.regraId && u.grupoId ? { regraId: u.regraId, grupoId: u.grupoId } : null));
    // fechada: o desconto de todas as unidades, pagas inclusive
    descontoCentavos += l.unidades.reduce((s, u) => s + (u.reducaoCentavos ?? 0), 0);
    return {
      itemId: l.itemId, quantidadeAberta: unidades.length, unidades,
      totalAbertoCentavos: unidades.reduce((s, u) => s + liquido(u), 0),
      totalPagoPorItemCentavos: l.unidades.slice(0, quantidadePaga).reduce((s, u) => s + liquido(u), 0),
      precoUnitarioCentavos: unidades[0] ? liquido(unidades[0]) : 0,
      ...(pagasEmGrupo.some((g) => g) ? { pagasEmGrupo } : {}),
    };
  });
  // grupos gravados: de todas as unidades (pagas e abertas) com id
  const grupos = new Map<string, GrupoFechado>();
  for (const l of final.linhas) {
    for (const u of l.unidades) if (u.regraId && u.grupoId) grupos.set(u.grupoId, { grupoId: u.grupoId, regraId: u.regraId });
  }
  return fecharConta(c, linhas, final.totalCentavos, descontoCentavos, [...grupos.values()]);
}

/** Grupo da unidade: o que o motor formou agora; a paga que ficou sozinha (grupo todo pago) usa o gravado no pagamento. */
function grupoDe(u: Unidade): GrupoFechado | undefined {
  if (u.regraId !== undefined) return { regraId: u.regraId, grupoId: u.grupoId! };
  return u.pagaGrupo;
}

function fecharConta(
  c: EstadoComanda, linhas: LinhaConta[], totalCentavos: number, descontoCentavos: number, grupos: GrupoFechado[],
): Conta {
  const pagoCentavos = c.pagamentos.filter((p) => !p.estornado).reduce((s, p) => s + p.valorCentavos, 0);
  return {
    linhas, totalCentavos, pagoCentavos,
    restanteCentavos: Math.max(0, totalCentavos - pagoCentavos),
    creditoCentavos: Math.max(0, pagoCentavos - totalCentavos),
    descontoCentavos, grupos,
  };
}

/**
 * Motor de preço. Ordem fixa: grupos Leve N → atacado (nas unidades que sobraram) → promoção → normal;
 * combo tem preço próprio e fica fora de Leve N e atacado. Unidades pagas ficam congeladas, mas contam
 * para formar grupos e faixas. Promoção e Leve N valem pela hora de lançamento do item. Uma promoção
 * nunca encarece a conta: dos grupos Leve N, ficam os primeiros k que dão o menor total. Descontos
 * (reduções por unidade) saem do preço de cada unidade aberta, sem deixá-la negativa. Com `opcoes.atacado`, a
 * faixa de atacado só vale (e só conta) para unidades lançadas dentro da janela; sem ela, vale sempre. Com
 * `opcoes.atacadoPermitido: false` (cliente sem atacado liberado), nenhuma faixa vale nem conta.
 * Comanda fechada com valores gravados (`c.final`) é lida deles, nunca recalculada.
 */
export function calcularConta(
  c: EstadoComanda, produtos: Map<string, Produto>, regras: RegraLeveN[],
  opcoes: { atacado?: ConfigAtacado; atacadoPermitido?: boolean } = {},
): Conta {
  if (c.final) return contaGravada(c, c.final);

  const ativos = c.itens.filter((i) => !i.cancelado);
  const porItem = new Map<string, Unidade[]>();
  const unidades: Unidade[] = [];
  for (const item of ativos) {
    const produto = produtos.get(item.produtoId);
    if (!produto) throw new Error(`Produto não encontrado: ${item.produtoId}`);
    // eventos antigos não têm retrato: usa o produto atual na hora do lançamento
    const retrato = item.retrato ?? retratoDe(produto, item.escolhas, item.escolhasCombo ?? null, produtos, item.lancadoEm, item.sabores, item);
    const atacado = opcoes.atacadoPermitido !== false && (!opcoes.atacado || atacadoValeEm(opcoes.atacado, item.lancadoEm))
      && tamanhoTemAtacado(produto, item.escolhas) && item.pesoGramas === undefined;
    const precosPagos = item.pagas.flatMap((p) => Array(p.quantidade).fill(p) as ItemComanda['pagas']);
    const lista: Unidade[] = [];
    for (let indice = 0; indice < item.quantidade; indice++) {
      lista.push({
        item, produto, retrato, combo: retrato.combo != null, indice, paga: precosPagos[indice]?.precoUnitarioCentavos ?? null,
        ...(precosPagos[indice]?.grupoId ? { pagaGrupo: { regraId: precosPagos[indice]!.regraId!, grupoId: precosPagos[indice]!.grupoId! } } : {}),
        referencia: baseDa(retrato, indice) + acrescimoDa(retrato, indice),
        reducao: Math.max(0, (item.reducoes?.[indice] ?? []).reduce((t, r) => t + r.centavos, 0)), atacado,
        emGrupo: false, precoCentavos: 0, regra: '',
      });
    }
    porItem.set(item.id, lista);
    unidades.push(...lista);
  }

  // passo 2: regras com as mesmas candidatas formam uma família; a cada passo, a família de maior economia
  // fecha o 1º grupo da sua melhor combinação
  const regrasUteis = regras.map(normalizarRegraLeveN).filter(regraUtil);
  // grupos já pagos por inteiro (id gravado no pagamento): ficam fechados e congelados, fora da formação de novos
  // grupos; sem isso, as pagas (sem economia) na frente da fila impediriam o grupo seguinte
  const fechados = gruposTodosPagos(regrasUteis, unidades);
  for (const g of fechados) fecharGrupo(g.regra, g.grupo);
  const fs = familias(regrasUteis, unidades);
  const sequencia: Grupo[] = [];
  for (let g = proximoGrupo(fs, unidades); g; g = proximoGrupo(fs, unidades)) {
    fecharGrupo(g.regra, g.grupo);
    sequencia.push(g);
  }
  // promoção nunca encarece: fica com os k primeiros grupos de menor total (empate: mais grupos)
  let melhorK = 0;
  let menorTotal = Infinity;
  for (let k = 0; k <= sequencia.length; k++) {
    const total = precificar(unidades, [...fechados, ...sequencia.slice(0, k)]);
    if (total <= menorTotal) {
      menorTotal = total;
      melhorK = k;
    }
  }
  precificar(unidades, [...fechados, ...sequencia.slice(0, melhorK)]);

  const linhas: LinhaConta[] = [];
  let totalCentavos = 0;
  let descontoCentavos = 0;
  for (const item of ativos) {
    const abertas = porItem.get(item.id)!.filter((u) => u.paga === null).map((u): UnidadeAberta => (
      { precoCentavos: u.precoCentavos, reducaoCentavos: Math.min(u.reducao, u.precoCentavos), regra: u.regra,
        ...(u.regraId !== undefined ? { regraId: u.regraId, grupoId: u.grupoId } : {}) }));
    const totalAbertoCentavos = abertas.reduce((s, u) => s + u.precoCentavos - u.reducaoCentavos, 0);
    const totalPagoPorItemCentavos = item.pagas.reduce((s, p) => s + p.quantidade * p.precoUnitarioCentavos, 0);
    // as pagas contam a parte do desconto que já levaram, como na conta fechada
    descontoCentavos += abertas.reduce((s, u) => s + u.reducaoCentavos, 0)
      + porItem.get(item.id)!.reduce((s, u) => s + (u.paga !== null ? u.reducao : 0), 0);
    const pagasEmGrupo = porItem.get(item.id)!.filter((u) => u.paga !== null).map((u) => grupoDe(u) ?? null);
    linhas.push({
      itemId: item.id, quantidadeAberta: abertas.length, unidades: abertas, totalAbertoCentavos, totalPagoPorItemCentavos,
      precoUnitarioCentavos: abertas[0] ? abertas[0].precoCentavos - abertas[0].reducaoCentavos : 0,
      ...(pagasEmGrupo.some((g) => g) ? { pagasEmGrupo } : {}),
    });
    totalCentavos += totalAbertoCentavos + totalPagoPorItemCentavos;
  }
  const grupos = new Map<string, GrupoFechado>();
  for (const u of unidades) {
    const g = grupoDe(u);
    if (g) grupos.set(g.grupoId, g);
  }
  return fecharConta(c, linhas, totalCentavos, descontoCentavos, [...grupos.values()]);
}
