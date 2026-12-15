import {
  calcularBaixa, calcularBaixaCombinacao, calcularBaixaCombo, calcularConta, chaveNomeComanda, componentesDaCozinha, decidir, decidirCaixa,
  derivarPedidos, ErroComando, estadoComanda, gruposLeveN, MSG_PEDIDO_CANCELADO, MSG_PEDIDO_FINALIZADO, caminhoDoTipo, numeroDoCodigo, proximoStatus, resumoSessao, vaiParaCozinha,
  type PedidoDerivado, type StatusPedido, saldoFiado, textoDoItemPorPeso, textosDosSabores, type Autor, type Aviso, type Comando, type ComandoCaixa, type Conta, type Contexto, type EscolhaComponente, type EstadoComanda, type Evento, type Insumo,
  type ItemComanda, type ItemLancado, type Mesa, type Movimento, type Produto, type ResumoSessao, type Situacao,
} from '@origem/core';
import type { SqlDriver } from './driver';
import { categoriasCozinha, lerConfigLoja, listarMesas, type ConfigLoja } from './pessoas';
import { repo } from './repo';
import { registrarVenda } from './servicos';

export interface ResultadoComando { eventos: Evento[]; avisos: Aviso[]; jaExecutado: boolean; comandasAlteradas: string[] }

interface LinhaEvento {
  id: string; loja_id: string; comanda_id: string | null; sessao_id: string | null; tipo: Evento['tipo'];
  dados: string; pessoa_id: string; aparelho: string; criado_em: string;
}

export const paraEvento = (r: LinhaEvento): Evento => ({
  ...JSON.parse(r.dados), id: r.id, lojaId: r.loja_id, comandaId: r.comanda_id, sessaoId: r.sessao_id,
  pessoaId: r.pessoa_id, aparelho: r.aparelho, criadoEm: r.criado_em, tipo: r.tipo,
}) as Evento;

export function gravarEventos(db: SqlDriver, eventos: Evento[]): void {
  if (eventos.length > 0) repo.marcarBancoEmUso(db);
  for (const e of eventos) inserirEvento(db, e);
}

/**
 * Grava a `primeiraVez` da licença sem marcar o banco como em uso: ela é gravada ao abrir o caixa, antes da restauração
 * da nuvem, e não pode fazer uma reinstalação pular a restauração (`repo.bancoVazio` também a ignora).
 */
export function gravarPrimeiraVezDaLicenca(db: SqlDriver, e: Extract<Evento, { tipo: 'licenca_primeira_vez' }>): void {
  inserirEvento(db, e);
}

function inserirEvento(db: SqlDriver, e: Evento): void {
  const { id, lojaId, comandaId, sessaoId, pessoaId, aparelho, criadoEm, tipo, ...dados } = e;
  db.run(
    `INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em)
     VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM eventos), ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, lojaId, comandaId, sessaoId, tipo, JSON.stringify(dados), pessoaId, aparelho, criadoEm],
  );
}

/** Só os eventos gravados com comanda_id = esta comanda (cada cópia de uma transferência é lida uma vez só). */
export function eventosDaComanda(db: SqlDriver, lojaId: string, comandaId: string): Evento[] {
  return db.all<LinhaEvento>('SELECT * FROM eventos WHERE loja_id = ? AND comanda_id = ? ORDER BY seq, rowid', [lojaId, comandaId])
    .map(paraEvento);
}

export function lerComanda(db: SqlDriver, lojaId: string, comandaId: string): EstadoComanda | undefined {
  const eventos = eventosDaComanda(db, lojaId, comandaId);
  return eventos.some((e) => e.tipo === 'comanda_aberta') ? estadoComanda(eventos) : undefined;
}

/**
 * Os eventos da loja que contam para o fiado, de qualquer sessão, em ordem de gravação: pagamentos em fiado, os
 * estornos deles, recebimentos de fiado e estornos de recebimento.
 */
export function eventosFiado(db: SqlDriver, lojaId: string): Evento[] {
  return db.all<LinhaEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND (
       (tipo = 'pagamento' AND json_extract(dados, '$.forma') = 'fiado')
       OR tipo IN ('fiado_recebido', 'fiado_recebimento_estornado')
       OR (tipo = 'pagamento_estornado' AND json_extract(dados, '$.pagamentoId') IN (
         SELECT json_extract(p.dados, '$.pagamentoId') FROM eventos p
         WHERE p.loja_id = ? AND p.tipo = 'pagamento' AND json_extract(p.dados, '$.forma') = 'fiado')))
     ORDER BY seq, rowid`,
    [lojaId, lojaId],
  ).map(paraEvento);
}

const clienteExiste = (db: SqlDriver, lojaId: string, id: string): boolean =>
  db.get('SELECT 1 FROM clientes WHERE loja_id = ? AND id = ?', [lojaId, id]) !== undefined;

/** Faixas de atacado valem: a loja deixa "para todos" ou a comanda tem cliente com atacado liberado. */
function atacadoPermitido(db: SqlDriver, lojaId: string, config: ConfigLoja, c: EstadoComanda | undefined): boolean {
  if (config.atacadoParaTodos) return true;
  if (!c || c.clienteId === null) return false;
  const l = db.get<{ atacado_liberado: number }>('SELECT atacado_liberado FROM clientes WHERE loja_id = ? AND id = ?', [lojaId, c.clienteId]);
  return l?.atacado_liberado === 1;
}

/**
 * Conta da comanda como os comandos a calculam: regras Leve N (ao vivo), atacado da loja e do cliente vinculado.
 * `produtos`: todos os da loja, inclusive os desativados depois do lançamento (passe o mapa quando já o tiver, para não reler).
 */
export function contaComanda(
  db: SqlDriver, lojaId: string, c: EstadoComanda,
  produtos: Map<string, Produto> = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p])),
): Conta {
  const config = lerConfigLoja(db, lojaId);
  return calcularConta(c, produtos, repo.listarRegrasLeveN(db, lojaId), {
    atacado: config.atacado, atacadoPermitido: atacadoPermitido(db, lojaId, config, c),
  });
}

