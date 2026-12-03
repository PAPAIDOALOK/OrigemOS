import type { Devedor, Evento } from './comanda/tipos';
import { dataValida, type FormaPagamentoCompra, type Parcela } from './compra';
import { formatarReais } from './dinheiro';
import type { Produto } from './tipos';

/** O tipo do lançamento (no evento, `natureza`: o `tipo` é o do evento). */
export type NaturezaLancamento = 'a_receber' | 'a_pagar' | 'pago';

/** Um item do lançamento; `produtoId`: só no A receber (baixa o estoque como venda). */
export interface ItemFinanceiro {
  descricao: string; quantidade: number; valorUnitarioCentavos: number; categoria: string; produtoId?: string;
}

/** As duas chaves do comprovante do A receber, como estavam ao lançar. */
export interface ComprovanteLancamento { imprimir: boolean; duasVias: boolean }

export const CATEGORIAS_PADRAO: readonly string[] = [
  'Aluguel', 'Energia', 'Água', 'Internet e telefone', 'Gás', 'Funcionários', 'Mercadoria', 'Impostos e taxas',
  'Manutenção', 'Marketing', 'Vendas', 'Outros',
];
/** A categoria padrão do A receber. */
export const CATEGORIA_VENDAS = 'Vendas';

/** O que a tela manda lançar. Opcionais ausentes = null (Pago sem parcelas; A pagar e A receber sem `pagoEm`). */
export interface NovoLancamento {
  lancamentoId: string; natureza: NaturezaLancamento; itens: ItemFinanceiro[];
  clienteId?: string | null; fornecedorId?: string | null; fornecedorNome?: string | null;
  /** AAAA-MM-DD */
  emitidoEm: string;
  parcelas?: Parcela[];
  /** Pago: obrigatória; A pagar: a forma pretendida (opcional); A receber: nenhuma */
  forma?: FormaPagamentoCompra | null;
  /** só no Pago, AAAA-MM-DD */
  pagoEm?: string | null;
  observacao?: string;
  comprovante?: ComprovanteLancamento | null;
}

export const MSG_PRODUTO_NAO_LANCA = 'Este produto não pode ser lançado aqui';

/** Se o produto entra num A receber: combo, combinação, por quilo e escolha obrigatória não (a baixa pediria escolhas). */
export const produtoLancaNoFinanceiro = (p: Pick<Produto, 'combo' | 'ficha'>): boolean =>
  !p.combo && !p.ficha.combinacao && !p.ficha.porQuilo && !p.ficha.grupos.some((g) => g.min > 0);

const reais = (c: number) => formatarReais(c).replace(/\s/g, ' ');

/** Total do item em centavos inteiros (quantidade × unitário, arredondado: a quantidade pode ser fracionada). */
export const totalDoItem = (i: Pick<ItemFinanceiro, 'quantidade' | 'valorUnitarioCentavos'>): number =>
  Math.round(i.quantidade * i.valorUnitarioCentavos);

export const totalDosItens = (itens: readonly ItemFinanceiro[]): number => itens.reduce((t, i) => t + totalDoItem(i), 0);

function validarParcelas(parcelas: Parcela[], total: number): void {
  const numeros = new Set(parcelas.map((p) => p.numero));
  if (parcelas.length === 0 || numeros.size !== parcelas.length
    || parcelas.some((p) => !Number.isInteger(p.numero) || p.numero < 1 || p.numero > parcelas.length
      || !Number.isInteger(p.valorCentavos) || p.valorCentavos <= 0)) {
    throw new Error('Parcelas inválidas');
  }
  for (const p of parcelas) if (!dataValida(p.vencimento)) throw new Error('Vencimento inválido');
  const soma = parcelas.reduce((s, p) => s + p.valorCentavos, 0);
  if (soma !== total) throw new Error(`As parcelas somam ${reais(soma)}; o total é ${reais(total)}.`);
}

