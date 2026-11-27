/** Vendas registradas pelo "Simular venda" usam referência `teste:<uuid>` (baixam o estoque de verdade). */
export const PREFIXO_VENDA_TESTE = 'teste:';

export function referenciaVendaDeTeste(id: string): string {
  return `${PREFIXO_VENDA_TESTE}${id}`;
}

export function ehVendaDeTeste(referencia: string | null | undefined): boolean {
  return typeof referencia === 'string' && referencia.startsWith(PREFIXO_VENDA_TESTE);
}
