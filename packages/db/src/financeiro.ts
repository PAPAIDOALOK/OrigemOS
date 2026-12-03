import {
  baixarTotais, categoriasFinanceiro, componentesDaUnidade, dataValida, diaDaLoja, dividirPorCategoria, exigirGerente,
  exigirMotivo, lancamentosFinanceiros, montarEvento, movimentosDoPeriodo, MSG_PRODUTO_NAO_LANCA, ocorrenciasRecorrentes, produtoLancaNoFinanceiro, parcelaVenceEmBreve,
  parcelaVencida, PREFIXO_RECORRENTE, proximaOcorrencia, quitacoesFinanceiras, recorrentesDe, resumirPeriodo, saldoFiado,
  totalDosItens, validarLancamento, validarRecorrente, contasAPagar,
  type Autor, type Aviso, type Devedor, type Evento, type FormaPagamentoCompra, type LancamentoFinanceiro,
  type MovimentoFinanceiro, type Movimento, type NomesFinanceiro, type NovoLancamento, type OcorrenciaRecorrente,
  type Recorrente, type ResumoPeriodo, type Contexto,
} from '@origem/core';
import { eventosCompras } from './compras';
import { eventosFiado, executarComandoCaixa, gravarEventos, jaExecutado, paraEvento, sessaoAberta } from './comandas';
import type { SqlDriver } from './driver';
import { buscarFornecedorPorId, listarFornecedores } from './fornecedores';
import { listarPessoas } from './pessoas';
import { repo } from './repo';
import { cmvDoPeriodo } from './servicos';

type LinhaDeEvento = Parameters<typeof paraEvento>[0];

const FORMAS: readonly FormaPagamentoCompra[] = ['dinheiro', 'pix', 'debito', 'credito', 'boleto', 'cheque', 'transferencia', 'dinheiro_caixa'];

