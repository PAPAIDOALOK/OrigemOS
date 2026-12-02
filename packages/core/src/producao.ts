import { baixarTotais } from './baixa';
import type { Aviso, ComponenteFicha, Contexto, Insumo, Movimento, ReceitaInsumo, Saldo } from './tipos';

/** `agora`: baixa os ingredientes e dá entrada no fabricado; `ja_tinha`: só a entrada (com o custo da receita). */
export type ModoProducao = 'agora' | 'ja_tinha';

/** Data de fabricação no formato do campo de data: AAAA-MM-DD. */
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Referência dos movimentos de uma produção: `producao:<producaoId>:<fabricadoEm>`. A data de fabricação vai aqui
 * porque o movimento não tem outro campo de texto (e assim não precisa de coluna nova).
 */
export function referenciaProducao(producaoId: string, fabricadoEm: string): string {
  if (producaoId === '' || producaoId.includes(':')) throw new Error(`Produção inválida: ${producaoId}`);
  if (!DATA.test(fabricadoEm)) throw new Error(`Data de fabricação inválida: ${fabricadoEm}`);
  return `producao:${producaoId}:${fabricadoEm}`;
}

/** Lê a referência de uma produção; null se a referência não é de produção. */
export function lerReferenciaProducao(referencia: string | null): { producaoId: string; fabricadoEm: string } | null {
  const m = referencia === null ? null : /^producao:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(referencia);
  return m ? { producaoId: m[1]!, fabricadoEm: m[2]! } : null;
}

function somarPorInsumo(componentes: ComponenteFicha[], fator: number): Map<string, number> {
  const totais = new Map<string, number>();
  for (const c of componentes) totais.set(c.insumoId, (totais.get(c.insumoId) ?? 0) + c.quantidade * fator);
  return totais;
}

/**
 * Custo de um lote sem arredondar e os ingredientes sem custo (sem entrada com custo, ou insumo que não existe).
 * Ingrediente inativo com custo entra no custo, mas a baixa o pula com aviso (mesma regra da venda): o custo diz
 * quanto o fabricado vale pela receita, e o aviso `insumo_inexistente` mostra que aquele ingrediente não foi baixado.
 */
function custoDoLote(receita: ReceitaInsumo, custoBase: Map<string, number>, insumos: Map<string, Insumo>) {
  let total = 0;
  const semCusto: string[] = [];
  for (const c of receita.componentes) {
    const custo = insumos.has(c.insumoId) ? (custoBase.get(c.insumoId) ?? 0) : 0;
    if (custo > 0) total += c.quantidade * custo;
    else if (!semCusto.includes(c.insumoId)) semCusto.push(c.insumoId);
  }
  return { total, semCusto };
}

/**
 * Custo de um lote da receita: `custoBase` é o custo por unidade base de cada ingrediente (garrafa: por ml).
 * O total sai arredondado em centavos; o custo por unidade do fabricado (total / rendimento) sai sem arredondar.
 */
export function custoDaReceita(
  receita: ReceitaInsumo,
  custoBase: Map<string, number>,
  insumos: Map<string, Insumo>,
): { totalCentavos: number; porUnidadeCentavos: number; semCusto: string[] } {
  const { total, semCusto } = custoDoLote(receita, custoBase, insumos);
  return {
    totalCentavos: Math.round(total),
    porUnidadeCentavos: receita.rendimento > 0 ? total / receita.rendimento : 0,
    semCusto,
  };
}

/**
 * Quantos lotes inteiros dá para fazer com o estoque de agora. Garrafa conta as fechadas em ml mais a parte aberta.
 * Ingrediente que não existe, inativo ou garrafa sem volume: 0. Receita sem ingredientes: 0.
 */
export function daParaProduzir(receita: ReceitaInsumo, saldos: Map<string, Saldo>, insumos: Map<string, Insumo>): number {
  let lotes = Infinity;
  for (const [insumoId, porLote] of somarPorInsumo(receita.componentes, 1)) {
    if (!(porLote > 0)) continue;
    const insumo = insumos.get(insumoId);
    if (!insumo || !insumo.ativo) return 0;
    const s = saldos.get(insumoId) ?? { insumoId, principal: 0, abertaMl: 0 };
    let disponivel = s.principal;
    if (insumo.tipo === 'garrafa') {
      const vol = insumo.volumeMl;
      if (vol == null || !(vol > 0)) return 0;
      disponivel = s.principal * vol + s.abertaMl;
    }
    lotes = Math.min(lotes, Math.floor(disponivel / porLote + 1e-9));
  }
  return lotes === Infinity ? 0 : Math.max(0, lotes);
}

/**
 * Movimentos de uma produção de `quantidade` (na unidade do fabricado; pode ser fração de lote):
 * - `agora`: um movimento `producao` negativo por ingrediente (quantidade da receita × quantidade / rendimento),
 *   com a mesma baixa da venda (garrafa tira da parte aberta, abrindo garrafas). Saldo negativo vira aviso.
 * - os dois modos: uma `entrada` do fabricado com custo total = custo dos ingredientes usados, em centavos inteiros.
 *   Se NENHUM ingrediente tem custo, a entrada vai sem custo (`null`), e o custo médio a ignora em vez de puxar a
 *   média para R$ 0 (ex.: a carga inicial "Já tinha pronto" antes de lançar as compras). Custo parcial entra como está.
 * `semCusto`: ingredientes que não somaram no custo (para a tela avisar que o custo saiu menor).
 */
export function movimentosDaProducao(
  p: { insumo: Insumo; quantidade: number; modo: ModoProducao; referencia: string },
  insumos: Map<string, Insumo>,
  saldos: Map<string, Saldo>,
  custoBase: Map<string, number>,
  ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[]; semCusto: string[] } {
  const receita = p.insumo.receita;
  if (!receita) throw new Error('Insumo sem receita');
  if (!(receita.rendimento > 0) || !Number.isFinite(receita.rendimento)) throw new Error(`Rendimento inválido: ${receita.rendimento}`);
  if (!(p.quantidade > 0) || !Number.isFinite(p.quantidade)) throw new Error(`Quantidade inválida: ${p.quantidade}`);
  if (p.modo !== 'agora' && p.modo !== 'ja_tinha') throw new Error(`Modo inválido: ${String(p.modo)}`);

  const fator = p.quantidade / receita.rendimento;
  const lote = custoDoLote(receita, custoBase, insumos);
  const nenhumCusto = receita.componentes.every((c) => lote.semCusto.includes(c.insumoId));
  const custoTotalCentavos = nenhumCusto ? null : Math.round(lote.total * fator);
  const baixa = p.modo === 'agora'
    ? baixarTotais(somarPorInsumo(receita.componentes, fator), insumos, saldos, 'producao', p.referencia, ctx)
    : { movimentos: [], avisos: [] };
  const entrada: Movimento = {
    id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: p.insumo.id, parte: 'principal', quantidade: p.quantidade, tipo: 'entrada',
    custoUnitarioCentavos: custoTotalCentavos === null ? null : custoTotalCentavos / p.quantidade, custoTotalCentavos,
    referencia: p.referencia, aparelho: ctx.aparelho, criadoEm: ctx.agora,
  };
  return { movimentos: [...baixa.movimentos, entrada], avisos: baixa.avisos, semCusto: lote.semCusto };
}
