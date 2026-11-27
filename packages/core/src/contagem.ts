import type { Contexto, Insumo, Movimento, Saldo } from './tipos';

export type EstimativaAberta = { fracao: 1 | 0.75 | 0.5 | 0.25 | 0 } | { ml: number };
export interface Contado { principal: number; aberta?: EstimativaAberta }

export function ajusteContagem(
  insumo: Insumo,
  saldo: Saldo,
  contado: Contado,
  custoBaseCentavos: number,
  referencia: string,
  ctx: Contexto,
): { movimentos: Movimento[]; divergencia: { quantidadeBase: number; valorCentavos: number } } {
  if (!Number.isFinite(contado.principal) || contado.principal < 0) {
    throw new Error(`Quantidade contada inválida: ${contado.principal}`);
  }

  const movimentos: Movimento[] = [];
  const mov = (parte: Movimento['parte'], quantidade: number): void => {
    movimentos.push({
      id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: insumo.id, parte, quantidade, tipo: 'ajuste_contagem',
      custoUnitarioCentavos: null, custoTotalCentavos: null, referencia, aparelho: ctx.aparelho, criadoEm: ctx.agora,
    });
  };

  let quantidadeBase: number;
  const difPrincipal = contado.principal - saldo.principal;

  if (insumo.tipo === 'simples') {
    if (difPrincipal !== 0) mov('principal', difPrincipal);
    quantidadeBase = difPrincipal;
  } else {
    const volume = insumo.volumeMl;
    if (volume == null || !(volume > 0)) throw new Error(`Volume inválido para garrafa ${insumo.id}`);
    let difAberta = 0;
    if (contado.aberta !== undefined) {
      const abertaMl = 'fracao' in contado.aberta ? contado.aberta.fracao * volume : contado.aberta.ml;
      if (!Number.isFinite(abertaMl) || abertaMl < 0) throw new Error(`Volume aberto inválido: ${abertaMl}`);
      difAberta = abertaMl - saldo.abertaMl;
    }
    if (difPrincipal !== 0) mov('principal', difPrincipal);
    if (difAberta !== 0) mov('aberta', difAberta);
    quantidadeBase = difPrincipal * volume + difAberta;
  }

  const valorCentavos = Math.round(quantidadeBase * custoBaseCentavos) + 0;
  return { movimentos, divergencia: { quantidadeBase, valorCentavos } };
}