/** Confere o lançamento (itens, datas, parcelas que somam o total, quem é de cada tipo). */
export function validarLancamento(l: NovoLancamento): void {
  if (typeof l.lancamentoId !== 'string' || l.lancamentoId.trim() === '') throw new Error('Lançamento inválido');
  if (l.natureza !== 'a_receber' && l.natureza !== 'a_pagar' && l.natureza !== 'pago') throw new Error('Lançamento inválido');
  if (!Array.isArray(l.itens) || l.itens.length === 0) throw new Error('Adicione um item.');
  for (const i of l.itens) {
    if (typeof i.descricao !== 'string' || i.descricao.trim() === '') throw new Error('Informe o que é cada item.');
    if (typeof i.categoria !== 'string' || i.categoria.trim() === '') throw new Error('Escolha a categoria');
    if (!(i.quantidade > 0) || !Number.isFinite(i.quantidade)) throw new Error('Quantidade inválida');
    if (!Number.isInteger(i.valorUnitarioCentavos) || i.valorUnitarioCentavos < 0) throw new Error('Valor inválido');
    if (i.produtoId !== undefined) {
      if (l.natureza !== 'a_receber') throw new Error('Produto só no A receber');
      if (!Number.isInteger(i.quantidade)) throw new Error('Quantidade inválida');
    }
  }
  const total = totalDosItens(l.itens);
  if (total <= 0) throw new Error('O total precisa ser maior que zero.');
  if (!dataValida(l.emitidoEm)) throw new Error('Data inválida');
  if (l.natureza === 'a_receber' && (l.fornecedorId || l.fornecedorNome)) throw new Error('Lançamento inválido');
  if (l.natureza !== 'a_receber' && l.clienteId) throw new Error('Lançamento inválido');
  if (l.natureza === 'pago') {
    if (!l.forma) throw new Error('Escolha a forma de pagamento');
    if (!l.pagoEm || !dataValida(l.pagoEm)) throw new Error('Data inválida');
    if (l.parcelas && l.parcelas.length > 0) throw new Error('Parcelas inválidas');
    return;
  }
  if (l.pagoEm) throw new Error('Lançamento inválido');
  if (l.natureza === 'a_receber' && l.forma) throw new Error('Lançamento inválido');
  validarParcelas(l.parcelas ?? [], total);
}

/**
 * Um lançamento por categoria (na ordem da primeira aparição), com os itens dela. Cada um tem as mesmas parcelas
 * (vencimentos) com o valor na proporção do total dele, arredondado para baixo, e a sobra na última: as parcelas de
 * cada um somam exatamente o total dele. Parcela que daria R$ 0,00 sai (as outras são renumeradas).
 */
export function dividirPorCategoria(
  itens: ItemFinanceiro[], parcelas: Parcela[],
): { categoria: string; itens: ItemFinanceiro[]; parcelas: Parcela[] }[] {
  const grupos = new Map<string, ItemFinanceiro[]>();
  for (const i of itens) {
    const g = grupos.get(i.categoria);
    if (g) g.push(i);
    else grupos.set(i.categoria, [i]);
  }
  const total = totalDosItens(itens);
  const ordenadas = [...parcelas].sort((a, b) => a.numero - b.numero);
  return [...grupos].map(([categoria, dela]) => {
    const totalDela = totalDosItens(dela);
    if (ordenadas.length === 0) return { categoria, itens: dela, parcelas: [] };
    const valores = ordenadas.map((p) => (total === 0 ? 0 : Math.floor((p.valorCentavos * totalDela) / total)));
    valores[valores.length - 1] = totalDela - valores.slice(0, -1).reduce((s, v) => s + v, 0);
    const novas = ordenadas.map((p, k) => ({ vencimento: p.vencimento, valorCentavos: valores[k]! }))
      .filter((p) => p.valorCentavos > 0)
      .map((p, k) => ({ numero: k + 1, ...p }));
    return { categoria, itens: dela, parcelas: novas };
  });
}

// ---------------------------------------------------------------- dias da loja (America/Sao_Paulo)

const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

/** O dia da loja (AAAA-MM-DD, America/Sao_Paulo) de um instante ISO. */
export const diaDaLoja = (iso: string): string => fmtDia.format(new Date(iso));

/** O instante ISO em que o dia da loja começa (São Paulo é UTC−3 o ano todo desde 2019). */
export const inicioDoDiaDaLoja = (dia: string): string => `${dia}T03:00:00.000Z`;