/** Os eventos do Financeiro da loja (`financeiro_*`), em ordem de gravação. */
export function eventosFinanceiro(db: SqlDriver, lojaId: string): Evento[] {
  return db.all<LinhaDeEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND tipo IN ('financeiro_lancado', 'financeiro_quitado',
       'financeiro_quitacao_estornada', 'financeiro_estornado', 'financeiro_recorrente_criado', 'financeiro_recorrente_encerrado')
     ORDER BY seq, rowid`,
    [lojaId],
  ).map(paraEvento);
}

/** Os lançamentos do Financeiro (estornados inclusive), em ordem de gravação. */
export function listarLancamentosFinanceiros(db: SqlDriver, lojaId: string): LancamentoFinanceiro[] {
  return lancamentosFinanceiros(eventosFinanceiro(db, lojaId));
}

/** As categorias para escolher: as padrão e as criadas pelo dono (as que já foram usadas). */
export function categoriasDoFinanceiro(db: SqlDriver, lojaId: string): string[] {
  return categoriasFinanceiro(eventosFinanceiro(db, lojaId));
}

const lancamentoDe = (db: SqlDriver, lojaId: string, id: string): LancamentoFinanceiro | undefined =>
  listarLancamentosFinanceiros(db, lojaId).find((l) => l.lancamentoId === id);

function exigirCaixaAberto(db: SqlDriver, lojaId: string, mensagem: string): void {
  if (!sessaoAberta(db, lojaId)) throw new Error(mensagem);
}

/** Dinheiro do caixa: saída vira sangria, entrada vira suprimento (a gaveta confere); `chave`: idempotência. */
function movimentarGaveta(
  db: SqlDriver, tipo: 'sangria' | 'suprimento', valorCentavos: number, motivo: string, chave: string, autor: Autor, ctx: Contexto,
): void {
  executarComandoCaixa(db, { tipo, valorCentavos, motivo }, autor, ctx, chave);
}

/** O fornecedor do lançamento: o cadastrado (o nome vem dele se não veio) ou o digitado; nenhum. */
function resolverFornecedor(db: SqlDriver, lojaId: string, id: string | null | undefined, nome: string | null | undefined) {
  if (id) {
    const f = buscarFornecedorPorId(db, lojaId, id);
    if (!f) throw new Error('Fornecedor não encontrado');
    return { fornecedorId: id, fornecedorNome: nome?.trim() || f.nome };
  }
  const digitado = nome?.trim() || null;
  // nome digitado igual ao de um cadastrado ativo (sem diferença de maiúsculas e espaços): liga ao cadastro
  const igual = digitado === null ? undefined
    : listarFornecedores(db, lojaId).find((f) => f.nome.trim().toLocaleLowerCase('pt-BR') === digitado.toLocaleLowerCase('pt-BR'));
  return igual ? { fornecedorId: igual.id, fornecedorNome: igual.nome } : { fornecedorId: null, fornecedorNome: digitado };
}

/**
 * A baixa do A receber: cada item com produto sai como venda (a ficha × a quantidade, como o caixa), tudo junto na
 * referência `financeiro:<id>`. Combo, combinação, por quilo e produto que exige escolha não são lançados aqui.
 */
function baixaDoAReceber(db: SqlDriver, l: NovoLancamento, ctx: Contexto): { movimentos: Movimento[]; avisos: Aviso[] } {
  const totais = new Map<string, number>();
  let algum = false;
  for (const item of l.itens) {
    if (item.produtoId === undefined) continue;
    algum = true;
    const produto = repo.buscarProduto(db, ctx.lojaId, item.produtoId);
    if (!produto) throw new Error('Produto não encontrado');
    if (!produtoLancaNoFinanceiro(produto)) throw new Error(MSG_PRODUTO_NAO_LANCA);
    for (const c of componentesDaUnidade({ produto, quantidade: item.quantidade, escolhas: {} })) {
      totais.set(c.insumoId, (totais.get(c.insumoId) ?? 0) + c.quantidade * item.quantidade);
    }
  }
  if (!algum) return { movimentos: [], avisos: [] };
  const insumos = new Map(repo.listarInsumos(db, ctx.lojaId).map((i) => [i.id, i]));
  return baixarTotais(totais, insumos, repo.saldos(db, ctx.lojaId, [...totais.keys()]), 'venda', `financeiro:${l.lancamentoId}`, ctx);
}

function gravarLancamento(db: SqlDriver, l: NovoLancamento, autor: Autor, ctx: Contexto): Aviso[] {
  validarLancamento(l);
  if (l.forma != null && !FORMAS.includes(l.forma)) throw new Error('Forma de pagamento inválida');
  if (l.clienteId && !db.get('SELECT 1 FROM clientes WHERE loja_id = ? AND id = ?', [ctx.lojaId, l.clienteId])) {
    throw new Error('Cliente não encontrado');
  }
  if (lancamentoDe(db, ctx.lojaId, l.lancamentoId)) throw new Error('Lançamento já existe');
  const fornecedor = resolverFornecedor(db, ctx.lojaId, l.fornecedorId, l.fornecedorNome);
  const total = totalDosItens(l.itens);
  const pagoDoCaixa = l.natureza === 'pago' && l.forma === 'dinheiro_caixa';
  if (pagoDoCaixa) exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para pagar com dinheiro do caixa');
  const { movimentos, avisos } = l.natureza === 'a_receber' ? baixaDoAReceber(db, l, ctx) : { movimentos: [], avisos: [] };
  repo.inserirMovimentos(db, movimentos);
  const itens = l.itens.map((i) => ({ ...i, descricao: i.descricao.trim(), categoria: i.categoria.trim() }));
  gravarEventos(db, [montarEvento(ctx, autor, null, null, {
    tipo: 'financeiro_lancado', lancamentoId: l.lancamentoId, natureza: l.natureza, itens, clienteId: l.clienteId ?? null, ...fornecedor, emitidoEm: l.emitidoEm,
    parcelas: l.natureza === 'pago' ? [] : [...(l.parcelas ?? [])].sort((a, b) => a.numero - b.numero),
    forma: l.forma ?? null, pagoEm: l.natureza === 'pago' ? l.pagoEm ?? null : null, observacao: (l.observacao ?? '').trim(),
    comprovante: l.comprovante ?? null, totalCentavos: total,
  })]);
  if (pagoDoCaixa) {
    movimentarGaveta(db, 'sangria', total, `Financeiro – ${itens[0]!.descricao}`, `sangria-financeiro:${l.lancamentoId}`, autor, ctx);
  }
  return avisos;
}

/**
 * Lança um A receber, A pagar ou Pago numa transação: A receber com produto baixa o estoque (`financeiro:<id>`); Pago
 * com dinheiro do caixa vira sangria. Repetir o mesmo `lancamentoId` não grava nada de novo.
 */
export function lancarFinanceiro(
  db: SqlDriver, l: NovoLancamento, autor: Autor, ctx: Contexto,
): { lancamento: LancamentoFinanceiro; jaExecutado: boolean; avisos: Aviso[] } {
  return db.transaction(() => {
    if (jaExecutado(db, ctx, `financeiro:${l.lancamentoId}`)) {
      const ja = lancamentoDe(db, ctx.lojaId, l.lancamentoId);
      if (!ja) throw new Error('Lançamento não encontrado');
      return { lancamento: ja, jaExecutado: true, avisos: [] };
    }
    const avisos = gravarLancamento(db, l, autor, ctx);
    return { lancamento: lancamentoDe(db, ctx.lojaId, l.lancamentoId)!, jaExecutado: false, avisos };
  });
}

/**
 * "Um lançamento por categoria" (A pagar e Pago), numa transação: uma categoria só grava `lancamentoId`; várias gravam
 * `<lancamentoId>:1`, `:2`… na ordem da primeira aparição, cada um com os itens da categoria e as parcelas na
 * proporção (`dividirPorCategoria`). A receber não se divide. Repetir o mesmo `lancamentoId` não grava nada de novo.
 */
export function lancarFinanceiroPorCategoria(
  db: SqlDriver, l: NovoLancamento, autor: Autor, ctx: Contexto,
): { lancamentos: LancamentoFinanceiro[]; jaExecutado: boolean; avisos: Aviso[] } {
  return db.transaction(() => {
    const ids = (n: number) => (n === 1 ? [l.lancamentoId] : Array.from({ length: n }, (_, k) => `${l.lancamentoId}:${k + 1}`));
    const doLote = (todos: LancamentoFinanceiro[]) =>
      todos.filter((x) => x.lancamentoId === l.lancamentoId || x.lancamentoId.startsWith(`${l.lancamentoId}:`));
    if (jaExecutado(db, ctx, `financeiro-lote:${l.lancamentoId}`)) {
      return { lancamentos: doLote(listarLancamentosFinanceiros(db, ctx.lojaId)), jaExecutado: true, avisos: [] };
    }
    if (l.natureza === 'a_receber') {
      const r = lancarFinanceiro(db, l, autor, ctx);
      return { lancamentos: [r.lancamento], jaExecutado: r.jaExecutado, avisos: r.avisos };
    }
    validarLancamento(l);
    const grupos = dividirPorCategoria(l.itens, l.parcelas ?? []);
    const nomes = ids(grupos.length);
    const avisos: Aviso[] = [];
    grupos.forEach((g, k) => {
      const lancamentoId = nomes[k]!;
      if (jaExecutado(db, ctx, `financeiro:${lancamentoId}`)) throw new Error('Lançamento já existe');
      avisos.push(...gravarLancamento(db, { ...l, lancamentoId, itens: g.itens, parcelas: g.parcelas }, autor, ctx));
    });
    const todos = listarLancamentosFinanceiros(db, ctx.lojaId);
    return { lancamentos: nomes.map((id) => todos.find((x) => x.lancamentoId === id)!), jaExecutado: false, avisos };
  });
}

/** O que se quita: a parcela de um lançamento ou uma ocorrência recorrente (parcela 1). */
type Alvo =
  | { tipo: 'lancamento'; lancamento: LancamentoFinanceiro; saldoCentavos: number; descricao: string; entrada: boolean }
  | { tipo: 'recorrente'; ocorrencia: OcorrenciaRecorrente; saldoCentavos: number; descricao: string; entrada: false };

function alvoDa(eventos: Evento[], lancamentoId: string, parcela: number, hoje: string): Alvo {
  if (lancamentoId.startsWith(PREFIXO_RECORRENTE)) {
    const oc = ocorrenciasRecorrentes(recorrentesDe(eventos), quitacoesFinanceiras(eventos), hoje)
      .find((o) => o.ocorrenciaId === lancamentoId);
    if (!oc || parcela !== 1) throw new Error('Parcela não encontrada');
    return { tipo: 'recorrente', ocorrencia: oc, saldoCentavos: oc.saldoCentavos, descricao: oc.descricao, entrada: false };
  }
  const l = lancamentosFinanceiros(eventos).find((x) => x.lancamentoId === lancamentoId);
  if (!l) throw new Error('Lançamento não encontrado');
  if (l.estornado) throw new Error('Lançamento estornado');
  const p = l.parcelas.find((x) => x.numero === parcela);
  if (!p) throw new Error('Parcela não encontrada');
  return { tipo: 'lancamento', lancamento: l, saldoCentavos: p.saldoCentavos, descricao: l.descricao, entrada: l.natureza === 'a_receber' };
}

export interface Quitacao {
  quitacaoId: string; lancamentoId: string; parcela: number; valorCentavos: number; forma: FormaPagamentoCompra;
  /** AAAA-MM-DD */
  em: string;
}

/**
 * Recebe (A receber) ou paga (A pagar e ocorrência recorrente `recorrente:<id>:<AAAA-MM>`, parcela 1) no todo ou em
 * parte, até o saldo. Dinheiro do caixa: o pagamento vira sangria e o recebimento, suprimento. Repetir o mesmo
 * `quitacaoId` não grava nada de novo.
 */
export function quitarFinanceiro(db: SqlDriver, q: Quitacao, autor: Autor, ctx: Contexto): void {
  db.transaction(() => {
    if (jaExecutado(db, ctx, `financeiro-quitacao:${q.quitacaoId}`)) return;
    if (!Number.isInteger(q.valorCentavos) || q.valorCentavos <= 0) throw new Error('Valor inválido');
    if (!dataValida(q.em)) throw new Error('Data inválida');
    if (!FORMAS.includes(q.forma)) throw new Error('Forma de pagamento inválida');
    const eventos = eventosFinanceiro(db, ctx.lojaId);
    const alvo = alvoDa(eventos, q.lancamentoId, q.parcela, diaDaLoja(ctx.agora));
    if (q.valorCentavos > alvo.saldoCentavos) throw new Error('Valor maior que o saldo da parcela');
    if (q.forma === 'dinheiro_caixa') {
      exigirCaixaAberto(db, ctx.lojaId, alvo.entrada ? 'Abra o caixa para receber no dinheiro do caixa' : 'Abra o caixa para pagar com dinheiro do caixa');
    }
    gravarEventos(db, [montarEvento(ctx, autor, null, null, {
      tipo: 'financeiro_quitado', quitacaoId: q.quitacaoId, lancamentoId: q.lancamentoId, parcela: q.parcela, valorCentavos: q.valorCentavos, forma: q.forma, em: q.em,
    })]);
    if (q.forma === 'dinheiro_caixa') {
      movimentarGaveta(db, alvo.entrada ? 'suprimento' : 'sangria', q.valorCentavos, `Financeiro – ${alvo.descricao}`,
        `${alvo.entrada ? 'suprimento' : 'sangria'}-financeiro:${q.quitacaoId}`, autor, ctx);
    }
  });
}

/** A descrição de quem foi quitado (lançamento ou recorrente), para o motivo da gaveta. */
function descricaoDoAlvo(eventos: Evento[], lancamentoId: string): { descricao: string; entrada: boolean } {
  if (lancamentoId.startsWith(PREFIXO_RECORRENTE)) {
    const id = lancamentoId.slice(PREFIXO_RECORRENTE.length, lancamentoId.lastIndexOf(':'));
    return { descricao: recorrentesDe(eventos).find((r) => r.recorrenteId === id)?.descricao ?? '', entrada: false };
  }
  const l = lancamentosFinanceiros(eventos).find((x) => x.lancamentoId === lancamentoId);
  return { descricao: l?.descricao ?? '', entrada: l?.natureza === 'a_receber' };
}

/** Estorna uma quitação (PIN de gerente e motivo); a do dinheiro do caixa volta à gaveta ao contrário. */
export function estornarQuitacao(db: SqlDriver, quitacaoId: string, motivo: string, autor: Autor, ctx: Contexto): void {
  db.transaction(() => {
    const gerente = exigirGerente(autor);
    exigirMotivo(motivo);
    const eventos = eventosFinanceiro(db, ctx.lojaId);
    const q = quitacoesFinanceiras(eventos).find((x) => x.quitacaoId === quitacaoId);
    if (!q) throw new Error('Quitação não encontrada');
    if (q.estornada) throw new Error('Quitação já estornada');
    if (q.forma === 'dinheiro_caixa') exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para estornar no dinheiro do caixa');
    gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'financeiro_quitacao_estornada', quitacaoId, motivo, gerenteId: gerente.id })]);
    if (q.forma === 'dinheiro_caixa') {
      const { descricao, entrada } = descricaoDoAlvo(eventos, q.lancamentoId);
      // recebimento estornado sai da gaveta; pagamento estornado volta para ela
      movimentarGaveta(db, entrada ? 'sangria' : 'suprimento', q.valorCentavos, `Estorno – Financeiro – ${descricao}`,
        `estorno-financeiro:${quitacaoId}`, autor, ctx);
    }
  });
}

/**
 * Estorna o lançamento inteiro (PIN de gerente e motivo). Quitações que ainda valem impedem. O estoque baixado volta
 * com o oposto dos movimentos gravados (`venda`, referência `estorno-financeiro:<id>`), como o cancelamento; o Pago com
 * dinheiro do caixa volta à gaveta (suprimento).
 */
export function estornarLancamento(db: SqlDriver, lancamentoId: string, motivo: string, autor: Autor, ctx: Contexto): void {
  db.transaction(() => {
    const gerente = exigirGerente(autor);
    exigirMotivo(motivo);
    const l = lancamentoDe(db, ctx.lojaId, lancamentoId);
    if (!l) throw new Error('Lançamento não encontrado');
    if (l.estornado) throw new Error('Lançamento já estornado');
    if (l.parcelas.some((p) => p.quitacoes.some((q) => !q.estornada))) {
      throw new Error(l.natureza === 'a_receber' ? 'Estorne os recebimentos antes.' : 'Estorne os pagamentos antes.');
    }
    const doCaixa = l.natureza === 'pago' && l.forma === 'dinheiro_caixa';
    if (doCaixa) exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para devolver o dinheiro');
    const baixa = repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia: `financeiro:${lancamentoId}`, tipo: 'venda' });
    repo.inserirMovimentos(db, baixa.map((m) => ({
      id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: m.insumoId, parte: m.parte, quantidade: -m.quantidade, tipo: m.tipo,
      custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: `estorno-financeiro:${lancamentoId}`,
      aparelho: ctx.aparelho, criadoEm: ctx.agora,
    })));
    gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'financeiro_estornado', lancamentoId, motivo, gerenteId: gerente.id })]);
    if (doCaixa) {
      movimentarGaveta(db, 'suprimento', l.totalCentavos, `Estorno – Financeiro – ${l.descricao}`, `estorno-financeiro:${lancamentoId}`, autor, ctx);
    }
  });
}

export interface NovoRecorrente {
  recorrenteId: string; descricao: string; categoria: string; valorCentavos: number;
  /** 1–31 (o que passa do mês cai no último dia) */
  dia: number;
  fornecedorId?: string | null; fornecedorNome?: string | null; forma?: FormaPagamentoCompra | null;
  /** AAAA-MM: "Começa em" */
  desde: string;
}

/** Cria o recorrente (pago todo mês). Repetir o mesmo `recorrenteId` não grava nada de novo. */
export function criarRecorrente(db: SqlDriver, r: NovoRecorrente, autor: Autor, ctx: Contexto): void {
  db.transaction(() => {
    if (jaExecutado(db, ctx, `recorrente:${r.recorrenteId}`)) return;
    validarRecorrente(r);
    if (r.forma != null && !FORMAS.includes(r.forma)) throw new Error('Forma de pagamento inválida');
    const fornecedor = resolverFornecedor(db, ctx.lojaId, r.fornecedorId, r.fornecedorNome);
    gravarEventos(db, [montarEvento(ctx, autor, null, null, {
      tipo: 'financeiro_recorrente_criado', recorrenteId: r.recorrenteId, descricao: r.descricao.trim(), categoria: r.categoria.trim(), valorCentavos: r.valorCentavos, dia: r.dia, ...fornecedor, forma: r.forma ?? null, desde: r.desde,
    })]);
  });
}

/** Encerra o recorrente em `em` (AAAA-MM-DD): o mês do encerramento ainda tem ocorrência, os seguintes não. */
export function encerrarRecorrente(db: SqlDriver, recorrenteId: string, em: string, autor: Autor, ctx: Contexto): void {
  db.transaction(() => {
    if (!dataValida(em)) throw new Error('Data inválida');
    const r = recorrentesDe(eventosFinanceiro(db, ctx.lojaId)).find((x) => x.recorrenteId === recorrenteId);
    if (!r) throw new Error('Recorrente não encontrado');
    if (r.encerradoEm !== null) throw new Error('Recorrente já encerrado');
    gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'financeiro_recorrente_encerrado', recorrenteId, em })]);
  });
}

// ---------------------------------------------------------------- consultas

function nomesDaLoja(db: SqlDriver, lojaId: string): Required<NomesFinanceiro> {
  const pares = (sql: string) => new Map(db.all<{ id: string; nome: string }>(sql, [lojaId]).map((r) => [r.id, r.nome]));
  return {
    clientes: pares('SELECT id, nome FROM clientes WHERE loja_id = ?'),
    fornecedores: pares('SELECT id, nome FROM fornecedores WHERE loja_id = ?'),
    pessoas: new Map(listarPessoas(db, lojaId).map((p) => [p.id, p.nome])),
  };
}

/** Os eventos que contam no período: pagamentos das comandas e estornos, fiado, compras e Financeiro. */
function eventosDoDinheiro(db: SqlDriver, lojaId: string, de: string, ate: string): Evento[] {
  return db.all<LinhaDeEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND (
       (tipo = 'pagamento' AND criado_em >= ? AND criado_em < ?)
       OR tipo IN ('pagamento_estornado', 'fiado_recebido', 'fiado_recebimento_estornado', 'compra_lancada', 'conta_paga',
         'conta_pagamento_estornado', 'financeiro_lancado', 'financeiro_quitado', 'financeiro_quitacao_estornada',
         'financeiro_estornado', 'financeiro_recorrente_criado', 'financeiro_recorrente_encerrado'))
     ORDER BY seq, rowid`,
    [lojaId, de, ate],
  ).map(paraEvento);
}

