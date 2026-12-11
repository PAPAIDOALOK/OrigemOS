// Cadastrar um produto do catálogo Origem: tudo numa transação só (insumo, produto, códigos de barras e entrada de estoque).
// Qualquer erro desfaz tudo. A foto é copiada depois do commit, e falhar nela não desfaz o cadastro.
import { ErroComando, eanValido, gtinNormal, mesmoGtin, type Contexto, type Insumo, type Produto } from '@origem/core';
import { acharCodigo, listarCodigosEan, registrarEntrada, repo, salvarCodigo, type SqlDriver } from '@origem/db';

export const MSG_CODIGO_INVALIDO = 'Código de barras inválido (confira os números)';
export const MSG_FOTO_NAO_COPIADA = 'Produto cadastrado, mas a foto não foi copiada';

export interface CadastroDoCatalogo {
  produto: Produto;
  insumo: Insumo;
  /** os códigos de barras: o da unidade (embalagem null) e o do pacote (nome da embalagem) */
  codigos: { codigo: string; embalagem: string | null }[];
  /** a entrada de estoque, quando o dono disse quanto pagou e quantos entraram */
  entrada: { embalagem: string | null; quantidade: number; custoTotalCentavos: number } | null;
}

/** Os insumos que a ficha do produto usa (fixos e opções dos grupos). */
const insumosDaFicha = (p: Produto): string[] => [
  ...p.ficha.fixos.map((c) => c.insumoId),
  ...p.ficha.grupos.flatMap((g) => g.opcoes.flatMap((o) => o.componentes.map((c) => c.insumoId))),
];

/**
 * O código já gravado é o mesmo que o novo? Igual, ou o mesmo GTIN quando o gravado também é código de barras válido
 * (um código interno como "00" ou de 7 dígitos não pega um EAN-8 que começa com 0).
 */
const mesmoCodigo = (gravado: string, novo: string): boolean =>
  gravado === novo || (eanValido(gravado) && mesmoGtin(gravado, novo));

/** Os códigos que a loja já tem: o de produto ATIVO e os de embalagem de um insumo usado na ficha de produto ATIVO. */
export function codigosNaLoja(db: SqlDriver, lojaId: string, codigosEan: { codigo: string; insumoId: string | null }[]): string[] {
  const ativos = repo.listarProdutos(db, lojaId).filter((p) => p.ativo);
  const usados = new Set(ativos.flatMap(insumosDaFicha));
  const codigos = new Set<string>();
  for (const p of ativos) if (p.codigo) codigos.add(p.codigo);
  for (const c of codigosEan) if (c.insumoId !== null && usados.has(c.insumoId)) codigos.add(c.codigo);
  return [...codigos];
}

/**
 * Grava o cadastro numa transação; lança `ErroComando` (nada gravado) com código inválido ou já de outro produto.
 * A conferência compara GTIN (`mesmoGtin`): um UPC-A de 12 dígitos e o mesmo com 0 na frente são o mesmo código.
 */
export function cadastrarDoCatalogo(db: SqlDriver, lojaId: string, c: CadastroDoCatalogo, ctx: Contexto): void {
  db.transaction(() => {
    const insumo: Insumo = { ...c.insumo, lojaId };
    const produto: Produto = { ...c.produto, lojaId, ficha: { fixos: [{ insumoId: insumo.id, quantidade: 1 }], grupos: [] } };
    const produtos = repo.listarProdutos(db, lojaId);
    const jaExistia = produtos.some((p) => p.id === produto.id);
    // o código do produto e os dos códigos de barras: todos EAN certo, sem repetir entre si
    const ligados = c.codigos.map((x) => x.codigo);
    if (new Set(ligados.map(gtinNormal)).size < ligados.length) throw new ErroComando(MSG_CODIGO_INVALIDO);
    const daLoja = listarCodigosEan(db, lojaId);
    for (const codigo of new Set([...(produto.codigo ? [produto.codigo] : []), ...ligados])) {
      if (!eanValido(codigo)) throw new ErroComando(MSG_CODIGO_INVALIDO);
      const insumosDoCodigo = daLoja.filter((x) => x.insumoId !== null && mesmoCodigo(x.codigo, codigo)).map((x) => x.insumoId as string);
      const dono = produtos.find((p) => p.id !== produto.id && p.ativo
        && ((p.codigo !== null && mesmoCodigo(p.codigo, codigo)) || insumosDaFicha(p).some((i) => insumosDoCodigo.includes(i))));
      if (dono) throw new ErroComando(`Esse código já é de ${dono.nome}`);
      const outroInsumo = insumosDoCodigo.find((i) => i !== insumo.id);
      if (outroInsumo !== undefined) {
        const outro = repo.listarInsumos(db, lojaId).find((i) => i.id === outroInsumo);
        throw new ErroComando(`Esse código já é de ${outro?.nome ?? 'outro produto'}`);
      }
    }
    repo.salvarInsumo(db, insumo);
    repo.salvarProduto(db, produto);
    for (const { codigo, embalagem } of c.codigos) {
      const ja = acharCodigo(db, lojaId, 'ean', codigo);
      // repetir o mesmo cadastro mantém o id já gravado
      salvarCodigo(db, { id: ja?.id ?? ctx.novoId(), lojaId, tipo: 'ean', codigo, insumoId: insumo.id, embalagem, atualizadoEm: ctx.agora });
    }
    // repetir o cadastro (mesmos ids) regrava o que já está lá, mas não dá a entrada de novo
    if (c.entrada && !jaExistia) registrarEntrada(db, { insumoId: insumo.id, ...c.entrada }, ctx);
  });
}
