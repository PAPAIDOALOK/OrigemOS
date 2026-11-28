import type { Contexto } from '../tipos';
import { ErroComando, exigirCaixa, montarEvento } from './comandos';
import type { Autor } from './comandos';
import type { Evento, FormaPagamento } from './tipos';

export type ComandoCaixa =
  | { tipo: 'abrir_caixa'; sessaoId: string; trocoCentavos: number }
  | { tipo: 'sangria' | 'suprimento'; valorCentavos: number; motivo: string }
  | { tipo: 'fechar_caixa'; contadoDinheiroCentavos: number };

export interface ResumoSessao {
  sessaoId: string; abertaEm: string; operadorId: string; trocoCentavos: number;
  porForma: Record<FormaPagamento, number>; sangriasCentavos: number; suprimentosCentavos: number;
  esperadoDinheiroCentavos: number; contadoDinheiroCentavos: number | null; diferencaCentavos: number | null; fechada: boolean;
}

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
  let sangrias = 0;
  let suprimentos = 0;
  let contado: number | null = null;
  for (const e of eventos) {
    if (e.tipo === 'pagamento' && !estornados.has(e.pagamentoId)) porForma[e.forma] += e.valorCentavos;
    else if (e.tipo === 'sangria') sangrias += e.valorCentavos;
    else if (e.tipo === 'suprimento') suprimentos += e.valorCentavos;
    else if (e.tipo === 'caixa_fechado') contado = e.contadoDinheiroCentavos;
  }
  for (const p of pagamentosDeOutrasSessoes) {
    if (p.tipo === 'pagamento' && estornados.has(p.pagamentoId) && !daSessao.has(p.pagamentoId)) {
      porForma[p.forma] -= p.valorCentavos;
      daSessao.add(p.pagamentoId); // cada estorno desconta uma vez só
    }
  }
  const esperado = abertura.trocoCentavos + porForma.dinheiro + suprimentos - sangrias;
  return {
    sessaoId: abertura.sessaoId ?? '', abertaEm: abertura.criadoEm, operadorId: abertura.pessoaId,
    trocoCentavos: abertura.trocoCentavos, porForma, sangriasCentavos: sangrias, suprimentosCentavos: suprimentos,
    esperadoDinheiroCentavos: esperado, contadoDinheiroCentavos: contado,
    diferencaCentavos: contado === null ? null : contado - esperado, fechada: contado !== null,
  };
}

/** Valida o comando de caixa e devolve os eventos a gravar. Não faz I/O. */
export function decidirCaixa(cmd: ComandoCaixa, sessaoAberta: ResumoSessao | null, autor: Autor, ctx: Contexto): Evento[] {
  exigirCaixa(autor);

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
