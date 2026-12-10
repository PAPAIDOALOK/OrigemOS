import { diaDaLoja, somarDias } from '../financeiro';
import type { Evento } from '../comanda/tipos';
import type { VendaRelatorio } from '../relatorios/vendas';

/** O autor dos lançamentos feitos pelo cliente no celular. */
const CLIENTE_QR = 'cliente-qr';

export interface DesempenhoBalcao {
  /** os pedidos do QR do balcão no período: os retirados (comanda fechada) mais os que ainda estão abertos */
  pedidos: number;
  retirados: number;
  faturamentoCentavos: number;
  /** faturamento ÷ retirados (arredondado); null sem nenhum retirado */
  ticketCentavos: number | null;
  porDia: { dia: string; pedidos: number; centavos: number }[];
  /** os pedidos das mesas feitos pelo QR (lotes do cliente nas comandas de mesa fechadas no período) */
  mesas: { pedidos: number; centavos: number };
}

/** Os dias da loja (AAAA-MM-DD) de [de, ate). */
function diasDoPeriodo(de: string, ate: string): string[] {
  const primeiro = diaDaLoja(de);
  const ultimo = diaDaLoja(new Date(Date.parse(ate) - 1).toISOString());
  const dias: string[] = [];
  for (let d = primeiro; d <= ultimo && dias.length < 800; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/**
 * Os pedidos das mesas feitos pelo QR: cada lote lançado por `cliente-qr` numa comanda de mesa vendida no período, não
 * importa quem abriu a comanda, pelo valor das linhas finais dele (antes de qualquer desconto da conta). Lote com todos
 * os itens cancelados não conta. `comandas`: os eventos das comandas fechadas no período, de onde saíram as `vendas`.
 */
export function pedidosNasMesas(comandas: readonly (readonly Evento[])[], vendas: readonly VendaRelatorio[]): { pedidos: number; centavos: number } {
  const porComanda = new Map(vendas.filter((v) => v.tipo === 'mesa').map((v) => [v.comandaId, v]));
  let pedidos = 0;
  let centavos = 0;
  for (const eventos of comandas) {
    for (const e of eventos) {
      if (e.tipo !== 'itens_lancados' || e.pessoaId !== CLIENTE_QR) continue;
      const venda = e.comandaId === null ? undefined : porComanda.get(e.comandaId);
      if (!venda) continue;
      const ids = new Set(e.itens.map((i) => i.id));
      const doLote = venda.itens.filter((i) => ids.has(i.itemId));
      if (doLote.length === 0) continue;
      pedidos += 1;
      centavos += doLote.reduce((t, i) => t + i.brutoCentavos, 0);
    }
  }
  return { pedidos, centavos };
}

/**
 * O desempenho do QR do balcão. `vendas`: as vendas dos Relatórios no período (a regra de venda de `partilharVenda`),
 * de onde saem só as de `qr`; o balcão conta por dia do fechamento. `abertos`: o instante de abertura dos pedidos do QR
 * do balcão ainda abertos, que contam como pedido no dia em que foram abertos (sem faturamento até serem retirados).
 * `mesas`: o card PEDIDOS NAS MESAS (`pedidosNasMesas`).
 */
export function desempenhoDoBalcao(vendas: readonly VendaRelatorio[], abertos: readonly string[], de: string, ate: string,
  mesas: { pedidos: number; centavos: number } = { pedidos: 0, centavos: 0 }): DesempenhoBalcao {
  const balcao = vendas.filter((v) => v.qr === 'balcao');
  const porDia = new Map(diasDoPeriodo(de, ate).map((dia) => [dia, { dia, pedidos: 0, centavos: 0 }]));
  for (const v of balcao) {
    const d = porDia.get(diaDaLoja(v.fechadaEm));
    if (d) { d.pedidos += 1; d.centavos += v.vendidoCentavos; }
  }
  const abertosNoPeriodo = abertos.filter((em) => porDia.has(diaDaLoja(em)));
  for (const em of abertosNoPeriodo) porDia.get(diaDaLoja(em))!.pedidos += 1;
  const faturamento = balcao.reduce((t, v) => t + v.vendidoCentavos, 0);
  return {
    pedidos: balcao.length + abertosNoPeriodo.length, retirados: balcao.length, faturamentoCentavos: faturamento,
    ticketCentavos: balcao.length === 0 ? null : Math.round(faturamento / balcao.length),
    porDia: [...porDia.values()],
    mesas,
  };
}
