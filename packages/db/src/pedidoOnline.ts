import {
  CLIENTE_ONLINE, derivarPedidos, ID_PRODUTO_TAXA_ENTREGA, diaDaLoja, ErroComando, estadoComanda, MSG_PEDIDO_ONLINE_INVALIDO, validarPedidoOnline,
  type Autor, type Contexto, type DadosOnline, type EstadoComanda, type Evento, type ItemLancadoEntrada, type PedidoOnlineNuvem, type Produto,
  type StatusPedido, type TipoOnline,
} from '@origem/core';
import { contaComanda, eventosDaComanda, executarComando, jaExecutado, sessaoAberta } from './comandas';
import type { SqlDriver } from './driver';
import { minhaLojaDaLoja, visibilidadeDoProduto, type Visibilidade } from './minhaLojaLeitura';
import { conferirItensDoCardapio, lancarEConferirPreco, MSG_CAIXA_FECHADO } from './pedidoCliente';
import { repo } from './repo';

export const MSG_LOJA_FECHOU = 'A loja fechou antes de aceitar o pedido';
export const MSG_LOJA_DESLIGADA = 'A loja online foi desligada';
export const MSG_PEDIDO_ATRASADO = 'O pedido demorou demais para chegar à loja';
/** o pedido que ficou mais que isto na nuvem (caixa sem internet) não abre comanda: o cliente já desistiu ou ligou */
export const ATRASO_MAXIMO_PEDIDO_MS = 30 * 60_000;
/** O item da taxa de entrega: um produto fixo da loja, inativo (fora de todo cardápio), sem ficha e fora da cozinha. */
export { ID_PRODUTO_TAXA_ENTREGA };
export const NOME_TAXA_ENTREGA = 'Taxa de entrega';

export type ResultadoPuxado =
  | { aceito: true; comandaId: string; numeroCozinha: number | null; jaExecutado: boolean }
  | { aceito: false; motivo: string };

export interface PedidoOnlineDaLoja {
  comandaId: string; pedidoNuvemId: string; numero: number; criadoEm: string; nome: string; tipo: TipoOnline;
  totalCentavos: number; status: StatusPedido | 'cancelado';
}
export type StatusNuvem = 'em_preparo' | 'em_entrega' | 'finalizado' | 'cancelado';

/** O produto pode ser pedido na loja online: ativo, vendido por unidade e ligado em `cardapio_visibilidade` (padrão: ligado). */
export function noCardapioOnline(db: SqlDriver, lojaId: string, produto: Produto, visibilidades?: ReadonlyMap<string, Visibilidade>): boolean {
  if (!produto.ativo || produto.ficha.porQuilo) return false;
  return visibilidades ? visibilidades.get(produto.id)?.online ?? true : visibilidadeDoProduto(db, lojaId, produto.id).online;
}

/**
 * Garante o produto da taxa com o valor deste pedido. O preço de cada item lançado é fotografado no lançamento
 * (`retrato`), então mudar o preço do produto depois não mexe nos pedidos antigos.
 */
function garantirProdutoDaTaxa(db: SqlDriver, lojaId: string, taxaCentavos: number, agora: string): Produto {
  const atual = repo.buscarProduto(db, lojaId, ID_PRODUTO_TAXA_ENTREGA);
  // os campos fixos valem sempre (alguém pode ter mexido no cadastro): inativo, sem ficha, sem promoção e na categoria dele
  if (atual && atual.precoCentavos === taxaCentavos && !atual.ativo && atual.categoria === NOME_TAXA_ENTREGA && atual.nome === NOME_TAXA_ENTREGA
    && atual.ficha.fixos.length === 0 && atual.ficha.grupos.length === 0 && atual.combo === null && atual.promocao === null
    && atual.faixasPreco.length === 0 && atual.codigo === null) return atual;
  const p: Produto = {
    id: ID_PRODUTO_TAXA_ENTREGA, lojaId, nome: NOME_TAXA_ENTREGA, categoria: NOME_TAXA_ENTREGA, precoCentavos: taxaCentavos, codigo: null,
    faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: false, atualizadoEm: agora,
  };
  repo.salvarProduto(db, p);
  return p;
}

/** A comanda que já abriu para este pedido da nuvem, com o número do pedido da cozinha. */
function comandaDoPedido(db: SqlDriver, lojaId: string, pedidoNuvemId: string): { comandaId: string; numeroCozinha: number | null } | undefined {
  const a = db.get<{ comanda_id: string }>(
    `SELECT comanda_id FROM eventos WHERE loja_id = ? AND tipo = 'comanda_aberta' AND json_extract(dados, '$.online.pedidoNuvemId') = ? LIMIT 1`,
    [lojaId, pedidoNuvemId],
  );
  if (!a) return undefined;
  const l = db.get<{ numero: number | null }>(
    `SELECT json_extract(dados, '$.numeroCozinha') AS numero FROM eventos
     WHERE loja_id = ? AND comanda_id = ? AND tipo = 'itens_lancados' AND json_extract(dados, '$.loteId') = ? LIMIT 1`,
    [lojaId, a.comanda_id, pedidoNuvemId],
  );
  return { comandaId: a.comanda_id, numeroCozinha: l?.numero ?? null };
}

