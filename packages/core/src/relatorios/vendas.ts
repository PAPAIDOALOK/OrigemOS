import { descontosDaComanda, estadoComanda, type EstadoComanda, type ItemComanda } from '../comanda/estado';
import type { Devedor, Evento, FormaPagamento } from '../comanda/tipos';
import { tipoDeVenda, type TipoVenda } from '../comanda/pedidos';

/** Quem paga o consumo interno: a casa (devedor `loja`) ou a equipe (devedor `equipe`). */
export type DevedorConsumo = Exclude<Devedor['tipo'], 'cliente'>;

/** Relatórios: o que foi pago como consumo da casa e da equipe sai do vendido (vai para Consumo interno). */
export const CONSUMO_INTERNO: readonly DevedorConsumo[] = ['loja', 'equipe'];

export interface UnidadeDaVenda {
  item: ItemComanda;
  /** preço e desconto da unidade nas linhas finais */
  precoCentavos: number; reducaoCentavos: number;
  /** a parte vendida (preço menos desconto, menos a proporção do consumo interno) */
  valorCentavos: number;
  /** o preço na mesma proporção (o vendido antes dos descontos) */
  brutoCentavos: number;
}

export interface PartilhaDaVenda {
  totalCentavos: number;
  /** pago como consumo pelos devedores pedidos (estornos não contam) */
  consumoCentavos: number;
  /** as unidades dos itens não cancelados; vazio quando tudo foi consumo */
  unidades: UnidadeDaVenda[];
}

type Pagamento = Extract<Evento, { tipo: 'pagamento' }>;

const estornadosDe = (eventos: readonly Evento[]): Set<string> =>
  new Set(eventos.flatMap((e) => (e.tipo === 'pagamento_estornado' ? [e.pagamentoId] : [])));

const ehConsumo = (p: Pagamento, devedores: readonly DevedorConsumo[]): boolean =>
  p.devedor !== undefined && p.devedor.tipo !== 'cliente' && devedores.includes(p.devedor.tipo);

/** Divide `valores` na proporção num/den: cada um arredondado para baixo, o resto (do total arredondado) no último. */
function ratear(valores: readonly number[], num: number, den: number): number[] {
  if (num === den) return [...valores];
  const alvo = Math.round((valores.reduce((t, v) => t + v, 0) * num) / den);
  let acumulado = 0;
  return valores.map((v, k) => {
    const parte = k === valores.length - 1 ? alvo - acumulado : Math.floor((v * num) / den);
    acumulado += parte;
    return parte;
  });
}

/**
 * A regra de venda de Métricas (`metricasEstoque`): as unidades dos itens não cancelados das linhas finais (preço
 * menos desconto); a parte paga como consumo (`devedores`) sai na proporção, cada unidade arredondada para baixo e o
 * resto na última. null se a comanda não está fechada com linhas finais (fechamento antigo). Tudo em consumo: sem
 * unidades.
 */
export function partilharVenda(eventos: readonly Evento[], c: EstadoComanda, devedores: readonly DevedorConsumo[]): PartilhaDaVenda | null {
  if (c.situacao !== 'fechada' || !c.final) return null;
  const total = c.final.totalCentavos;
  const estornados = estornadosDe(eventos);
  const consumo = eventos.reduce((t, e) => (e.tipo === 'pagamento' && e.comandaId === c.id && ehConsumo(e, devedores)
    && !estornados.has(e.pagamentoId) ? t + e.valorCentavos : t), 0);
  if (consumo > 0 && consumo >= total) return { totalCentavos: total, consumoCentavos: consumo, unidades: [] };
  const brutas: Omit<UnidadeDaVenda, 'valorCentavos' | 'brutoCentavos'>[] = [];
  for (const linha of c.final.linhas) {
    const item = c.itens.find((i) => i.id === linha.itemId);
    if (!item || item.cancelado) continue;
    for (const u of linha.unidades) brutas.push({ item, precoCentavos: u.precoCentavos, reducaoCentavos: u.reducaoCentavos ?? 0 });
  }
  const num = consumo > 0 ? total - consumo : 1;
  const den = consumo > 0 ? total : 1;
  const valores = ratear(brutas.map((u) => u.precoCentavos - u.reducaoCentavos), num, den);
  const precos = ratear(brutas.map((u) => u.precoCentavos), num, den);
  return {
    totalCentavos: total, consumoCentavos: consumo,
    unidades: brutas.map((u, k) => ({ ...u, valorCentavos: valores[k]!, brutoCentavos: precos[k]! })),
  };
}

