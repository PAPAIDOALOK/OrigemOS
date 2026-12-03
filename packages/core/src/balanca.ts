import { formatarReais, parseReais } from './dinheiro';
import type { RetratoPreco } from './comanda/tipos';
import type { Produto } from './tipos';

/**
 * Uma balança da loja. `tipo`: 'peso' = "Imprime etiqueta com o peso" (o valor da etiqueta é em gramas), 'preco' =
 * "Imprime etiqueta com o preço" (em centavos), 'visor' = "Só mostra o peso no visor" (não imprime: nunca casa com
 * etiqueta). `prefixo`: '2' (qualquer código começando com 2) ou de '20' a '29'; `digitos`: os do código do produto.
 */
export interface Balanca {
  id: string; lojaId: string; nome: string; marca: string; modelo: string; tipo: 'peso' | 'preco' | 'visor';
  prefixo: string; digitos: 4 | 5 | 6; ativo: boolean; atualizadoEm: string;
}

/**
 * O que uma etiqueta de balança diz. `valor`: gramas (tipo 'peso') ou centavos (tipo 'preco'). `produtoId` só quando
 * `lerEtiqueta` recebeu os produtos (o produto por quilo ativo com aquele código).
 */
export type LeituraEtiqueta =
  | { ok: true; balancaId: string; codigo: number; tipo: 'peso' | 'preco'; valor: number; produtoId?: string }
  | { ok: false; motivo: string };

export const MSG_VERIFICADOR = 'Etiqueta com dígito verificador errado';
export const MSG_CODIGO_BALANCA = 'Este código já é de outro produto da balança';
export const MSG_SEM_CODIGO_BALANCA = 'Informe o código do produto na balança';
export const MSG_POR_QUILO_COMBO = 'Um produto por quilo não pode ser combo nem combinação';

/** Produto por quilo não é combo nem combinação (a baixa e o preço do peso valem só para a ficha dele). */
export function validarProdutoPorQuilo(p: Produto): void {
  if (p.ficha.porQuilo && (p.combo || p.ficha.combinacao)) throw new Error(MSG_POR_QUILO_COMBO);
}

