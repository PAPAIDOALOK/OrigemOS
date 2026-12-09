import {
  calcularBaixa, CLIENTE_QR, daParaMontar, derivarPedidos, ErroComando, ErroEscolha, estadoComanda, ID_CLIENTE_QR,
  type Autor, type Comando, type Contexto, type EstadoComanda, type Insumo, type ItemLancadoEntrada, type Produto, type Saldo,
} from '@origem/core';
import {
  comandasAbertas, contaComanda, eventosDaComanda, executarComando, jaExecutado, lerComanda, sessaoAberta,
} from './comandas';
import type { SqlDriver } from './driver';
import { listarMesas } from './pessoas';
import { repo } from './repo';

export const MSG_CAIXA_FECHADO = 'O caixa está fechado agora';
const MSG_PEDIDO_INVALIDO = 'Confira o pedido e tente de novo';

/** O que o celular do cliente manda: nunca o preço (só o total que ele viu, para o caixa conferir). */
export type PedidoCliente = {
  pedidoId: string;
  itens: { produtoId: string; quantidade: number; escolhas?: ItemLancadoEntrada['escolhas']; observacao?: string }[];
  totalVistoCentavos: number;
  nome?: string;
  telefone?: string;
};

export type AlvoPedidoCliente = { tipo: 'balcao' } | { tipo: 'mesa'; mesaId: string };

export type StatusCliente = 'recebido' | 'em_preparo' | 'pronto' | 'retirado' | 'cancelado';

/** O produto pode ser pedido pelo QR: ativo e vendido por unidade (por peso só no caixa). */
function vendavelPeloQr(p: Produto): boolean {
  return p.ativo && !p.ficha.porQuilo;
}

/**
 * Gancho do cardápio do balcão: o produto aparece e pode ser pedido no QR do balcão. Hoje só ativo e não por peso; a
 * visibilidade por produto (evento `cardapio_visibilidade`) entra aqui.
 */
export function noCardapioDoBalcao(_db: SqlDriver, _lojaId: string, produto: Produto): boolean {
  return vendavelPeloQr(produto);
}

/** O mesmo para a mesa: o QR da mesa mostra o que está ativo e é vendido por unidade. */
export function noCardapioDaMesa(_db: SqlDriver, _lojaId: string, produto: Produto): boolean {
  return vendavelPeloQr(produto);
}

/**
 * Esgotado como o caixa sabe: combo = `daParaMontar` menor que o pedido (a regra do "Esgotado" das Promoções); os outros =
 * a baixa de estoque da ficha daria aviso de falta (estoque negativo ou garrafa sem saldo). Escolha inválida não conta
 * aqui: o comando recusa na hora de lançar.
 */