/** Comandas cujo último evento de situação é abertura ou reabertura, na ordem em que foram abertas. */
export function comandasAbertas(db: SqlDriver, lojaId: string): EstadoComanda[] {
  const ids = db.all<{ comanda_id: string }>(
    `SELECT e.comanda_id FROM eventos e
     WHERE e.loja_id = ? AND e.tipo IN ('comanda_aberta', 'comanda_reaberta')
       AND e.seq = (SELECT MAX(u.seq) FROM eventos u WHERE u.loja_id = e.loja_id AND u.comanda_id = e.comanda_id
                      AND u.tipo IN ('comanda_aberta', 'comanda_reaberta', 'comanda_fechada', 'comanda_cancelada'))
     ORDER BY (SELECT MIN(a.seq) FROM eventos a WHERE a.loja_id = e.loja_id AND a.comanda_id = e.comanda_id)`,
    [lojaId],
  );
  return ids.map((r) => estadoComanda(eventosDaComanda(db, lojaId, r.comanda_id)));
}

/**
 * Comandas cuja última situação é "fechada" e que fecharam na sessão de caixa informada (candidatas a reabrir).
 * Fica de fora a que fechou sem itens (a origem de um juntar): não há o que reabrir.
 */
export function comandasFechadasDaSessao(db: SqlDriver, lojaId: string, sessaoId: string): EstadoComanda[] {
  const ids = db.all<{ comanda_id: string }>(
    `SELECT e.comanda_id FROM eventos e
     WHERE e.loja_id = ? AND e.tipo = 'comanda_fechada' AND e.sessao_id = ?
       AND e.seq = (SELECT MAX(u.seq) FROM eventos u WHERE u.loja_id = e.loja_id AND u.comanda_id = e.comanda_id
                      AND u.tipo IN ('comanda_aberta', 'comanda_reaberta', 'comanda_fechada', 'comanda_cancelada'))
     ORDER BY e.seq DESC`,
    [lojaId, sessaoId],
  );
  return ids.map((r) => estadoComanda(eventosDaComanda(db, lojaId, r.comanda_id)))
    .filter((c) => c.itens.some((i) => !i.cancelado));
}

