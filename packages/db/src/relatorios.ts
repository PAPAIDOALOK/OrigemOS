import {
  consumoInterno, definicoesDeTaxas, descontosDoPeriodo, estadoComanda, exigirGerente, montarEvento, operadoresDeCaixa,
  periodoRelatorio, porFormaDePagamento, taxasDoPeriodo, validarTaxas, vendasDoPeriodo, vendasPorProduto,
  type Autor, type Contexto, type DefinicaoTaxas, type Evento, type ItemComanda, type PercentuaisMaquininha, type PeriodoEscolhido, type PeriodoRelatorio, type RelatorioVendas,
} from '@origem/core';
import { eventosDaComanda, gravarEventos, jaExecutado, paraEvento, resumoDaSessao } from './comandas';
import { listarClientes } from './clientes';
import type { SqlDriver } from './driver';
import { comandasFechadasNoPeriodo } from './metricas';
import { listarMesas, listarPessoas } from './pessoas';
import { repo } from './repo';
import { custosBaseDaLoja } from './servicos';

type LinhaDeEvento = Parameters<typeof paraEvento>[0];

// ---------------------------------------------------------------- período

/** O instante do primeiro evento da loja (o mais antigo), ou null sem eventos. */
export function primeiroEventoDaLoja(db: SqlDriver, lojaId: string): string | null {
  return db.get<{ em: string | null }>('SELECT MIN(criado_em) AS em FROM eventos WHERE loja_id = ?', [lojaId])?.em ?? null;
}

/** O período escolhido em instantes, pelos dias da loja (Máximo desde o primeiro evento). */
export function periodoDoRelatorio(db: SqlDriver, lojaId: string, p: PeriodoEscolhido, agora: string): PeriodoRelatorio {
  return periodoRelatorio(p, agora, typeof p === 'string' && p === 'maximo' ? primeiroEventoDaLoja(db, lojaId) : null);
}

// ---------------------------------------------------------------- leitura

/** Os eventos de cada comanda cujo último fechamento caiu em [de, ate) (a regra de venda de Métricas). */
function comandasDoPeriodo(db: SqlDriver, lojaId: string, de: string, ate: string): Evento[][] {
  return comandasFechadasNoPeriodo(db, lojaId, de, ate).map((id) => eventosDaComanda(db, lojaId, id));
}

/** Os eventos de cada comanda cujo último fechamento foi na sessão de caixa. */
function comandasDaSessao(db: SqlDriver, lojaId: string, sessaoId: string): Evento[][] {
  return db.all<{ comanda_id: string }>(
    `SELECT e.comanda_id FROM eventos e
     WHERE e.loja_id = ? AND e.tipo = 'comanda_fechada' AND e.sessao_id = ?
       AND e.seq = (SELECT MAX(u.seq) FROM eventos u WHERE u.loja_id = e.loja_id AND u.comanda_id = e.comanda_id
                      AND u.tipo IN ('comanda_aberta', 'comanda_reaberta', 'comanda_fechada', 'comanda_cancelada'))`,
    [lojaId, sessaoId],
  ).map((r) => eventosDaComanda(db, lojaId, r.comanda_id));
}

/** Os nomes para mostrar: pessoas, número das mesas, clientes e produtos, por id. */
export interface NomesRelatorio {
  pessoas: Record<string, string>; mesas: Record<string, number>; clientes: Record<string, string>; produtos: Record<string, string>;
}

function nomesDaLoja(db: SqlDriver, lojaId: string): NomesRelatorio {
  return {
    pessoas: Object.fromEntries(listarPessoas(db, lojaId).map((p) => [p.id, p.nome])),
    mesas: Object.fromEntries(listarMesas(db, lojaId).map((m) => [m.id, m.numero])),
    clientes: Object.fromEntries(listarClientes(db, lojaId, { arquivados: true }).map((c) => [c.id, c.nome])),
    produtos: Object.fromEntries(repo.listarProdutos(db, lojaId).map((p) => [p.id, p.nome])),
  };
}

