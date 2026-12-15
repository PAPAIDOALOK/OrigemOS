// A licença da loja: montar, assinar e verificar. Sem nenhuma dependência de plataforma (nem Node, nem outros arquivos do
// core): este arquivo é copiado para as Edge Functions (Deno) e precisa gerar os mesmos bytes que o caixa confere.
// Assinar e verificar chegam por funções injetadas (`(bytes) => bytes` e `(bytes, assinatura) => boolean`).

export type Situacao = 'teste' | 'ativa' | 'vencida' | 'bloqueada' | 'vitalicia';
export type PeriodoDePagamento = 'mensal' | 'semestral' | 'anual';

export interface PlanoPublico {
  id: string; nome: string; ordem: number;
  precoMensal: number; precoSemestral: number; precoAnual: number;
  frase: string; itens: string[]; maisEscolhido: boolean;
}

export interface Licenca {
  lojaId: string;
  nomeLoja: string;
  /** O id do plano (procure o nome em `planos`). */
  plano: string;
  situacao: Situacao;
  /** Último dia que vale (AAAA-MM-DD); `null` na vitalícia. */
  validaAte: string | null;
  /** Instante ISO em que a central assinou. */
  emitidaEm: string;
  planos: PlanoPublico[];
  whatsappVendas: string;
  implementacao: { titulo: string; texto: string; precoCentavos: number } | null;
  pagamentos: { pagoEm: string; valorCentavos: number; periodo: PeriodoDePagamento }[];
}

export interface LicencaAssinada {
  licenca: Licenca;
  /** Ed25519 sobre o `canonico` da licença, em base64. */
  assinatura: string;
}

const SITUACOES: readonly string[] = ['teste', 'ativa', 'vencida', 'bloqueada', 'vitalicia'];
const TAMANHO_ASSINATURA = 64; // Ed25519

/**
 * JSON com as chaves ordenadas em todos os níveis (sem espaços): os mesmos bytes em qualquer lugar. Só serve para dados
 * simples (objetos, listas, textos, números, booleanos, null): não honra `toJSON` (uma `Date` viraria `{}`), então datas
 * entram como texto ISO.
 */
export function canonico(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((v) => canonico(v === undefined ? null : v)).join(',')}]`;
  if (x !== null && typeof x === 'object') {
    const o = x as Record<string, unknown>;
    const partes = Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`);
    return `{${partes.join(',')}}`;
  }
  return JSON.stringify(x) ?? 'null';
}

/**
 * A situação da loja num dia (`hoje`, AAAA-MM-DD, o dia da loja). Bloqueada (manual) vence tudo e vitalícia (manual) nunca
 * vence. Pago até hoje ou depois: ativa. Dentro do teste: teste. Fora dos dois: vencida.
 */
export function situacaoDaLoja(
  l: { situacaoManual: 'bloqueada' | 'vitalicia' | null; testeAte: string | null; pagoAte: string | null },
  hoje: string,
): Situacao {
  if (l.situacaoManual === 'bloqueada') return 'bloqueada';
  if (l.situacaoManual === 'vitalicia') return 'vitalicia';
  if (l.pagoAte !== null && l.pagoAte >= hoje) return 'ativa';
  if (l.testeAte !== null && l.testeAte >= hoje) return 'teste';
  return 'vencida';
}

const codificador = new TextEncoder();
const bytesDaLicenca = (l: Licenca): Uint8Array => codificador.encode(canonico(l));

function paraBase64(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}

function deBase64(s: string): Uint8Array | null {
  try {
    const bin = atob(s);
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Assina a licença com a função injetada (a chave privada fica só na central). */
export function assinar(l: Licenca, assinarBytes: (dados: Uint8Array) => Uint8Array): LicencaAssinada {
  return { licenca: l, assinatura: paraBase64(assinarBytes(bytesDaLicenca(l))) };
}

/**
 * Devolve a licença se (e só se) a assinatura vale para o conteúdo; qualquer outra coisa (lixo, assinatura curta ou de
 * outra chave, campo mexido depois de assinar) dá `null`. Nunca lança.
 */
export function verificar(a: unknown, verificarBytes: (dados: Uint8Array, assinatura: Uint8Array) => boolean): Licenca | null {
  try {
    if (a === null || typeof a !== 'object') return null;
    const { licenca, assinatura } = a as { licenca?: unknown; assinatura?: unknown };
    if (licenca === null || typeof licenca !== 'object' || Array.isArray(licenca) || typeof assinatura !== 'string') return null;
    const l = licenca as Licenca;
    if (typeof l.situacao !== 'string' || !SITUACOES.includes(l.situacao)) return null;
    if (!Array.isArray(l.planos) || !Array.isArray(l.pagamentos) || !(typeof l.validaAte === 'string' || l.validaAte === null)) return null;
    const sig = deBase64(assinatura);
    if (sig === null || sig.length !== TAMANHO_ASSINATURA) return null;
    return verificarBytes(bytesDaLicenca(l), sig) === true ? l : null;
  } catch {
    return null;
  }
}
