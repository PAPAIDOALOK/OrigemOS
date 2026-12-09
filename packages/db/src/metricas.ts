import { estadoComanda, partilharVenda } from '@origem/core';
import type { SqlDriver } from './driver';
import { eventosDaComanda } from './comandas';
import { repo } from './repo';

export interface VendaProduto { produtoId: string; nome: string; categoria: string; quantidade: number; faturamentoCentavos: number }
export interface MetricasEstoque {
  porCategoria: { categoria: string; faturamentoCentavos: number }[];
  /** por faturamento, do maior para o menor */
  produtos: VendaProduto[];
  classes: { classe: 'A' | 'B' | 'C'; produtos: number; faturamentoCentavos: number }[];
}

/**
 * Curva ABC pelo faturamento: A enquanto o acumulado antes do item é menor que 80%, B enquanto menor que 95%, o resto C.
 * Um item único fica na classe A. `produtos` já vem ordenado por faturamento (maior primeiro).
 */
function classesAbc(produtos: readonly VendaProduto[]): MetricasEstoque['classes'] {
  const classes: MetricasEstoque['classes'] = [
    { classe: 'A', produtos: 0, faturamentoCentavos: 0 }, { classe: 'B', produtos: 0, faturamentoCentavos: 0 },
    { classe: 'C', produtos: 0, faturamentoCentavos: 0 },
  ];
  const total = produtos.reduce((t, p) => t + p.faturamentoCentavos, 0);
  let antes = 0;
  for (const p of produtos) {
    const c = classes[antes * 100 < total * 80 ? 0 : antes * 100 < total * 95 ? 1 : 2]!;
    c.produtos += 1;
    c.faturamentoCentavos += p.faturamentoCentavos;
    antes += p.faturamentoCentavos;
  }
  return classes;
}

/**
 * As comandas cuja última situação é um fechamento que passa no `filtro` (SQL sobre o evento de fechamento `e`, com os
 * seus `parametros`): cancelada não entra; a reaberta e fechada de novo entra uma vez, pelo último fechamento. É a
 * seleção da regra de venda (Métricas, Relatórios).
 */
export function comandasFechadasOnde(db: SqlDriver, lojaId: string, filtro: string, parametros: readonly unknown[]): string[] {
  return db.all<{ comanda_id: string }>(
    `SELECT e.comanda_id FROM eventos e
     WHERE e.loja_id = ? AND e.tipo = 'comanda_fechada' AND (${filtro})
       AND e.seq = (SELECT MAX(u.seq) FROM eventos u WHERE u.loja_id = e.loja_id AND u.comanda_id = e.comanda_id
                      AND u.tipo IN ('comanda_aberta', 'comanda_reaberta', 'comanda_fechada', 'comanda_cancelada'))
     ORDER BY e.seq`,
    [lojaId, ...parametros],
  ).map((r) => r.comanda_id);
}

/** As comandas cujo último fechamento foi no período [de, ate) (pela hora do fechamento). */
export const comandasFechadasNoPeriodo = (db: SqlDriver, lojaId: string, de: string, ate: string): string[] =>
  comandasFechadasOnde(db, lojaId, 'e.criado_em >= ? AND e.criado_em < ?', [de, ate]);

/** As comandas cujo último fechamento foi na sessão de caixa. */
export const comandasFechadasNaSessao = (db: SqlDriver, lojaId: string, sessaoId: string): string[] =>
  comandasFechadasOnde(db, lojaId, 'e.sessao_id = ?', [sessaoId]);

/**
 * Vendas por produto das comandas fechadas no período [de, ate) (pela hora do fechamento), lidas das linhas finais
 * (preço menos redução de cada unidade). Comanda cancelada não conta; a reaberta e fechada de novo conta uma vez,
 * pelo último fechamento. A parte paga em consumo da loja (fiado com devedor "loja", não estornado) sai do
 * faturamento na proporção (`partilharVenda`); a comanda toda em consumo da loja não é venda.
 */
export function metricasEstoque(db: SqlDriver, lojaId: string, de: string, ate: string): MetricasEstoque {
  const cadastro = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
  const porProduto = new Map<string, VendaProduto>();
  for (const comandaId of comandasFechadasNoPeriodo(db, lojaId, de, ate)) {
    const eventos = eventosDaComanda(db, lojaId, comandaId);
    // comanda fechada antes de existirem as linhas finais (c.final nulo): sem valores gravados, não entra
    const partilha = partilharVenda(eventos, estadoComanda(eventos), ['loja']);
    if (!partilha) continue;
    for (const u of partilha.unidades) {
      const p = cadastro.get(u.item.produtoId);
      const venda = porProduto.get(u.item.produtoId)
        ?? { produtoId: u.item.produtoId, nome: p?.nome ?? u.item.produtoId, categoria: p?.categoria ?? '', quantidade: 0, faturamentoCentavos: 0 };
      venda.quantidade += 1;
      venda.faturamentoCentavos += u.valorCentavos;
      porProduto.set(u.item.produtoId, venda);
    }
  }
  const produtos = [...porProduto.values()].sort((a, b) => b.faturamentoCentavos - a.faturamentoCentavos
    || a.nome.localeCompare(b.nome, 'pt-BR'));
  const categorias = new Map<string, number>();
  for (const p of produtos) categorias.set(p.categoria, (categorias.get(p.categoria) ?? 0) + p.faturamentoCentavos);
  return {
    porCategoria: [...categorias].map(([categoria, faturamentoCentavos]) => ({ categoria, faturamentoCentavos }))
      .sort((a, b) => b.faturamentoCentavos - a.faturamentoCentavos),
    produtos,
    classes: classesAbc(produtos),
  };
}
