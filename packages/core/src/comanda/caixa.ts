import { saldoFiado } from '../fiado';
import type { Contexto } from '../tipos';
import { ErroComando, exigirCaixa, exigirDevedor, exigirGerente, exigirMotivo, montarEvento } from './comandos';
import type { Autor } from './comandos';
import type { Devedor, Evento, FormaPagamento, FormaRecebimento } from './tipos';

export type ComandoCaixa =
  | { tipo: 'abrir_caixa'; sessaoId: string; trocoCentavos: number }
  | { tipo: 'sangria' | 'suprimento'; valorCentavos: number; motivo: string }
  | { tipo: 'fechar_caixa'; contadoDinheiroCentavos: number }
  | { tipo: 'receber_fiado'; recebimentoId: string; devedor: Devedor; valorCentavos: number; forma: FormaRecebimento; observacao: string }
  | { tipo: 'estornar_recebimento_fiado'; recebimentoId: string; motivo: string };

export interface ResumoSessao {
  sessaoId: string; abertaEm: string; operadorId: string; trocoCentavos: number;
  porForma: Record<FormaPagamento, number>;
  /** recebido de fiado nesta sessão, menos o estornado nela (não é venda: fica fora de porForma) */
  recebimentosFiadoPorForma: Record<FormaRecebimento, number>;
  sangriasCentavos: number; suprimentosCentavos: number;
  esperadoDinheiroCentavos: number; contadoDinheiroCentavos: number | null; diferencaCentavos: number | null; fechada: boolean;
}

const FORMAS_RECEBIMENTO: readonly FormaRecebimento[] = ['dinheiro', 'pix', 'debito', 'credito'];

const inteiro = (v: number, minimo: number): boolean => Number.isInteger(v) && v >= minimo;

function exigirValor(v: number, minimo: number): void {
  if (!inteiro(v, minimo)) throw new ErroComando('Valor inválido');
}

/**
 * Resume uma sessão a partir de todos os eventos com aquele sessaoId. `pagamentosDeOutrasSessoes`: os eventos
 * `pagamento` originais de estornos feitos nesta sessão sobre pagamentos recebidos em outra; o valor sai da forma
 * original aqui (a sessão em que foi recebido já fechou contando com ele).
 */
export function resumoSessao(eventos: Evento[], pagamentosDeOutrasSessoes: Evento[] = []): ResumoSessao {
  const abertura = eventos.find((e) => e.tipo === 'caixa_aberto');
  if (!abertura || abertura.tipo !== 'caixa_aberto') throw new Error('Sessão sem abertura de caixa');
  const estornados = new Set<string>();
  for (const e of eventos) if (e.tipo === 'pagamento_estornado') estornados.add(e.pagamentoId);
  const daSessao = new Set<string>();
  for (const e of eventos) if (e.tipo === 'pagamento') daSessao.add(e.pagamentoId);

  const porForma: Record<FormaPagamento, number> = { dinheiro: 0, pix: 0, debito: 0, credito: 0, fiado: 0 };
  const recebimentosFiado: Record<FormaRecebimento, number> = { dinheiro: 0, pix: 0, debito: 0, credito: 0 };
  let sangrias = 0;
  let suprimentos = 0;
  let contado: number | null = null;
  for (const e of eventos) {
    if (e.tipo === 'pagamento' && !estornados.has(e.pagamentoId)) porForma[e.forma] += e.valorCentavos;
    else if (e.tipo === 'sangria') sangrias += e.valorCentavos;
    else if (e.tipo === 'suprimento') suprimentos += e.valorCentavos;
    else if (e.tipo === 'caixa_fechado') contado = e.contadoDinheiroCentavos;
    else if (e.tipo === 'fiado_recebido') recebimentosFiado[e.forma] += e.valorCentavos;
    // o estorno leva forma e valor: sai da sessão que estornou (se o recebimento foi nela, os dois se anulam)
    else if (e.tipo === 'fiado_recebimento_estornado') recebimentosFiado[e.forma] -= e.valorCentavos;
  }
  for (const p of pagamentosDeOutrasSessoes) {
    if (p.tipo === 'pagamento' && estornados.has(p.pagamentoId) && !daSessao.has(p.pagamentoId)) {
      porForma[p.forma] -= p.valorCentavos;
      daSessao.add(p.pagamentoId); // cada estorno desconta uma vez só
    }
  }
  const esperado = abertura.trocoCentavos + porForma.dinheiro + recebimentosFiado.dinheiro + suprimentos - sangrias;
  return {
    sessaoId: abertura.sessaoId ?? '', abertaEm: abertura.criadoEm, operadorId: abertura.pessoaId,
    trocoCentavos: abertura.trocoCentavos, porForma, recebimentosFiadoPorForma: recebimentosFiado, sangriasCentavos: sangrias, suprimentosCentavos: suprimentos,
    esperadoDinheiroCentavos: esperado, contadoDinheiroCentavos: contado,
    diferencaCentavos: contado === null ? null : contado - esperado, fechada: contado !== null,
  };
}

