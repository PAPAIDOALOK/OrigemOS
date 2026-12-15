// A licença na central: montar a partir dos dados do banco, importar a chave privada e assinar com Ed25519.
// Só Web Crypto (crypto.subtle), que o Deno das Edge Functions e o Node dos testes têm iguais.
import { assinar, canonico, situacaoDaLoja, type Licenca, type LicencaAssinada, type PeriodoDePagamento, type PlanoPublico } from './licenca.ts';

/** O que `_licenca_da_loja` devolve (nomes das colunas; datas em AAAA-MM-DD). */
export interface DadosDaLicenca {
  loja: {
    id: string; nome: string; plano_id: string | null;
    situacao_manual: 'bloqueada' | 'vitalicia' | null; teste_ate: string | null; pago_ate: string | null;
  };
  planos: {
    id: string; nome: string; ordem: number; preco_mensal: number; preco_semestral: number; preco_anual: number;
    frase: string; itens: unknown; mais_escolhido: boolean;
  }[];
  config: { whatsapp_vendas: string | null; implementacao: unknown } | null;
  pagamentos: { pago_em: string; valor_centavos: number; periodo: PeriodoDePagamento }[];
}

// o dia da loja, no mesmo fuso do caixa
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

function implementacaoDe(v: unknown): Licenca['implementacao'] {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const { titulo, texto, precoCentavos } = v as Record<string, unknown>;
  if (typeof titulo !== 'string' || typeof texto !== 'string' || typeof precoCentavos !== 'number') return null;
  return { titulo, texto, precoCentavos };
}

const plano = (p: DadosDaLicenca['planos'][number]): PlanoPublico => ({
  id: p.id, nome: p.nome, ordem: p.ordem,
  precoMensal: p.preco_mensal, precoSemestral: p.preco_semestral, precoAnual: p.preco_anual,
  frase: p.frase, itens: Array.isArray(p.itens) ? p.itens.filter((i): i is string => typeof i === 'string') : [],
  maisEscolhido: p.mais_escolhido,
});

/**
 * A licença do momento `agora`. A situação sai de `situacaoDaLoja` (a mesma regra do core) no dia da loja; `validaAte`
 * é a data que vale para ela: o pago até na ativa, o fim do teste no teste, a maior das duas na vencida/bloqueada e
 * nenhuma na vitalícia.
 */
export function montarLicenca(d: DadosDaLicenca, agora: Date): Licenca {
  const { loja } = d;
  const situacao = situacaoDaLoja(
    { situacaoManual: loja.situacao_manual, testeAte: loja.teste_ate, pagoAte: loja.pago_ate },
    fmtDia.format(agora),
  );
  const maior = [loja.pago_ate, loja.teste_ate].filter((x): x is string => x !== null).sort().at(-1) ?? null;
  const validaAte = situacao === 'vitalicia' ? null
    : situacao === 'ativa' ? loja.pago_ate
    : situacao === 'teste' ? loja.teste_ate
    : maior;
  return {
    lojaId: loja.id,
    nomeLoja: loja.nome,
    plano: loja.plano_id ?? '',
    situacao,
    validaAte,
    emitidaEm: agora.toISOString(),
    planos: d.planos.map(plano),
    whatsappVendas: d.config?.whatsapp_vendas ?? '',
    implementacao: implementacaoDe(d.config?.implementacao),
    pagamentos: d.pagamentos.map((p) => ({ pagoEm: p.pago_em, valorCentavos: p.valor_centavos, periodo: p.periodo })),
  };
}

// o começo do PKCS#8 de uma chave Ed25519; os 32 bytes crus vêm logo depois
const PREFIXO_PKCS8 = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20];

function deBase64(s: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * A chave do segredo `LICENCA_CHAVE_PRIVADA`: o JWK que o `pnpm central:chaves` imprime ou os 32 bytes crus em base64.
 * Qualquer outra coisa lança "Chave privada inválida" (sem repetir o segredo na mensagem).
 */
export async function importarChavePrivada(segredo: string): Promise<CryptoKey> {
  const s = segredo.trim();
  try {
    if (s.startsWith('{')) {
      const j = JSON.parse(s) as Record<string, unknown>;
      if (j.kty !== 'OKP' || j.crv !== 'Ed25519' || typeof j.d !== 'string' || typeof j.x !== 'string') throw new Error();
      return await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: j.d, x: j.x }, { name: 'Ed25519' }, false, ['sign']);
    }
    const cru = deBase64(s);
    if (cru === null || cru.length !== 32) throw new Error();
    const pkcs8 = new Uint8Array([...PREFIXO_PKCS8, ...cru]);
    return await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, false, ['sign']);
  } catch {
    throw new Error('Chave privada inválida');
  }
}

/** Assina com a chave da central; os bytes assinados são o `canonico` da licença, como o caixa confere. */
export async function assinarLicenca(l: Licenca, chave: CryptoKey): Promise<LicencaAssinada> {
  const bytes = new TextEncoder().encode(canonico(l));
  const assinatura = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, chave, bytes));
  // `assinar` do core é síncrono: entrega a assinatura já feita, conferindo que são os mesmos bytes
  return assinar(l, (dados) => {
    if (dados.length !== bytes.length || dados.some((b, i) => b !== bytes[i])) throw new Error('bytes diferentes');
    return assinatura;
  });
}