/** Unidades de uma unidade do item: o combo conta os itens de dentro (soma das quantidades dos componentes). */
export const unidadesPorUnidade = (item: Pick<ItemComanda, 'retrato'>): number =>
  item.retrato?.combo?.componentes.reduce((t, c) => t + c.quantidade, 0) || 1;

// ---------------------------------------------------------------- vendas detalhadas

export interface ItemDaVenda {
  itemId: string; produtoId: string; lancadoPor: string; lancadoEm: string;
  /** unidades do item nas linhas finais */
  quantidade: number;
  /** "o pacote conta as unidades dele": no combo, os itens de dentro */
  unidades: number;
  brutoCentavos: number; descontoCentavos: number; vendidoCentavos: number;
}

export interface PagamentoDaVenda {
  pagamentoId: string; criadoEm: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null;
  /** recebido menos o valor (só quando houve recebido) */
  trocoCentavos: number;
  recebidoPor: string; sessaoId: string | null; estornado: boolean;
  /** fiado de cliente: para quem ficou */
  devedor: Devedor | null;
}

export interface VendaRelatorio {
  /** 1, 2, 3… na ordem do fechamento dentro do período (o banco troca pelo Nº na história da loja) */
  numero: number;
  comandaId: string; abertaEm: string; fechadaEm: string; fechadaPor: string;
  /** a sessão de caixa em que fechou */
  sessaoId: string | null;
  tipo: TipoVenda;
  mesaId: string | null; cartao: number | null; nome: string | null; numeroNome: number | null; clienteId: string | null;
  /** aberta pelo cliente no celular (QR do balcão ou da mesa); ausente nas outras */
  qr?: 'balcao' | 'mesa';
  itens: ItemDaVenda[];
  unidades: number;
  totalCentavos: number; brutoCentavos: number; descontoCentavos: number; vendidoCentavos: number;
  consumoInternoCentavos: number;
  /** soma por forma, sem estornos e sem o consumo interno, na ordem do primeiro pagamento */
  formas: { forma: FormaPagamento; valorCentavos: number }[];
  /** os pagamentos (estornados inclusive, marcados), sem o consumo interno */
  pagamentos: PagamentoDaVenda[];
}

export interface RelatorioVendas {
  vendas: VendaRelatorio[];
  resumo: {
    vendidoCentavos: number; vendas: number; ticketMedioCentavos: number; unidades: number;
    brutoCentavos: number; descontosCentavos: number; consumoInternoCentavos: number;
  };
  /** Balcão: as vendas feitas na casa (mesa, comanda e balcão); Loja online: as comandas de Entrega e Retirada */
  porta: { balcao: { valorCentavos: number; vendas: number }; lojaOnline: { valorCentavos: number; pedidos: number } };
}

function tipoDa(c: EstadoComanda): VendaRelatorio['tipo'] {
  // a ordem de `tipoDeVenda` põe a mesa antes do balcão; aqui o balcão sempre veio primeiro
  if (c.balcao && !c.online) return 'balcao';
  return tipoDeVenda(c);
}