const PREFIXOS = ['2', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29'];

/** Quantos dígitos sobram para o peso ou o preço: 12 − prefixo − dígitos do produto (o 13º é o verificador). */
export function digitosDoValor(b: Pick<Balanca, 'prefixo' | 'digitos'>): number {
  return 12 - b.prefixo.length - b.digitos;
}

/** Dígito verificador EAN-13 (módulo 10, pesos 1 e 3 a partir da esquerda) dos 12 primeiros dígitos. */
export function verificadorEan13(doze: string): number {
  let soma = 0;
  for (let k = 0; k < 12; k++) soma += Number(doze[k]) * (k % 2 === 0 ? 1 : 3);
  return (10 - (soma % 10)) % 10;
}

/** Recusa o cadastro que não serve (nome vazio, tipo, prefixo ou dígitos fora da lista). */
export function validarBalanca(b: Balanca): void {
  if (typeof b.nome !== 'string' || b.nome.trim() === '') throw new Error('Informe o nome da balança');
  if (!['peso', 'preco', 'visor'].includes(b.tipo)) throw new Error('Escolha o tipo da balança');
  if (!PREFIXOS.includes(b.prefixo)) throw new Error('Prefixo inválido: use 2 ou de 20 a 29');
  if (![4, 5, 6].includes(b.digitos)) throw new Error('Os dígitos do código do produto são 4, 5 ou 6');
}

const comZeros = (n: number, tamanho: number): string => String(n).padStart(tamanho, '0');

/**
 * A etiqueta que a balança imprime (a prévia do print): prefixo + código do produto (`digitos`) + valor (os dígitos que
 * sobram) + verificador. Lança se o código ou o valor não cabem.
 */
export function montarEtiqueta(b: Pick<Balanca, 'prefixo' | 'digitos'>, codigo: number, valor: number): string {
  const resto = digitosDoValor(b);
  if (!Number.isInteger(codigo) || codigo < 0 || String(codigo).length > b.digitos) {
    throw new Error(`O código ${codigo} não cabe em ${b.digitos} dígitos`);
  }
  if (!Number.isInteger(valor) || valor < 0 || String(valor).length > resto) throw new Error(`O valor ${valor} não cabe em ${resto} dígitos`);
  const doze = `${b.prefixo}${comZeros(codigo, b.digitos)}${comZeros(valor, resto)}`;
  return `${doze}${verificadorEan13(doze)}`;
}

/** Só as balanças que imprimem etiqueta (peso ou preço) leem códigos; a de visor nunca casa. */
const imprimeEtiqueta = (b: Balanca): b is Balanca & { tipo: 'peso' | 'preco' } => b.tipo !== 'visor';

const ehPorQuiloAtivo = (p: Produto): boolean => p.ativo && p.ficha.porQuilo != null;

/**
 * Lê um código bipado. null = não é etiqueta de balança: não tem 13 dígitos, ou nenhuma balança ativa que imprime
 * etiqueta (tipo 'peso' ou 'preco') tem o prefixo dele — aí o leitor segue para a busca normal. Se mais de uma casa,
 * vale o prefixo mais longo. Casou: verificador errado, valor zerado ou (com `produtos`) nenhum produto por quilo ativo
 * com aquele código → `{ ok: false, motivo }`. O produto casa só pelo código (único na loja), seja qual for a balança dele.
 */
export function lerEtiqueta(codigo: string, balancas: Balanca[], produtos?: Iterable<Produto>): LeituraEtiqueta | null {
  const limpo = codigo.trim();
  if (!/^\d{13}$/.test(limpo)) return null;
  let balanca: (Balanca & { tipo: 'peso' | 'preco' }) | null = null;
  for (const b of balancas) {
    if (!b.ativo || !imprimeEtiqueta(b) || !limpo.startsWith(b.prefixo)) continue;
    if (!balanca || b.prefixo.length > balanca.prefixo.length) balanca = b;
  }
  if (!balanca) return null;
  if (verificadorEan13(limpo) !== Number(limpo[12])) return { ok: false, motivo: MSG_VERIFICADOR };
  const inicio = balanca.prefixo.length;
  const cod = Number(limpo.slice(inicio, inicio + balanca.digitos));
  const valor = Number(limpo.slice(inicio + balanca.digitos, 12));
  if (valor === 0) return { ok: false, motivo: balanca.tipo === 'peso' ? 'Etiqueta sem peso' : 'Etiqueta sem preço' };
  const leitura = { ok: true as const, balancaId: balanca.id, codigo: cod, tipo: balanca.tipo, valor };
  if (produtos === undefined) return leitura;
  const produto = [...produtos].find((p) => ehPorQuiloAtivo(p) && p.ficha.porQuilo!.codigoBalanca === cod);
  if (!produto) return { ok: false, motivo: `Nenhum produto da balança com o código ${cod}` };
  return { ...leitura, produtoId: produto.id };
}

/** Preço do peso: preço do quilo × gramas ÷ 1000, ao centavo (meio centavo arredonda para cima). */
export function precoPorPeso(precoKgCentavos: number, gramas: number): number {
  return Math.floor((precoKgCentavos * gramas + 500) / 1000);
}

/** Peso de uma etiqueta de preço: valor ÷ preço do quilo × 1000, ao grama (pelo menos 1 g). */
export function pesoPorValor(valorCentavos: number, precoKgCentavos: number): number {
  return Math.max(1, Math.round((valorCentavos * 1000) / precoKgCentavos));
}

/** "0,679 kg × R$ 59,90/kg" (espaços comuns). */
export function textoDoPeso(gramas: number, precoKgCentavos: number): string {
  const kg = (gramas / 1000).toFixed(3).replace('.', ',');
  return `${kg} kg × ${formatarReais(precoKgCentavos).replace(/\s/g, ' ')}/kg`;
}

/**
 * O texto do peso de um item vendido por quilo, pelo retrato (o preço do quilo da promoção, se valeu no lançamento,
 * senão o de balcão); sem retrato, o preço atual do produto. Item comum: null.
 */
export function textoDoItemPorPeso(
  item: { pesoGramas?: number; produtoId?: string; retrato?: RetratoPreco | null }, produtos: Map<string, Produto>,
): string | null {
  if (item.pesoGramas === undefined) return null;
  const r = item.retrato;
  const kg = r ? (r.promocao?.precoCentavos ?? r.precoBaseCentavos) : (produtos.get(item.produtoId ?? '')?.precoCentavos ?? 0);
  return textoDoPeso(item.pesoGramas, kg);
}

/**
 * O código da balança do produto: inteiro positivo e de nenhum outro produto por quilo ativo da mesma loja. Produto
 * comum ou inativo passa.
 */
export function exigirCodigoBalancaLivre(p: Produto, produtos: Iterable<Produto>): void {
  const pq = p.ficha.porQuilo;
  if (!pq || !p.ativo) return;
  if (!Number.isInteger(pq.codigoBalanca) || pq.codigoBalanca <= 0) throw new Error(MSG_SEM_CODIGO_BALANCA);
  for (const o of produtos) {
    if (o.id !== p.id && o.lojaId === p.lojaId && ehPorQuiloAtivo(o) && o.ficha.porQuilo!.codigoBalanca === pq.codigoBalanca) {
      throw new Error(MSG_CODIGO_BALANCA);
    }
  }
}

/** O menor inteiro positivo que nenhum produto por quilo ativo usa ("Sugerir o próximo livre"). */
export function proximoCodigoLivre(produtos: Iterable<Produto>): number {
  const usados = new Set<number>();
  for (const p of produtos) if (ehPorQuiloAtivo(p)) usados.add(p.ficha.porQuilo!.codigoBalanca);
  let k = 1;
  while (usados.has(k)) k++;
  return k;
}

const CABECALHO = 'codigo;descricao;preco_kg';
const reaisComVirgula = (centavos: number): string => (centavos / 100).toFixed(2).replace('.', ',');

/**
 * A tabela para a balança: `codigo;descricao;preco_kg`, um produto por quilo ativo por linha, pelo código; o código
 * com zeros até `digitos`, o preço do quilo (balcão) com vírgula. `;` e quebras de linha do nome viram espaço.
 */
export function tabelaDaBalanca(produtos: Iterable<Produto>, digitos: number): string {
  const linhas = [...produtos].filter(ehPorQuiloAtivo)
    .sort((a, b) => a.ficha.porQuilo!.codigoBalanca - b.ficha.porQuilo!.codigoBalanca)
    .map((p) => `${comZeros(p.ficha.porQuilo!.codigoBalanca, digitos)};${p.nome.replace(/[;\r\n]+/g, ' ').trim()};${reaisComVirgula(p.precoCentavos)}`);
  return [CABECALHO, ...linhas].map((l) => `${l}\n`).join('');
}

/** O que muda num produto casado; null = aquele campo fica como está. */
export interface MudancaTabela {
  produtoId: string; nome: string;
  codigoBalanca: { de: number; para: number } | null;
  precoKgCentavos: { de: number; para: number } | null;
}
/** Linha da tabela sem produto por quilo (`linha` conta a partir de 1, cabeçalho inclusive). */
export interface LinhaNaoEncontrada { linha: number; codigo: string; descricao: string }
/** Troca de código que não entra: deixaria dois produtos por quilo ativos com o mesmo `codigo`. */
export interface ConflitoTabela { produtoId: string; nome: string; codigo: number; motivo: string }

const chaveNome = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Lê a tabela da balança (o mesmo formato de `tabelaDaBalanca`; aceita CRLF e linhas vazias; o cabeçalho é opcional)
 * e casa cada linha com um produto por quilo ativo, pelo código e, se não achar, pelo nome (sem acento nem caixa).
 * Devolve só o que muda ("preço muda de X para Y", "código novo para Z") e os não encontrados. Preço que não dá para
 * ler não muda o preço; produto casado por mais de uma linha fica com a primeira. Não grava nada.
 */
export function lerTabelaDaBalanca(
  csv: string, produtos: Iterable<Produto>,
): { mudancas: MudancaTabela[]; naoEncontrados: LinhaNaoEncontrada[]; conflitos: ConflitoTabela[] } {
  const porQuilo = [...produtos].filter(ehPorQuiloAtivo);
  const mudancas: MudancaTabela[] = [];
  const naoEncontrados: LinhaNaoEncontrada[] = [];
  const vistos = new Set<string>();
  csv.split(/\r?\n/).forEach((bruta, k) => {
    const linha = bruta.trim();
    if (linha === '' || (k === 0 && chaveNome(linha).startsWith('codigo'))) return;
    const [codigoTexto = '', descricao = '', precoTexto = ''] = linha.split(';').map((c) => c.trim());
    const codigo = /^\d+$/.test(codigoTexto) ? Number(codigoTexto) : null;
    const produto = (codigo !== null ? porQuilo.find((p) => p.ficha.porQuilo!.codigoBalanca === codigo) : undefined)
      ?? porQuilo.find((p) => descricao !== '' && chaveNome(p.nome) === chaveNome(descricao));
    if (!produto) {
      naoEncontrados.push({ linha: k + 1, codigo: codigoTexto, descricao });
      return;
    }
    if (vistos.has(produto.id)) return;
    vistos.add(produto.id);
    const atual = produto.ficha.porQuilo!.codigoBalanca;
    const preco = precoTexto === '' ? null : parseReais(precoTexto);
    const mudanca: MudancaTabela = {
      produtoId: produto.id, nome: produto.nome,
      codigoBalanca: codigo !== null && codigo > 0 && codigo !== atual ? { de: atual, para: codigo } : null,
      precoKgCentavos: preco !== null && preco >= 0 && preco !== produto.precoCentavos ? { de: produto.precoCentavos, para: preco } : null,
    };
    if (mudanca.codigoBalanca || mudanca.precoKgCentavos) mudancas.push(mudanca);
  });
  const conflitos = semCodigosRepetidos(mudancas, porQuilo);
  return { mudancas: mudancas.filter((m) => m.codigoBalanca || m.precoKgCentavos), naoEncontrados, conflitos };
}

/**
 * Tira as trocas de código que deixariam dois produtos por quilo ativos com o mesmo código (contando os que não
 * mudam) e devolve-as como conflitos, na ordem das linhas; o preço da mesma linha continua. Repete até não sobrar
 * repetição: desfazer uma troca devolve o código antigo ao produto, que pode bater com a troca de outro.
 */
function semCodigosRepetidos(mudancas: MudancaTabela[], porQuilo: Produto[]): ConflitoTabela[] {
  const conflitos: ConflitoTabela[] = [];
  for (;;) {
    const donos = new Map<number, string[]>();
    for (const p of porQuilo) {
      const codigo = mudancas.find((m) => m.produtoId === p.id)?.codigoBalanca?.para ?? p.ficha.porQuilo!.codigoBalanca;
      donos.set(codigo, [...(donos.get(codigo) ?? []), p.id]);
    }
    const ruins = mudancas.filter((m) => m.codigoBalanca && (donos.get(m.codigoBalanca.para)?.length ?? 0) > 1);
    if (ruins.length === 0) return conflitos;
    for (const m of ruins) {
      conflitos.push({ produtoId: m.produtoId, nome: m.nome, codigo: m.codigoBalanca!.para, motivo: MSG_CODIGO_BALANCA });
      m.codigoBalanca = null;
    }
  }
}

/**
 * Os produtos com as mudanças aplicadas (código na ficha e preço do quilo), com `atualizadoEm = agora`; só os que mudam.
 * Lança `MSG_CODIGO_BALANCA` se o resultado deixaria dois produtos por quilo ativos com o mesmo código.
 */
export function aplicarTabelaDaBalanca(produtos: Iterable<Produto>, mudancas: MudancaTabela[], agora: string): Produto[] {
  const lista = [...produtos];
  const porId = new Map(lista.map((p) => [p.id, p]));
  const saida: Produto[] = [];
  for (const m of mudancas) {
    const p = porId.get(m.produtoId);
    if (!p?.ficha.porQuilo) continue;
    saida.push({
      ...p, precoCentavos: m.precoKgCentavos?.para ?? p.precoCentavos, atualizadoEm: agora,
      ficha: { ...p.ficha, porQuilo: { ...p.ficha.porQuilo, codigoBalanca: m.codigoBalanca?.para ?? p.ficha.porQuilo.codigoBalanca } },
    });
  }
  const depois = lista.map((p) => saida.find((x) => x.id === p.id) ?? p);
  for (const p of saida) exigirCodigoBalancaLivre(p, depois);
  return saida;
}
