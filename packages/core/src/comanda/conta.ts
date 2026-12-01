import type { FormaPagamento } from './tipos';

// o motor de preço mora em ./preco; a conta continua exportada daqui
export { brutoDaLinha, calcularConta, precoFaixa, reducoesDoItem } from './preco';
export type { Conta, LinhaConta, UnidadeAberta } from './preco';

/** Divide em partes iguais; o resto (centavos) vai para a última parte. */
export function dividirIgual(valorCentavos: number, pessoas: number): number[] {
  if (!Number.isInteger(pessoas) || pessoas < 1) throw new Error('Número de pessoas inválido');
  const parte = Math.floor(valorCentavos / pessoas);
  const partes = Array<number>(pessoas).fill(parte);
  partes[pessoas - 1] = valorCentavos - parte * (pessoas - 1);
  return partes;
}

/**
 * Valida um pagamento. Só dinheiro pode passar do restante (o excedente vira troco);
 * as demais formas não podem exceder o restante.
 */
export function aplicarPagamento(
  restanteCentavos: number, forma: FormaPagamento, valorCentavos: number, recebidoCentavos: number | null,
): { valorCentavos: number; trocoCentavos: number } {
  if (!(valorCentavos > 0)) throw new Error('Valor deve ser maior que zero');
  if (forma !== 'dinheiro') {
    if (valorCentavos > restanteCentavos) throw new Error('Valor maior que o restante');
    return { valorCentavos, trocoCentavos: 0 };
  }
  const recebido = recebidoCentavos ?? valorCentavos;
  if (recebido < valorCentavos) throw new Error('Valor recebido menor que o valor');
  const aplicado = Math.min(valorCentavos, restanteCentavos);
  return { valorCentavos: aplicado, trocoCentavos: recebido - aplicado };
}
