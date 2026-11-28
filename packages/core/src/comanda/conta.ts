import type { Produto } from '../tipos';
import type { EstadoComanda } from './estado';
import type { FormaPagamento } from './tipos';

export interface LinhaConta {
  itemId: string; quantidadeAberta: number; precoUnitarioCentavos: number;
  totalAbertoCentavos: number; totalPagoPorItemCentavos: number;
}
export interface Conta {
  linhas: LinhaConta[]; totalCentavos: number; pagoCentavos: number; restanteCentavos: number; creditoCentavos: number;
}

/** Preço unitário (centavos) pela maior faixa com `aPartirDe` ≤ quantidade; sem faixa alcançada, o preço base. */
export function precoFaixa(produto: Produto, quantidadeTotal: number): number {
  let melhor: { aPartirDe: number; precoUnitarioCentavos: number } | null = null;
  for (const f of produto.faixasPreco) {
    if (f.aPartirDe <= quantidadeTotal && (!melhor || f.aPartirDe > melhor.aPartirDe)) melhor = f;
  }
  return melhor ? melhor.precoUnitarioCentavos : produto.precoCentavos;
}

export function acrescimoPorUnidade(produto: Produto, escolhas: Record<string, string[]>): number {
  let soma = 0;
  for (const [grupoId, opcaoIds] of Object.entries(escolhas)) {
    const grupo = produto.ficha.grupos.find((g) => g.id === grupoId);
    if (!grupo) continue;
    for (const opcaoId of opcaoIds) {
      soma += grupo.opcoes.find((o) => o.id === opcaoId)?.acrescimoCentavos ?? 0;
    }
  }
  return soma;
}

/**
 * Conta da comanda. A faixa usa todas as unidades não canceladas do produto (pagas ou não);
 * só as unidades abertas recebem o preço recalculado, as pagas ficam congeladas.
 */
export function calcularConta(c: EstadoComanda, produtos: Map<string, Produto>): Conta {
  const ativos = c.itens.filter((i) => !i.cancelado);
  const totalPorProduto = new Map<string, number>();
  for (const i of ativos) totalPorProduto.set(i.produtoId, (totalPorProduto.get(i.produtoId) ?? 0) + i.quantidade);

  const linhas: LinhaConta[] = [];
  let totalCentavos = 0;
  for (const i of ativos) {
    const produto = produtos.get(i.produtoId);
    if (!produto) throw new Error(`Produto não encontrado: ${i.produtoId}`);
    const quantidadePaga = i.pagas.reduce((s, p) => s + p.quantidade, 0);
    const quantidadeAberta = i.quantidade - quantidadePaga;
    const precoUnitarioCentavos = precoFaixa(produto, totalPorProduto.get(i.produtoId) ?? 0) + acrescimoPorUnidade(produto, i.escolhas);
    const totalAbertoCentavos = quantidadeAberta * precoUnitarioCentavos;
    const totalPagoPorItemCentavos = i.pagas.reduce((s, p) => s + p.quantidade * p.precoUnitarioCentavos, 0);
    linhas.push({ itemId: i.id, quantidadeAberta, precoUnitarioCentavos, totalAbertoCentavos, totalPagoPorItemCentavos });
    totalCentavos += totalAbertoCentavos + totalPagoPorItemCentavos;
  }
  const pagoCentavos = c.pagamentos.filter((p) => !p.estornado).reduce((s, p) => s + p.valorCentavos, 0);
  return {
    linhas, totalCentavos, pagoCentavos,
    restanteCentavos: Math.max(0, totalCentavos - pagoCentavos),
    creditoCentavos: Math.max(0, pagoCentavos - totalCentavos),
  };
}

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
