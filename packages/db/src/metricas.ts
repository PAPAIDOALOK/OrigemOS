import { estadoComanda, type Evento } from '@origem/core';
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
 * Consumo da loja da comanda: pagamentos em fiado com devedor "loja" que não foram estornados. É a mesma regra do
 * painel do dono (vendas do dia), que também não conta o fiado da casa como venda.
 */
function consumoDaLoja(eventos: readonly Evento[]): number {
  const estornados = new Set(eventos.flatMap((e) => (e.tipo === 'pagamento_estornado' ? [e.pagamentoId] : [])));
  return eventos.reduce((t, e) => (e.tipo === 'pagamento' && e.devedor?.tipo === 'loja' && !estornados.has(e.pagamentoId)
    ? t + e.valorCentavos : t), 0);
}

/**
 * Vendas por produto das comandas fechadas no período [de, ate) (pela hora do fechamento), lidas das linhas finais
 * (preço menos redução de cada unidade). Comanda cancelada não conta; a reaberta e fechada de novo conta uma vez,
 * pelo último fechamento.
 */
export function metricasEstoque(db: SqlDriver, lojaId: string, de: string, ate: string): MetricasEstoque {
  const fechadas = db.all<{ comanda_id: string }>(
    `SELECT e.comanda_id FROM eventos e
     WHERE e.loja_id = ? AND e.tipo = 'comanda_fechada' AND e.criado_em >= ? AND e.criado_em < ?
       AND e.seq = (SELECT MAX(u.seq) FROM eventos u WHERE u.loja_id = e.loja_id AND u.comanda_id = e.comanda_id
                      AND u.tipo IN ('comanda_aberta', 'comanda_reaberta', 'comanda_fechada', 'comanda_cancelada'))`,
    [lojaId, de, ate],
  );
  const cadastro = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
  const porProduto = new Map<string, VendaProduto>();
  for (const { comanda_id } of fechadas) {
    const eventos = eventosDaComanda(db, lojaId, comanda_id);
    const c = estadoComanda(eventos);
    // comanda fechada antes de existirem as linhas finais (c.final nulo): sem valores gravados, não entra
    if (!c.final) continue;
    const total = c.final.totalCentavos;
    const consumo = consumoDaLoja(eventos);
    if (consumo > 0 && consumo >= total) continue; // tudo foi consumo da loja: não é venda
    const unidades: { produtoId: string; valor: number }[] = [];
    for (const linha of c.final.linhas) {
      const item = c.itens.find((i) => i.id === linha.itemId);
      if (!item || item.cancelado) continue;
      for (const u of linha.unidades) unidades.push({ produtoId: item.produtoId, valor: u.precoCentavos - (u.reducaoCentavos ?? 0) });
    }
    // parte paga em consumo da loja: cada unidade vale a proporção do que não foi consumo, o resto na última
    const bruto = unidades.reduce((t, u) => t + u.valor, 0);
    const alvo = consumo > 0 ? Math.round((bruto * (total - consumo)) / total) : bruto;
    let acumulado = 0;
    unidades.forEach((u, k) => {
      const valor = consumo === 0 ? u.valor
        : k === unidades.length - 1 ? alvo - acumulado : Math.floor((u.valor * (total - consumo)) / total);
      acumulado += valor;
      const p = cadastro.get(u.produtoId);
      const venda = porProduto.get(u.produtoId)
        ?? { produtoId: u.produtoId, nome: p?.nome ?? u.produtoId, categoria: p?.categoria ?? '', quantidade: 0, faturamentoCentavos: 0 };
      venda.quantidade += 1;
      venda.faturamentoCentavos += valor;
      porProduto.set(u.produtoId, venda);
    });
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