function resumoDe(db: SqlDriver, lojaId: string, sessaoId: string): ResumoSessao {
  const eventos = db.all<LinhaEvento>('SELECT * FROM eventos WHERE loja_id = ? AND sessao_id = ? ORDER BY seq, rowid', [lojaId, sessaoId])
    .map(paraEvento);
  // estorno aqui de pagamento recebido em outra sessão: o pagamento original desconta da forma nesta sessão
  const recebidos = new Set(eventos.flatMap((e) => (e.tipo === 'pagamento' ? [e.pagamentoId] : [])));
  const deFora = eventos.flatMap((e) => (e.tipo === 'pagamento_estornado' && !recebidos.has(e.pagamentoId) ? [e.pagamentoId] : []));
  const originais = deFora.length === 0 ? [] : db.all<LinhaEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND tipo = 'pagamento' AND sessao_id IS NOT ?
       AND json_extract(dados, '$.pagamentoId') IN (${deFora.map(() => '?').join(',')}) ORDER BY seq, rowid`,
    [lojaId, sessaoId, ...deFora],
  ).map(paraEvento);
  return resumoSessao(eventos, originais);
}

/** O resumo de uma sessão de caixa (`resumoSessao`), com os estornos de pagamentos recebidos em outra sessão. */
export const resumoDaSessao = (db: SqlDriver, lojaId: string, sessaoId: string): ResumoSessao => resumoDe(db, lojaId, sessaoId);

/** A sessão de caixa aberta da loja (a última aberta, se ainda não foi fechada), ou null. */
export function sessaoAberta(db: SqlDriver, lojaId: string): ResumoSessao | null {
  const ultima = ultimaSessao(db, lojaId);
  if (ultima === undefined) return null;
  const resumo = resumoDe(db, lojaId, ultima);
  return resumo.fechada ? null : resumo;
}

function ultimaSessao(db: SqlDriver, lojaId: string): string | undefined {
  return db.get<{ sessao_id: string }>(
    "SELECT sessao_id FROM eventos WHERE loja_id = ? AND tipo = 'caixa_aberto' ORDER BY seq DESC, rowid DESC LIMIT 1",
    [lojaId],
  )?.sessao_id;
}

/** Chave de idempotência do comando de caixa: abertura e fiado pelo próprio id; os outros pelo `comandoId`. */
function chaveCaixa(cmd: ComandoCaixa, comandoId: string | undefined): string | null {
  if (cmd.tipo === 'abrir_caixa') return `abrir_caixa:${cmd.sessaoId}`;
  if (cmd.tipo === 'receber_fiado') return `receber_fiado:${cmd.recebimentoId}`;
  if (cmd.tipo === 'estornar_recebimento_fiado') return `estornar_recebimento_fiado:${cmd.recebimentoId}`;
  return comandoId === undefined ? null : `comando:${comandoId}`;
}

/**
 * `comandoId`: chave de idempotência para sangria, suprimento e fechamento (a abertura usa o sessaoId e o fiado,
 * o recebimentoId). O fiado é conferido contra os eventos de fiado da loja inteira.
 */
export function executarComandoCaixa(
  db: SqlDriver, cmd: ComandoCaixa, autor: Autor, ctx: Contexto,
  comandoId?: string,
): { eventos: Evento[]; resumo: ResumoSessao; jaExecutado: boolean } {
  return db.transaction(() => {
    if (jaExecutado(db, ctx, chaveCaixa(cmd, comandoId))) {
      const sessaoId = cmd.tipo === 'abrir_caixa' ? cmd.sessaoId : ultimaSessao(db, ctx.lojaId)!;
      return { eventos: [], resumo: resumoDe(db, ctx.lojaId, sessaoId), jaExecutado: true };
    }
    const atual = sessaoAberta(db, ctx.lojaId);
    const fiado = cmd.tipo === 'receber_fiado' || cmd.tipo === 'estornar_recebimento_fiado' ? eventosFiado(db, ctx.lojaId) : [];
    const eventos = decidirCaixa(cmd, atual, autor, ctx, fiado);
    gravarEventos(db, eventos);
    const sessaoId = cmd.tipo === 'abrir_caixa' ? cmd.sessaoId : atual!.sessaoId;
    return { eventos, resumo: resumoDe(db, ctx.lojaId, sessaoId), jaExecutado: false };
  });
}

/**
 * Idempotência: true se a chave já foi executada nesta loja; senão a registra (na transação do comando,
 * então some junto se o comando falhar). Sem chave, nunca é repetido.
 */
export function jaExecutado(db: SqlDriver, ctx: Contexto, chave: string | null): boolean {
  if (chave === null) return false;
  if (db.get('SELECT 1 FROM comandos_executados WHERE loja_id = ? AND id = ?', [ctx.lojaId, chave])) return true;
  db.run('INSERT INTO comandos_executados (loja_id, id, criado_em) VALUES (?, ?, ?)', [ctx.lojaId, chave, ctx.agora]);
  return false;
}

/** Só a leitura: a chave de idempotência já foi executada nesta loja (nada é registrado). */
export function comandoJaExecutado(db: SqlDriver, lojaId: string, chave: string): boolean {
  return db.get('SELECT 1 FROM comandos_executados WHERE loja_id = ? AND id = ?', [lojaId, chave]) !== undefined;
}

/** Chave de idempotência: o id que o próprio comando traz, ou o `comandoId` que o chamador mandar. */
function chaveDe(cmd: Comando, comandoId: string | undefined): string | null {
  if (cmd.tipo === 'abrir') return `abrir:${cmd.comandaId}`;
  if (cmd.tipo === 'lancar') return `lancar:${cmd.loteId}`;
  if (cmd.tipo === 'pagar') return `pagar:${cmd.pagamentoId}`;
  if (cmd.tipo === 'aplicar_desconto') return `desconto:${cmd.descontoId}`;
  if (cmd.tipo === 'remover_desconto') return `remover_desconto:${cmd.descontoId}`;
  return comandoId === undefined ? null : `comando:${comandoId}`;
}

/** Ids dos itens lançados que já saíram na cozinha (linha que já foi impressa ou marcada como vista), entre os pedidos. */
function impressos(db: SqlDriver, lojaId: string, ids: string[]): Set<string> {
  if (ids.length === 0) return new Set();
  const linhas = db.all<{ id: string }>(
    `SELECT DISTINCT j.value AS id FROM fila_impressao f, json_each(f.itens) j
     WHERE f.loja_id = ? AND f.ja_impresso = 1 AND j.value IN (${ids.map(() => '?').join(',')})`,
    [lojaId, ...ids],
  );
  return new Set(linhas.map((l) => l.id));
}

/** Ids novos de item que o comando quer criar. */
function idsNovos(cmd: Comando): string[] {
  if (cmd.tipo === 'lancar') return cmd.itens.map((i) => i.id);
  if (cmd.tipo === 'transferir') return cmd.itens.map((t) => t.novoItemId);
  if (cmd.tipo === 'juntar') return Object.values(cmd.novosIds);
  return [];
}

/** Dos ids informados, os que a loja já usou (tabela itens_usados, mantida por gatilho a cada evento gravado). */
function itensExistentes(db: SqlDriver, lojaId: string, ids: string[]): Set<string> {
  if (ids.length === 0) return new Set();
  const linhas = db.all<{ id: string }>(
    `SELECT id FROM itens_usados WHERE loja_id = ? AND id IN (${ids.map(() => '?').join(',')})`, [lojaId, ...ids],
  );
  return new Set(linhas.map((l) => l.id));
}

/**
 * Maior número de pedido da cozinha já usado na loja (0 se nenhum): o próximo é este + 1. Supõe um gravador só (o caixa,
 * dentro da transação do comando): dois aparelhos numerando offline repetiriam números.
 */
function maiorNumeroCozinha(db: SqlDriver, lojaId: string): number {
  const l = db.get<{ maior: number | null }>(
    "SELECT MAX(CAST(json_extract(dados, '$.numeroCozinha') AS INTEGER)) AS maior FROM eventos WHERE loja_id = ? AND tipo = 'itens_lancados'",
    [lojaId],
  );
  return l?.maior ?? 0;
}

/** Maior número de comanda por nome já usado na loja (0 se nenhum): o próximo é este + 1. */
function maiorNumeroComanda(db: SqlDriver, lojaId: string): number {
  const l = db.get<{ maior: number | null }>(
    "SELECT MAX(CAST(json_extract(dados, '$.numero') AS INTEGER)) AS maior FROM eventos WHERE loja_id = ? AND tipo = 'comanda_aberta'",
    [lojaId],
  );
  return l?.maior ?? 0;
}

function montarSituacao(db: SqlDriver, cmd: Comando, lojaId: string): Situacao {
  const envolvidas = [cmd.comandaId];
  if (cmd.tipo === 'transferir' || cmd.tipo === 'juntar') envolvidas.push(cmd.paraComandaId);
  const comandas = new Map<string, EstadoComanda>();
  for (const id of envolvidas) {
    const c = lerComanda(db, lojaId, id);
    if (c) comandas.set(id, c);
  }
  const abertasPorCartao = new Map<number, string>();
  const nomesAbertos = new Map<string, string>();
  if (cmd.tipo === 'abrir' || cmd.tipo === 'renomear' || cmd.tipo === 'reabrir') {
    for (const c of comandasAbertas(db, lojaId)) {
      if (c.cartao !== null) abertasPorCartao.set(c.cartao, c.id);
      if (c.nome) nomesAbertos.set(chaveNomeComanda(c.nome), c.id);
    }
  }
  const linhagem = [...comandas.values()].flatMap((c) => c.itens.flatMap((i) => [i.id, ...i.origemIds]));
  const sessao = sessaoAberta(db, lojaId);
  const config = lerConfigLoja(db, lojaId);
  return {
    comandas, abertasPorCartao, nomesAbertos,
    // só a abertura por nome gasta número
    maiorNumeroComanda: cmd.tipo === 'abrir' && typeof cmd.nome === 'string' && cmd.nome.trim() !== '' ? maiorNumeroComanda(db, lojaId) : 0,
    mesas: new Map(listarMesas(db, lojaId).filter((m) => m.ativo).map((m) => [m.id, m])),
    produtos: new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p])),
    sessaoAberta: sessao ? sessao.sessaoId : null,
    itensImpressos: impressos(db, lojaId, [...new Set(linhagem)]),
    itensExistentes: itensExistentes(db, lojaId, [...new Set(idsNovos(cmd))]),
    regras: repo.listarRegrasLeveN(db, lojaId),
    descontoMaximoPercentual: config.descontoMaximoPercentual,
    atacado: config.atacado,
    atacadoPermitido: atacadoPermitido(db, lojaId, config, comandas.get(cmd.comandaId)),
    // só o lançamento gasta número de pedido (e só quando tem item da cozinha)
    ...(cmd.tipo === 'lancar' ? { cozinha: new Set(categoriasCozinha(db, lojaId)), maiorNumeroCozinha: maiorNumeroCozinha(db, lojaId) } : {}),
    ...(cmd.tipo === 'mudar_status_pedido' ? { pedidosDaComanda: new Map(derivadosDe(db, lojaId, [cmd.comandaId]).map((p) => [
      p.loteId, { numero: p.numero, cancelado: p.status === 'cancelado', caminho: caminhoDoTipo(config.fluxoPedidos, p.tipo) },
    ])) } : {}),
  };
}

/** O item como foi lançado originalmente (pelo evento itens_lancados), para devolver na proporção. */
function itemLancado(db: SqlDriver, lojaId: string, itemId: string): ItemLancado | undefined {
  const l = db.get<{ item: string }>(
    `SELECT j.value AS item FROM eventos e, json_each(e.dados, '$.itens') j
     WHERE e.loja_id = ? AND e.tipo = 'itens_lancados' AND json_extract(j.value, '$.id') = ? LIMIT 1`,
    [lojaId, itemId],
  );
  return l ? (JSON.parse(l.item) as ItemLancado) : undefined;
}

type Pedaco = Pick<ItemLancado, 'quantidade' | 'escolhas' | 'escolhasCombo' | 'retrato' | 'removidos' | 'sabores'>;

/** Consumo (movimentos 'venda') de um combo ou de uma combinação, somado por insumo e parte, sem gravar nada. */
function consumoDoPedaco(
  item: Pedaco, produto: Produto, produtos: Map<string, Produto>, insumos: Map<string, Insumo>, ctx: Contexto,
): Map<string, number> {
  const simulacao = { ...ctx, novoId: () => 'simulacao' };
  const { movimentos } = item.sabores
    ? calcularBaixaCombinacao(
      { produto, quantidade: item.quantidade, escolhas: item.escolhas, sabores: item.sabores, ...(item.removidos ? { removidos: item.removidos } : {}) },
      produtos, insumos, new Map(), 'simulacao', simulacao,
    )
    : calcularBaixaCombo(
      { produto, quantidade: item.quantidade, escolhasCombo: item.escolhasCombo ?? [], retrato: item.retrato },
      produtos, insumos, new Map(), 'simulacao', simulacao,
    );
  const soma = new Map<string, number>();
  for (const m of movimentos) {
    if (m.tipo === 'venda') soma.set(`${m.insumoId}:${m.parte}`, (soma.get(`${m.insumoId}:${m.parte}`) ?? 0) + m.quantidade);
  }
  return soma;
}

/**
 * Fração da baixa original que pertence a este pedaço de combo ou de combinação, por insumo e parte: o consumo das
 * unidades dele (as escolhas ou os sabores que ele levou) sobre o consumo do item lançado. null = não é pedaço de combo
 * nem de combinação (vale a proporção).
 */
function fracaoDoPedaco(
  db: SqlDriver, item: ItemComanda, lancado: ItemLancado | undefined, produtos: Map<string, Produto>, ctx: Contexto,
): Map<string, number> | null {
  if (!lancado) return null;
  const combo = item.retrato?.combo && item.escolhasCombo && lancado.escolhasCombo && lancado.retrato?.combo;
  if (!combo && !(item.sabores && lancado.sabores)) return null;
  const produto = produtos.get(item.produtoId);
  if (!produto) return null;
  const insumos = new Map(repo.listarInsumos(db, ctx.lojaId).map((x) => [x.id, x]));
  try {
    const parte = consumoDoPedaco(item, produto, produtos, insumos, ctx);
    const todo = consumoDoPedaco(lancado, produto, produtos, insumos, ctx);
    return new Map([...todo].map(([k, t]) => [k, t === 0 ? 0 : (parte.get(k) ?? 0) / t]));
  } catch {
    return null; // escolhas que não conferem mais (produto mudou): fica a proporção da quantidade
  }
}

/** Mesmo aviso (tipo + insumo) uma vez só, na ordem da primeira aparição. */
function semRepetir(avisos: Aviso[]): Aviso[] {
  const vistos = new Set<string>();
  return avisos.filter((a) => {
    const k = `${a.tipo}:${a.insumoId}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/**
 * Devolve o estoque de um item: o oposto dos movimentos de consumo (tipo 'venda') da baixa do item original
 * (o primeiro da linhagem), na proporção da quantidade que está neste item. A abertura de garrafa não volta:
 * a garrafa continua aberta, só a dose retorna para a parte aberta.
 */
function devolverEstoque(db: SqlDriver, item: ItemComanda, produtos: Map<string, Produto>, ctx: Contexto): void {
  const original = item.origemIds[0] ?? item.id;
  const baixa = repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia: original, tipo: 'venda' });
  if (baixa.length === 0) return;
  const lancado = itemLancado(db, ctx.lojaId, original);
  const lancada = lancado?.quantidade ?? item.quantidade;
  // pedaço de combo ou de combinação (transferido): volta o que as unidades dele baixaram, pelas escolhas ou sabores que levou
  const fracao = item.quantidade === lancada ? null : fracaoDoPedaco(db, item, lancado, produtos, ctx);
  const devolve = (m: Movimento): number => {
    if (item.quantidade === lancada) return -m.quantidade;
    const f = fracao?.get(`${m.insumoId}:${m.parte}`);
    return f === undefined ? (-m.quantidade * item.quantidade) / lancada : -m.quantidade * f;
  };
  const opostos: Movimento[] = baixa.map((m) => ({
    id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: m.insumoId, parte: m.parte,
    quantidade: devolve(m),
    tipo: m.tipo, custoUnitarioCentavos: null, custoTotalCentavos: null,
    referencia: `cancelamento:${item.id}`, aparelho: ctx.aparelho, criadoEm: ctx.agora,
  }));
  repo.inserirMovimentos(db, opostos);
}