/** A quantidade lançada de um item (no lançamento original), procurando nos eventos dados e depois na loja. */
function quantidadeLancada(db: SqlDriver, lojaId: string, itemId: string, eventos: readonly Evento[]): number | null {
  for (const e of eventos) {
    if (e.tipo !== 'itens_lancados') continue;
    const i = e.itens.find((x) => x.id === itemId);
    if (i) return i.quantidade;
  }
  const linha = db.get<LinhaDeEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND tipo = 'itens_lancados'
       AND EXISTS (SELECT 1 FROM json_each(eventos.dados, '$.itens') j WHERE json_extract(j.value, '$.id') = ?) LIMIT 1`,
    [lojaId, itemId],
  );
  const e = linha ? paraEvento(linha) : null;
  return e?.tipo === 'itens_lancados' ? e.itens.find((x) => x.id === itemId)?.quantidade ?? null : null;
}

/**
 * Custo de uma unidade de cada item: o que a baixa dele tirou do estoque (movimentos `venda` com referência no id do
 * lançamento original — o item transferido aponta para ele) × o custo médio de hoje, ÷ a quantidade lançada. Igual
 * ao CMV (`cmvDoPeriodo`): sem baixa, custo 0.
 */
function custoDasUnidades(db: SqlDriver, lojaId: string): (item: Pick<ItemComanda, 'id' | 'origemIds'>, eventos: readonly Evento[]) => number {
  const custos = custosBaseDaLoja(db, lojaId);
  const cache = new Map<string, number>();
  return (item, eventos) => {
    const raiz = item.origemIds?.[0] ?? item.id;
    const ja = cache.get(raiz);
    if (ja !== undefined) return ja;
    const total = repo.listarMovimentos(db, { lojaId, referencia: raiz, tipo: 'venda' })
      .reduce((t, m) => t - m.quantidade * (custos.get(m.insumoId) ?? 0), 0);
    const quantidade = total === 0 ? null : quantidadeLancada(db, lojaId, raiz, eventos);
    const unidade = quantidade ? total / quantidade : 0;
    cache.set(raiz, unidade);
    return unidade;
  };
}

// ---------------------------------------------------------------- abas

/** Vendas detalhadas (cards, porta e a tabela "Todas as vendas"), com os nomes. */
export function relatorioVendas(db: SqlDriver, lojaId: string, de: string, ate: string): RelatorioVendas & { nomes: NomesRelatorio } {
  return { ...vendasDoPeriodo(comandasDoPeriodo(db, lojaId, de, ate)), nomes: nomesDaLoja(db, lojaId) };
}

/** Vendas por produto: unidades, vendido, custo (custo médio da baixa) e margem. */
export function relatorioPorProduto(db: SqlDriver, lojaId: string, de: string, ate: string): ReturnType<typeof vendasPorProduto> {
  const comandas = comandasDoPeriodo(db, lojaId, de, ate);
  const custo = custoDasUnidades(db, lojaId);
  // cada item da venda com o estado dele e os eventos da comanda (para achar a quantidade lançada)
  const itens = new Map<string, { item: ItemComanda; eventos: Evento[] }>();
  for (const eventos of comandas) {
    if (!eventos.some((x) => x.tipo === 'comanda_aberta')) continue;
    for (const item of estadoComanda(eventos).itens) itens.set(item.id, { item, eventos });
  }
  const cadastro = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, { nome: p.nome, categoria: p.categoria }]));
  return vendasPorProduto(vendasDoPeriodo(comandas).vendas, (i) => {
    const achado = itens.get(i.itemId);
    return achado ? custo(achado.item, achado.eventos) : 0;
  }, cadastro);
}

/** Por forma de pagamento: um total por forma e os pagamentos das vendas (estornados marcados). */
export function relatorioFormas(db: SqlDriver, lojaId: string, de: string, ate: string): ReturnType<typeof porFormaDePagamento> {
  return porFormaDePagamento(vendasDoPeriodo(comandasDoPeriodo(db, lojaId, de, ate)).vendas);
}

/** Descontos dados nas vendas do período (os removidos não contam). */
export function relatorioDescontos(db: SqlDriver, lojaId: string, de: string, ate: string): ReturnType<typeof descontosDoPeriodo> {
  return descontosDoPeriodo(comandasDoPeriodo(db, lojaId, de, ate));
}

/** Consumo interno (casa e equipe) das comandas fechadas no período, ao preço e ao custo. */
export function relatorioConsumoInterno(db: SqlDriver, lojaId: string, de: string, ate: string): ReturnType<typeof consumoInterno> {
  const comandas = comandasDoPeriodo(db, lojaId, de, ate);
  const custo = custoDasUnidades(db, lojaId);
  const eventosDoItem = new Map<string, Evento[]>();
  for (const e of comandas) for (const x of e) if (x.tipo === 'itens_lancados') for (const i of x.itens) eventosDoItem.set(i.id, e);
  return consumoInterno(comandas, (i) => custo(i, eventosDoItem.get(i.id) ?? []));
}

/** Operador de caixa: uma linha por abertura de caixa no período (`resumoSessao`) com as vendas fechadas nela. */
export function relatorioOperadores(db: SqlDriver, lojaId: string, de: string, ate: string): ReturnType<typeof operadoresDeCaixa> {
  const aberturas = db.all<{ sessao_id: string }>(
    `SELECT sessao_id FROM eventos WHERE loja_id = ? AND tipo = 'caixa_aberto' AND criado_em >= ? AND criado_em < ? ORDER BY seq`,
    [lojaId, de, ate],
  );
  return operadoresDeCaixa(aberturas.map(({ sessao_id }) => {
    const fechamento = db.get<{ criado_em: string }>(
      `SELECT criado_em FROM eventos WHERE loja_id = ? AND sessao_id = ? AND tipo = 'caixa_fechado' ORDER BY seq DESC LIMIT 1`,
      [lojaId, sessao_id],
    );
    return {
      resumo: resumoDaSessao(db, lojaId, sessao_id), fechadaEm: fechamento?.criado_em ?? null,
      vendas: vendasDoPeriodo(comandasDaSessao(db, lojaId, sessao_id)).vendas,
    };
  }));
}

// ---------------------------------------------------------------- taxas da maquininha

/** As definições de taxas da maquininha (em ordem de gravação) e a atual (a última gravada). */
export function taxasMaquininha(db: SqlDriver, lojaId: string): { atual: DefinicaoTaxas | null; definicoes: DefinicaoTaxas[] } {
  const definicoes = definicoesDeTaxas(db.all<LinhaDeEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND tipo = 'taxas_maquininha_definidas' ORDER BY seq, rowid`, [lojaId],
  ).map(paraEvento));
  return { atual: definicoes.at(-1) ?? null, definicoes };
}