/** AAAA-MM-DD + n dias. */
export function somarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** AAAA-MM + n meses. */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const t = new Date(Date.UTC(a, m - 1 + n, 1));
  return t.toISOString().slice(0, 7);
}

/** O vencimento no mês (AAAA-MM) pelo dia escolhido; dia maior que o mês cai no último dia (31 → 30/11, 28/02). */
export function vencimentoNoMes(mes: string, dia: number): string {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}

export type PeriodoPadrao = 'hoje' | 'ultimos_7' | 'ultimos_30' | 'este_mes' | 'mes_passado';

/** O período [de, ate) em instantes ISO, pelos dias da loja; `hoje` AAAA-MM-DD. */
export function periodoDaLoja(p: PeriodoPadrao, hoje: string): { de: string; ate: string } {
  const amanha = inicioDoDiaDaLoja(somarDias(hoje, 1));
  const mes = hoje.slice(0, 7);
  if (p === 'hoje') return { de: inicioDoDiaDaLoja(hoje), ate: amanha };
  if (p === 'ultimos_7') return { de: inicioDoDiaDaLoja(somarDias(hoje, -6)), ate: amanha };
  if (p === 'ultimos_30') return { de: inicioDoDiaDaLoja(somarDias(hoje, -29)), ate: amanha };
  if (p === 'este_mes') return { de: inicioDoDiaDaLoja(`${mes}-01`), ate: inicioDoDiaDaLoja(`${somarMeses(mes, 1)}-01`) };
  return { de: inicioDoDiaDaLoja(`${somarMeses(mes, -1)}-01`), ate: inicioDoDiaDaLoja(`${mes}-01`) };
}

/** Instante de algo datado só pelo dia: o momento da gravação se foi no mesmo dia da loja, senão o começo do dia. */
const instanteDoDia = (dia: string, criadoEm: string): string => (diaDaLoja(criadoEm) === dia ? criadoEm : inicioDoDiaDaLoja(dia));

// ---------------------------------------------------------------- lançamentos, quitações e recorrentes

export interface QuitacaoFinanceira {
  quitacaoId: string; lancamentoId: string; parcela: number; valorCentavos: number; forma: FormaPagamentoCompra;
  em: string; estornada: boolean; criadoEm: string;
}

export interface ParcelaFinanceira extends Parcela {
  quitadoCentavos: number; saldoCentavos: number; quitacoes: QuitacaoFinanceira[];
}

export interface LancamentoFinanceiro {
  lancamentoId: string; natureza: NaturezaLancamento; itens: ItemFinanceiro[]; totalCentavos: number;
  /** a categoria do primeiro item (um lançamento por categoria: é a de todos) */
  categoria: string;
  /** o primeiro item, "+ N" se tem mais */
  descricao: string;
  clienteId: string | null; fornecedorId: string | null; fornecedorNome: string | null; emitidoEm: string;
  forma: FormaPagamentoCompra | null; pagoEm: string | null; observacao: string; comprovante: ComprovanteLancamento | null;
  parcelas: ParcelaFinanceira[]; estornado: boolean; criadoEm: string;
}

type Lancado = Extract<Evento, { tipo: 'financeiro_lancado' }>;

/** Todas as quitações (receber e pagar), as estornadas marcadas, em ordem de gravação. */
export function quitacoesFinanceiras(eventos: readonly Evento[]): QuitacaoFinanceira[] {
  const estornadas = new Set(eventos.flatMap((e) => (e.tipo === 'financeiro_quitacao_estornada' ? [e.quitacaoId] : [])));
  return eventos.flatMap((e) => (e.tipo === 'financeiro_quitado'
    ? [{
        quitacaoId: e.quitacaoId, lancamentoId: e.lancamentoId, parcela: e.parcela, valorCentavos: e.valorCentavos,
        forma: e.forma, em: e.em, estornada: estornadas.has(e.quitacaoId), criadoEm: e.criadoEm,
      }]
    : []));
}

