import {
  ajusteContagem, calcularBaixa, ehVendaDeTeste, MSG_NAO_E_POR_PESO, MSG_PESO, custoMedio, custoPorUnidadeBase, custoTeorico, MSG_REMOVIDO,
  type Aviso, type Contado, type Contexto, type Insumo, type Movimento, type Produto,
} from '@origem/core';
import type { SqlDriver } from './driver';
import { repo } from './repo';

/**
 * `removidos`: insumos que o cliente tirou (não saem da receita); ausente = nenhum. `pesoGramas`: só produto por quilo
 * (sai a ficha × gramas ÷ 1000); ausente = por unidade.
 */
export interface VendaEntrada {
  produtoId: string; quantidade: number; escolhas: Record<string, string[]>; removidos?: string[]; pesoGramas?: number;
}

function achar<T extends { id: string }>(lista: T[], id: string, erro: string): T {
  const r = lista.find((x) => x.id === id);
  if (!r) throw new Error(erro);
  return r;
}

function idsDaFicha(p: Produto): string[] {
  const ids = new Set<string>();
  for (const c of p.ficha.fixos) ids.add(c.insumoId);
  for (const g of p.ficha.grupos) for (const o of g.opcoes) for (const c of o.componentes) ids.add(c.insumoId);
  return [...ids];
}

function calcular(db: SqlDriver, venda: VendaEntrada, referencia: string, ctx: Contexto) {
  const produto: Produto | undefined = repo.buscarProduto(db, ctx.lojaId, venda.produtoId);
  if (!produto) throw new Error('Produto não encontrado');
  // como no lançar: só dá para tirar o que a ficha deixa
  const removiveis = produto.ficha.removiveis ?? [];
  if (venda.removidos !== undefined
      && (!Array.isArray(venda.removidos) || venda.removidos.some((r) => typeof r !== 'string' || !removiveis.includes(r)))) {
    throw new Error(MSG_REMOVIDO);
  }
  // como no lançar: por quilo exige 1 unidade com o peso em gramas inteiros; produto comum não leva peso
  if (produto.ficha.porQuilo) {
    const peso = venda.pesoGramas;
    if (venda.quantidade !== 1 || typeof peso !== 'number' || !Number.isInteger(peso) || peso <= 0) throw new Error(MSG_PESO);
  } else if (venda.pesoGramas !== undefined) {
    throw new Error(MSG_NAO_E_POR_PESO);
  }
  const insumos = new Map(repo.listarInsumos(db, ctx.lojaId).map((i) => [i.id, i]));
  const saldos = repo.saldos(db, ctx.lojaId, idsDaFicha(produto));
  const baixa = calcularBaixa({ produto, quantidade: venda.quantidade, escolhas: venda.escolhas, removidos: venda.removidos,
    ...(venda.pesoGramas !== undefined ? { pesoGramas: venda.pesoGramas } : {}) }, insumos, saldos, referencia, ctx);
  return { produto, insumos, ...baixa };
}

/** Custo por unidade base (garrafa: por ml) pelo custo médio das entradas, sem arredondar. */
export function custoBaseDe(db: SqlDriver, insumo: Insumo, ctx: Contexto): number {
  const ms = repo.listarMovimentos(db, { lojaId: ctx.lojaId, insumoId: insumo.id, tipo: 'entrada' });
  return custoPorUnidadeBase(insumo, custoMedio(ms, insumo.id));
}

/** O custo por unidade base (garrafa: por ml) de cada insumo da loja, pelo custo médio das entradas, sem arredondar. */
export function custosBaseDaLoja(db: SqlDriver, lojaId: string): Map<string, number> {
  const entradas = repo.listarMovimentos(db, { lojaId, tipo: 'entrada' });
  return new Map(repo.listarInsumos(db, lojaId).map((i) => [i.id, custoPorUnidadeBase(i, custoMedio(entradas, i.id))]));
}

/**
 * Custo das mercadorias vendidas (CMV) no período [de, ate) (instantes ISO): os movimentos `venda` (as devoluções de
 * cancelamento e estorno, que são `venda` com sinal contrário, descontam) × o custo médio de hoje de cada insumo,
 * arredondado no fim. Simular venda (`teste:`) não é venda.
 */
export function cmvDoPeriodo(db: SqlDriver, lojaId: string, de: string, ate: string): number {
  const custos = custosBaseDaLoja(db, lojaId);
  let total = 0;
  for (const m of repo.listarMovimentos(db, { lojaId, tipo: 'venda', de, ate })) {
    if (m.criadoEm >= ate || ehVendaDeTeste(m.referencia)) continue;
    total += -m.quantidade * (custos.get(m.insumoId) ?? 0);
  }
  return Math.round(total);
}