/** Uma comanda como venda do relatório, ou null se não é venda (não fechada, sem itens ou tudo consumo interno). */
function vendaDe(eventos: readonly Evento[]): Omit<VendaRelatorio, 'numero'> | null {
  if (!eventos.some((e) => e.tipo === 'comanda_aberta')) return null;
  const c = estadoComanda([...eventos]);
  const partilha = partilharVenda(eventos, c, CONSUMO_INTERNO);
  if (!partilha || partilha.unidades.length === 0) return null;
  const fechamento = [...eventos].reverse().find((e) => e.tipo === 'comanda_fechada' && e.comandaId === c.id)!;

  const itens = new Map<string, ItemDaVenda>();
  for (const u of partilha.unidades) {
    const i = itens.get(u.item.id) ?? {
      itemId: u.item.id, produtoId: u.item.produtoId, lancadoPor: u.item.pessoaId, lancadoEm: u.item.lancadoEm,
      quantidade: 0, unidades: 0, brutoCentavos: 0, descontoCentavos: 0, vendidoCentavos: 0,
    };
    i.quantidade += 1;
    i.unidades += unidadesPorUnidade(u.item);
    i.brutoCentavos += u.brutoCentavos;
    i.vendidoCentavos += u.valorCentavos;
    i.descontoCentavos = i.brutoCentavos - i.vendidoCentavos;
    itens.set(u.item.id, i);
  }

  const estornados = estornadosDe(eventos);
  const pagamentos: PagamentoDaVenda[] = eventos.flatMap((e) => (e.tipo === 'pagamento' && e.comandaId === c.id && !ehConsumo(e, CONSUMO_INTERNO)
    ? [{
        pagamentoId: e.pagamentoId, criadoEm: e.criadoEm, forma: e.forma, valorCentavos: e.valorCentavos,
        recebidoCentavos: e.recebidoCentavos, trocoCentavos: e.recebidoCentavos === null ? 0 : e.recebidoCentavos - e.valorCentavos,
        recebidoPor: e.pessoaId, sessaoId: e.sessaoId, estornado: estornados.has(e.pagamentoId), devedor: e.devedor ?? null,
      }]
    : []));
  const formas = new Map<FormaPagamento, number>();
  for (const p of pagamentos) if (!p.estornado) formas.set(p.forma, (formas.get(p.forma) ?? 0) + p.valorCentavos);

  const lista = [...itens.values()];
  const soma = (f: (i: ItemDaVenda) => number) => lista.reduce((t, i) => t + f(i), 0);
  return {
    comandaId: c.id, abertaEm: c.abertaEm, fechadaEm: fechamento.criadoEm, fechadaPor: fechamento.pessoaId,
    sessaoId: fechamento.sessaoId, tipo: tipoDa(c), mesaId: c.mesaId, cartao: c.cartao, nome: c.nome,
    numeroNome: c.numeroNome, clienteId: c.clienteId, ...(c.qr ? { qr: c.qr } : {}), itens: lista, unidades: soma((i) => i.unidades),
    totalCentavos: partilha.totalCentavos, brutoCentavos: soma((i) => i.brutoCentavos),
    descontoCentavos: soma((i) => i.descontoCentavos), vendidoCentavos: soma((i) => i.vendidoCentavos),
    consumoInternoCentavos: partilha.consumoCentavos,
    formas: [...formas].map(([forma, valorCentavos]) => ({ forma, valorCentavos })), pagamentos,
  };
}

/**
 * As vendas do período. `comandas`: os eventos de cada comanda cujo último fechamento caiu no período (a seleção é de
 * quem lê o banco); comanda não fechada (cancelada, reaberta) não é venda. A ordem é a do fechamento.
 */
