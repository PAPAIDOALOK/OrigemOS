// O estado efetivo da licença no caixa: o que vale agora, olhando a última licença conferida, o relógio e a tolerância.
import { diaDaLoja } from '../financeiro';
import type { Licenca } from './licenca';

export const TOLERANCIA_DIAS = 7;
export const PRAZO_ATIVACAO_DIAS = 7;
export const CONFERIR_A_CADA_H = 6;
export const FOLGA_RELOGIO_MIN = 5;

export interface EstadoLocal {
  /** A última licença com assinatura válida, ou `null` (nunca ativou, ou o arquivo foi adulterado). */
  licenca: Licenca | null;
  /** Instante ISO da última conferência boa na central. */
  conferidaEm: string | null;
  /** O maior instante já visto pelo caixa (ISO): denuncia o relógio voltado. */
  ultimoVisto: string;
  /** Instante ISO da primeira vez que esta versão abriu: começa o prazo de ativação. */
  primeiraVez: string;
}

export type EstadoEfetivo =
  | { tipo: 'liberado'; selo: string; aviso: string | null; licenca: Licenca }
  | { tipo: 'prazo-ativacao'; ate: string }
  | { tipo: 'bloqueado'; motivo: 'vencida' | 'bloqueada' | 'sem-conferencia' | 'sem-ativacao'; licenca: Licenca | null };

const DIA_MS = 86_400_000;
const MIN_MS = 60_000;

/** Dias inteiros de um dia da loja (AAAA-MM-DD) a outro. */
function diasEntre(de: string, ate: string): number {
  const utc = (d: string) => { const [a, m, x] = d.split('-').map(Number) as [number, number, number]; return Date.UTC(a, m - 1, x); };
  return Math.round((utc(ate) - utc(de)) / DIA_MS);
}

const plural = (n: number): string => `${n} ${n === 1 ? 'dia' : 'dias'}`;

/**
 * Depois de uma conferência boa na central, quem chama (o caixa) grava o estado devolvido por esta função: `conferidaEm`
 * E `ultimoVisto` voltam para o `emitidaEm` assinado da licença. Esse reset pode ir para trás de propósito: o relógio da
 * central é a verdade, então ele conserta um `ultimoVisto` velho ou adiantado demais (relógio que já esteve no futuro).
 */
export function aposConferencia(e: EstadoLocal, lic: Licenca): EstadoLocal {
  return { ...e, licenca: lic, conferidaEm: lic.emitidaEm, ultimoVisto: lic.emitidaEm };
}

/**
 * O que vale agora. Os dias restantes e a tolerância usam o maior entre `agora` e `ultimoVisto`; com o relógio mais de 5
 * minutos antes do `ultimoVisto`, a licença conta como sem conferência (precisa de internet).
 *
 * Defesas: tempo inválido nunca lança (bloqueia); com licença, um `ultimoVisto` além de `conferidaEm` + tolerância é
 * ignorado (o caixa já estaria bloqueado e só uma conferência nova, via `aposConferencia`, o conserta); uma `conferidaEm`
 * no futuro não conta (sem conferência); sem licença, relógio voltado ou `primeiraVez` no futuro bloqueiam.
 */
export function estadoEfetivo(e: EstadoLocal, agora: string): EstadoEfetivo {
  const agoraMs = Date.parse(agora);
  const visto = Date.parse(e.ultimoVisto);
  const primeira = Date.parse(e.primeiraVez);
  const l = e.licenca;

  if (Number.isNaN(agoraMs) || Number.isNaN(visto)) {
    return { tipo: 'bloqueado', motivo: l ? 'sem-conferencia' : 'sem-ativacao', licenca: l };
  }

  const conferida = e.conferidaEm === null ? NaN : Date.parse(e.conferidaEm);
  // com licença, um ultimoVisto absurdamente adiante da última conferência é lixo e não vale
  const vistoValido = !(l && !Number.isNaN(conferida) && visto > conferida + TOLERANCIA_DIAS * DIA_MS);
  const vistoUsado = vistoValido ? visto : -Infinity;
  const ms = Math.max(agoraMs, vistoUsado);
  const relogioVoltado = agoraMs < vistoUsado - FOLGA_RELOGIO_MIN * MIN_MS;
  const hoje = diaDaLoja(new Date(ms).toISOString());

  if (!l) {
    if (relogioVoltado || Number.isNaN(primeira) || primeira > agoraMs + FOLGA_RELOGIO_MIN * MIN_MS) {
      return { tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null };
    }
    const fim = primeira + PRAZO_ATIVACAO_DIAS * DIA_MS;
    if (ms < fim) return { tipo: 'prazo-ativacao', ate: diaDaLoja(new Date(fim).toISOString()) };
    return { tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null };
  }

  if (l.situacao === 'bloqueada') return { tipo: 'bloqueado', motivo: 'bloqueada', licenca: l };
  // a validade pode ter passado enquanto o caixa estava sem internet; teste e ativa sem data não existem (só a vitalícia)
  const comPrazo = l.situacao === 'teste' || l.situacao === 'ativa';
  const venceu = l.situacao === 'vencida' || (comPrazo && (l.validaAte === null || l.validaAte < hoje));
  if (venceu) return { tipo: 'bloqueado', motivo: 'vencida', licenca: l };

  // conferência no futuro (além da folga) não conta: não estica a tolerância
  const noFuturo = conferida > agoraMs + FOLGA_RELOGIO_MIN * MIN_MS;
  if (relogioVoltado || Number.isNaN(conferida) || noFuturo || ms > conferida + TOLERANCIA_DIAS * DIA_MS) {
    return { tipo: 'bloqueado', motivo: 'sem-conferencia', licenca: l };
  }

  const nome = l.planos.find((p) => p.id === l.plano)?.nome ?? l.plano;
  const restam = l.validaAte === null ? null : diasEntre(hoje, l.validaAte);
  if (l.situacao === 'teste') {
    const n = restam ?? 0;
    return { tipo: 'liberado', selo: n <= 0 ? 'Plano trial · último dia' : `Plano trial · ${plural(n)}`, aviso: null, licenca: l };
  }
  const aviso = l.situacao === 'ativa' && restam !== null && restam <= 7 ? (restam === 0 ? 'Vence hoje' : `Vence em ${plural(restam)}`) : null;
  return { tipo: 'liberado', selo: `Plano ${nome}`, aviso, licenca: l };
}