function nomeComanda(c: EstadoComanda, mesas: Map<string, Mesa>): string {
  const partes: string[] = [];
  const mesa = c.mesaId === null ? undefined : mesas.get(c.mesaId);
  if (mesa) partes.push(mesa.nome ? `Mesa ${mesa.numero} (${mesa.nome})` : `Mesa ${mesa.numero}`);
  if (c.cartao !== null) partes.push(`Cartão ${c.cartao}`);
  if (c.nome) partes.push(c.online ? `${c.online.tipo === 'entrega' ? 'Entrega' : 'Retirada'} · ${c.nome}` : c.nome);
  if (partes.length === 0 && c.balcao) partes.push('Balcão');
  return partes.join(' · ');
}

function nomesDasEscolhas(produto: Produto, escolhas: Record<string, string[]>): string[] {
  const nomes: string[] = [];
  for (const [grupoId, opcaoIds] of Object.entries(escolhas)) {
    const grupo = produto.ficha.grupos.find((g) => g.id === grupoId);
    for (const opcaoId of opcaoIds) nomes.push(grupo?.opcoes.find((o) => o.id === opcaoId)?.nome ?? opcaoId);
  }
  return nomes;
}

/** O que a cozinha precisa de um item (lançado ou da comanda; eventos antigos não têm retrato nem escolhas de combo). */
type ItemDaCozinha = Pick<ItemLancado, 'produtoId' | 'quantidade' | 'escolhas' | 'observacao' | 'removidos' | 'sabores' | 'pesoGramas'> &
  { escolhasCombo?: EscolhaComponente[] | null; retrato?: ItemLancado['retrato'] };