export const descricaoDosItens = (itens: readonly ItemFinanceiro[]): string =>
  itens.length === 0 ? '' : itens.length === 1 ? itens[0]!.descricao : `${itens[0]!.descricao} + ${itens.length - 1}`;

function parcelasCom(parcelas: Parcela[], quitacoes: QuitacaoFinanceira[]): ParcelaFinanceira[] {
  return parcelas.map((p) => {
    const delas = quitacoes.filter((q) => q.parcela === p.numero);
    const quitado = delas.filter((q) => !q.estornada).reduce((s, q) => s + q.valorCentavos, 0);
    return { ...p, quitadoCentavos: quitado, saldoCentavos: p.valorCentavos - quitado, quitacoes: delas };
  });
}

/** Os lançamentos (estornados inclusive, marcados), em ordem de gravação, com as parcelas e o que já foi quitado. */
export function lancamentosFinanceiros(eventos: readonly Evento[]): LancamentoFinanceiro[] {
  const estornados = new Set(eventos.flatMap((e) => (e.tipo === 'financeiro_estornado' ? [e.lancamentoId] : [])));
  const quitacoes = quitacoesFinanceiras(eventos);
  return eventos.filter((e): e is Lancado => e.tipo === 'financeiro_lancado').map((e) => ({
    lancamentoId: e.lancamentoId, natureza: e.natureza, itens: e.itens, totalCentavos: e.totalCentavos,
    categoria: e.itens[0]?.categoria ?? '', descricao: descricaoDosItens(e.itens),
    clienteId: e.clienteId, fornecedorId: e.fornecedorId, fornecedorNome: e.fornecedorNome, emitidoEm: e.emitidoEm,
    forma: e.forma, pagoEm: e.pagoEm, observacao: e.observacao, comprovante: e.comprovante,
    parcelas: parcelasCom(e.parcelas, quitacoes.filter((q) => q.lancamentoId === e.lancamentoId)),
    estornado: estornados.has(e.lancamentoId), criadoEm: e.criadoEm,
  }));
}

export const parcelaVencida = (p: { saldoCentavos: number; vencimento: string }, hoje: string): boolean =>
  p.saldoCentavos > 0 && p.vencimento < hoje;

/** Vence de hoje até daqui a 3 dias (e ainda tem saldo). */
export const parcelaVenceEmBreve = (p: { saldoCentavos: number; vencimento: string }, hoje: string): boolean =>
  p.saldoCentavos > 0 && p.vencimento >= hoje && p.vencimento <= somarDias(hoje, 3);

export interface Recorrente {
  recorrenteId: string; descricao: string; categoria: string; valorCentavos: number; dia: number;
  fornecedorId: string | null; fornecedorNome: string | null; forma: FormaPagamentoCompra | null;
  /** AAAA-MM */
  desde: string;
  /** AAAA-MM-DD; null = ativo */
  encerradoEm: string | null; criadoEm: string;
}

/** Os recorrentes (encerrados inclusive), em ordem de gravação. */
export function recorrentesDe(eventos: readonly Evento[]): Recorrente[] {
  const encerrados = new Map<string, string>();
  for (const e of eventos) if (e.tipo === 'financeiro_recorrente_encerrado' && !encerrados.has(e.recorrenteId)) encerrados.set(e.recorrenteId, e.em);
  return eventos.flatMap((e) => (e.tipo === 'financeiro_recorrente_criado'
    ? [{
        recorrenteId: e.recorrenteId, descricao: e.descricao, categoria: e.categoria, valorCentavos: e.valorCentavos, dia: e.dia,
        fornecedorId: e.fornecedorId, fornecedorNome: e.fornecedorNome, forma: e.forma, desde: e.desde,
        encerradoEm: encerrados.get(e.recorrenteId) ?? null, criadoEm: e.criadoEm,
      }]
    : []));
}

export const PREFIXO_RECORRENTE = 'recorrente:';
export const idOcorrencia = (recorrenteId: string, mes: string): string => `${PREFIXO_RECORRENTE}${recorrenteId}:${mes}`;

