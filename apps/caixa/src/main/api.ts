import { randomUUID } from 'node:crypto';
import {
  custoMedio, custoPorUnidadeBase, type Contado, type Contexto, type Insumo, type Produto, type Saldo, type TipoMovimento,
} from '@origem/core';
import {
  registrarContagem, registrarEntrada, registrarPerda, registrarVenda, repo, simularVenda, type SqlDriver,
} from '@origem/db';

export interface EstadoSync { ativo: boolean; ultimo: string | null; erro: string | null }
type Venda = { produtoId: string; quantidade: number; escolhas: Record<string, string[]> };
type FiltroMovimentos = { insumoId?: string; tipo?: TipoMovimento; de?: string; ate?: string; referencia?: string };

export interface ApiCaixa {
  listarInsumos(): Promise<Insumo[]>;
  salvarInsumo(i: Insumo): Promise<void>;
  listarProdutos(): Promise<Produto[]>;
  salvarProduto(p: Produto): Promise<void>;
  buscarProduto(id: string): Promise<Produto | undefined>;
  saldos(insumoIds?: string[]): Promise<Saldo[]>; // só dados simples (JSON): nada de Map/Set/Date
  listarMovimentos(filtro?: FiltroMovimentos): Promise<ReturnType<typeof repo.listarMovimentos>>;
  registrarVenda(venda: Venda & { id: string }): Promise<ReturnType<typeof registrarVenda>>;
  simularVenda(venda: Venda): Promise<ReturnType<typeof simularVenda>>;
  registrarEntrada(e: Parameters<typeof registrarEntrada>[1]): Promise<ReturnType<typeof registrarEntrada>>;
  registrarPerda(p: Parameters<typeof registrarPerda>[1]): Promise<ReturnType<typeof registrarPerda>>;
  registrarContagem(itens: { insumoId: string; contado: Contado }[]): Promise<ReturnType<typeof registrarContagem>>;
  /** custo por unidade base (garrafa: por ml) de cada insumo, em centavos */
  custosBase(): Promise<Record<string, number>>;
  estadoSync(): Promise<EstadoSync>;
}

export function criarApi(
  db: SqlDriver,
  ctxBase: { lojaId: string; aparelho: string },
  lerEstadoSync: () => EstadoSync = () => ({ ativo: false, ultimo: null, erro: null }),
): ApiCaixa {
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
    async registrarVenda(v) { return registrarVenda(db, v, ctx()); },
    async simularVenda(v) { return simularVenda(db, v, ctx()); },
    async registrarEntrada(e) { return registrarEntrada(db, e, ctx()); },
    async registrarPerda(p) { return registrarPerda(db, p, ctx()); },
    async registrarContagem(itens) { return registrarContagem(db, itens, ctx()); },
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