/**
 * Define as taxas da maquininha (gerente), valendo a partir de `desde` (AAAA-MM-DD). Repetir o mesmo `definicaoId` não
 * grava nada de novo.
 */
export function definirTaxasMaquininha(
  db: SqlDriver, t: { definicaoId: string; percentuais: PercentuaisMaquininha; desde: string }, autor: Autor, ctx: Contexto,
): { definicao: DefinicaoTaxas; jaExecutado: boolean } {
  exigirGerente(autor);
  validarTaxas(t);
  return db.transaction(() => {
    const ja = jaExecutado(db, ctx, `taxas:${t.definicaoId}`);
    if (!ja) {
      gravarEventos(db, [montarEvento(ctx, autor, null, null, {
        tipo: 'taxas_maquininha_definidas', definicaoId: t.definicaoId,
        percentuais: { debito: t.percentuais.debito, credito: t.percentuais.credito, pix: t.percentuais.pix }, desde: t.desde,
      })]);
    }
    const definicao = taxasMaquininha(db, ctx.lojaId).definicoes.find((d) => d.definicaoId === t.definicaoId);
    if (!definicao) throw new Error('Definição não encontrada');
    return { definicao, jaExecutado: ja };
  });
}

/** Taxas estimadas do período: os pagamentos das vendas × a taxa que valia no dia de cada um, e a definição atual. */
export function relatorioTaxas(db: SqlDriver, lojaId: string, de: string, ate: string): ReturnType<typeof taxasDoPeriodo> & { atual: DefinicaoTaxas | null } {
  const { atual, definicoes } = taxasMaquininha(db, lojaId);
  const { pagamentos } = relatorioFormas(db, lojaId, de, ate);
  return { ...taxasDoPeriodo(pagamentos, definicoes), atual };
}
