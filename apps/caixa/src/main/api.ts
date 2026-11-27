import { randomUUID } from 'node:crypto';
import { custoMedio, custoPorUnidadeBase, type Contexto, type Produto } from '@origem/core';
import {
  registrarContagem, registrarEntrada, registrarPerda, registrarVenda, repo, simularVenda, type SqlDriver,
} from '@origem/db';
import { ESTADO_SYNC_DESLIGADO, MSG_RESTAURANDO, type ApiCaixa, type EstadoSync } from '../shared/api';

export type { ApiCaixa, EstadoSync } from '../shared/api';

export function criarApi(
  db: SqlDriver,
  ctxBase: { lojaId: string; aparelho: string },
  lerEstadoSync: () => EstadoSync = () => ({ ...ESTADO_SYNC_DESLIGADO }),
): ApiCaixa {
  // enquanto a reinstalação puxa os dados da nuvem, nada de gravar movimentos (a tela também desabilita)
  const liberado = (): void => {
    if (lerEstadoSync().restaurando) throw new Error(MSG_RESTAURANDO);
  };
  const ctx = (): Contexto => ({ ...ctxBase, agora: new Date().toISOString(), novoId: () => randomUUID() });
  // async: qualquer erro síncrono dos serviços vira Promise rejeitada com a mesma mensagem
  const { lojaId } = ctxBase;
  return {
    async listarInsumos() { return repo.listarInsumos(db, lojaId); },
    async salvarInsumo(i) { repo.salvarInsumo(db, { ...i, lojaId }); },
    async listarProdutos() { return repo.listarProdutos(db, lojaId); },
    async salvarProduto(p) { repo.salvarProduto(db, { ...p, lojaId }); },
    async buscarProduto(id) { return repo.buscarProduto(db, lojaId, id); },
    async saldos(ids) { return [...repo.saldos(db, lojaId, ids).values()]; },
    async listarMovimentos(f = {}) { return repo.listarMovimentos(db, { ...f, lojaId }); },
    async registrarVenda(v) { liberado(); return registrarVenda(db, v, ctx()); },
    async simularVenda(v) { return simularVenda(db, v, ctx()); },
    async registrarEntrada(e) { liberado(); return registrarEntrada(db, e, ctx()); },
    async registrarPerda(p) { liberado(); return registrarPerda(db, p, ctx()); },
    async registrarContagem(itens) { liberado(); return registrarContagem(db, itens, ctx()); },
    async custosBase() {
      const out: Record<string, number> = {};
      for (const i of repo.listarInsumos(db, lojaId)) {
        const ms = repo.listarMovimentos(db, { lojaId, insumoId: i.id, tipo: 'entrada' });
        out[i.id] = custoPorUnidadeBase(i, custoMedio(ms, i.id));
      }
      return out;
    },
    async estadoSync() { return lerEstadoSync(); },
  };
}

/** Carrega o cardápio na primeira execução. Devolve quantos produtos salvou (0 se já havia). */
export function semearCardapio(db: SqlDriver, produtos: Produto[], lojaId = 'origem'): number {
  return db.transaction(() => {
    if (repo.listarProdutos(db, lojaId).length > 0) return 0;
    for (const p of produtos) repo.salvarProduto(db, p);
    return produtos.length;
  });
}
