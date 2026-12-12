// Quem é o dono de um código de barras na loja: a regra de "mesmo código" que o cadastro pelo catálogo e o salvar de produto dividem.
import { eanValido, mesmoGtin, type Produto } from '@origem/core';

/** Os insumos que a ficha do produto usa (fixos e opções dos grupos). */
export const insumosDaFicha = (p: Produto): string[] => [
  ...p.ficha.fixos.map((c) => c.insumoId),
  ...p.ficha.grupos.flatMap((g) => g.opcoes.flatMap((o) => o.componentes.map((c) => c.insumoId))),
];

/**
 * O código já gravado é o mesmo que o novo? Igual, ou o mesmo GTIN quando o gravado também é código de barras válido
 * (um código interno como "00" ou de 7 dígitos não pega um EAN-8 que começa com 0).
 */
export const mesmoCodigo = (gravado: string, novo: string): boolean =>
  gravado === novo || (eanValido(gravado) && mesmoGtin(gravado, novo));

/**
 * O produto ATIVO, de id diferente, que já é dono do código: tem o mesmo código, ou usa na ficha um insumo ligado a ele
 * em `codigos_insumo`. `insumosDoProduto` são os insumos do próprio produto, que não contam como de outro.
 */
export function donoDoCodigo(
  produtos: Produto[], codigosEan: { codigo: string; insumoId: string | null }[], codigo: string, produtoId: string, insumosDoProduto: string[] = [],
): Produto | undefined {
  const insumosDoCodigo = codigosEan
    .filter((x) => x.insumoId !== null && !insumosDoProduto.includes(x.insumoId) && mesmoCodigo(x.codigo, codigo))
    .map((x) => x.insumoId as string);
  return produtos.find((p) => p.id !== produtoId && p.ativo
    && ((p.codigo !== null && mesmoCodigo(p.codigo, codigo)) || insumosDaFicha(p).some((i) => insumosDoCodigo.includes(i))));
}
