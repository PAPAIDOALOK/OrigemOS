import {
  movimentosDaProducao, referenciaProducao, type Aviso, type Contexto, type ModoProducao, type Movimento,
} from '@origem/core';
import { jaExecutado } from './comandas';
import type { SqlDriver } from './driver';
import { repo } from './repo';
import { custoBaseDe } from './servicos';

export interface Producao {
  /** chave de idempotência: repetir o mesmo id não produz de novo */
  producaoId: string;
  insumoId: string;
  /** na unidade do insumo fabricado */
  quantidade: number;
  modo: ModoProducao;
  /** AAAA-MM-DD; vai na referência dos movimentos (`producao:<producaoId>:<fabricadoEm>`) */
  fabricadoEm: string;
}

/**
 * Produz um insumo com receita, numa transação: `agora` baixa os ingredientes (movimentos `producao`) e dá entrada no
 * fabricado com o custo dos ingredientes usados; `ja_tinha` só dá a entrada, com o custo da receita. Nunca bloqueia
 * por estoque: ingrediente negativo volta em `avisos`. `semCusto`: ingredientes sem custo (o custo da entrada saiu
 * sem eles). Erro de validação desfaz tudo, inclusive a chave.
 */
export function produzir(
  db: SqlDriver,
  p: Producao,
  ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[]; semCusto: string[]; jaExecutado: boolean } {
  return db.transaction(() => {
    const referencia = referenciaProducao(p.producaoId, p.fabricadoEm);
    if (jaExecutado(db, ctx, `producao:${p.producaoId}`)) return { movimentos: [], avisos: [], semCusto: [], jaExecutado: true };
    const lista = repo.listarInsumos(db, ctx.lojaId);
    const insumo = lista.find((i) => i.id === p.insumoId);
    if (!insumo) throw new Error('Insumo não encontrado');
    if (!insumo.receita) throw new Error('Insumo sem receita');
    const insumos = new Map(lista.map((i) => [i.id, i]));
    const ids = [...new Set(insumo.receita.componentes.map((c) => c.insumoId))];
    const custoBase = new Map<string, number>();
    for (const id of ids) {
      const i = insumos.get(id);
      if (i) custoBase.set(id, custoBaseDe(db, i, ctx));
    }
    const { movimentos, avisos, semCusto } = movimentosDaProducao(
      { insumo, quantidade: p.quantidade, modo: p.modo, referencia }, insumos, repo.saldos(db, ctx.lojaId, ids), custoBase, ctx,
    );
    repo.inserirMovimentos(db, movimentos);
    return { movimentos, avisos, semCusto, jaExecutado: false };
  });
}
