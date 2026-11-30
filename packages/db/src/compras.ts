import {
  cnpjValido, comprasDoLivro, contasAPagar, contaVencida, dataValida, exigirGerente, exigirMotivo, formatarCnpj, montarEvento, normalizarTelefone, parcelasDe, totalDaCompra, validarCompra,
  type Autor, type Aviso, type CompraResumo, type ContaAPagar, type Contexto, type EmitenteNota, type Evento,
  type FormaPagamentoCompra, type Fornecedor, type Insumo, type Movimento, type NovaCompra,
} from '@origem/core';
import { salvarCodigo } from './codigos';
import { executarComandoCaixa, gravarEventos, jaExecutado, paraEvento, sessaoAberta } from './comandas';
import type { SqlDriver } from './driver';
import { buscarFornecedorPorId, fornecedorPorCnpj, reativarFornecedor, salvarFornecedor } from './fornecedores';
import { repo } from './repo';

type LinhaDeEvento = Parameters<typeof paraEvento>[0];
type CompraLancada = Extract<Evento, { tipo: 'compra_lancada' }>;
type ContaPaga = Extract<Evento, { tipo: 'conta_paga' }>;

/** Os eventos de compras e contas a pagar da loja, em ordem de gravação. */
export function eventosCompras(db: SqlDriver, lojaId: string): Evento[] {
  return db.all<LinhaDeEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND tipo IN ('compra_lancada', 'compra_estornada', 'conta_paga', 'conta_pagamento_estornado')
     ORDER BY seq, rowid`,
    [lojaId],
  ).map(paraEvento);
}

export interface LancamentoCompra extends NovaCompra {
  /** Da nota: sem `fornecedorId`, acha o fornecedor pelo CNPJ (arquivados inclusive) ou cria um novo com estes dados. */
  emitente: EmitenteNota | null;
  /** Ligações de código a insumo que o dono fez nesta compra (gravadas com `salvarCodigo`). */
  aprender: { tipo: 'ean' | 'fornecedor'; codigo: string; insumoId: string | null; embalagem: string | null }[];
}

const diaSaoPaulo = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit' });

/** Quando (dd/mm/aa, America/Sao_Paulo) a nota de chave `chave` foi lançada, ignorando compras estornadas; null se não foi. */
export function notaJaLancadaEm(db: SqlDriver, lojaId: string, chave: string): string | null {
  const eventos = eventosCompras(db, lojaId);
  const estornadas = new Set(eventos.flatMap((e) => (e.tipo === 'compra_estornada' ? [e.compraId] : [])));
  const anterior = eventos.find((e): e is CompraLancada =>
    e.tipo === 'compra_lancada' && e.nota?.chave === chave && !estornadas.has(e.compraId));
  return anterior ? diaSaoPaulo.format(new Date(anterior.criadoEm)) : null;
}

/** Fator da embalagem no insumo (null = unidade principal, fator 1); erros com as mensagens da Entrada. */
function fatorDe(insumos: Map<string, Insumo>, insumoId: string, embalagem: string | null): number {
  const insumo = insumos.get(insumoId);
  if (!insumo) throw new Error('Insumo não encontrado');
  if (embalagem === null) return 1;
  const emb = insumo.embalagens.find((e) => e.nome === embalagem);
  if (!emb) throw new Error('Embalagem não encontrada');
  return emb.fator;
}

/** O fornecedor da compra: o informado, ou o do emitente da nota (achado pelo CNPJ, ou criado), ou nenhum. */
function resolverFornecedor(db: SqlDriver, l: LancamentoCompra, ctx: Contexto): string | null {
  if (l.fornecedorId !== null) {
    if (!buscarFornecedorPorId(db, ctx.lojaId, l.fornecedorId)) throw new Error('Fornecedor não encontrado');
    return l.fornecedorId;
  }
  if (l.emitente === null) return null;
  const existente = fornecedorPorCnpj(db, ctx.lojaId, l.emitente.cnpj);
  if (existente) {
    // Compra nova num fornecedor arquivado traz ele de volta (só há arquivado aqui se nenhum ativo tem o CNPJ).
    if (existente.arquivado) reativarFornecedor(db, ctx.lojaId, existente.id, ctx.agora);
    return existente.id;
  }
  // Cadastro criado da nota: telefone só se tiver DDD (10–11 dígitos); documento que não é CNPJ válido (CPF) fica sem CNPJ.
  const fone = normalizarTelefone(l.emitente.telefone);
  const novo: Fornecedor = {
    id: ctx.novoId(), lojaId: ctx.lojaId, nome: l.emitente.nome.trim() || formatarCnpj(l.emitente.cnpj),
    cnpj: cnpjValido(l.emitente.cnpj) ? l.emitente.cnpj : null,
    telefone: fone.length === 10 || fone.length === 11 ? fone : '', celular: '',
    email: null, endereco: l.emitente.endereco,
    observacoes: l.emitente.fantasia ? `Nome fantasia: ${l.emitente.fantasia}` : '', arquivado: false, atualizadoEm: ctx.agora,
  };
  salvarFornecedor(db, novo);
  return novo.id;
}

const nomeDoFornecedor = (db: SqlDriver, lojaId: string, id: string | null): string =>
  (id === null ? undefined : buscarFornecedorPorId(db, lojaId, id))?.nome ?? 'Sem fornecedor';

function exigirCaixaAberto(db: SqlDriver, lojaId: string, mensagem: string): void {
  if (!sessaoAberta(db, lojaId)) throw new Error(mensagem);
}

function sangriaDoPagamento(db: SqlDriver, pagamentoId: string, valorCentavos: number, fornecedor: string, autor: Autor, ctx: Contexto): void {
  executarComandoCaixa(db, { tipo: 'sangria', valorCentavos, motivo: `Compra – ${fornecedor}` }, autor, ctx, `sangria-conta:${pagamentoId}`);
}

function suprimentoDoEstorno(db: SqlDriver, pagamentoId: string, valorCentavos: number, fornecedor: string, autor: Autor, ctx: Contexto): void {
  executarComandoCaixa(
    db, { tipo: 'suprimento', valorCentavos, motivo: `Estorno – Compra – ${fornecedor}` }, autor, ctx, `suprimento-estorno-conta:${pagamentoId}`,
  );
}

function resumoDa(db: SqlDriver, lojaId: string, compraId: string): CompraResumo {
  return listarCompras(db, lojaId).find((c) => c.compraId === compraId)!;
}

/**
 * Lança a compra numa transação: entrada no estoque de cada linha com insumo (quantidade × fator da embalagem, custo
 * total da linha, referência `compra:<id>`), códigos aprendidos, fornecedor do emitente e, se paga, o pagamento da
 * parcela 1 (`<compraId>:1`; do caixa vira sangria). Repetir o mesmo `compraId` não grava nada de novo.
 */
export function lancarCompra(
  db: SqlDriver, l: LancamentoCompra, autor: Autor, ctx: Contexto,
): { compra: CompraResumo; jaExecutado: boolean; avisos: Aviso[] } {
  return db.transaction(() => {
    if (jaExecutado(db, ctx, `compra:${l.compraId}`)) {
      return { compra: resumoDa(db, ctx.lojaId, l.compraId), jaExecutado: true, avisos: [] };
    }
    validarCompra(l);
    if (l.nota !== null) {
      const em = notaJaLancadaEm(db, ctx.lojaId, l.nota.chave);
      if (em !== null) throw new Error(`Esta nota já foi lançada em ${em}.`);
    }

    const insumos = new Map(repo.listarInsumos(db, ctx.lojaId).map((i) => [i.id, i]));
    const movimentos: Movimento[] = [];
    for (const item of l.itens) {
      if (item.insumoId === null) continue;
      const quantidade = item.quantidade * fatorDe(insumos, item.insumoId, item.embalagem);
      movimentos.push({
        id: ctx.novoId(), lojaId: ctx.lojaId, insumoId: item.insumoId, parte: 'principal', quantidade, tipo: 'entrada',
        custoUnitarioCentavos: item.custoTotalCentavos / quantidade, custoTotalCentavos: item.custoTotalCentavos,
        referencia: `compra:${l.compraId}`, aparelho: ctx.aparelho, criadoEm: ctx.agora,
      });
    }
    for (const a of l.aprender) if (a.insumoId !== null) fatorDe(insumos, a.insumoId, a.embalagem);

    const pago = l.pagamento.tipo === 'pago' ? l.pagamento : null;
    const total = totalDaCompra(l.itens);
    if (pago?.forma === 'dinheiro_caixa' && total > 0) {
      exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para pagar com dinheiro do caixa');
    }

    const fornecedorId = resolverFornecedor(db, l, ctx);
    for (const a of l.aprender) {
      salvarCodigo(db, { id: ctx.novoId(), lojaId: ctx.lojaId, tipo: a.tipo, codigo: a.codigo, insumoId: a.insumoId, embalagem: a.embalagem, atualizadoEm: ctx.agora });
    }
    repo.inserirMovimentos(db, movimentos);
    const novos: Evento[] = [montarEvento(ctx, autor, null, null, {
      tipo: 'compra_lancada', compraId: l.compraId, fornecedorId, numeroPedido: l.numeroPedido, nota: l.nota,
      dataEntrada: l.dataEntrada, itens: l.itens, totalCentavos: total, parcelas: parcelasDe(l),
    })];
    const pagamentoId = `${l.compraId}:1`;
    if (pago && total > 0) {
      jaExecutado(db, ctx, `conta:${pagamentoId}`);
      novos.push(montarEvento(ctx, autor, null, null, {
        tipo: 'conta_paga', pagamentoId, compraId: l.compraId, parcela: 1, valorCentavos: total, forma: pago.forma, pagoEm: pago.pagoEm,
      }));
    }
    gravarEventos(db, novos);
    if (pago?.forma === 'dinheiro_caixa' && total > 0) {
      sangriaDoPagamento(db, pagamentoId, total, nomeDoFornecedor(db, ctx.lojaId, fornecedorId), autor, ctx);
    }
    return { compra: resumoDa(db, ctx.lojaId, l.compraId), jaExecutado: false, avisos: [] };
  });
}

function acharCompra(eventos: Evento[], compraId: string): CompraLancada {
  const compra = eventos.find((e): e is CompraLancada => e.tipo === 'compra_lancada' && e.compraId === compraId);
  if (!compra) throw new Error('Compra não encontrada');
  return compra;
}

const pagamentosEstornados = (eventos: Evento[]): Set<string> =>
  new Set(eventos.flatMap((e) => (e.tipo === 'conta_pagamento_estornado' ? [e.pagamentoId] : [])));

/**
 * Estorna a compra (PIN de gerente e motivo): movimentos `entrada` negativos iguais aos da compra (o custo médio volta
 * ao de antes) e o pagamento feito no lançamento, se ainda vale (do caixa: suprimento). Outros pagamentos que ainda
 * valem impedem o estorno. Estoque que fica negativo (mercadoria já vendida) vira aviso.
 */
export function estornarCompra(db: SqlDriver, compraId: string, motivo: string, autor: Autor, ctx: Contexto): { avisos: Aviso[] } {
  return db.transaction(() => {
    const gerente = exigirGerente(autor);
    exigirMotivo(motivo);
    const eventos = eventosCompras(db, ctx.lojaId);
    const compra = acharCompra(eventos, compraId);
    if (eventos.some((e) => e.tipo === 'compra_estornada' && e.compraId === compraId)) throw new Error('Compra já estornada');
    const estornados = pagamentosEstornados(eventos);
    const valendo = eventos.filter((e): e is ContaPaga =>
      e.tipo === 'conta_paga' && e.compraId === compraId && !estornados.has(e.pagamentoId));
    const doLancamento = `${compraId}:1`;
    if (valendo.some((p) => p.pagamentoId !== doLancamento)) throw new Error('Estorne os pagamentos antes.');
    const pagoNoAto = valendo.find((p) => p.pagamentoId === doLancamento);
    if (pagoNoAto?.forma === 'dinheiro_caixa') exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para devolver o dinheiro');

    const entradas = repo.listarMovimentos(db, { lojaId: ctx.lojaId, referencia: `compra:${compraId}`, tipo: 'entrada' })
      .filter((m) => m.quantidade > 0);
    repo.inserirMovimentos(db, entradas.map((m) => ({
      ...m, id: ctx.novoId(), quantidade: -m.quantidade, custoTotalCentavos: m.custoTotalCentavos === null ? null : -m.custoTotalCentavos,
      aparelho: ctx.aparelho, criadoEm: ctx.agora,
    })));

    const novos: Evento[] = [];
    if (pagoNoAto) {
      novos.push(montarEvento(ctx, autor, null, null, { tipo: 'conta_pagamento_estornado', pagamentoId: pagoNoAto.pagamentoId, motivo, gerenteId: gerente.id }));
    }
    novos.push(montarEvento(ctx, autor, null, null, { tipo: 'compra_estornada', compraId, motivo, gerenteId: gerente.id }));
    gravarEventos(db, novos);
    if (pagoNoAto?.forma === 'dinheiro_caixa') {
      suprimentoDoEstorno(db, pagoNoAto.pagamentoId, pagoNoAto.valorCentavos, nomeDoFornecedor(db, ctx.lojaId, compra.fornecedorId), autor, ctx);
    }

    const ids = [...new Set(entradas.map((m) => m.insumoId))];
    const saldos = repo.saldos(db, ctx.lojaId, ids);
    const avisos: Aviso[] = ids.filter((id) => (saldos.get(id)?.principal ?? 0) < 0).map((insumoId) => ({ tipo: 'estoque_negativo', insumoId }));
    return { avisos };
  });
}

/** Paga (no todo ou em parte) uma parcela; do caixa vira sangria. Repetir o mesmo `pagamentoId` não grava nada de novo. */
export function pagarConta(
  db: SqlDriver,
  p: { pagamentoId: string; compraId: string; parcela: number; valorCentavos: number; forma: FormaPagamentoCompra; pagoEm: string },
  autor: Autor, ctx: Contexto,
): void {
  db.transaction(() => {
    if (jaExecutado(db, ctx, `conta:${p.pagamentoId}`)) return;
    if (!Number.isInteger(p.valorCentavos) || p.valorCentavos <= 0) throw new Error('Valor inválido');
    if (!dataValida(p.pagoEm)) throw new Error('Data inválida');
    const eventos = eventosCompras(db, ctx.lojaId);
    const compra = acharCompra(eventos, p.compraId);
    if (eventos.some((e) => e.tipo === 'compra_estornada' && e.compraId === p.compraId)) throw new Error('Compra estornada');
    const conta = contasAPagar(eventos).find((c) => c.compraId === p.compraId && c.parcela === p.parcela);
    if (!conta) throw new Error('Parcela não encontrada');
    if (p.valorCentavos > conta.saldoCentavos) throw new Error('Valor maior que o saldo da parcela');
    if (p.forma === 'dinheiro_caixa') exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para pagar com dinheiro do caixa');
    gravarEventos(db, [montarEvento(ctx, autor, null, null, {
      tipo: 'conta_paga', pagamentoId: p.pagamentoId, compraId: p.compraId, parcela: p.parcela, valorCentavos: p.valorCentavos,
      forma: p.forma, pagoEm: p.pagoEm,
    })]);
    if (p.forma === 'dinheiro_caixa') {
      sangriaDoPagamento(db, p.pagamentoId, p.valorCentavos, nomeDoFornecedor(db, ctx.lojaId, compra.fornecedorId), autor, ctx);
    }
  });
}

/** Estorna um pagamento de conta (PIN de gerente e motivo); se saiu do caixa, o dinheiro volta com um suprimento. */
export function estornarPagamentoConta(db: SqlDriver, pagamentoId: string, motivo: string, autor: Autor, ctx: Contexto): void {
  db.transaction(() => {
    const gerente = exigirGerente(autor);
    exigirMotivo(motivo);
    const eventos = eventosCompras(db, ctx.lojaId);
    const pagamento = eventos.find((e): e is ContaPaga => e.tipo === 'conta_paga' && e.pagamentoId === pagamentoId);
    if (!pagamento) throw new Error('Pagamento não encontrado');
    if (pagamentosEstornados(eventos).has(pagamentoId)) throw new Error('Pagamento já estornado');
    if (pagamento.forma === 'dinheiro_caixa') exigirCaixaAberto(db, ctx.lojaId, 'Abra o caixa para devolver o dinheiro');
    gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'conta_pagamento_estornado', pagamentoId, motivo, gerenteId: gerente.id })]);
    if (pagamento.forma === 'dinheiro_caixa') {
      const compra = acharCompra(eventos, pagamento.compraId);
      suprimentoDoEstorno(db, pagamentoId, pagamento.valorCentavos, nomeDoFornecedor(db, ctx.lojaId, compra.fornecedorId), autor, ctx);
    }
  });
}

/** Compras da loja, da mais nova para a mais antiga (estornadas inclusive). */
export function listarCompras(db: SqlDriver, lojaId: string): CompraResumo[] {
  return comprasDoLivro(eventosCompras(db, lojaId));
}

/** Fornecedores com saldo a pagar (> 0), na ordem do primeiro vencimento; `vencida`: alguma parcela passou do vencimento. */
export function aPagarPorFornecedor(
  db: SqlDriver, lojaId: string, hoje: string,
): { fornecedorId: string; saldoCentavos: number; vencida: boolean }[] {
  const porFornecedor = new Map<string, { fornecedorId: string; saldoCentavos: number; vencida: boolean }>();
  for (const c of contasAPagar(eventosCompras(db, lojaId))) {
    if (c.fornecedorId === null || c.saldoCentavos <= 0) continue;
    const f = porFornecedor.get(c.fornecedorId) ?? { fornecedorId: c.fornecedorId, saldoCentavos: 0, vencida: false };
    f.saldoCentavos += c.saldoCentavos;
    f.vencida ||= contaVencida(c, hoje);
    porFornecedor.set(c.fornecedorId, f);
  }
  return [...porFornecedor.values()];
}

export interface PerfilFornecedor {
  fornecedor: Fornecedor;
  numeros: { totalCompradoCentavos: number; compras: number; ultimaCompra: string | null };
  contas: ContaAPagar[];
  compras: CompraResumo[];
  produtos: { insumoId: string; nome: string; custoUnitarioCentavos: number; em: string }[];
}

const porNome = new Intl.Collator('pt-BR', { sensitivity: 'base' });

/**
 * Perfil do fornecedor: números (sem as compras estornadas; última compra pela data de entrada), todas as parcelas
 * das compras que valem (pagas inclusive, para estornar), o histórico de compras e o último custo por unidade de cada
 * insumo comprado dele (pelos movimentos da compra, na unidade principal), por nome. `hoje` não muda o resultado: o selo
 * Vencida de cada parcela sai de `contaVencida(conta, hoje)` na tela.
 */
export function perfilFornecedor(db: SqlDriver, lojaId: string, id: string, hoje: string): PerfilFornecedor {
  const fornecedor = buscarFornecedorPorId(db, lojaId, id);
  if (!fornecedor) throw new Error('Fornecedor não encontrado');
  const eventos = eventosCompras(db, lojaId);
  const compras = comprasDoLivro(eventos).filter((c) => c.fornecedorId === id);
  const valendo = compras.filter((c) => c.situacao !== 'estornada');
  const ultimaCompra = valendo.reduce<string | null>((u, c) => (u === null || c.dataEntrada > u ? c.dataEntrada : u), null);

  const nomes = new Map(repo.listarInsumos(db, lojaId).map((i) => [i.id, i.nome]));
  const produtos = new Map<string, PerfilFornecedor['produtos'][number]>();
  // da mais antiga para a mais nova: a última que comprou o insumo fica
  for (const c of [...valendo].reverse()) {
    const porInsumo = new Map<string, { quantidade: number; custo: number }>();
    for (const m of repo.listarMovimentos(db, { lojaId, referencia: `compra:${c.compraId}`, tipo: 'entrada' })) {
      if (m.quantidade <= 0) continue;
      const s = porInsumo.get(m.insumoId) ?? { quantidade: 0, custo: 0 };
      s.quantidade += m.quantidade;
      s.custo += m.custoTotalCentavos ?? 0;
      porInsumo.set(m.insumoId, s);
    }
    for (const [insumoId, s] of porInsumo) {
      produtos.set(insumoId, { insumoId, nome: nomes.get(insumoId) ?? insumoId, custoUnitarioCentavos: s.custo / s.quantidade, em: c.dataEntrada });
    }
  }

  return {
    fornecedor,
    numeros: { totalCompradoCentavos: valendo.reduce((t, c) => t + c.totalCentavos, 0), compras: valendo.length, ultimaCompra },
    contas: contasAPagar(eventos).filter((c) => c.fornecedorId === id),
    compras,
    produtos: [...produtos.values()].sort((a, b) => porNome.compare(a.nome, b.nome)),
  };
}