export function registrarVenda(
  db: SqlDriver,
  venda: VendaEntrada & { id: string },
  ctx: Contexto,
): { avisos: Aviso[]; jaRegistrada: boolean } {
  return db.transaction(() => {
    if (repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia: venda.id }).length > 0) {
      return { avisos: [], jaRegistrada: true };
    }
    const { movimentos, avisos } = calcular(db, venda, venda.id, ctx);
    repo.inserirMovimentos(db, movimentos);
    return { avisos, jaRegistrada: false };
  });
}

export function simularVenda(
  db: SqlDriver,
  venda: VendaEntrada,
  ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[]; custoTeoricoCentavos: number } {
  return db.transaction(() => {
    const { produto, insumos, movimentos, avisos } = calcular(db, venda, 'simulacao', ctx);
    const custoBase = new Map<string, number>();
    for (const id of idsDaFicha(produto)) {
      const i = insumos.get(id);
      if (i) custoBase.set(id, custoBaseDe(db, i, ctx));
    }
    const unitario = custoTeorico(produto, venda.escolhas, insumos, custoBase, venda.removidos);
    const fator = venda.pesoGramas !== undefined ? venda.pesoGramas / 1000 : 1;
    return { movimentos, avisos, custoTeoricoCentavos: unitario * venda.quantidade * fator };
  });
}

export function registrarEntrada(
  db: SqlDriver,
  e: { insumoId: string; embalagem: string | null; quantidade: number; custoTotalCentavos: number },
  ctx: Contexto,
): Movimento {
  return db.transaction(() => {
    const insumo = achar(repo.listarInsumos(db, ctx.lojaId), e.insumoId, 'Insumo não encontrado');
    let fator = 1;
    if (e.embalagem !== null) {
      const emb = insumo.embalagens.find((x) => x.nome === e.embalagem);
      if (!emb) throw new Error('Embalagem não encontrada');
      fator = emb.fator;
    }
    if (!(e.quantidade > 0)) throw new Error(`Quantidade inválida: ${e.quantidade}`);
    if (!Number.isInteger(e.custoTotalCentavos) || e.custoTotalCentavos < 0) throw new Error(`Custo inválido: ${e.custoTotalCentavos}`);
    const quantidadePrincipal = e.quantidade * fator;
    // guarda o total exato; o unitário é só total / quantidade (sem arredondar: gelo a 0,4 c/g não pode virar 0)
    const m: Movimento = {
      id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: insumo.id, parte: 'principal', quantidade: quantidadePrincipal,
      tipo: 'entrada', custoUnitarioCentavos: e.custoTotalCentavos / quantidadePrincipal, custoTotalCentavos: e.custoTotalCentavos,
      referencia: null, aparelho: ctx.aparelho, criadoEm: ctx.agora,
    };
    repo.inserirMovimentos(db, [m]);
    return m;
  });
}

export function registrarPerda(
  db: SqlDriver,
  p: { insumoId: string; parte: 'principal' | 'aberta'; quantidade: number; motivo: string },
  ctx: Contexto,
): Movimento {
  return db.transaction(() => {
    const insumo = achar(repo.listarInsumos(db, ctx.lojaId), p.insumoId, 'Insumo não encontrado');
    if (!(p.quantidade > 0)) throw new Error(`Quantidade inválida: ${p.quantidade}`);
    const m: Movimento = {
      id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: insumo.id, parte: p.parte, quantidade: -p.quantidade,
      tipo: 'perda', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: `perda:${p.motivo}`, aparelho: ctx.aparelho, criadoEm: ctx.agora,
    };
    repo.inserirMovimentos(db, [m]);
    return m;
  });
}

export function registrarContagem(
  db: SqlDriver,
  itens: { insumoId: string; contado: Contado }[],
  ctx: Contexto,
): { insumoId: string; quantidadeBase: number; valorCentavos: number }[] {
  return db.transaction(() => {
    const insumos = repo.listarInsumos(db, ctx.lojaId);
    const ids = itens.map((it) => it.insumoId);
    if (new Set(ids).size !== ids.length) throw new Error('Insumo repetido na contagem');
    const saldos = repo.saldos(db, ctx.lojaId, ids);
    const referencia = ctx.novoId();
    const todos: Movimento[] = [];
    const resultado = itens.map((it) => {
      const insumo = achar(insumos, it.insumoId, 'Insumo não encontrado');
      const saldo = saldos.get(insumo.id) ?? { insumoId: insumo.id, principal: 0, abertaMl: 0 };
      const { movimentos, divergencia } = ajusteContagem(insumo, saldo, it.contado, custoBaseDe(db, insumo, ctx), referencia, ctx);
      todos.push(...movimentos);
      return { insumoId: insumo.id, ...divergencia };
    });
    repo.inserirMovimentos(db, todos);
    return resultado;
  });
}