/**
 * O que entrou e saiu no período [de, ate) (instantes ISO), do mais novo para o mais antigo: origem Caixa, Fiado,
 * Fornecedores ou Financeiro, valor com sinal. Sangria e suprimento não entram.
 */
export function movimentosFinanceiros(db: SqlDriver, lojaId: string, de: string, ate: string): MovimentoFinanceiro[] {
  return movimentosDoPeriodo(eventosDoDinheiro(db, lojaId, de, ate), de, ate, nomesDaLoja(db, lojaId));
}

/** Os 5 cards do período [de, ate): Entradas, Saídas, Saldo, Custo (CMV, como em Métricas) e Lucro recebido. */
export function resumoDoPeriodo(db: SqlDriver, lojaId: string, de: string, ate: string): ResumoPeriodo {
  return resumirPeriodo(movimentosFinanceiros(db, lojaId, de, ate), cmvDoPeriodo(db, lojaId, de, ate));
}

export interface ParcelaAReceber {
  lancamentoId: string; parcela: number; vencimento: string; valorCentavos: number; recebidoCentavos: number; saldoCentavos: number;
  clienteId: string | null; clienteNome: string | null; descricao: string; categoria: string; vencida: boolean; venceEmBreve: boolean;
}

export interface AReceber {
  /** o fiado das comandas, por devedor (só leitura; recebido em Clientes), do que mais deve para o que menos deve */
  fiado: { devedor: Devedor; nome: string; devidoCentavos: number }[];
  /** as parcelas em aberto dos A receber do Financeiro, por vencimento */
  financeiro: ParcelaAReceber[];
}