export interface OcorrenciaRecorrente extends ParcelaFinanceira {
  /** `recorrente:<id>:<AAAA-MM>`: o `lancamentoId` da quitação (parcela 1) */
  ocorrenciaId: string; recorrenteId: string; mes: string; descricao: string; categoria: string;
  fornecedorId: string | null; fornecedorNome: string | null; forma: FormaPagamentoCompra | null;
}

/**
 * As ocorrências de cada recorrente, uma por mês, do `desde` até o mês de `ate` (AAAA-MM-DD); o encerrado para no mês
 * do encerramento. Vencimento no dia escolhido (o que passa do mês cai no último dia). Por vencimento.
 */
export function ocorrenciasRecorrentes(
  recorrentes: readonly Recorrente[], quitacoes: readonly QuitacaoFinanceira[], ate: string,
): OcorrenciaRecorrente[] {
  const ocorrencias: OcorrenciaRecorrente[] = [];
  for (const r of recorrentes) {
    let fim = ate.slice(0, 7);
    if (r.encerradoEm !== null && r.encerradoEm.slice(0, 7) < fim) fim = r.encerradoEm.slice(0, 7);
    for (let mes = r.desde; mes <= fim; mes = somarMeses(mes, 1)) {
      const ocorrenciaId = idOcorrencia(r.recorrenteId, mes);
      const [parcela] = parcelasCom(
        [{ numero: 1, vencimento: vencimentoNoMes(mes, r.dia), valorCentavos: r.valorCentavos }],
        quitacoes.filter((q) => q.lancamentoId === ocorrenciaId),
      );
      ocorrencias.push({
        ...parcela!, ocorrenciaId, recorrenteId: r.recorrenteId, mes, descricao: r.descricao, categoria: r.categoria,
        fornecedorId: r.fornecedorId, fornecedorNome: r.fornecedorNome, forma: r.forma,
      });
    }
  }
  return ocorrencias.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
}

/** A próxima ocorrência em aberto que vence de `hoje` em diante (até 2 anos à frente); null se não há (encerrado). */
export function proximaOcorrencia(r: Recorrente, quitacoes: readonly QuitacaoFinanceira[], hoje: string): OcorrenciaRecorrente | null {
  return ocorrenciasRecorrentes([r], quitacoes, `${somarMeses(hoje.slice(0, 7), 24)}-01`)
    .find((o) => o.vencimento >= hoje && o.saldoCentavos > 0) ?? null;
}

export function validarRecorrente(r: { descricao: string; categoria: string; valorCentavos: number; dia: number; desde: string }): void {
  if (typeof r.descricao !== 'string' || r.descricao.trim() === '') throw new Error('Informe a descrição');
  if (typeof r.categoria !== 'string' || r.categoria.trim() === '') throw new Error('Escolha a categoria');
  if (!Number.isInteger(r.valorCentavos) || r.valorCentavos <= 0) throw new Error('Valor inválido');
  if (!Number.isInteger(r.dia) || r.dia < 1 || r.dia > 31) throw new Error('Dia inválido');
  if (typeof r.desde !== 'string' || !/^\d{4}-\d{2}$/.test(r.desde) || !dataValida(`${r.desde}-01`)) throw new Error('Mês inválido');
}

/** As categorias: as padrão e, depois, as criadas pelo dono (as que aparecem nos lançamentos e recorrentes), sem repetir. */
export function categoriasFinanceiro(eventos: readonly Evento[]): string[] {
  const todas = new Set(CATEGORIAS_PADRAO);
  for (const e of eventos) {
    if (e.tipo === 'financeiro_lancado') for (const i of e.itens) todas.add(i.categoria);
    else if (e.tipo === 'financeiro_recorrente_criado') todas.add(e.categoria);
  }
  return [...todas];
}

// ---------------------------------------------------------------- período: movimentos e cards

export type OrigemMovimento = 'caixa' | 'fiado' | 'fornecedores' | 'financeiro';

