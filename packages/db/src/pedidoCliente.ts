import {
  balcaoAberto, calcularBaixa, calcularBaixaCombinacao, CLIENTE_QR, FUSO_DA_LOJA, MSG_BALCAO_FECHADO, daParaMontar, derivarPedidos, ErroComando, estadoComanda, ID_CLIENTE_QR, MSG_NOME_COMANDA,
  type Autor, type Comando, type ItemPedidoCliente, type Contexto, type EstadoComanda, type Insumo, type ItemLancado, type ItemLancadoEntrada, type Produto, type Saldo, type Evento,
} from '@origem/core';
import {
  comandasAbertas, contaComanda, eventosDaComanda, executarComando, jaExecutado, lerComanda, sessaoAberta,
} from './comandas';
import type { SqlDriver } from './driver';
import { minhaLojaDaLoja, visibilidadeDaLoja, visibilidadeDoProduto, type Visibilidade } from './minhaLojaLeitura';
import { listarMesas } from './pessoas';
import { repo } from './repo';

export const MSG_CAIXA_FECHADO = 'O caixa está fechado agora';
export { MSG_BALCAO_FECHADO };
const MSG_PEDIDO_INVALIDO = 'Confira o pedido e tente de novo';

/** O que o celular do cliente manda: definido no core (a loja online usa o mesmo formato). */
export type { ItemPedidoCliente };
export type PedidoCliente = {
  pedidoId: string;
  itens: ItemPedidoCliente[];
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
 * Gancho do cardápio do balcão: o produto aparece e pode ser pedido no QR do balcão. Ativo, vendido por unidade e ligado
 * no balcão (`cardapio_visibilidade`; o padrão é ligado). `visibilidades`: o mapa já lido, para quem confere vários produtos.
 */
export function noCardapioDoBalcao(db: SqlDriver, lojaId: string, produto: Produto, visibilidades?: ReadonlyMap<string, Visibilidade>): boolean {
  if (!vendavelPeloQr(produto)) return false;
  return (visibilidades ? visibilidades.get(produto.id)?.balcao ?? true : visibilidadeDoProduto(db, lojaId, produto.id).balcao);
}

/** O mesmo para a mesa: o QR da mesa usa o catálogo do balcão (a mesma visibilidade), ativo e vendido por unidade. */
export function noCardapioDaMesa(db: SqlDriver, lojaId: string, produto: Produto, visibilidades?: ReadonlyMap<string, Visibilidade>): boolean {
  return noCardapioDoBalcao(db, lojaId, produto, visibilidades);
}

export interface BaseDeEstoque { produtos: Map<string, Produto>; insumos: Map<string, Insumo>; controlados: Set<string> }

export function baseDeEstoque(db: SqlDriver, lojaId: string): BaseDeEstoque {
  return {
    produtos: new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x])),
    insumos: new Map(repo.listarInsumos(db, lojaId).map((x) => [x.id, x])),
    controlados: insumosControlados(db, lojaId),
  };
}

/** O preço do item como o cardápio mostra: promoção valendo e acréscimos de cada unidade, sem Leve N, atacado nem desconto. */
function precoSemRegras(i: ItemLancado): number {
  const r = i.retrato;
  return Array.from({ length: i.quantidade }, (_, k) =>
    (r.precosBasePorUnidadeCentavos?.[k] ?? r.promocao?.precoCentavos ?? r.precoBaseCentavos)
    + r.acrescimoCentavos + (r.acrescimosPorUnidadeCentavos?.[k] ?? 0)).reduce((t, v) => t + v, 0);
}

/** Insumos com algum movimento (de qualquer tipo): só esses têm estoque controlado. */
function insumosControlados(db: SqlDriver, lojaId: string): Set<string> {
  return new Set(db.all<{ insumo_id: string }>('SELECT DISTINCT insumo_id FROM movimentos WHERE loja_id = ?', [lojaId]).map((r) => r.insumo_id));
}

/**
 * Esgotado no cardápio (a regra do QR e do cardápio do celular). Combo: `daParaMontar` menor que a quantidade. Os outros:
 * a baixa da ficha deixaria um insumo CONTROLADO negativo (ou a garrafa sem saldo). Insumo nunca controlado (sem nenhum
 * movimento) não esgota nada. Escolha inválida não conta aqui: o comando recusa na hora de lançar.
 */
