import {
  decidir, decidirCaixa, estadoComanda, resumoSessao,
  type Autor, type Aviso, type Comando, type ComandoCaixa, type Contexto, type EstadoComanda, type Evento,
  type ItemComanda, type Mesa, type Movimento, type Produto, type ResumoSessao, type Situacao,
} from '@origem/core';
import type { SqlDriver } from './driver';
import { categoriasCozinha, listarMesas } from './pessoas';
import { repo } from './repo';
import { registrarVenda } from './servicos';

export interface ResultadoComando { eventos: Evento[]; avisos: Aviso[]; jaExecutado: boolean; comandasAlteradas: string[] }

interface LinhaEvento {
  id: string; loja_id: string; comanda_id: string | null; sessao_id: string | null; tipo: Evento['tipo'];
  dados: string; pessoa_id: string; aparelho: string; criado_em: string;
}

const paraEvento = (r: LinhaEvento): Evento => ({
  ...JSON.parse(r.dados), id: r.id, lojaId: r.loja_id, comandaId: r.comanda_id, sessaoId: r.sessao_id,
  pessoaId: r.pessoa_id, aparelho: r.aparelho, criadoEm: r.criado_em, tipo: r.tipo,
}) as Evento;

function gravarEventos(db: SqlDriver, eventos: Evento[]): void {
  if (eventos.length > 0) repo.marcarBancoEmUso(db);
  for (const e of eventos) {
    const { id, lojaId, comandaId, sessaoId, pessoaId, aparelho, criadoEm, tipo, ...dados } = e;
    db.run(
      `INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em)
       VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM eventos), ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, lojaId, comandaId, sessaoId, tipo, JSON.stringify(dados), pessoaId, aparelho, criadoEm],
    );
  }
}

/** Só os eventos gravados com comanda_id = esta comanda (cada cópia de uma transferência é lida uma vez só). */
function eventosDaComanda(db: SqlDriver, lojaId: string, comandaId: string): Evento[] {
  return db.all<LinhaEvento>('SELECT * FROM eventos WHERE loja_id = ? AND comanda_id = ? ORDER BY seq, rowid', [lojaId, comandaId])
    .map(paraEvento);
}

export function lerComanda(db: SqlDriver, lojaId: string, comandaId: string): EstadoComanda | undefined {
  const eventos = eventosDaComanda(db, lojaId, comandaId);
  return eventos.some((e) => e.tipo === 'comanda_aberta') ? estadoComanda(eventos) : undefined;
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

/** `comandoId`: chave de idempotência para sangria, suprimento e fechamento (a abertura usa o sessaoId). */
export function executarComandoCaixa(
  db: SqlDriver, cmd: ComandoCaixa, autor: Autor, ctx: Contexto,
  comandoId?: string,
): { eventos: Evento[]; resumo: ResumoSessao; jaExecutado: boolean } {
  return db.transaction(() => {
    const chave = cmd.tipo === 'abrir_caixa' ? `abrir_caixa:${cmd.sessaoId}` : comandoId === undefined ? null : `comando:${comandoId}`;
    if (jaExecutado(db, ctx, chave)) {
      const sessaoId = cmd.tipo === 'abrir_caixa' ? cmd.sessaoId : ultimaSessao(db, ctx.lojaId)!;
      return { eventos: [], resumo: resumoDe(db, ctx.lojaId, sessaoId), jaExecutado: true };
    }
    const atual = sessaoAberta(db, ctx.lojaId);
    const eventos = decidirCaixa(cmd, atual, autor, ctx);
    gravarEventos(db, eventos);
    const sessaoId = cmd.tipo === 'abrir_caixa' ? cmd.sessaoId : atual!.sessaoId;
    return { eventos, resumo: resumoDe(db, ctx.lojaId, sessaoId), jaExecutado: false };
  });
}

/**
 * Idempotência: true se a chave já foi executada nesta loja; senão a registra (na transação do comando,
 * então some junto se o comando falhar). Sem chave, nunca é repetido.
 */
function jaExecutado(db: SqlDriver, ctx: Contexto, chave: string | null): boolean {
  if (chave === null) return false;
  if (db.get('SELECT 1 FROM comandos_executados WHERE loja_id = ? AND id = ?', [ctx.lojaId, chave])) return true;
  db.run('INSERT INTO comandos_executados (loja_id, id, criado_em) VALUES (?, ?, ?)', [ctx.lojaId, chave, ctx.agora]);
  return false;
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

function montarSituacao(db: SqlDriver, cmd: Comando, lojaId: string): Situacao {
  const envolvidas = [cmd.comandaId];
  if (cmd.tipo === 'transferir' || cmd.tipo === 'juntar') envolvidas.push(cmd.paraComandaId);
  const comandas = new Map<string, EstadoComanda>();
  for (const id of envolvidas) {
    const c = lerComanda(db, lojaId, id);
    if (c) comandas.set(id, c);
  }
  const abertasPorCartao = new Map<number, string>();
  if (cmd.tipo === 'abrir') {
    for (const c of comandasAbertas(db, lojaId)) if (c.cartao !== null) abertasPorCartao.set(c.cartao, c.id);
  }
  const linhagem = [...comandas.values()].flatMap((c) => c.itens.flatMap((i) => [i.id, ...i.origemIds]));
  const sessao = sessaoAberta(db, lojaId);
  return {
    comandas, abertasPorCartao,
    mesas: new Map(listarMesas(db, lojaId).filter((m) => m.ativo).map((m) => [m.id, m])),
    produtos: new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p])),
    sessaoAberta: sessao ? sessao.sessaoId : null,
    itensImpressos: impressos(db, lojaId, [...new Set(linhagem)]),
    itensExistentes: itensExistentes(db, lojaId, [...new Set(idsNovos(cmd))]),
    // Task 5 carrega as regras Leve N e o limite de desconto da loja
    regras: [], descontoMaximoPercentual: 0,
  };
}

/** Quantidade lançada originalmente de um item (pelo evento itens_lancados), para devolver na proporção. */
function quantidadeLancada(db: SqlDriver, lojaId: string, itemId: string): number | undefined {
  return db.get<{ q: number }>(
    `SELECT json_extract(j.value, '$.quantidade') AS q FROM eventos e, json_each(e.dados, '$.itens') j
     WHERE e.loja_id = ? AND e.tipo = 'itens_lancados' AND json_extract(j.value, '$.id') = ? LIMIT 1`,
    [lojaId, itemId],
  )?.q;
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
function devolverEstoque(db: SqlDriver, item: ItemComanda, ctx: Contexto): void {
  const original = item.origemIds[0] ?? item.id;
  const baixa = repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia: original, tipo: 'venda' });
  if (baixa.length === 0) return;
  const lancada = quantidadeLancada(db, ctx.lojaId, original) ?? item.quantidade;
  const opostos: Movimento[] = baixa.map((m) => ({
    id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: m.insumoId, parte: m.parte,
    quantidade: item.quantidade === lancada ? -m.quantidade : (-m.quantidade * item.quantidade) / lancada,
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
  if (partes.length === 0 && c.balcao) partes.push('Balcão');
  return partes.join(' · ');
}

function itemDoPedido(i: { produtoId: string; quantidade: number; escolhas: Record<string, string[]>; observacao: string }, produto: Produto) {
  const escolhas: string[] = [];
  for (const [grupoId, opcaoIds] of Object.entries(i.escolhas)) {
    const grupo = produto.ficha.grupos.find((g) => g.id === grupoId);
    for (const opcaoId of opcaoIds) escolhas.push(grupo?.opcoes.find((o) => o.id === opcaoId)?.nome ?? opcaoId);
  }
  return { produto: produto.nome, quantidade: i.quantidade, escolhas, observacao: i.observacao };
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
    const pedido = JSON.parse(new TextDecoder().decode(l.conteudo)) as { itens: { quantidade: number }[] };
    const k = ids.findIndex((id) => linhagem.includes(id));
    const linha = pedido.itens[k];
    if (k < 0 || !linha) continue;
    linha.quantidade -= item.quantidade;
    if (linha.quantidade <= 0) {
      ids.splice(k, 1);
      pedido.itens.splice(k, 1);
    }
    db.run(
      'UPDATE fila_impressao SET itens = ?, conteudo = ?, visto = ? WHERE id = ?',
      [JSON.stringify(ids), new TextEncoder().encode(JSON.stringify(pedido)), ids.length === 0 ? 1 : 0, l.id],
    );
  }
}

function avisarCancelamento(
  db: SqlDriver, s: Situacao, c: EstadoComanda, item: ItemComanda, motivo: string, autor: Autor, ctx: Contexto,
): void {
  if (![item.id, ...item.origemIds].some((id) => s.itensImpressos.has(id))) return;
  const produto = s.produtos.get(item.produtoId);
  if (!produto) return;
  enfileirar(db, `cancelamento:${item.id}`, [], {
    tipo: 'cancelamento', comanda: nomeComanda(c, s.mesas), garcom: autor.pessoa.nome, hora: ctx.agora,
    itens: [itemDoPedido(item, produto)], motivo,
  }, ctx);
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
    gravarEventos(db, eventos);

    const avisos: Aviso[] = [];
    const antes = s.comandas.get(cmd.comandaId);
    for (const e of eventos) {
      if (e.tipo === 'itens_lancados') {
        for (const i of e.itens) {
          avisos.push(...registrarVenda(db, { id: i.id, produtoId: i.produtoId, quantidade: i.quantidade, escolhas: i.escolhas }, ctx).avisos);
        }
        const cozinha = new Set(categoriasCozinha(db, ctx.lojaId));
        const daCozinha = e.itens.filter((i) => cozinha.has(s.produtos.get(i.produtoId)?.categoria ?? ''));
        if (daCozinha.length > 0 && antes) {
          enfileirar(db, e.loteId, daCozinha.map((i) => i.id), {
            tipo: 'pedido', comanda: nomeComanda(antes, s.mesas), garcom: autor.pessoa.nome, hora: ctx.agora,
            itens: daCozinha.map((i) => itemDoPedido(i, s.produtos.get(i.produtoId)!)),
          }, ctx);
        }
      } else if (e.tipo === 'item_cancelado' && antes) {
        const item = antes.itens.find((i) => i.id === e.itemId)!;
        devolverEstoque(db, item, ctx);
        tirarDoPedidoPendente(db, ctx.lojaId, item);
        avisarCancelamento(db, s, antes, item, e.motivo, autor, ctx);
      } else if (e.tipo === 'comanda_cancelada' && antes) {
        for (const item of antes.itens.filter((i) => !i.cancelado)) {
          devolverEstoque(db, item, ctx);
          tirarDoPedidoPendente(db, ctx.lojaId, item);
          avisarCancelamento(db, s, antes, item, e.motivo, autor, ctx);
        }
      }
    }

    const comandasAlteradas = [...new Set(eventos.map((e) => e.comandaId).filter((id): id is string => id !== null))];
    return { eventos, avisos: semRepetir(avisos), jaExecutado: false, comandasAlteradas };
  });
}