export interface MovimentoFinanceiro {
  /** instante ISO (o que é datado só pelo dia: a gravação, se foi no mesmo dia, senão o começo do dia) */
  em: string;
  descricao: string; categoria: string; origem: OrigemMovimento;
  /** com sinal: entrada positiva, saída negativa */
  valorCentavos: number;
  /** quanto da entrada é venda (o lucro recebido sai daqui); 0 nas saídas */
  vendaCentavos: number;
  forma: string | null;
  ref: {
    comandaId?: string; pagamentoId?: string; recebimentoId?: string; compraId?: string; lancamentoId?: string;
    quitacaoId?: string; recorrenteId?: string;
  };
}

/** Nomes para as descrições (ausente = o id, ou "Sem fornecedor"). */
export interface NomesFinanceiro {
  clientes?: ReadonlyMap<string, string>; pessoas?: ReadonlyMap<string, string>; fornecedores?: ReadonlyMap<string, string>;
}

const NOME_FORMA: Record<string, string> = {
  dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', boleto: 'Boleto', cheque: 'Cheque',
  transferencia: 'Transferência', dinheiro_caixa: 'Dinheiro do caixa', fiado: 'Fiado',
};
export const nomeDaForma = (forma: string): string => NOME_FORMA[forma] ?? forma;

function nomeDoDevedor(d: Devedor, nomes: NomesFinanceiro): string {
  if (d.tipo === 'loja') return 'Loja';
  return (d.tipo === 'cliente' ? nomes.clientes : nomes.pessoas)?.get(d.id) ?? d.id;
}

/**
 * O que entrou e saiu no período [de, ate) (instantes ISO), do mais novo para o mais antigo:
 * - entradas: pagamentos das comandas (caixa e balcão) menos o fiado e os estornados; recebimentos de fiado não
 *   estornados; quitações de A receber;
 * - saídas: pagamentos de contas de fornecedor (a compra paga à vista inclusive), lançamentos Pago, quitações de A pagar
 *   e de ocorrências recorrentes.
 * Sangria e suprimento (gaveta) não entram. Nada estornado entra.
 */