/** Dá o nome de cada insumo que o cliente tirou ("Açúcar"), na ordem do item; insumo que não existe mais sai pelo id. */
export type NomesDosRemovidos = (removidos: string[] | undefined) => string[];

/** Um leitor por comando: lê os insumos da loja uma vez só, e só se algum item tiver removidos. */
export function nomesDosRemovidos(db: SqlDriver, lojaId: string): NomesDosRemovidos {
  let nomes: Map<string, string> | null = null;
  return (removidos) => {
    if (!removidos || removidos.length === 0) return [];
    nomes ??= new Map(repo.listarInsumos(db, lojaId).map((i) => [i.id, i.nome]));
    return removidos.map((id) => nomes!.get(id) ?? id);
  };
}

/**
 * Linha do pedido; `removidos` (os nomes do que o cliente tirou) só quando há; combinação leva `sabores` (um texto por
 * unidade, "½ Batata + ½ Calabresa"); combo leva `componentes` (os da cozinha, um por unidade de componente, com as
 * escolhas de cada um); item por quilo leva `peso` ("0,679 kg × R$ 59,90/kg").
 */
function itemDoPedido(
  i: ItemDaCozinha, produto: Produto, produtos: Map<string, Produto>, cozinha: Set<string>, nomesRemovidos: NomesDosRemovidos,
): ItemDoPedido {
  const removidos = nomesRemovidos(i.removidos);
  const sabores = textosDosSabores(i.sabores, i.quantidade, produtos);
  const peso = textoDoItemPorPeso(i, produtos);
  const linha = {
    produto: produto.nome, quantidade: i.quantidade, escolhas: nomesDasEscolhas(produto, i.escolhas),
    ...(removidos.length > 0 ? { removidos } : {}), observacao: i.observacao, ...(sabores.length > 0 ? { sabores } : {}),
    ...(peso !== null ? { peso } : {}),
  };
  if (!i.retrato?.combo) return linha;
  const componentes = componentesDaCozinha(i, produtos, cozinha).map((e) => {
    const componente = produtos.get(e.produtoId)!;
    return { produto: componente.nome, escolhas: nomesDasEscolhas(componente, e.escolhas) };
  });
  return { ...linha, componentes };
}

/** Uma linha do papel da cozinha (e do quadro de pedidos), já com os textos para mostrar. */
export interface ItemDoPedido {
  produto: string; quantidade: number; escolhas: string[]; removidos?: string[]; observacao: string; sabores?: string[];
  peso?: string; componentes?: { produto: string; escolhas: string[] }[];
}

/** Até a Task 7, o conteúdo da fila é o JSON do pedido (depois vira bytes ESC/POS). */
function enfileirar(db: SqlDriver, id: string, itens: string[], conteudo: unknown, ctx: Contexto): void {
  db.run(
    `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, ?, 'cozinha', ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`,
    [id, ctx.lojaId, new TextEncoder().encode(JSON.stringify(conteudo)), JSON.stringify(itens), ctx.agora],
  );
}

/**
 * Item cancelado antes de o pedido da cozinha sair (linha pendente ou com erro, nunca impressa nem vista): desconta
 * a quantidade dele do pedido (`itens` e o JSON andam na mesma ordem). Pedido que fica vazio é dado por visto, sem
 * imprimir (ja_impresso continua 0). Pedido que já saiu não muda: aí vale o aviso de cancelamento.
 */
function tirarDoPedidoPendente(db: SqlDriver, lojaId: string, item: ItemComanda): void {
  const linhagem = [item.id, ...item.origemIds];
  const linhas = db.all<{ id: string; itens: string; conteudo: Uint8Array }>(
    `SELECT DISTINCT f.id, f.itens, f.conteudo FROM fila_impressao f, json_each(f.itens) j
     WHERE f.loja_id = ? AND f.papel = 'cozinha' AND f.ja_impresso = 0 AND f.visto = 0
       AND j.value IN (${linhagem.map(() => '?').join(',')})`,
    [lojaId, ...linhagem],
  );
  for (const l of linhas) {
    const ids = JSON.parse(l.itens) as string[];
    const pedido = JSON.parse(new TextDecoder().decode(l.conteudo)) as
      { itens: { quantidade: number; componentes?: unknown[]; sabores?: string[] }[] };
    const k = ids.findIndex((id) => linhagem.includes(id));
    const linha = pedido.itens[k];
    if (k < 0 || !linha) continue;
    const antes = linha.quantidade;
    linha.quantidade -= item.quantidade;
    if (linha.quantidade <= 0) {
      ids.splice(k, 1);
      pedido.itens.splice(k, 1);
    } else {
      // combo: os componentes andam por unidade de combo, na mesma proporção; combinação: um texto de sabores por unidade
      if (linha.componentes) linha.componentes = linha.componentes.slice(0, (linha.componentes.length / antes) * linha.quantidade);
      if (linha.sabores) linha.sabores = linha.sabores.slice(0, linha.quantidade);
    }
    db.run(
      'UPDATE fila_impressao SET itens = ?, conteudo = ?, visto = ? WHERE id = ?',
      [JSON.stringify(ids), new TextEncoder().encode(JSON.stringify(pedido)), ids.length === 0 ? 1 : 0, l.id],
    );
  }
}