export function vendasDoPeriodo(comandas: readonly (readonly Evento[])[]): RelatorioVendas {
  const vendas = comandas.flatMap((e) => vendaDe(e) ?? [])
    .sort((a, b) => (a.fechadaEm < b.fechadaEm ? -1 : a.fechadaEm > b.fechadaEm ? 1 : 0))
    .map((v, k) => ({ numero: k + 1, ...v }));
  // a casa de uma comanda toda em consumo não é venda, mas o consumo dela conta
  const consumo = comandas.reduce((t, e) => {
    if (!e.some((x) => x.tipo === 'comanda_aberta')) return t;
    return t + (partilharVenda(e, estadoComanda([...e]), CONSUMO_INTERNO)?.consumoCentavos ?? 0);
  }, 0);
  const soma = (f: (v: VendaRelatorio) => number) => vendas.reduce((t, v) => t + f(v), 0);
  const vendido = soma((v) => v.vendidoCentavos);
  const online = vendas.filter((v) => v.tipo === 'entrega' || v.tipo === 'retirada');
  const vendidoOnline = online.reduce((t, v) => t + v.vendidoCentavos, 0);
  return {
    vendas,
    resumo: {
      vendidoCentavos: vendido, vendas: vendas.length, ticketMedioCentavos: vendas.length === 0 ? 0 : Math.round(vendido / vendas.length),
      unidades: soma((v) => v.unidades), brutoCentavos: soma((v) => v.brutoCentavos), descontosCentavos: soma((v) => v.descontoCentavos),
      consumoInternoCentavos: consumo,
    },
    porta: {
      balcao: { valorCentavos: vendido - vendidoOnline, vendas: vendas.length - online.length },
      lojaOnline: { valorCentavos: vendidoOnline, pedidos: online.length },
    },
  };
}

// ---------------------------------------------------------------- por produto

export interface VendaPorProduto {
  produtoId: string; nome: string; categoria: string;
  /** unidades nas linhas finais (o pacote é 1) */
  quantidade: number;
  /** o pacote conta as unidades dele */
  unidades: number;
  vendidoCentavos: number; custoCentavos: number; margemCentavos: number;
  /** margem ÷ vendido em centésimos de ponto percentual (55,56% = 5556); null sem vendido */
  margemCentesimos: number | null;
}

/**
 * Vendas por produto, do maior vendido para o menor (empate pelo nome). `custoDaUnidade`: custo (centavos, sem
 * arredondar) de uma unidade do item; na venda com consumo interno o custo vai na mesma proporção do vendido.
 */
export function vendasPorProduto(
  vendas: readonly VendaRelatorio[], custoDaUnidade: (i: ItemDaVenda) => number,
  cadastro: ReadonlyMap<string, { nome: string; categoria: string }>,
): { produtos: VendaPorProduto[]; resumo: { produtos: number; unidades: number; vendidoCentavos: number; custoCentavos: number; margemCentavos: number } } {
  const porProduto = new Map<string, Omit<VendaPorProduto, 'margemCentavos' | 'margemCentesimos'>>();
  const custos = new Map<string, number>();
  for (const v of vendas) {
    const fracao = v.consumoInternoCentavos > 0 && v.totalCentavos > 0 ? (v.totalCentavos - v.consumoInternoCentavos) / v.totalCentavos : 1;
    for (const i of v.itens) {
      const p = cadastro.get(i.produtoId);
      const linha = porProduto.get(i.produtoId) ?? { produtoId: i.produtoId, nome: p?.nome ?? i.produtoId, categoria: p?.categoria ?? '',
        quantidade: 0, unidades: 0, vendidoCentavos: 0, custoCentavos: 0 };
      linha.quantidade += i.quantidade;
      linha.unidades += i.unidades;
      linha.vendidoCentavos += i.vendidoCentavos;
      custos.set(i.produtoId, (custos.get(i.produtoId) ?? 0) + custoDaUnidade(i) * i.quantidade * fracao);
      porProduto.set(i.produtoId, linha);
    }
  }
  const produtos: VendaPorProduto[] = [...porProduto.values()].map((p) => {
    const custo = Math.round(custos.get(p.produtoId) ?? 0);
    const margem = p.vendidoCentavos - custo;
    return { ...p, custoCentavos: custo, margemCentavos: margem,
      margemCentesimos: p.vendidoCentavos === 0 ? null : Math.round((margem * 10000) / p.vendidoCentavos) };
  }).sort((a, b) => b.vendidoCentavos - a.vendidoCentavos || a.nome.localeCompare(b.nome, 'pt-BR'));
  const soma = (f: (p: VendaPorProduto) => number) => produtos.reduce((t, p) => t + f(p), 0);
  return {
    produtos,
    resumo: { produtos: produtos.length, unidades: soma((p) => p.unidades), vendidoCentavos: soma((p) => p.vendidoCentavos),
      custoCentavos: soma((p) => p.custoCentavos), margemCentavos: soma((p) => p.margemCentavos) },
  };
}