export function movimentosDoPeriodo(eventos: readonly Evento[], de: string, ate: string, nomes: NomesFinanceiro = {}): MovimentoFinanceiro[] {
  const noPeriodo = (em: string) => em >= de && em < ate;
  const pagamentosEstornados = new Set<string>();
  const recebimentosEstornados = new Set<string>();
  const contasEstornadas = new Set<string>();
  const fornecedorDaCompra = new Map<string, string | null>();
  for (const e of eventos) {
    if (e.tipo === 'pagamento_estornado') pagamentosEstornados.add(e.pagamentoId);
    else if (e.tipo === 'fiado_recebimento_estornado') recebimentosEstornados.add(e.recebimentoId);
    else if (e.tipo === 'conta_pagamento_estornado') contasEstornadas.add(e.pagamentoId);
    else if (e.tipo === 'compra_lancada') fornecedorDaCompra.set(e.compraId, e.fornecedorId);
  }
  const nomeFornecedor = (id: string | null | undefined, nome?: string | null): string =>
    nome ?? (id ? nomes.fornecedores?.get(id) : undefined) ?? 'Sem fornecedor';

  const movimentos: MovimentoFinanceiro[] = [];
  for (const e of eventos) {
    if (e.tipo === 'pagamento' && e.forma !== 'fiado' && !pagamentosEstornados.has(e.pagamentoId) && noPeriodo(e.criadoEm)) {
      movimentos.push({
        em: e.criadoEm, descricao: 'Venda', categoria: CATEGORIA_VENDAS, origem: 'caixa', valorCentavos: e.valorCentavos,
        vendaCentavos: e.valorCentavos, forma: e.forma, ref: { ...(e.comandaId !== null ? { comandaId: e.comandaId } : {}), pagamentoId: e.pagamentoId },
      });
    } else if (e.tipo === 'fiado_recebido' && !recebimentosEstornados.has(e.recebimentoId) && noPeriodo(e.criadoEm)) {
      movimentos.push({
        em: e.criadoEm, descricao: `Fiado – ${nomeDoDevedor(e.devedor, nomes)}`, categoria: CATEGORIA_VENDAS, origem: 'fiado',
        valorCentavos: e.valorCentavos, vendaCentavos: e.valorCentavos, forma: e.forma, ref: { recebimentoId: e.recebimentoId },
      });
    } else if (e.tipo === 'conta_paga' && !contasEstornadas.has(e.pagamentoId)) {
      const em = instanteDoDia(e.pagoEm, e.criadoEm);
      if (!noPeriodo(em)) continue;
      movimentos.push({
        em, descricao: `Compra – ${nomeFornecedor(fornecedorDaCompra.get(e.compraId))}`, categoria: 'Mercadoria', origem: 'fornecedores',
        valorCentavos: -e.valorCentavos, vendaCentavos: 0, forma: e.forma, ref: { compraId: e.compraId, pagamentoId: e.pagamentoId },
      });
    }
  }

  const lancamentos = lancamentosFinanceiros(eventos);
  const porId = new Map(lancamentos.map((l) => [l.lancamentoId, l]));
  const recorrentes = new Map(recorrentesDe(eventos).map((r) => [r.recorrenteId, r]));
  for (const l of lancamentos) {
    if (l.natureza !== 'pago' || l.estornado || l.pagoEm === null) continue;
    const em = instanteDoDia(l.pagoEm, l.criadoEm);
    if (!noPeriodo(em)) continue;
    movimentos.push({
      em, descricao: l.descricao, categoria: l.categoria, origem: 'financeiro', valorCentavos: -l.totalCentavos, vendaCentavos: 0,
      forma: l.forma, ref: { lancamentoId: l.lancamentoId },
    });
  }
  for (const q of quitacoesFinanceiras(eventos)) {
    if (q.estornada) continue;
    const em = instanteDoDia(q.em, q.criadoEm);
    if (!noPeriodo(em)) continue;
    const l = porId.get(q.lancamentoId);
    if (l) {
      const entrada = l.natureza === 'a_receber';
      // a parte de venda: na proporção dos itens da categoria Vendas
      const vendas = totalDosItens(l.itens.filter((i) => i.categoria === CATEGORIA_VENDAS));
      const venda = !entrada || l.totalCentavos === 0 ? 0 : Math.round((q.valorCentavos * vendas) / l.totalCentavos);
      movimentos.push({
        em, descricao: l.descricao, categoria: l.categoria, origem: 'financeiro', valorCentavos: entrada ? q.valorCentavos : -q.valorCentavos,
        vendaCentavos: venda, forma: q.forma, ref: { lancamentoId: l.lancamentoId, quitacaoId: q.quitacaoId },
      });
      continue;
    }
    if (!q.lancamentoId.startsWith(PREFIXO_RECORRENTE)) continue;
    const recorrenteId = q.lancamentoId.slice(PREFIXO_RECORRENTE.length, q.lancamentoId.lastIndexOf(':'));
    const r = recorrentes.get(recorrenteId);
    if (!r) continue;
    movimentos.push({
      em, descricao: r.descricao, categoria: r.categoria, origem: 'financeiro', valorCentavos: -q.valorCentavos, vendaCentavos: 0,
      forma: q.forma, ref: { lancamentoId: q.lancamentoId, quitacaoId: q.quitacaoId, recorrenteId },
    });
  }
  return movimentos.sort((a, b) => (a.em < b.em ? 1 : a.em > b.em ? -1 : 0));
}

export interface ResumoPeriodo {
  entradasCentavos: number; saidasCentavos: number; saldoCentavos: number; cmvCentavos: number; lucroRecebidoCentavos: number;
}

/** Os 5 cards: Entradas, Saídas, Saldo = Entradas − Saídas, Custo (CMV) e Lucro recebido = entradas de venda − CMV. */
export function resumirPeriodo(movimentos: readonly MovimentoFinanceiro[], cmvCentavos: number): ResumoPeriodo {
  let entradas = 0;
  let saidas = 0;
  let vendas = 0;
  for (const m of movimentos) {
    if (m.valorCentavos >= 0) entradas += m.valorCentavos;
    else saidas -= m.valorCentavos;
    vendas += m.vendaCentavos;
  }
  return {
    entradasCentavos: entradas, saidasCentavos: saidas, saldoCentavos: entradas - saidas, cmvCentavos,
    lucroRecebidoCentavos: vendas - cmvCentavos,
  };
}
