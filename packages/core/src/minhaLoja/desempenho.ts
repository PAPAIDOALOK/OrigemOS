import { diaDaLoja, somarDias } from '../financeiro';
import type { VendaRelatorio } from '../relatorios/vendas';

export interface DesempenhoBalcao {
  /** os pedidos do QR do balcão no período: os retirados (comanda fechada) mais os que ainda estão abertos */
  pedidos: number;
  retirados: number;
  faturamentoCentavos: number;
  /** faturamento ÷ retirados (arredondado); null sem nenhum retirado */
  ticketCentavos: number | null;
  porDia: { dia: string; pedidos: number; centavos: number }[];
  /** os pedidos das mesas feitos pelo QR (comandas fechadas no período) */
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
 * O desempenho do QR do balcão. `vendas`: as vendas dos Relatórios no período (a regra de venda de `partilharVenda`),
 * de onde saem só as de `qr`; o balcão conta por dia do fechamento. `abertos`: o instante de abertura dos pedidos do QR
 * do balcão ainda abertos, que contam como pedido no dia em que foram abertos (sem faturamento até serem retirados).
 */
export function desempenhoDoBalcao(vendas: readonly VendaRelatorio[], abertos: readonly string[], de: string, ate: string): DesempenhoBalcao {
  const balcao = vendas.filter((v) => v.qr === 'balcao');
  const mesas = vendas.filter((v) => v.qr === 'mesa');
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
    mesas: { pedidos: mesas.length, centavos: mesas.reduce((t, v) => t + v.vendidoCentavos, 0) },
  };
}