/**
 * O pedido que a nuvem entregou vira uma comanda de Entrega ou Retirada: abre (`online`, com o nome do cliente) e lança os
 * itens como o QR faz (preço do caixa, promoção, baixa e cozinha de sempre), com o `Cliente (online)` como autor, mais o item
 * "Taxa de entrega" (sem estoque, fora da cozinha) quando a taxa é maior que zero. Recusa, sem gravar nada (nem a chave de
 * repetição): loja online desligada, caixa fechado, pedido feito há mais de 30 min, item fora do cardápio, esgotado ou
 * mais caro, Retirada com taxa. Repetir o mesmo pedido
 * (`online:<id da nuvem>`) devolve a comanda que já abriu.
 */
export function receberPedidoOnline(db: SqlDriver, entrada: PedidoOnlineNuvem, ctx: Contexto): ResultadoPuxado {
  try {
    const p = validarPedidoOnline(entrada);
    // a Retirada não tem taxa: um pedido assim veio errado, então recusa em vez de calar a taxa
    if (p.tipo === 'retirada' && p.taxaCentavos > 0) throw new ErroComando(MSG_PEDIDO_ONLINE_INVALIDO);
    const lojaId = ctx.lojaId;
    return db.transaction((): ResultadoPuxado => {
      if (jaExecutado(db, ctx, `online:${p.id}`)) {
        const ja = comandaDoPedido(db, lojaId, p.id);
        if (!ja) throw new ErroComando(MSG_PEDIDO_ONLINE_INVALIDO);
        return { aceito: true, comandaId: ja.comandaId, numeroCozinha: ja.numeroCozinha, jaExecutado: true };
      }
      // lança o erro (a transação desfaz a chave acima): a loja pode ter desligado ou o caixa fechado depois de o
      // pedido chegar à nuvem, ou o caixa ficou sem internet e o pedido esperou demais
      if (!minhaLojaDaLoja(db, lojaId).lojaOnlineLigada) throw new ErroComando(MSG_LOJA_DESLIGADA);
      if (!sessaoAberta(db, lojaId)) throw new ErroComando(MSG_CAIXA_FECHADO);
      if (Date.parse(ctx.agora) - Date.parse(p.criadoEm) > ATRASO_MAXIMO_PEDIDO_MS) throw new ErroComando(MSG_PEDIDO_ATRASADO);

      const autor: Autor = { pessoa: { ...CLIENTE_ONLINE, lojaId }, gerente: null, origem: 'cliente', aparelho: 'loja-online' };
      const c: Contexto = { ...ctx, aparelho: 'loja-online' };
      const produtos = conferirItensDoCardapio(db, lojaId, p.itens, noCardapioOnline);

      const online: DadosOnline = {
        tipo: p.tipo, pedidoNuvemId: p.id, numero: p.numero, telefone: p.telefone, endereco: p.endereco,
        pagamento: p.pagamento, taxaCentavos: p.taxaCentavos, de: p.de,
      };
      const comandaId = c.novoId();
      // o nome do cliente fica inteiro (até 60 letras) na comanda online
      const nome = p.nome.trim().replace(/\s+/g, ' ');
      executarComando(db, { tipo: 'abrir', comandaId, mesaId: null, cartao: null, nome, online }, autor, c);

      const extras: ItemLancadoEntrada[] = [];
      if (p.taxaCentavos > 0) {
        const taxa = garantirProdutoDaTaxa(db, lojaId, p.taxaCentavos, c.agora);
        produtos.set(taxa.id, taxa);
        extras.push({ id: c.novoId(), produtoId: taxa.id, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null });
      }
      const lote = lancarEConferirPreco(db, {
        comandaId, loteId: p.id, itens: p.itens, extras, totalVistoCentavos: p.totalVistoCentavos + p.taxaCentavos, antes: 0, produtos,
      }, autor, c);
      return { aceito: true, comandaId, numeroCozinha: lote.numeroCozinha ?? null, jaExecutado: false };
    });
  } catch (e) {
    if (e instanceof ErroComando) return { aceito: false, motivo: e.message === MSG_CAIXA_FECHADO ? MSG_LOJA_FECHOU : e.message };
    throw e;
  }
}

// ---------------------------------------------------------------- leitura