function avisarCancelamento(
  db: SqlDriver, s: Situacao, c: EstadoComanda, item: ItemComanda, motivo: string, autor: Autor, ctx: Contexto,
  nomesRemovidos: NomesDosRemovidos,
): void {
  if (![item.id, ...item.origemIds].some((id) => s.itensImpressos.has(id))) return;
  const produto = s.produtos.get(item.produtoId);
  if (!produto) return;
  enfileirar(db, `cancelamento:${item.id}`, [], {
    tipo: 'cancelamento', comanda: nomeComanda(c, s.mesas), garcom: autor.pessoa.nome, hora: ctx.agora,
    itens: [itemDoPedido(item, produto, s.produtos, new Set(categoriasCozinha(db, ctx.lojaId)), nomesRemovidos)], motivo,
  }, ctx);
}

/**
 * Baixa de um item lançado (referencia = id do item): combo pela composição do retrato, cada unidade de componente
 * com a sua escolha, mais os utensílios; combinação pelos sabores (receita de cada um × 1/partes) mais a própria ficha;
 * produto comum pela ficha (por quilo: a ficha × gramas ÷ 1000). Estoque negativo só avisa.
 */
function baixarItem(db: SqlDriver, i: ItemLancado, s: Situacao, ctx: Contexto): Aviso[] {
  if (!i.retrato.combo && !i.sabores) {
    return registrarVenda(db, { id: i.id, produtoId: i.produtoId, quantidade: i.quantidade, escolhas: i.escolhas,
      ...(i.removidos ? { removidos: i.removidos } : {}), ...(i.pesoGramas !== undefined ? { pesoGramas: i.pesoGramas } : {}) }, ctx).avisos;
  }
  if (repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia: i.id }).length > 0) return [];
  const insumos = new Map(repo.listarInsumos(db, ctx.lojaId).map((x) => [x.id, x]));
  const produto = s.produtos.get(i.produtoId)!;
  const { movimentos, avisos } = i.sabores
    ? calcularBaixaCombinacao(
      { produto, quantidade: i.quantidade, escolhas: i.escolhas, sabores: i.sabores, ...(i.removidos ? { removidos: i.removidos } : {}) },
      s.produtos, insumos, repo.saldos(db, ctx.lojaId), i.id, ctx,
    )
    : calcularBaixaCombo(
      { produto, quantidade: i.quantidade, escolhasCombo: i.escolhasCombo ?? [], retrato: i.retrato },
      s.produtos, insumos, repo.saldos(db, ctx.lojaId), i.id, ctx,
    );
  repo.inserirMovimentos(db, movimentos);
  return avisos;
}

/** Grupos Leve N fechados da comanda, por regra (com as regras e o atacado da loja); comanda inexistente: nenhum. */
function gruposDa(c: EstadoComanda | undefined, s: Situacao): Map<string, number> {
  return c ? gruposLeveN(calcularConta(c, s.produtos, s.regras, { atacado: s.atacado, atacadoPermitido: s.atacadoPermitido })) : new Map();
}

/**
 * Acompanha do Leve N (referencia = acompanha:<comandaId>:<regraId>, tipo venda): grupo a mais baixa a ficha do
 * produto acompanhante × quantidade × grupos novos (só os insumos fixos: o acompanha não tem escolha); grupo a menos
 * devolve a parte proporcional do que esta referência baixou, assim volta exatamente o que saiu, mesmo que a regra
 * ou a ficha tenham mudado depois.
 */
function ajustarAcompanha(
  db: SqlDriver, comandaId: string, antes: Map<string, number>, depois: Map<string, number>, s: Situacao, ctx: Contexto,
): Aviso[] {
  const avisos: Aviso[] = [];
  for (const regraId of new Set([...antes.keys(), ...depois.keys()])) {
    const de = antes.get(regraId) ?? 0;
    const para = depois.get(regraId) ?? 0;
    if (de === para) continue;
    const referencia = `acompanha:${comandaId}:${regraId}`;
    if (para > de) {
      const acompanha = s.regras.find((r) => r.id === regraId)?.acompanha;
      const produto = acompanha ? s.produtos.get(acompanha.produtoId) : undefined;
      if (!acompanha || !produto) continue;
      const fator = acompanha.quantidade * (para - de);
      const fixos = produto.ficha.fixos.map((c) => ({ insumoId: c.insumoId, quantidade: c.quantidade * fator }));
      if (fixos.length === 0) continue;
      const insumos = new Map(repo.listarInsumos(db, ctx.lojaId).map((x) => [x.id, x]));
      const r = calcularBaixa(
        { produto: { ...produto, ficha: { fixos, grupos: [] } }, quantidade: 1, escolhas: {} },
        insumos, repo.saldos(db, ctx.lojaId, fixos.map((c) => c.insumoId)), referencia, ctx,
      );
      repo.inserirMovimentos(db, r.movimentos);
      avisos.push(...r.avisos);
    } else {
      const soma = new Map<string, Movimento>();
      for (const m of repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia, tipo: 'venda' })) {
        const k = `${m.insumoId}:${m.parte}`;
        const atual = soma.get(k);
        if (atual) atual.quantidade += m.quantidade;
        else soma.set(k, { ...m });
      }
      const opostos: Movimento[] = [...soma.values()].filter((m) => m.quantidade !== 0).map((m) => ({
        id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: m.insumoId, parte: m.parte,
        quantidade: (-m.quantidade * (de - para)) / de, tipo: 'venda', custoUnitarioCentavos: null, custoTotalCentavos: null,
        referencia, aparelho: ctx.aparelho, criadoEm: ctx.agora,
      }));
      repo.inserirMovimentos(db, opostos);
    }
  }
  return avisos;
}

/**
 * O que só o banco confere: o cliente vinculado ou que fica com o fiado existe na loja, e o estorno de um pagamento a
 * prazo não deixa o devedor com saldo negativo (o que já foi recebido tem de ser estornado antes).
 */