export function esgotadoNoCardapio(
  db: SqlDriver, lojaId: string, produto: Produto, quantidade: number,
  saldos: Map<string, Saldo> = repo.saldos(db, lojaId),
  extra: { escolhas?: ItemLancadoEntrada['escolhas']; sabores?: string[]; removidos?: string[] } = {},
  /** o que a loja tem, lido uma vez só por quem confere várias linhas; ausente = lê aqui */
  base: BaseDeEstoque = baseDeEstoque(db, lojaId),
): boolean {
  const { produtos, insumos, controlados } = base;
  if (produto.combo) {
    // o que nunca foi controlado não limita: conta como saldo sem fim
    const livres = new Map(saldos);
    for (const i of insumos.keys()) if (!controlados.has(i)) livres.set(i, { insumoId: i, principal: Infinity, abertaMl: Infinity });
    return daParaMontar(produto.combo, produtos, insumos, livres) < quantidade;
  }
  const ctx: Contexto = { lojaId, aparelho: 'verificacao', agora: '', novoId: () => 'verificacao' };
  try {
    const item = { produto, quantidade, escolhas: extra.escolhas ?? {}, ...(extra.removidos ? { removidos: extra.removidos } : {}) };
    const { avisos } = extra.sabores
      ? calcularBaixaCombinacao({ ...item, sabores: extra.sabores }, produtos, insumos, saldos, 'verificacao', ctx)
      : calcularBaixa(item, insumos, saldos, 'verificacao', ctx);
    return avisos.some((a) => (a.tipo === 'estoque_negativo' || a.tipo === 'garrafa_sem_estoque') && controlados.has(a.insumoId));
  } catch {
    // sabores ou escolhas que não conferem: o comando recusa na hora de lançar
    return false;
  }
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

/** O corpo do pedido já chegou aparado pelo servidor; aqui só o que o comando não confere. */
export const MSG_LIMITE_UNIDADES = 'No máximo 30 unidades por pedido';
export const MSG_LIMITE_LINHAS = 'No máximo 40 itens por pedido';
export const MSG_OBSERVACAO = 'Observação com no máximo 140 letras';

function conferirPedido(p: PedidoCliente, alvo: AlvoPedidoCliente): void {
  const idOk = typeof p.pedidoId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(p.pedidoId);
  const itensOk = Array.isArray(p.itens) && p.itens.length > 0 && p.itens.every((i) =>
    i !== null && typeof i === 'object' && typeof i.produtoId === 'string' && Number.isInteger(i.quantidade) && i.quantidade > 0
    && (i.precoVistoCentavos === undefined || Number.isInteger(i.precoVistoCentavos)));
  if (!idOk || !itensOk || !Number.isInteger(p.totalVistoCentavos) || p.totalVistoCentavos < 0) throw new ErroComando(MSG_PEDIDO_INVALIDO);
  // limites (o servidor também confere; aqui nada é escrito se passar)
  if (p.itens.length > 40) throw new ErroComando(MSG_LIMITE_LINHAS);
  if (p.itens.reduce((t, i) => t + i.quantidade, 0) > 30) throw new ErroComando(MSG_LIMITE_UNIDADES);
  if (p.itens.some((i) => [...texto(i.observacao)].length > 140)) throw new ErroComando(MSG_OBSERVACAO);
  if (alvo.tipo === 'balcao') {
    const n = [...texto(p.nome)].length;
    if (n < 1 || n > 40) throw new ErroComando(MSG_NOME_COMANDA);
  }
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
 * O que está no cardápio e o que ainda tem: recusa (ErroComando, nada gravado) o produto fora do cardápio, o sabor ou o
 * item esgotado. Devolve os produtos da loja por id. Comum ao QR e à loja online; `noCardapio` diz o que cada porta vende.
 */
export function conferirItensDoCardapio(
  db: SqlDriver, lojaId: string, itens: readonly ItemPedidoCliente[],
  noCardapio: (db: SqlDriver, lojaId: string, produto: Produto, visibilidades?: ReadonlyMap<string, Visibilidade>) => boolean,
): Map<string, Produto> {
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x]));
  const saldos = repo.saldos(db, lojaId);
  const base = baseDeEstoque(db, lojaId);
  const porProduto = new Map<string, number>();
  for (const i of itens) porProduto.set(i.produtoId, (porProduto.get(i.produtoId) ?? 0) + i.quantidade);
  // o produto e os sabores que o cliente escolheu (as partes de um combo são fixas: o `lancar` confere que são as do combo)
  const visibilidades = visibilidadeDaLoja(db, lojaId);
  const foraDoCardapio = (id: string): Produto | undefined => {
    const x = produtos.get(id);
    if (!x || !noCardapio(db, lojaId, x, visibilidades)) throw new ErroComando(`${x?.nome ?? 'Este produto'} não está no cardápio`);
    return x;
  };
  for (const i of itens) {
    foraDoCardapio(i.produtoId);
    for (const s of new Set(i.sabores ?? [])) foraDoCardapio(s);
  }
  for (const i of itens) {
    for (const s of new Set(i.sabores ?? [])) {
      const sabor = produtos.get(s)!;
      if (esgotadoNoCardapio(db, lojaId, sabor, 1, saldos, {}, base)) throw new ErroComando(`${sabor.nome} acabou: tire da sacola`);
    }
  }
  for (const i of itens) {
    const produto = produtos.get(i.produtoId)!;
    if (esgotadoNoCardapio(db, lojaId, produto, porProduto.get(i.produtoId)!, saldos, {
      ...(i.escolhas ? { escolhas: i.escolhas } : {}), ...(i.sabores ? { sabores: i.sabores } : {}), ...(i.removidos ? { removidos: i.removidos } : {}),
    }, base)) {
      throw new ErroComando(`${produto.nome} acabou: tire da sacola`);
    }
  }
  return produtos;
}