/** As comandas online abertas em [desde, ate) (ate ausente = sem fim), na ordem de abertura, com os eventos de cada uma. */
function comandasOnline(db: SqlDriver, lojaId: string, desde: string, ate?: string): { estado: EstadoComanda; eventos: Evento[] }[] {
  const ids = db.all<{ comanda_id: string }>(
    `SELECT comanda_id FROM eventos
     WHERE loja_id = ? AND tipo = 'comanda_aberta' AND json_extract(dados, '$.online') IS NOT NULL AND criado_em >= ?
       ${ate === undefined ? '' : 'AND criado_em < ?'} ORDER BY seq`,
    ate === undefined ? [lojaId, desde] : [lojaId, desde, ate],
  );
  return ids.map(({ comanda_id }) => {
    const eventos = eventosDaComanda(db, lojaId, comanda_id);
    return { estado: estadoComanda(eventos), eventos };
  });
}

/** Itens da comanda que o cliente pediu (sem a taxa de entrega). */
const itensDoCliente = (c: EstadoComanda) => c.itens.filter((i) => i.produtoId !== ID_PRODUTO_TAXA_ENTREGA);

/** O status do pedido online: o da cozinha; sem pedido da cozinha, pela comanda (fechada = finalizado, senão novo). */
function statusDaComanda(estado: EstadoComanda, eventos: Evento[]): StatusPedido {
  const derivado = derivarPedidos(eventos).find((x) => x.comandaId === estado.id);
  const itens = itensDoCliente(estado);
  if (derivado?.status === 'cancelado' || estado.situacao === 'cancelada' || (itens.length > 0 && itens.every((i) => i.cancelado))) return 'cancelado';
  if (estado.situacao === 'fechada') return 'finalizado';
  return derivado?.status ?? 'novo';
}

/** Os pedidos online abertos desde `desde`, para a aba da loja online. O total é o da comanda (taxa inclusive). */
export function pedidosOnlineDaLoja(db: SqlDriver, lojaId: string, desde: string): PedidoOnlineDaLoja[] {
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x]));
  return comandasOnline(db, lojaId, desde).map(({ estado, eventos }) => ({
    comandaId: estado.id, pedidoNuvemId: estado.online!.pedidoNuvemId, numero: estado.online!.numero, criadoEm: estado.abertaEm,
    nome: estado.nome ?? '', tipo: estado.online!.tipo, totalCentavos: contaComanda(db, lojaId, estado, produtos).totalCentavos,
    status: statusDaComanda(estado, eventos),
  }));
}

/** O status atual de cada pedido online para a nuvem. Fica de fora o que ainda é `novo`: a nuvem segue em `recebido` até um status de verdade. */
export function statusParaNuvem(db: SqlDriver, lojaId: string, desde: string): { pedidoNuvemId: string; status: StatusNuvem }[] {
  return comandasOnline(db, lojaId, desde).map(({ estado, eventos }) => {
    return { pedidoNuvemId: estado.online!.pedidoNuvemId, status: statusDaComanda(estado, eventos) };
  }).flatMap((x) => (x.status === 'novo' ? [] : [{ pedidoNuvemId: x.pedidoNuvemId, status: x.status as StatusNuvem }]));
}

/**
 * O desempenho da loja online no período, pelas comandas online abertas nele (canceladas ficam de fora). Os valores são os
 * da comanda recalculada no caixa, nunca o `total_visto` da nuvem. "Voltaram" = celulares com 2 ou mais pedidos no período.
 */
export function desempenhoOnline(db: SqlDriver, lojaId: string, periodo: { de: string; ate: string }): {
  pedidos: number; faturamentoCentavos: number; ticketMedioCentavos: number; porDia: { dia: string; centavos: number }[];
  maisVendidos: { nome: string; quantidade: number }[]; clientesQueVoltaram: number;
} {
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x]));
  const validas = comandasOnline(db, lojaId, periodo.de, periodo.ate).filter(({ estado, eventos }) => statusDaComanda(estado, eventos) !== 'cancelado');
  const porDia = new Map<string, number>();
  const vendidos = new Map<string, number>();
  const porTelefone = new Map<string, number>();
  let faturamento = 0;
  for (const { estado } of validas) {
    const total = contaComanda(db, lojaId, estado, produtos).totalCentavos;
    faturamento += total;
    const dia = diaDaLoja(estado.abertaEm);
    porDia.set(dia, (porDia.get(dia) ?? 0) + total);
    for (const i of itensDoCliente(estado)) {
      if (i.cancelado) continue;
      const nome = produtos.get(i.produtoId)?.nome ?? 'Item';
      vendidos.set(nome, (vendidos.get(nome) ?? 0) + i.quantidade);
    }
    const tel = estado.online!.telefone;
    porTelefone.set(tel, (porTelefone.get(tel) ?? 0) + 1);
  }
  return {
    pedidos: validas.length, faturamentoCentavos: faturamento,
    ticketMedioCentavos: validas.length === 0 ? 0 : Math.round(faturamento / validas.length),
    porDia: [...porDia].sort(([a], [b]) => (a < b ? -1 : 1)).map(([dia, centavos]) => ({ dia, centavos })),
    maisVendidos: [...vendidos].map(([nome, quantidade]) => ({ nome, quantidade }))
      .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 10),
    clientesQueVoltaram: [...porTelefone.values()].filter((q) => q >= 2).length,
  };
}