/**
 * Valida o comando de caixa e devolve os eventos a gravar. Não faz I/O. `eventosFiado`: os eventos da loja que
 * contam para o fiado (pagamentos, estornos, recebimentos e estornos de recebimento, de qualquer sessão); só os
 * comandos de fiado usam.
 */
export function decidirCaixa(
  cmd: ComandoCaixa, sessaoAberta: ResumoSessao | null, autor: Autor, ctx: Contexto, eventosFiado: Evento[] = [],
): Evento[] {
  exigirCaixa(autor);

  if (cmd.tipo === 'receber_fiado' || cmd.tipo === 'estornar_recebimento_fiado') {
    return decidirFiado(cmd, sessaoAberta, autor, ctx, eventosFiado);
  }

  if (cmd.tipo === 'abrir_caixa') {
    if (sessaoAberta && !sessaoAberta.fechada) throw new ErroComando('Já existe um caixa aberto');
    exigirValor(cmd.trocoCentavos, 0);
    return [montarEvento(ctx, autor, cmd.sessaoId, null, { tipo: 'caixa_aberto', trocoCentavos: cmd.trocoCentavos })];
  }

  if (!sessaoAberta || sessaoAberta.fechada) throw new ErroComando('Abra o caixa antes');
  const sessaoId = sessaoAberta.sessaoId;

  if (cmd.tipo === 'fechar_caixa') {
    exigirValor(cmd.contadoDinheiroCentavos, 0);
    return [montarEvento(ctx, autor, sessaoId, null, { tipo: 'caixa_fechado', contadoDinheiroCentavos: cmd.contadoDinheiroCentavos })];
  }

  exigirValor(cmd.valorCentavos, 1);
  if (!cmd.motivo || cmd.motivo.trim() === '') throw new ErroComando('Informe o motivo');
  return [montarEvento(ctx, autor, sessaoId, null, { tipo: cmd.tipo, valorCentavos: cmd.valorCentavos, motivo: cmd.motivo })];
}

function decidirFiado(
  cmd: Extract<ComandoCaixa, { tipo: 'receber_fiado' | 'estornar_recebimento_fiado' }>,
  sessaoAberta: ResumoSessao | null, autor: Autor, ctx: Contexto, eventos: Evento[],
): Evento[] {
  if (cmd.tipo === 'receber_fiado') {
    if (!sessaoAberta || sessaoAberta.fechada) throw new ErroComando('Abra o caixa primeiro');
    exigirValor(cmd.valorCentavos, 1);
    if (!FORMAS_RECEBIMENTO.includes(cmd.forma)) throw new ErroComando('Forma de pagamento inválida');
    const devedor = exigirDevedor(cmd.devedor);
    if (cmd.valorCentavos > saldoFiado(eventos, devedor).devidoCentavos) throw new ErroComando('Valor maior que o devido');
    return [montarEvento(ctx, autor, sessaoAberta.sessaoId, null, {
      tipo: 'fiado_recebido', recebimentoId: cmd.recebimentoId, devedor, valorCentavos: cmd.valorCentavos,
      forma: cmd.forma, observacao: cmd.observacao ?? '',
    })];
  }

  const gerente = exigirGerente(autor);
  exigirMotivo(cmd.motivo);
  if (!sessaoAberta || sessaoAberta.fechada) throw new ErroComando('Abra o caixa primeiro');
  const estornados = new Set(eventos.flatMap((e) => (e.tipo === 'fiado_recebimento_estornado' ? [e.recebimentoId] : [])));
  const recebimento = eventos.find((e): e is Extract<Evento, { tipo: 'fiado_recebido' }> =>
    e.tipo === 'fiado_recebido' && e.recebimentoId === cmd.recebimentoId);
  if (!recebimento || estornados.has(cmd.recebimentoId)) throw new ErroComando('Recebimento não encontrado');
  return [montarEvento(ctx, autor, sessaoAberta.sessaoId, null, {
    tipo: 'fiado_recebimento_estornado', recebimentoId: cmd.recebimentoId, motivo: cmd.motivo, gerenteId: gerente.id,
    devedor: recebimento.devedor, forma: recebimento.forma, valorCentavos: recebimento.valorCentavos,
  })];
}