/** A receber: o fiado por devedor e as parcelas em aberto (saldo > 0) dos A receber do Financeiro. */
export function aReceber(db: SqlDriver, lojaId: string, hoje: string): AReceber {
  const nomes = nomesDaLoja(db, lojaId);
  const eventos = eventosFiado(db, lojaId);
  const chaves = new Map<string, Devedor>();
  for (const e of eventos) {
    const d = e.tipo === 'pagamento' || e.tipo === 'fiado_recebido' ? e.devedor : undefined;
    if (d && d.tipo !== 'loja') chaves.set(`${d.tipo}:${d.id}`, d);
  }
  const fiado = [...chaves.values()]
    .map((devedor) => ({
      devedor, nome: (devedor.tipo === 'cliente' ? nomes.clientes : nomes.pessoas).get(devedor.id!) ?? devedor.id!,
      devidoCentavos: saldoFiado(eventos, devedor).devidoCentavos,
    }))
    .filter((d) => d.devidoCentavos > 0)
    .sort((a, b) => b.devidoCentavos - a.devidoCentavos);
  const financeiro: ParcelaAReceber[] = [];
  for (const l of listarLancamentosFinanceiros(db, lojaId)) {
    if (l.natureza !== 'a_receber' || l.estornado) continue;
    for (const p of l.parcelas) {
      if (p.saldoCentavos <= 0) continue;
      financeiro.push({
        lancamentoId: l.lancamentoId, parcela: p.numero, vencimento: p.vencimento, valorCentavos: p.valorCentavos,
        recebidoCentavos: p.quitadoCentavos, saldoCentavos: p.saldoCentavos, clienteId: l.clienteId,
        clienteNome: l.clienteId === null ? null : nomes.clientes.get(l.clienteId) ?? null, descricao: l.descricao, categoria: l.categoria,
        vencida: parcelaVencida(p, hoje), venceEmBreve: parcelaVenceEmBreve(p, hoje),
      });
    }
  }
  financeiro.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
  return { fiado, financeiro };
}