function esgotado(
  produto: Produto, quantidade: number, escolhas: ItemLancadoEntrada['escolhas'],
  produtos: Map<string, Produto>, insumos: Map<string, Insumo>, saldos: Map<string, Saldo>, ctx: Contexto,
): boolean {
  if (produto.combo) return daParaMontar(produto.combo, produtos, insumos, saldos) < quantidade;
  try {
    const { avisos } = calcularBaixa({ produto, quantidade, escolhas }, insumos, saldos, 'verificacao', ctx);
    return avisos.some((a) => a.tipo === 'estoque_negativo' || a.tipo === 'garrafa_sem_estoque');
  } catch (e) {
    if (e instanceof ErroEscolha) return false;
    throw e;
  }
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

/** O corpo do pedido já chegou aparado pelo servidor; aqui só o que o comando não confere. */
function conferirPedido(p: PedidoCliente): void {
  const idOk = typeof p.pedidoId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(p.pedidoId);
  const itensOk = Array.isArray(p.itens) && p.itens.length > 0 && p.itens.every((i) =>
    typeof i.produtoId === 'string' && Number.isInteger(i.quantidade) && i.quantidade > 0);
  if (!idOk || !itensOk || !Number.isInteger(p.totalVistoCentavos) || p.totalVistoCentavos < 0) throw new ErroComando(MSG_PEDIDO_INVALIDO);
}

/** O lote já gravado desse pedido (repetição do mesmo `pedidoId`). */
function loteGravado(db: SqlDriver, lojaId: string, pedidoId: string): { comandaId: string; numeroCozinha: number | null } | undefined {
  const l = db.get<{ comanda_id: string; numero: number | null }>(
    `SELECT comanda_id, json_extract(dados, '$.numeroCozinha') AS numero FROM eventos
     WHERE loja_id = ? AND tipo = 'itens_lancados' AND pessoa_id = ? AND json_extract(dados, '$.loteId') = ? LIMIT 1`,
    [lojaId, ID_CLIENTE_QR, pedidoId],
  );
  return l ? { comandaId: l.comanda_id, numeroCozinha: l.numero ?? null } : undefined;
}

/**
 * O pedido que o cliente fez pelo QR entra como qualquer lançamento (abrir + lançar pelo `executarComando`, com o preço, a
 * promoção, a baixa e a cozinha de sempre), com o `CLIENTE_QR` como autor. O preço do celular nunca vale: se o total
 * recalculado difere do `totalVistoCentavos`, ou um item esgotou, ou não está no cardápio, nada é gravado. Repetir o mesmo
 * `pedidoId` devolve o que já foi gravado (`jaExecutado`). `aparelho`: `cardapio:<ip>`.
 */
export function receberPedidoCliente(
  db: SqlDriver, alvo: AlvoPedidoCliente, p: PedidoCliente, aparelho: string, ctx: Contexto,
): { comandaId: string; loteId: string; numeroCozinha: number | null; jaExecutado: boolean } {
  conferirPedido(p);
  const lojaId = ctx.lojaId;
  return db.transaction(() => {
    if (jaExecutado(db, ctx, `cliente:${p.pedidoId}`)) {
      const l = loteGravado(db, lojaId, p.pedidoId);
      if (!l) throw new ErroComando(MSG_PEDIDO_INVALIDO);
      return { comandaId: l.comandaId, loteId: p.pedidoId, numeroCozinha: l.numeroCozinha, jaExecutado: true };
    }
    if (!sessaoAberta(db, lojaId)) throw new ErroComando(MSG_CAIXA_FECHADO);

    const autor: Autor = { pessoa: { ...CLIENTE_QR, lojaId }, gerente: null, origem: 'cliente', aparelho };
    const c: Contexto = { ...ctx, aparelho };

    // o que está no cardápio e o que ainda tem
    const produtos = new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x]));
    const insumos = new Map(repo.listarInsumos(db, lojaId).map((x) => [x.id, x]));
    const saldos = repo.saldos(db, lojaId);
    const noCardapio = alvo.tipo === 'balcao' ? noCardapioDoBalcao : noCardapioDaMesa;
    const porProduto = new Map<string, number>();
    for (const i of p.itens) porProduto.set(i.produtoId, (porProduto.get(i.produtoId) ?? 0) + i.quantidade);
    for (const i of p.itens) {
      const produto = produtos.get(i.produtoId);
      if (!produto || !noCardapio(db, lojaId, produto)) {
        throw new ErroComando(`${produto?.nome ?? 'Este produto'} não está no cardápio`);
      }
    }
    for (const i of p.itens) {
      const produto = produtos.get(i.produtoId)!;
      if (esgotado(produto, porProduto.get(i.produtoId)!, i.escolhas ?? {}, produtos, insumos, saldos, c)) {
        throw new ErroComando(`${produto.nome} acabou: tire da sacola`);
      }
    }

    // a comanda: a mesa usa a aberta primeiro (ou abre uma); o balcão abre uma com o nome
    let existente: EstadoComanda | undefined;
    if (alvo.tipo === 'mesa') {
      if (!listarMesas(db, lojaId).some((m) => m.id === alvo.mesaId && m.ativo)) throw new ErroComando('Mesa não encontrada');
      existente = comandasAbertas(db, lojaId).find((x) => x.mesaId === alvo.mesaId);
    }
    const comandaId = existente?.id ?? c.novoId();
    const antes = existente ? contaComanda(db, lojaId, existente, produtos).totalCentavos : 0;
    if (!existente) {
      const telefone = texto(p.telefone);
      const abrir: Comando = alvo.tipo === 'balcao'
        ? { tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true, nome: texto(p.nome), ...(telefone ? { telefone } : {}) }
        : { tipo: 'abrir', comandaId, mesaId: alvo.mesaId, cartao: null, ...(telefone ? { telefone } : {}) };
      executarComando(db, abrir, autor, c);
    }

    const r = executarComando(db, {
      tipo: 'lancar', comandaId, loteId: p.pedidoId,
      itens: p.itens.map((i) => ({
        id: c.novoId(), produtoId: i.produtoId, quantidade: i.quantidade, escolhas: i.escolhas ?? {},
        observacao: texto(i.observacao), escolhasCombo: null,
      })),
    }, autor, c);
    const lote = r.eventos.find((e) => e.tipo === 'itens_lancados');
    if (!lote || lote.tipo !== 'itens_lancados') throw new ErroComando(MSG_PEDIDO_INVALIDO);

    // o preço do celular nunca vale: o que o caixa cobra agora tem de ser o que o cliente viu (senão desfaz tudo)
    const depois = contaComanda(db, lojaId, lerComanda(db, lojaId, comandaId)!, produtos).totalCentavos;
    if (depois - antes !== p.totalVistoCentavos) {
      throw new ErroComando(`O preço de ${produtos.get(p.itens[0]!.produtoId)!.nome} mudou: confira a sacola`);
    }
    return { comandaId, loteId: p.pedidoId, numeroCozinha: lote.numeroCozinha ?? null, jaExecutado: false };
  });
}