/**
 * Lança os itens do cliente na comanda (pelo `executarComando`) e confere o preço: o do celular nunca vale. `itens` são os
 * que o cliente escolheu (conferidos contra o preço que ele viu); `extras` vão no mesmo lançamento depois deles, sem
 * conferência de preço (a taxa de entrega da loja online). `totalVistoCentavos` vale para os itens mais os extras; `antes`
 * é o total que a comanda já tinha. `precoVisto` é o preço de uma unidade como o cardápio mostra (promoção valendo e
 * acréscimos, sem Leve N, atacado nem desconto): só recusa se o preço subiu. O total também só recusa se ficou MAIOR que o
 * visto (mais barato, o cliente aceita). Qualquer recusa é um ErroComando: quem chama roda isto dentro da transação.
 */
export function lancarEConferirPreco(
  db: SqlDriver,
  l: {
    comandaId: string; loteId: string; itens: readonly ItemPedidoCliente[]; extras?: ItemLancadoEntrada[];
    totalVistoCentavos: number; antes: number; produtos: Map<string, Produto>;
  },
  autor: Autor, c: Contexto,
): Extract<Evento, { tipo: 'itens_lancados' }> {
  const lojaId = c.lojaId;
  const ids = l.itens.map(() => c.novoId());
  const r = executarComando(db, {
    tipo: 'lancar', comandaId: l.comandaId, loteId: l.loteId,
    itens: [...l.itens.map((i, k): ItemLancadoEntrada => ({
      id: ids[k]!, produtoId: i.produtoId, quantidade: i.quantidade, escolhas: i.escolhas ?? {},
      observacao: texto(i.observacao), escolhasCombo: i.escolhasCombo ?? null,
      ...(i.sabores !== undefined ? { sabores: i.sabores } : {}), ...(i.removidos !== undefined ? { removidos: i.removidos } : {}),
    })), ...(l.extras ?? [])],
  }, autor, c);
  const lote = r.eventos.find((e) => e.tipo === 'itens_lancados');
  if (!lote || lote.tipo !== 'itens_lancados') throw new ErroComando(MSG_PEDIDO_INVALIDO);

  const mudou = l.itens.findIndex((i, k) => i.precoVistoCentavos !== undefined
    && precoSemRegras(lote.itens[k]!) > i.precoVistoCentavos * i.quantidade);
  const total = contaComanda(db, lojaId, lerComanda(db, lojaId, l.comandaId)!, l.produtos).totalCentavos - l.antes;
  if (mudou >= 0 || total > l.totalVistoCentavos) {
    throw new ErroComando(`O preço de ${l.produtos.get(l.itens[Math.max(mudou, 0)]!.produtoId)!.nome} mudou: confira a sacola`);
  }
  return lote;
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
  conferirPedido(p, alvo);
  const lojaId = ctx.lojaId;
  return db.transaction(() => {
    if (jaExecutado(db, ctx, `cliente:${p.pedidoId}`)) {
      const l = loteGravado(db, lojaId, p.pedidoId);
      if (!l) throw new ErroComando(MSG_PEDIDO_INVALIDO);
      return { comandaId: l.comandaId, loteId: p.pedidoId, numeroCozinha: l.numeroCozinha, jaExecutado: true };
    }
    // o horário vale só para o QR do balcão; o da mesa segue o caixa aberto (o `aceitarPedidos` é do servidor)
    if (alvo.tipo === 'balcao' && !balcaoAberto(minhaLojaDaLoja(db, lojaId).balcao.horario, ctx.agora, FUSO_DA_LOJA).aberto) {
      throw new ErroComando(MSG_BALCAO_FECHADO);
    }
    if (!sessaoAberta(db, lojaId)) throw new ErroComando(MSG_CAIXA_FECHADO);

    const autor: Autor = { pessoa: { ...CLIENTE_QR, lojaId }, gerente: null, origem: 'cliente', aparelho };
    const c: Contexto = { ...ctx, aparelho };

    const noCardapio = alvo.tipo === 'balcao' ? noCardapioDoBalcao : noCardapioDaMesa;
    const produtos = conferirItensDoCardapio(db, lojaId, p.itens, noCardapio);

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

    const lote = lancarEConferirPreco(db, { comandaId, loteId: p.pedidoId, itens: p.itens, totalVistoCentavos: p.totalVistoCentavos, antes, produtos }, autor, c);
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
