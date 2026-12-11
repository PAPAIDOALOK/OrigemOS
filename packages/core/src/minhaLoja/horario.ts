/** O fuso da loja (o mesmo dos dias dos Relatórios: `diaDaLoja`). */
export const FUSO_DA_LOJA = 'America/Sao_Paulo';

export type DiaDaSemana = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export interface HorarioDoDia { modo: 'fechado' | 'dia_todo' | 'horario'; inicio: string; fim: string }
/** O horário do QR do balcão por dia da semana (0 = domingo). */
export type HorarioBalcao = Record<DiaDaSemana, HorarioDoDia>;

export const MSG_BALCAO_FECHADO = 'Balcão fechado agora';

/** Padrão: aberto o dia todo, todos os dias. */
export function horarioPadrao(): HorarioBalcao {
  const dia = (): HorarioDoDia => ({ modo: 'dia_todo', inicio: '08:00', fim: '18:00' });
  return { 0: dia(), 1: dia(), 2: dia(), 3: dia(), 4: dia(), 5: dia(), 6: dia() };
}

const minutosDe = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
};

/** "HH:MM" válido (00:00 a 23:59). */
export const horaValida = (hhmm: string): boolean => typeof hhmm === 'string' && minutosDe(hhmm) !== null;

const DIAS: Record<string, DiaDaSemana> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** O dia da semana (0 = domingo) e os minutos desde a meia-noite de um instante, no fuso (fuso inválido: o da loja). */
function relogio(iso: string, fuso: string): { dia: DiaDaSemana; minutos: number } {
  let f: Intl.DateTimeFormat;
  const opcoes = { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
  try { f = new Intl.DateTimeFormat('en-US', { timeZone: fuso, ...opcoes }); } catch { f = new Intl.DateTimeFormat('en-US', { timeZone: FUSO_DA_LOJA, ...opcoes }); }
  const partes = f.formatToParts(new Date(iso));
  const valor = (t: string) => partes.find((p) => p.type === t)?.value ?? '';
  return { dia: DIAS[valor('weekday')] ?? 0, minutos: (Number(valor('hour')) % 24) * 60 + Number(valor('minute')) };
}

/** "18h", "02h" ou "18h30". */
export function horaCurta(hhmm: string): string {
  const m = minutosDe(hhmm) ?? 0;
  const h = Math.floor(m / 60);
  const min = m % 60;
  const hh = String(h).padStart(2, '0');
  return min === 0 ? `${hh}h` : `${hh}h${String(min).padStart(2, '0')}`;
}

/** A janela do dia que vira a noite (início depois do fim, ex.: 22:00–02:00). Início igual ao fim não abre. */
const viraANoite = (d: HorarioDoDia): boolean => {
  const a = minutosDe(d.inicio);
  const b = minutosDe(d.fim);
  return d.modo === 'horario' && a !== null && b !== null && a > b;
};

/**
 * O balcão está aberto agora? Pelo dia da semana do fuso da loja. Janela que vira a noite (22:00–02:00): a madrugada
 * seguinte conta para o dia que abriu (à 01:00 de sábado vale o horário de sexta). Horário inválido ou com início igual ao
 * fim: fechado. O texto é o do status do cartão ("Balcão aberto · hoje 18h às 02h").
 */
export function balcaoAberto(h: HorarioBalcao, agora: string, fuso: string): { aberto: boolean; texto: string } {
  const { dia, minutos } = relogio(agora, fuso);
  const hoje = h[dia];
  const ontem = h[((dia + 6) % 7) as DiaDaSemana];
  const aberto = (d: HorarioDoDia) => ({ aberto: true, texto: `Balcão aberto · hoje ${d.modo === 'dia_todo' ? '24 horas' : `${horaCurta(d.inicio)} às ${horaCurta(d.fim)}`}` });
  const fechado = { aberto: false, texto: MSG_BALCAO_FECHADO };

  // a madrugada da janela de ontem que virou a noite
  if (ontem && viraANoite(ontem) && minutos < (minutosDe(ontem.fim) ?? 0)) return aberto(ontem);
  if (!hoje || hoje.modo === 'fechado') return fechado;
  if (hoje.modo === 'dia_todo') return aberto(hoje);
  const inicio = minutosDe(hoje.inicio);
  const fim = minutosDe(hoje.fim);
  if (inicio === null || fim === null || inicio === fim) return fechado;
  const dentro = inicio < fim ? minutos >= inicio && minutos < fim : minutos >= inicio;
  return dentro ? aberto(hoje) : fechado;
}

/**
 * Quantos minutos faltam para o balcão fechar, contados do minuto de `agora` no fuso da loja, pelo horário de hoje (ou
 * da janela de ontem que virou a noite). `null` quando está fechado agora ou quando é `dia_todo` (não fecha).
 */
export function minutosAteFechar(h: HorarioBalcao, agora: string, fuso: string): number | null {
  if (!balcaoAberto(h, agora, fuso).aberto) return null;
  const { dia, minutos } = relogio(agora, fuso);
  const ontem = h[((dia + 6) % 7) as DiaDaSemana];
  if (ontem && viraANoite(ontem) && minutos < (minutosDe(ontem.fim) ?? 0)) return (minutosDe(ontem.fim) ?? 0) - minutos;
  const hoje = h[dia];
  if (!hoje || hoje.modo !== 'horario') return null;
  const fim = minutosDe(hoje.fim) ?? 0;
  return fim > minutos ? fim - minutos : 24 * 60 - minutos + fim;
}

const NOMES_CURTOS: Record<DiaDaSemana, string> = { 0: 'dom', 1: 'seg', 2: 'ter', 3: 'qua', 4: 'qui', 5: 'sex', 6: 'sáb' };
const hhmm = (minutos: number): string => {
  const m = ((minutos % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Onde a janela do dia abre, em minutos (null: o dia não abre). `dia_todo` abre à meia-noite. */
const abreAs = (d: HorarioDoDia | undefined): number | null => {
  if (!d || d.modo === 'fechado') return null;
  if (d.modo === 'dia_todo') return 0;
  const inicio = minutosDe(d.inicio);
  const fim = minutosDe(d.fim);
  return inicio === null || fim === null || inicio === fim ? null : inicio;
};

/**
 * O topo do site da loja online: aberto, a hora em que fecha hoje (`fechaAs`, 'HH:MM'; null no `dia_todo`); fechado,
 * quando abre (`abreEm`: 'hoje às HH:MM', 'amanhã às HH:MM' ou '<seg|ter|...> às HH:MM'; null sem abertura nos
 * próximos 7 dias). Pelo horário do balcão no fuso da loja.
 */
export function aberturaDoBalcao(h: HorarioBalcao, agora: string, fuso: string): { fechaAs: string | null; abreEm: string | null } {
  const { dia, minutos } = relogio(agora, fuso);
  if (balcaoAberto(h, agora, fuso).aberto) {
    const falta = minutosAteFechar(h, agora, fuso);
    return { fechaAs: falta === null ? null : hhmm(minutos + falta), abreEm: null };
  }
  const hoje = abreAs(h[dia]);
  if (hoje !== null && hoje > minutos) return { fechaAs: null, abreEm: `hoje às ${hhmm(hoje)}` };
  for (let k = 1; k <= 7; k++) {
    const d = ((dia + k) % 7) as DiaDaSemana;
    const inicio = abreAs(h[d]);
    if (inicio !== null) return { fechaAs: null, abreEm: `${k === 1 ? 'amanhã' : NOMES_CURTOS[d]} às ${hhmm(inicio)}` };
  }
  return { fechaAs: null, abreEm: null };
}