/**
 * O que o celular mostra do pedido: o número da cozinha, o status e os itens. `null` se o lote não veio do QR (o id é o
 * que o próprio celular gerou, mas outro lançamento nunca aparece). Cancelado = todos os itens cancelados; Retirado = a
 * comanda fechada; senão pelo status da cozinha: novo → recebido, em_preparo → em_preparo, o que vem depois → pronto.
 */
export function statusPedidoCliente(
  db: SqlDriver, lojaId: string, pedidoId: string,
): { numero: number | null; status: StatusCliente; itens: { nome: string; quantidade: number }[] } | null {
  const lote = loteGravado(db, lojaId, pedidoId);
  if (!lote) return null;
  const eventos = eventosDaComanda(db, lojaId, lote.comandaId);
  const comanda = estadoComanda(eventos);
  const evento = eventos.find((e) => e.tipo === 'itens_lancados' && e.loteId === pedidoId && e.pessoaId === ID_CLIENTE_QR);
  if (!evento || evento.tipo !== 'itens_lancados') return null;
  const nomes = new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x.nome]));
  const itens = evento.itens.map((i) => ({ nome: nomes.get(i.produtoId) ?? 'Item', quantidade: i.quantidade }));

  const derivado = derivarPedidos(eventos, listarMesas(db, lojaId)).find((x) => x.loteId === pedidoId);
  const todosCancelados = evento.itens.every((i) => comanda.itens.find((x) => x.id === i.id)?.cancelado === true);
  let status: StatusCliente;
  if (derivado?.status === 'cancelado' || comanda.situacao === 'cancelada' || todosCancelados) status = 'cancelado';
  else if (comanda.situacao === 'fechada') status = 'retirado';
  else if (!derivado || derivado.status === 'novo') status = 'recebido';
  else status = derivado.status === 'em_preparo' ? 'em_preparo' : 'pronto';
  return { numero: lote.numeroCozinha, status, itens };
}