export interface ItemAPagar {
  /** fornecedores: pague com `pagarConta(compraId = id)`; financeiro e recorrente: `quitarFinanceiro(lancamentoId = id)` */
  origem: 'fornecedores' | 'financeiro' | 'recorrente';
  id: string; parcela: number; vencimento: string; valorCentavos: number; pagoCentavos: number; saldoCentavos: number;
  descricao: string; categoria: string; fornecedorId: string | null; fornecedorNome: string | null;
  forma: FormaPagamentoCompra | null; vencida: boolean; venceEmBreve: boolean;
}

/**
 * A pagar, por vencimento: as parcelas em aberto das contas de fornecedor, dos A pagar do Financeiro e das ocorrências
 * recorrentes até o mês de `hoje`.
 */
export function aPagar(db: SqlDriver, lojaId: string, hoje: string): ItemAPagar[] {
  const nomes = nomesDaLoja(db, lojaId);
  const itens: ItemAPagar[] = [];
  const estado = (p: { saldoCentavos: number; vencimento: string }) => ({ vencida: parcelaVencida(p, hoje), venceEmBreve: parcelaVenceEmBreve(p, hoje) });
  const compras = eventosCompras(db, lojaId);
  const notas = new Map(compras.flatMap((e) => (e.tipo === 'compra_lancada' ? [[e.compraId, e.nota?.numero ?? null] as const] : [])));
  for (const c of contasAPagar(compras)) {
    if (c.saldoCentavos <= 0) continue;
    const fornecedorNome = c.fornecedorId === null ? null : nomes.fornecedores.get(c.fornecedorId) ?? null;
    const nota = notas.get(c.compraId);
    itens.push({
      origem: 'fornecedores', id: c.compraId, parcela: c.parcela, vencimento: c.vencimento, valorCentavos: c.valorCentavos,
      pagoCentavos: c.pagoCentavos, saldoCentavos: c.saldoCentavos, descricao: nota ? `Compra – NF ${nota}` : 'Compra',
      categoria: 'Mercadoria', fornecedorId: c.fornecedorId, fornecedorNome, forma: null, ...estado(c),
    });
  }
  const eventos = eventosFinanceiro(db, lojaId);
  for (const l of lancamentosFinanceiros(eventos)) {
    if (l.natureza !== 'a_pagar' || l.estornado) continue;
    for (const p of l.parcelas) {
      if (p.saldoCentavos <= 0) continue;
      itens.push({
        origem: 'financeiro', id: l.lancamentoId, parcela: p.numero, vencimento: p.vencimento, valorCentavos: p.valorCentavos,
        pagoCentavos: p.quitadoCentavos, saldoCentavos: p.saldoCentavos, descricao: l.descricao, categoria: l.categoria,
        fornecedorId: l.fornecedorId, fornecedorNome: l.fornecedorNome, forma: l.forma, ...estado(p),
      });
    }
  }
  for (const o of ocorrenciasRecorrentes(recorrentesDe(eventos), quitacoesFinanceiras(eventos), hoje)) {
    if (o.saldoCentavos <= 0) continue;
    itens.push({
      origem: 'recorrente', id: o.ocorrenciaId, parcela: 1, vencimento: o.vencimento, valorCentavos: o.valorCentavos,
      pagoCentavos: o.quitadoCentavos, saldoCentavos: o.saldoCentavos, descricao: o.descricao, categoria: o.categoria,
      fornecedorId: o.fornecedorId, fornecedorNome: o.fornecedorNome, forma: o.forma, ...estado(o),
    });
  }
  // estável: no mesmo vencimento, fornecedores, depois financeiro, depois recorrentes
  return itens.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
}

