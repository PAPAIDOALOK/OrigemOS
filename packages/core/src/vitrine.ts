import type { Produto, RegraLeveN } from './tipos';

/** "R$ 25" quando o valor é redondo, senão "R$ 89,90" (espaço comum depois do R$). */
function reaisCurto(centavos: number): string {
  const reais = Math.floor(centavos / 100);
  const resto = centavos % 100;
  const inteiro = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return resto === 0 ? `R$ ${inteiro}` : `R$ ${inteiro},${String(resto).padStart(2, '0')}`;
}

/** Texto da vitrine para a regra: "Leve 3 por R$ 25". */
export function rotuloLeveN(r: RegraLeveN): string {
  return `Leve ${r.n} por ${reaisCurto(r.precoGrupoCentavos)}`;
}

/** Quanto sai cada quantidade de 1 até `ate`: grupos fechados pelo preço do grupo e o resto avulso, nunca acima do normal. */
export function tabelaLeveN(r: RegraLeveN, precoUnitCentavos: number, ate: number): { quantidade: number; totalCentavos: number }[] {
  const linhas: { quantidade: number; totalCentavos: number }[] = [];
  for (let q = 1; q <= ate; q++) {
    const grupos = Math.floor(q / r.n);
    const resto = q % r.n;
    linhas.push({ quantidade: q, totalCentavos: Math.min(q * precoUnitCentavos, grupos * r.precoGrupoCentavos + resto * precoUnitCentavos) });
  }
  return linhas;
}

export type EstadoPromocao = 'valendo' | 'agendada' | 'encerrada' | 'invalida';

/**
 * Situação da promoção do produto em `agora` (início inclusivo, fim exclusivo). Inválida se o preço da promoção
 * não for menor que o normal ou não for positivo. Sem promoção: null.
 */
export function estadoPromocao(p: Pick<Produto, 'precoCentavos' | 'promocao'>, agora: string): EstadoPromocao | null {
  const promo = p.promocao;
  if (!promo) return null;
  if (promo.precoCentavos <= 0 || promo.precoCentavos >= p.precoCentavos) return 'invalida';
  const t = Date.parse(agora);
  if (t < Date.parse(promo.inicio)) return 'agendada';
  if (t >= Date.parse(promo.fim)) return 'encerrada';
  return 'valendo';
}

/** Soma dos preços atuais dos componentes × quantidade; null se não é combo ou algum componente está sem preço. */
export function precoAvulsoCombo(combo: Produto, produtos: Map<string, Produto>): number | null {
  if (!combo.combo) return null;
  let soma = 0;
  for (const c of combo.combo.componentes) {
    const preco = produtos.get(c.produtoId)?.precoCentavos;
    if (preco === undefined || !(preco > 0)) return null;
    soma += preco * c.quantidade;
  }
  return soma;
}

/** Quanto o cliente economiza no combo contra comprar avulso (pode ser negativo); null se não dá para saber. */
export function economiaCombo(combo: Produto, produtos: Map<string, Produto>): number | null {
  const avulso = precoAvulsoCombo(combo, produtos);
  return avulso === null ? null : avulso - combo.precoCentavos;
}

const MEDIDA = /(\d+(?:[.,]\d+)?)\s*(ml|l|kg|g)(?![\p{L}\d])/giu;
const LIGACOES = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'e', 'a', 'o']);
const chaveNome = (nome: string): string => nome.trim().replace(/\s+/g, ' ').toLowerCase();

/** Palavras que contam no nome (sem números, medidas e ligações) e o volume ("600ml", "1L"), se houver. */
function partesDoNome(nome: string): { palavras: string[]; volume: string | null } {
  let volume: string | null = null;
  const semMedida = nome.replace(MEDIDA, (_, numero: string, unidade: string) => {
    const u = unidade.toLowerCase();
    volume ??= `${numero}${u === 'l' ? 'L' : u}`;
    return ' ';
  });
  const palavras = semMedida.split(/\s+/)
    .filter((w) => w !== '' && !/\d/.test(w) && !LIGACOES.has(w.toLowerCase()));
  return { palavras: palavras.length > 0 ? palavras : [nome.trim()], volume };
}

/**
 * Nome sugerido para um combo: "Combo Heineken + 2x Gelo" (1ª palavra de cada produto). Se já existir (sem
 * maiúsculas), acrescenta a 2ª palavra — ou o volume, se o produto não tem 2ª —, depois as duas; se ainda
 * repetir, um número no fim.
 */
export function nomeAutomaticoCombo(
  componentes: { produtoId: string; quantidade: number }[], produtos: Map<string, Produto>, nomesExistentes: string[],
): string {
  const existentes = new Set(nomesExistentes.map(chaveNome));
  const partes = componentes.flatMap((c) => {
    const p = produtos.get(c.produtoId);
    return p ? [{ quantidade: c.quantidade, ...partesDoNome(p.nome) }] : [];
  });
  const nivel = (k: number) => 'Combo ' + partes.map(({ quantidade, palavras, volume }) => {
    const [primeira, segunda] = palavras;
    const extra = k === 0 ? [] : k === 1 ? [segunda ?? volume] : [segunda, volume];
    const texto = [primeira, ...extra].filter((w): w is string => !!w).join(' ');
    return quantidade > 1 ? `${quantidade}x ${texto}` : texto;
  }).join(' + ');
  for (let k = 0; k < 3; k++) {
    const nome = nivel(k);
    if (!existentes.has(chaveNome(nome))) return nome;
  }
  const base = nivel(2);
  let n = 2;
  while (existentes.has(chaveNome(`${base} ${n}`))) n++;
  return `${base} ${n}`;
}

/** Combos com o mesmo nome (sem maiúsculas) e o mesmo preço; cada grupo tem 2 ou mais. */
export function combosDuplicados(produtos: Iterable<Produto>): Produto[][] {
  const grupos = new Map<string, Produto[]>();
  for (const p of produtos) {
    if (!p.combo) continue;
    const chave = `${chaveNome(p.nome)}|${p.precoCentavos}`;
    const g = grupos.get(chave);
    if (g) g.push(p);
    else grupos.set(chave, [p]);
  }
  return [...grupos.values()].filter((g) => g.length > 1);
}