function conferirNoBanco(db: SqlDriver, cmd: Comando, eventos: Evento[], lojaId: string): void {
  if (cmd.tipo === 'vincular_cliente' && cmd.clienteId !== null && !clienteExiste(db, lojaId, cmd.clienteId)) {
    throw new ErroComando('Cliente não encontrado');
  }
  for (const e of eventos) {
    if (e.tipo === 'pagamento' && e.devedor?.tipo === 'cliente' && !clienteExiste(db, lojaId, e.devedor.id)) {
      throw new ErroComando('Cliente não encontrado');
    }
  }
  if (cmd.tipo !== 'estornar') return;
  const fiado = eventosFiado(db, lojaId);
  const original = fiado.find((e) => e.tipo === 'pagamento' && e.pagamentoId === cmd.pagamentoId);
  if (original?.tipo !== 'pagamento' || !original.devedor || original.devedor.tipo === 'loja') return;
  if (saldoFiado([...fiado, ...eventos], original.devedor).devidoCentavos < 0) {
    throw new ErroComando('Este fiado já foi recebido. Estorne o recebimento antes.');
  }
}

/**
 * Valida o comando contra o estado atual (lido dentro da transação), grava os eventos,
 * baixa ou devolve o estoque e enfileira a impressão da cozinha — tudo ou nada.
 * Repetir um comando já executado (mesma chave) não faz nada e devolve `jaExecutado: true`.
 */
export function executarComando(db: SqlDriver, cmd: Comando, autor: Autor, ctx: Contexto, comandoId?: string): ResultadoComando {
  return db.transaction(() => {
    if (jaExecutado(db, ctx, chaveDe(cmd, comandoId))) {
      return { eventos: [], avisos: [], jaExecutado: true, comandasAlteradas: [] };
    }

    const s = montarSituacao(db, cmd, ctx.lojaId);
    const eventos = decidir(cmd, s, autor, ctx);
    conferirNoBanco(db, cmd, eventos, ctx.lojaId);
    gravarEventos(db, eventos);

    const avisos: Aviso[] = [];
    const nomesRemovidos = nomesDosRemovidos(db, ctx.lojaId);
    const antes = s.comandas.get(cmd.comandaId);
    for (const e of eventos) {
      if (e.tipo === 'itens_lancados') {
        for (const i of e.itens) avisos.push(...baixarItem(db, i, s, ctx));
        const cozinha = new Set(categoriasCozinha(db, ctx.lojaId));
        // o papel leva os mesmos itens que o pedido gravou no evento
        const doPedido = e.itensPedido ? new Set(e.itensPedido) : null;
        const daCozinha = e.itens.filter((i) => (doPedido ? doPedido.has(i.id) : vaiParaCozinha(i, s.produtos, cozinha)));
        if (daCozinha.length > 0 && antes) {
          enfileirar(db, e.loteId, daCozinha.map((i) => i.id), {
            tipo: 'pedido', comanda: nomeComanda(antes, s.mesas), garcom: autor.pessoa.nome, hora: ctx.agora,
            ...(e.numeroCozinha !== undefined ? { numeroCozinha: e.numeroCozinha } : {}),
            itens: daCozinha.map((i) => itemDoPedido(i, s.produtos.get(i.produtoId)!, s.produtos, cozinha, nomesRemovidos)),
          }, ctx);
        }
      } else if (e.tipo === 'item_cancelado' && antes) {
        const item = antes.itens.find((i) => i.id === e.itemId)!;
        devolverEstoque(db, item, s.produtos, ctx);
        tirarDoPedidoPendente(db, ctx.lojaId, item);
        avisarCancelamento(db, s, antes, item, e.motivo, autor, ctx, nomesRemovidos);
      } else if (e.tipo === 'comanda_cancelada' && antes) {
        for (const item of antes.itens.filter((i) => !i.cancelado)) {
          devolverEstoque(db, item, s.produtos, ctx);
          tirarDoPedidoPendente(db, ctx.lojaId, item);
          avisarCancelamento(db, s, antes, item, e.motivo, autor, ctx, nomesRemovidos);
        }
      }
    }

    // itens, pagamentos ou fechamento mudaram: o acompanha segue a diferença de grupos Leve N de cada comanda envolvida
    if (eventos.length > 0 && cmd.tipo !== 'abrir' && cmd.tipo !== 'trocar_mesa' && cmd.tipo !== 'renomear' && cmd.tipo !== 'mudar_status_pedido') {
      for (const [id, c] of s.comandas) {
        avisos.push(...ajustarAcompanha(db, id, gruposDa(c, s), gruposDa(lerComanda(db, ctx.lojaId, id), s), s, ctx));
      }
    }

    const comandasAlteradas = [...new Set(eventos.map((e) => e.comandaId).filter((id): id is string => id !== null))];
    return { eventos, avisos: semRepetir(avisos), jaExecutado: false, comandasAlteradas };
  });
}

/** Um pedido da cozinha como o quadro mostra: os itens da cozinha do lançamento com os textos prontos. */
export interface PedidoDoQuadro extends Omit<PedidoDerivado, 'itens'> {
  itens: (ItemDoPedido & { itemId: string })[];
}