export interface ItemPago {
  /** o que estornar: `estornarPagamentoConta(id)`, `estornarLancamento(id)` ou `estornarQuitacao(id)` */
  estorno: 'conta' | 'lancamento' | 'quitacao';
  id: string; em: string; descricao: string; categoria: string; origem: 'fornecedores' | 'financeiro';
  fornecedorNome: string | null; valorCentavos: number; forma: string | null;
}

/** Pagos no período [de, ate), do mais novo para o mais antigo: contas de fornecedor, Pago e quitações de A pagar e recorrentes. */
export function pagos(db: SqlDriver, lojaId: string, de: string, ate: string): ItemPago[] {
  const nomes = nomesDaLoja(db, lojaId);
  const eventos = eventosDoDinheiro(db, lojaId, de, ate);
  const lancamentos = new Map(lancamentosFinanceiros(eventos).map((l) => [l.lancamentoId, l]));
  const recorrentes = new Map(recorrentesDe(eventos).map((r) => [r.recorrenteId, r]));
  const fornecedorDaCompra = new Map(eventos.flatMap((e) => (e.tipo === 'compra_lancada' ? [[e.compraId, e.fornecedorId] as const] : [])));
  return movimentosDoPeriodo(eventos, de, ate, nomes).filter((m) => m.valorCentavos < 0).map((m) => {
    const base = { em: m.em, descricao: m.descricao, categoria: m.categoria, valorCentavos: -m.valorCentavos, forma: m.forma };
    if (m.origem === 'fornecedores') {
      const f = fornecedorDaCompra.get(m.ref.compraId!) ?? null;
      return { ...base, estorno: 'conta' as const, id: m.ref.pagamentoId!, origem: 'fornecedores' as const,
        fornecedorNome: f === null ? null : nomes.fornecedores.get(f) ?? null };
    }
    const fornecedorNome = m.ref.recorrenteId !== undefined
      ? recorrentes.get(m.ref.recorrenteId)?.fornecedorNome ?? null
      : lancamentos.get(m.ref.lancamentoId!)?.fornecedorNome ?? null;
    return m.ref.quitacaoId !== undefined
      ? { ...base, estorno: 'quitacao' as const, id: m.ref.quitacaoId, origem: 'financeiro' as const, fornecedorNome }
      : { ...base, estorno: 'lancamento' as const, id: m.ref.lancamentoId!, origem: 'financeiro' as const, fornecedorNome };
  });
}