// ---------------------------------------------------------------- por forma de pagamento

export const FORMAS_PAGAMENTO: readonly FormaPagamento[] = ['dinheiro', 'pix', 'debito', 'credito', 'fiado'];

/**
 * Os pagamentos das vendas do período, na ordem em que aconteceram, e um total por forma. O estornado aparece
 * (marcado) e não soma; o fiado (de cliente) fica na forma dele; o consumo interno não está aqui.
 */
export function porFormaDePagamento(vendas: readonly VendaRelatorio[]): {
  formas: Record<FormaPagamento, { valorCentavos: number; quantidade: number }>;
  pagamentos: (PagamentoDaVenda & { comandaId: string; numero: number })[];
} {
  const formas = Object.fromEntries(FORMAS_PAGAMENTO.map((f) => [f, { valorCentavos: 0, quantidade: 0 }])) as
    Record<FormaPagamento, { valorCentavos: number; quantidade: number }>;
  const pagamentos = vendas.flatMap((v) => v.pagamentos.map((p) => ({ ...p, comandaId: v.comandaId, numero: v.numero })))
    .sort((a, b) => (a.criadoEm < b.criadoEm ? -1 : a.criadoEm > b.criadoEm ? 1 : 0));
  for (const p of pagamentos) {
    if (p.estornado) continue;
    formas[p.forma].valorCentavos += p.valorCentavos;
    formas[p.forma].quantidade += 1;
  }
  return { formas, pagamentos };
}

// ---------------------------------------------------------------- consumo interno

export interface LinhaConsumoInterno {
  pagamentoId: string; comandaId: string; criadoEm: string;
  tipo: 'casa' | 'equipe';
  /** quem consumiu (equipe); null na casa */
  pessoaId: string | null;
  /** quem lançou o pagamento e o gerente que autorizou (só na casa) */
  registradoPor: string; gerenteId: string | null;
  /** os itens que o pagamento marcou (vazio quando pagou um valor) */
  itens: { itemId: string; produtoId: string | null; quantidade: number }[];
  valorCentavos: number;
  /** o custo dos itens da comanda na proporção do valor */
  custoCentavos: number;
}

/**
 * Consumo interno das comandas fechadas do período (a mesma seleção das vendas): os pagamentos não estornados com
 * devedor `loja` (casa) ou `equipe`. `custoDaUnidade`: custo de uma unidade do item (sem ele, custo 0).
 */
export function consumoInterno(
  comandas: readonly (readonly Evento[])[], custoDaUnidade: (i: ItemComanda) => number = () => 0,
): { linhas: LinhaConsumoInterno[]; casaCentavos: number; equipeCentavos: number } {
  const linhas: LinhaConsumoInterno[] = [];
  for (const eventos of comandas) {
    if (!eventos.some((e) => e.tipo === 'comanda_aberta')) continue;
    const c = estadoComanda([...eventos]);
    if (c.situacao !== 'fechada' || !c.final) continue;
    const estornados = estornadosDe(eventos);
    const vivos = c.itens.filter((i) => !i.cancelado);
    const custoComanda = vivos.reduce((t, i) => t + custoDaUnidade(i) * i.quantidade, 0);
    const total = c.final.totalCentavos;
    for (const e of eventos) {
      if (e.tipo !== 'pagamento' || e.comandaId !== c.id || !ehConsumo(e, CONSUMO_INTERNO) || estornados.has(e.pagamentoId)) continue;
      const devedor = e.devedor!;
      linhas.push({
        pagamentoId: e.pagamentoId, comandaId: c.id, criadoEm: e.criadoEm, tipo: devedor.tipo === 'loja' ? 'casa' : 'equipe',
        pessoaId: devedor.tipo === 'equipe' ? devedor.id : null, registradoPor: e.pessoaId, gerenteId: e.gerenteId ?? null,
        itens: e.itens.map((p) => ({ itemId: p.itemId, produtoId: c.itens.find((i) => i.id === p.itemId)?.produtoId ?? null, quantidade: p.quantidade })),
        valorCentavos: e.valorCentavos,
        custoCentavos: total > 0 ? Math.round((custoComanda * Math.min(e.valorCentavos, total)) / total) : 0,
      });
    }
  }
  linhas.sort((a, b) => (a.criadoEm < b.criadoEm ? -1 : a.criadoEm > b.criadoEm ? 1 : 0));
  const soma = (t: LinhaConsumoInterno['tipo']) => linhas.reduce((s, l) => (l.tipo === t ? s + l.valorCentavos : s), 0);
  return { linhas, casaCentavos: soma('casa'), equipeCentavos: soma('equipe') };
}