/** Pedidos derivados (sem textos) das comandas informadas. */
function derivadosDe(db: SqlDriver, lojaId: string, comandaIds: string[]): PedidoDerivado[] {
  if (comandaIds.length === 0) return [];
  const eventos = db.all<LinhaEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND comanda_id IN (${comandaIds.map(() => '?').join(',')}) ORDER BY seq, rowid`,
    [lojaId, ...comandaIds],
  ).map(paraEvento);
  return derivarPedidos(eventos, listarMesas(db, lojaId));
}

function paraQuadro(db: SqlDriver, lojaId: string, ps: PedidoDerivado[]): PedidoDoQuadro[] {
  if (ps.length === 0) return [];
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
  const cozinha = new Set(categoriasCozinha(db, lojaId));
  const nomes = nomesDosRemovidos(db, lojaId);
  return ps.map((p) => ({
    ...p,
    itens: p.itens.map((i) => {
      const produto = produtos.get(i.produtoId);
      return produto
        ? { itemId: i.id, ...itemDoPedido(i, produto, produtos, cozinha, nomes) }
        : { itemId: i.id, produto: i.produtoId, quantidade: i.quantidade, escolhas: [], observacao: i.observacao };
    }),
  }));
}

/**
 * Os pedidos da cozinha da loja, pelo número. Finalizados e cancelados: só os que entraram nesse status a partir de
 * `desde` (ISO; o início do dia no fuso da loja). Em aberto (novo, em preparo, em entrega): só os lançados a partir de
 * `abertosDesde` (padrão: as últimas 24 h). Ruling: pedido aberto há mais de 24 h sai do quadro, para a leitura a cada
 * poucos segundos não crescer sem fim. Lançamentos sem número (antigos, ou sem item da cozinha) nunca aparecem.
 */
export function pedidos(db: SqlDriver, lojaId: string, opcoes: { desde: string; abertosDesde?: string }): PedidoDoQuadro[] {
  const abertosDesde = opcoes.abertosDesde ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const minimo = abertosDesde < opcoes.desde ? abertosDesde : opcoes.desde;
  // candidatas: comandas com lote numerado lançado na janela, ou que mudou de status desde `desde` (finalizado hoje,
  // ou finalizado e depois voltado para um status aberto)
  const ids = db.all<{ comanda_id: string }>(
    `SELECT DISTINCT e.comanda_id FROM eventos e
     WHERE e.loja_id = ? AND e.tipo = 'itens_lancados' AND json_extract(e.dados, '$.numeroCozinha') IS NOT NULL
       AND (e.criado_em >= ? OR EXISTS (
         SELECT 1 FROM eventos s WHERE s.loja_id = e.loja_id AND s.comanda_id = e.comanda_id AND s.tipo = 'pedido_status'
           AND json_extract(s.dados, '$.loteId') = json_extract(e.dados, '$.loteId') AND s.criado_em >= ?))`,
    [lojaId, minimo, opcoes.desde],
  ).map((r) => r.comanda_id);
  const fechado = (s: StatusPedido): boolean => s === 'finalizado' || s === 'cancelado';
  return paraQuadro(db, lojaId, derivadosDe(db, lojaId, ids)
    .filter((p) => (fechado(p.status) ? p.statusEm >= opcoes.desde : p.criadoEm >= abertosDesde)));
}

/** O comanda_id e o loteId do pedido de número `numero`, ou undefined. */
function loteDoNumero(db: SqlDriver, lojaId: string, numero: number): { comandaId: string; loteId: string } | undefined {
  const l = db.get<{ comanda_id: string; lote: string }>(
    `SELECT comanda_id, json_extract(dados, '$.loteId') AS lote FROM eventos
     WHERE loja_id = ? AND tipo = 'itens_lancados' AND CAST(json_extract(dados, '$.numeroCozinha') AS INTEGER) = ? LIMIT 1`,
    [lojaId, numero],
  );
  return l ? { comandaId: l.comanda_id, loteId: l.lote } : undefined;
}

function loteDoId(db: SqlDriver, lojaId: string, loteId: string): { comandaId: string; loteId: string } | undefined {
  const l = db.get<{ comanda_id: string }>(
    `SELECT comanda_id FROM eventos WHERE loja_id = ? AND tipo = 'itens_lancados' AND json_extract(dados, '$.loteId') = ?
       AND json_extract(dados, '$.numeroCozinha') IS NOT NULL LIMIT 1`,
    [lojaId, loteId],
  );
  return l ? { comandaId: l.comanda_id, loteId } : undefined;
}

function pedidoDoLote(db: SqlDriver, lojaId: string, lote: { comandaId: string; loteId: string }): PedidoDoQuadro | undefined {
  const p = derivadosDe(db, lojaId, [lote.comandaId]).find((x) => x.loteId === lote.loteId);
  return p ? paraQuadro(db, lojaId, [p])[0] : undefined;
}

/**
 * O pedido de número `numero` (qualquer dia e status), ou undefined. Aceita o texto lido do código: só dígitos, de
 * qualquer tamanho, com zeros à esquerda ("000123", "1234567").
 */
export function pedidoPorNumero(db: SqlDriver, lojaId: string, numero: number | string): PedidoDoQuadro | undefined {
  const n = typeof numero === 'string' ? numeroDoCodigo(numero) : numero;
  const lote = n !== null && Number.isInteger(n) ? loteDoNumero(db, lojaId, n) : undefined;
  return lote ? pedidoDoLote(db, lojaId, lote) : undefined;
}

export interface Avanco { pedido: PedidoDoQuadro; de: StatusPedido; para: StatusPedido; jaExecutado: boolean }

/**
 * Avança o pedido (pelo número, ou pelo loteId) para o próximo status do caminho do tipo dele (config da loja). Erros
 * (ErroComando): `Pedido N não encontrado` (pelo loteId: `Pedido não encontrado`), `Este pedido já está finalizado`,
 * `Este pedido foi cancelado`.
 * Repetir o mesmo `comandoId` não grava de novo: devolve o pedido como está, com `de` = `para` = o status atual e
 * `jaExecutado: true`.
 */
export function avancarPedido(
  db: SqlDriver, lojaId: string, alvo: number | string, autor: Autor, ctx: Contexto, comandoId: string,
): Avanco {
  return db.transaction(() => {
    const lote = typeof alvo === 'number' ? (Number.isInteger(alvo) ? loteDoNumero(db, lojaId, alvo) : undefined) : loteDoId(db, lojaId, alvo);
    const antes = lote ? pedidoDoLote(db, lojaId, lote) : undefined;
    if (!lote || !antes) throw new ErroComando(typeof alvo === 'number' ? `Pedido ${alvo} não encontrado` : 'Pedido não encontrado');
    if (db.get('SELECT 1 FROM comandos_executados WHERE loja_id = ? AND id = ?', [lojaId, `comando:${comandoId}`])) {
      return { pedido: antes, de: antes.status, para: antes.status, jaExecutado: true };
    }
    if (antes.status === 'cancelado') throw new ErroComando(MSG_PEDIDO_CANCELADO);
    const para = proximoStatus(lerConfigLoja(db, lojaId).fluxoPedidos, antes.tipo, antes.status);
    if (para === null) throw new ErroComando(MSG_PEDIDO_FINALIZADO);
    executarComando(db, { tipo: 'mudar_status_pedido', comandaId: lote.comandaId, loteId: lote.loteId, status: para }, autor, { ...ctx, lojaId }, comandoId);
    return { pedido: pedidoDoLote(db, lojaId, lote)!, de: antes.status, para, jaExecutado: false };
  });
}