/** Os recorrentes ativos (não encerrados), em ordem de criação, com a próxima ocorrência em aberto de `hoje` em diante. */
export function recorrentes(db: SqlDriver, lojaId: string, hoje: string): (Recorrente & { proxima: OcorrenciaRecorrente | null })[] {
  const eventos = eventosFinanceiro(db, lojaId);
  const quitacoes = quitacoesFinanceiras(eventos);
  return recorrentesDe(eventos).filter((r) => r.encerradoEm === null).map((r) => ({ ...r, proxima: proximaOcorrencia(r, quitacoes, hoje) }));
}

/** Para Clientes: o saldo em aberto dos A receber do Financeiro de cada cliente (só os com saldo > 0). */
export function aReceberPorCliente(db: SqlDriver, lojaId: string): Map<string, number> {
  const porCliente = new Map<string, number>();
  for (const l of listarLancamentosFinanceiros(db, lojaId)) {
    if (l.natureza !== 'a_receber' || l.estornado || l.clienteId === null) continue;
    const saldo = l.parcelas.reduce((s, p) => s + p.saldoCentavos, 0);
    if (saldo > 0) porCliente.set(l.clienteId, (porCliente.get(l.clienteId) ?? 0) + saldo);
  }
  return porCliente;
}

/** Para o perfil do cliente, "A receber (Financeiro)": os A receber dele que valem (quitados inclusive), do mais novo ao mais antigo. */
export function aReceberDoCliente(db: SqlDriver, lojaId: string, clienteId: string): LancamentoFinanceiro[] {
  return listarLancamentosFinanceiros(db, lojaId)
    .filter((l) => l.natureza === 'a_receber' && !l.estornado && l.clienteId === clienteId)
    .reverse();
}