// ---------------------------------------------------------------- descontos

export interface LinhaDesconto {
  descontoId: string; comandaId: string; criadoEm: string; alvo: 'conta' | 'item'; itemId: string | null;
  produtoId: string | null; motivo: string;
  /** quem pediu (lançou o desconto) e o gerente que liberou */
  pedidoPor: string; gerenteId: string | null;
  /** quanto o desconto tirou dos itens não cancelados (o removido das unidades abertas não conta) */
  valorCentavos: number;
}

/**
 * Os descontos das vendas do período (a mesma aceitação de `vendasDoPeriodo`: comanda paga toda como consumo interno
 * não é venda e fica fora), na ordem em que foram dados, agrupados por motivo e por gerente (do maior valor para o
 * menor). Desconto removido não conta.
 */
export function descontosDoPeriodo(comandas: readonly (readonly Evento[])[]): {
  linhas: LinhaDesconto[]; totalCentavos: number; vendasComDesconto: number;
  porMotivo: { motivo: string; valorCentavos: number; quantidade: number }[];
  porGerente: { gerenteId: string | null; valorCentavos: number; quantidade: number }[];
} {
  const linhas: LinhaDesconto[] = [];
  for (const eventos of comandas) {
    if (!eventos.some((e) => e.tipo === 'comanda_aberta')) continue;
    const c = estadoComanda([...eventos]);
    const partilha = partilharVenda(eventos, c, CONSUMO_INTERNO);
    if (!partilha || partilha.unidades.length === 0) continue;
    const valores = new Map(descontosDaComanda(c).map((d) => [d.descontoId, d.centavos]));
    for (const e of eventos) {
      if (e.tipo !== 'desconto_aplicado' || e.comandaId !== c.id) continue;
      const valor = valores.get(e.descontoId) ?? 0;
      if (valor <= 0) continue;
      linhas.push({
        descontoId: e.descontoId, comandaId: c.id, criadoEm: e.criadoEm, alvo: e.alvo, itemId: e.itemId,
        produtoId: e.itemId === null ? null : c.itens.find((i) => i.id === e.itemId)?.produtoId ?? null,
        motivo: e.motivo, pedidoPor: e.pessoaId, gerenteId: e.gerenteId, valorCentavos: valor,
      });
    }
  }
  linhas.sort((a, b) => (a.criadoEm < b.criadoEm ? -1 : a.criadoEm > b.criadoEm ? 1 : 0));
  const agrupar = <K>(chave: (l: LinhaDesconto) => K) => {
    const m = new Map<K, { valorCentavos: number; quantidade: number }>();
    for (const l of linhas) {
      const g = m.get(chave(l)) ?? { valorCentavos: 0, quantidade: 0 };
      g.valorCentavos += l.valorCentavos;
      g.quantidade += 1;
      m.set(chave(l), g);
    }
    return [...m].sort((a, b) => b[1].valorCentavos - a[1].valorCentavos);
  };
  return {
    linhas, totalCentavos: linhas.reduce((t, l) => t + l.valorCentavos, 0),
    vendasComDesconto: new Set(linhas.map((l) => l.comandaId)).size,
    porMotivo: agrupar((l) => l.motivo).map(([motivo, g]) => ({ motivo, ...g })),
    porGerente: agrupar((l) => l.gerenteId).map(([gerenteId, g]) => ({ gerenteId, ...g })),
  };
}
