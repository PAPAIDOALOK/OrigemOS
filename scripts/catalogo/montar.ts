// Monta o catálogo Origem: junta os produtos lidos dos prints com o Open Food Facts,
// baixa e reduz as fotos e grava apps/caixa/resources/catalogo/catalogo.json.
// Uso: pnpm catalogo:montar   (precisa de internet; as respostas ficam em off-cache/ para rodar de novo)
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ArquivoCatalogo, ProdutoDoCatalogo } from '../../packages/core/src/catalogo';
import { eanValido } from './ean';
import { conferirItem, type ItemDoPrint } from './esquema';

// ---------------------------------------------------------------------------
// Partes puras (testadas em montar.test.ts)
// ---------------------------------------------------------------------------

/** Um produto do Open Food Facts já lido da resposta, ainda sem limpeza de nome. */
export interface ProdutoOff {
  codigo: string;
  nome: string;
  marca: string;
  volume: string;
  teorAlcoolico: number | null;
  /** Categoria do catálogo (já traduzida da categoria do OFF). */
  categoria: string;
  fotoUrl: string | null;
}

export const TETO_OFF = 1500;

function chave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ----- setor -----

const SETOR_DA_CATEGORIA: Record<string, string> = {
  cervejas: 'Bebidas',
  refrigerantes: 'Bebidas',
  energeticos: 'Bebidas',
  destilados: 'Bebidas',
  aguas: 'Bebidas',
  sucos: 'Bebidas',
  vinhos: 'Bebidas',
  cigarros: 'Tabacaria',
  'cigarros e acessorios': 'Tabacaria',
  chocolates: 'Mercearia',
  'balas chicletes e pirulitos': 'Mercearia',
  'balas chicles e pirulitos': 'Mercearia',
  salgadinhos: 'Mercearia',
  biscoitos: 'Mercearia',
  limpeza: 'Limpeza',
  'higiene e perfumaria': 'Higiene e perfumaria',
  'utilidades e bazar': 'Utilidades e bazar',
};

export function setorDa(categoria: string): string {
  return SETOR_DA_CATEGORIA[chave(categoria)] ?? 'Outros';
}

// ----- código de barras -----

// EAN-8, UPC-A (12 dígitos) e EAN-13 válidos voltam como estão, menos o EAN-13 com 0 na frente: esse é um UPC-A
// e volta com 12 dígitos, que é o que o leitor manda no caixa (o OFF guarda o UPC-A assim).
export function normalizarCodigo(codigo: string): string | null {
  const c = codigo.trim();
  if (!eanValido(c)) return null;
  return c.length === 13 && c.startsWith('0') ? c.slice(1) : c;
}

// ----- volume -----

const UNIDADES: Record<string, 'ml' | 'cl' | 'L' | 'g' | 'kg'> = {
  ml: 'ml',
  cl: 'cl',
  l: 'L',
  lt: 'L',
  lts: 'L',
  litro: 'L',
  litros: 'L',
  g: 'g',
  gr: 'g',
  kg: 'kg',
};

const QUANTIDADE = /(\d+(?:[.,]\d+)?)\s*(ml|cl|lts?|litros?|l|kg|gr|g)(?![a-z])/i;

interface Quantidade {
  valor: number;
  unidade: 'ml' | 'L' | 'g' | 'kg';
}

function lerQuantidade(texto: string): Quantidade | null {
  const m = QUANTIDADE.exec(texto);
  const bruto = m?.[1];
  const unidade = UNIDADES[(m?.[2] ?? '').toLowerCase()];
  if (!bruto || !unidade) return null;
  // "2.000" com três casas depois do ponto é milhar, não decimal.
  const milhar = /^\d{1,3}\.\d{3}$/.test(bruto);
  let valor = milhar ? Number(bruto.replace('.', '')) : Number(bruto.replace(',', '.'));
  if (!Number.isFinite(valor) || valor <= 0) return null;
  if (unidade === 'cl') return { valor: valor * 10, unidade: 'ml' };
  if (unidade === 'L' && milhar && valor >= 1000) valor /= 1000;
  return { valor, unidade };
}

function formatarNumero(n: number): string {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

export function normalizarVolume(texto: string): string {
  const q = lerQuantidade(texto);
  if (!q) return '';
  return `${formatarNumero(q.valor)} ${q.unidade}`;
}

// ----- nome -----

const PALAVRAS_PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'sem', 'em', 'para', 'na', 'no']);
const SIGLAS = new Set(['IPA', 'PET', 'LN', 'UHT']);

function emCaixaNormal(texto: string): string {
  return texto
    .toLowerCase()
    .replace(/(^|[\s\-/(])([\p{L}])([\p{L}\p{N}]*)/gu, (_t, ini: string, primeira: string, resto: string, pos: number) => {
      const palavra = primeira + resto;
      if (SIGLAS.has(palavra.toUpperCase())) return ini + palavra.toUpperCase();
      if (pos > 0 && PALAVRAS_PEQUENAS.has(palavra)) return ini + palavra;
      return ini + primeira.toUpperCase() + resto;
    });
}

// Nome para mostrar: caixa normal e sem o volume repetido (o volume já tem campo próprio).
export function nomeLimpo(nomeOff: string, marca: string, volume: string): string {
  let nome = nomeOff.replace(/\s+/g, ' ').trim();
  if (nome === '') return '';
  const alvo = lerQuantidade(volume);
  const global = new RegExp(QUANTIDADE.source, 'gi');
  nome = nome.replace(global, (trecho: string, ...resto: unknown[]) => {
    const pos = resto[resto.length - 2] as number;
    const inteiro = resto[resto.length - 1] as string;
    const q = lerQuantidade(trecho);
    const mesmo = q !== null && alvo !== null && q.unidade === alvo.unidade && q.valor === alvo.valor;
    const noFim = inteiro.slice(pos + trecho.length).trim() === '';
    return mesmo || noFim ? '' : trecho;
  });
  nome = nome.replace(/\s+/g, ' ').replace(/^[\s\-–|,/.]+|[\s\-–|,/.]+$/g, '');
  if (nome === '') return '';
  if (nome === nome.toUpperCase()) nome = emCaixaNormal(nome);
  // A marca escrita como veio no cadastro (Amstel e não AMSTEL).
  if (marca.trim() !== '') {
    const escapada = marca.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    nome = nome.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapada}(?![\\p{L}\\p{N}])`, 'giu'), marca.trim());
  }
  return nome.charAt(0).toLocaleUpperCase('pt-BR') + nome.slice(1);
}

// ----- marca -----

const PALAVRAS_GENERICAS = new Set([
  'cerveja', 'cerv', 'refrigerante', 'refr', 'cigarro', 'cig', 'chopp', 'chope', 'soda', 'bebida',
]);
// Marcas que apareceram nos prints em produtos que não são delas (erro de leitura do cadastro de origem).
const MARCAS_SEM_RELACAO = new Set(['halls', 'baly', 'refresco baneirante', 'beats']);
const CORRECOES_DE_MARCA: Record<string, string> = {
  antactica: 'Antarctica',
  antartica: 'Antarctica',
  imperio: 'Império',
};

function marcaErrada(marca: string, nome: string): boolean {
  const k = chave(marca);
  if (k === '') return false;
  const primeira = chave(nome).split(' ')[0] ?? '';
  if (k === primeira && PALAVRAS_GENERICAS.has(k)) return true;
  if (MARCAS_SEM_RELACAO.has(k)) return true;
  // "Original" só vale quando o nome também diz "Original".
  if (k === 'original' && !chave(nome).split(' ').includes('original')) return true;
  return false;
}

function tituloSimples(texto: string): string {
  return texto.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_t, a: string, b: string) => a + b.toUpperCase());
}

// Marca vinda do OFF: sem prefixo de idioma ("xx:"), sem hífen de slug e em caixa normal.
export function limparMarcaOff(bruto: string | string[] | undefined): string {
  const primeira = (Array.isArray(bruto) ? bruto[0] : (bruto ?? '').split(',')[0]) ?? '';
  let m = primeira.replace(/^[a-z]{2,3}:/i, '').trim();
  if (m === '') return '';
  if (m === m.toLowerCase() || m === m.toUpperCase()) m = tituloSimples(m.replace(/-/g, ' '));
  return m;
}

// Escolhe uma grafia só para cada marca dos prints (coca cola / Coca Cola / Coca-cola → Coca Cola).
function marcasCanonicas(itens: ItemDoPrint[]): Map<string, string> {
  const grupos = new Map<string, string[]>();
  for (const it of itens) {
    if (it.marca === '' || marcaErrada(it.marca, it.nome)) continue;
    const k = chave(it.marca);
    grupos.set(k, [...(grupos.get(k) ?? []), it.marca]);
  }
  const canonicas = new Map<string, string>();
  for (const [k, variantes] of grupos) {
    if (CORRECOES_DE_MARCA[k]) {
      canonicas.set(k, CORRECOES_DE_MARCA[k]);
      continue;
    }
    const maiusculas = (s: string) => (s.match(/\p{Lu}/gu) ?? []).length;
    const mista = variantes
      .filter((v) => v !== v.toLowerCase() && v !== v.toUpperCase())
      .sort((a, b) => maiusculas(b) - maiusculas(a));
    canonicas.set(k, mista[0] ?? tituloSimples((variantes[0] ?? '').replace(/-/g, ' ')));
  }
  return canonicas;
}

// Marca que o nome começa dizendo ("Brahma Chopp" → Brahma), sem contar "Cerveja" e parecidos.
function marcaPeloNome(nome: string, conhecidas: Map<string, string>): string {
  const palavras = chave(nome).split(' ');
  while (palavras.length > 0 && PALAVRAS_GENERICAS.has(palavras[0] ?? '')) palavras.shift();
  const inicio = palavras.join(' ');
  const candidatas = [...conhecidas.keys()].sort((a, b) => b.length - a.length);
  const achada = candidatas.find((k) => inicio === k || inicio.startsWith(`${k} `));
  return achada ? (conhecidas.get(achada) as string) : '';
}

// ----- junção -----

export type MotivoDescarte =
  | 'código inválido'
  | 'código de outro país'
  | 'código repetido'
  | 'sem foto'
  | 'sem nome'
  | 'nome genérico'
  | 'nome só número'
  | 'nome curto'
  | 'nome igual à marca'
  | 'nome em espanhol'
  | 'sem marca'
  | 'acima do teto';

// Filtros de qualidade: valem só para itens que vêm unicamente do OFF; os dos prints nunca são filtrados.

// Prefixo GS1 do Brasil (vale para EAN-13 e para EAN-8).
const PREFIXOS_BRASIL = ['789', '790'];
// Importados vendidos no Brasil que não têm prefixo 789/790 (por prefixo do código):
// Red Bull (Áustria e EUA), Monster (EUA) e Heineken (Holanda).
// Os EAN-8 18974799 ("Brahma") e 18960457 ("Kaiser") são duvidosos e ficam de fora de propósito.
const PREFIXOS_IMPORTADOS = ['9002490', '1220000250', '8712000'];
// Red Bull (EUA) e Monster usam UPC-A: o prefixo vale só para o código de 12 dígitos.
const PREFIXOS_UPC_IMPORTADOS = ['611269', '070847'];
// EAN-8 de importados conhecidos (Red Bull); EAN-8 brasileiros já passam pelo prefixo 789.
const EAN8_IMPORTADOS = new Set(['90446849', '90424496']);

function codigoAceito(codigo: string): boolean {
  if (codigo.length === 8 && EAN8_IMPORTADOS.has(codigo)) return true;
  // UPC-A é código dos EUA e do Canadá, mesmo começando com 789: só entra o da lista
  if (codigo.length === 12) return PREFIXOS_UPC_IMPORTADOS.some((p) => codigo.startsWith(p));
  return [...PREFIXOS_BRASIL, ...PREFIXOS_IMPORTADOS].some((p) => codigo.startsWith(p));
}

const NOMES_GENERICOS = new Set([
  'agua', 'chocolate', 'cookies', 'chips', 'suco', 'refrigerante', 'energetico',
]);
const MARCAS_DE_ESPANHOL = /(?<![\p{L}\p{N}])(cerveza|jugo|sin azucar|botella|galletas|con)(?![\p{L}\p{N}])/u;

// Devolve o motivo de descarte do nome (já limpo), ou null se o nome presta.
function motivoDoNome(nome: string, codigo: string, marca: string, volume: string): MotivoDescarte | null {
  const k = chave(nome);
  const palavras = nome.split(/\s+/).filter(Boolean);
  if (NOMES_GENERICOS.has(k)) return 'nome genérico';
  if (/^[\d\s]+$/.test(nome) || nome === codigo) return 'nome só número';
  if (MARCAS_DE_ESPANHOL.test(k)) return 'nome em espanhol';
  if (palavras.length < 2 && !(marca !== '' && volume !== '')) return 'nome curto';
  if (marca !== '' && k === chave(marca) && volume === '') return 'nome igual à marca';
  if (palavras.length < 3 && marca === '') return 'sem marca';
  return null;
}

export interface DescarteOff {
  codigo: string;
  motivo: MotivoDescarte;
}

// Separa os produtos só do OFF (que entram sozinhos) dos descartados, na ordem de prioridade:
// primeiro os que têm marca e volume; entre iguais vale a ordem de chegada.
export function triarOff(
  dosPrints: ItemDoPrint[],
  off: ProdutoOff[],
  teto: number = TETO_OFF,
): { aceitos: ProdutoOff[]; descartados: DescarteOff[] } {
  const dosPrintsCodigos = new Set(dosPrints.map((p) => normalizarCodigo(p.codigo)).filter((c) => c !== null));
  const vistos = new Set<string>();
  const descartados: DescarteOff[] = [];
  const candidatos: ProdutoOff[] = [];
  for (const p of off) {
    const codigo = normalizarCodigo(p.codigo);
    if (codigo === null) {
      descartados.push({ codigo: p.codigo, motivo: 'código inválido' });
      continue;
    }
    if (dosPrintsCodigos.has(codigo)) continue; // serve só para completar o item dos prints
    if (!codigoAceito(codigo)) {
      descartados.push({ codigo, motivo: 'código de outro país' });
      continue;
    }
    if (vistos.has(codigo)) {
      descartados.push({ codigo, motivo: 'código repetido' });
      continue;
    }
    if (p.fotoUrl === null || p.fotoUrl === '') {
      descartados.push({ codigo, motivo: 'sem foto' });
      continue;
    }
    const marca = limparMarcaOff(p.marca);
    const volume = normalizarVolume(p.volume);
    const nome = nomeLimpo(p.nome, marca, volume);
    const motivo = nome === '' ? 'sem nome' : motivoDoNome(nome, codigo, marca, volume);
    if (motivo !== null) {
      descartados.push({ codigo, motivo });
      continue;
    }
    vistos.add(codigo);
    candidatos.push({ ...p, codigo, marca, volume });
  }
  const completos = candidatos.filter((p) => p.marca !== '' && p.volume !== '');
  const incompletos = candidatos.filter((p) => p.marca === '' || p.volume === '');
  const ordenados = [...completos, ...incompletos];
  for (const p of ordenados.slice(teto)) descartados.push({ codigo: p.codigo, motivo: 'acima do teto' });
  return { aceitos: ordenados.slice(0, teto), descartados };
}

// Um Collator só para a ordenação toda (localeCompare cria um a cada comparação).
const COLLATOR = new Intl.Collator('pt-BR', { sensitivity: 'base' });

function comparar(a: string, b: string): number {
  return COLLATOR.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

// O print vence em tudo; do OFF vêm a foto, o teor e, se faltar ou estiver errada, a marca.
export function juntar(dosPrints: ItemDoPrint[], off: ProdutoOff[], teto: number = TETO_OFF): ProdutoDoCatalogo[] {
  const offPorCodigo = new Map<string, ProdutoOff>();
  for (const p of off) {
    const c = normalizarCodigo(p.codigo);
    if (c !== null && !offPorCodigo.has(c)) offPorCodigo.set(c, p);
  }
  const canonicas = marcasCanonicas(dosPrints);
  const vistos = new Set<string>();
  const produtos: ProdutoDoCatalogo[] = [];

  for (const it of dosPrints) {
    const codigo = normalizarCodigo(it.codigo);
    if (codigo === null || vistos.has(codigo)) continue;
    vistos.add(codigo);
    const doOff = offPorCodigo.get(codigo);
    let marca = marcaErrada(it.marca, it.nome) ? '' : (canonicas.get(chave(it.marca)) ?? it.marca);
    if (marca === '') marca = limparMarcaOff(doOff?.marca) || marcaPeloNome(it.nome, canonicas);
    const codigoPacote = it.codigoPacote ? normalizarCodigo(it.codigoPacote) : null;
    produtos.push({
      codigo,
      nome: it.nome.replace(/\s+/g, ' ').trim(),
      marca,
      volume: normalizarVolume(it.volume),
      teorAlcoolico: doOff?.teorAlcoolico ?? null,
      setor: setorDa(it.categoria),
      categoria: it.categoria,
      pacote: it.pacote === null ? null : { quantidade: it.pacote, codigo: codigoPacote },
      foto: Boolean(doOff?.fotoUrl),
      fonte: 'prints',
    });
  }

  for (const p of triarOff(dosPrints, off, teto).aceitos) {
    if (vistos.has(p.codigo)) continue;
    vistos.add(p.codigo);
    produtos.push({
      codigo: p.codigo,
      nome: nomeLimpo(p.nome, p.marca, p.volume),
      marca: p.marca,
      volume: p.volume,
      teorAlcoolico: p.teorAlcoolico,
      setor: setorDa(p.categoria),
      categoria: p.categoria,
      pacote: null,
      foto: true,
      fonte: 'off',
    });
  }

  return produtos.sort(
    (a, b) => comparar(a.setor, b.setor) || comparar(a.categoria, b.categoria) || comparar(a.nome, b.nome),
  );
}

// ----- leitura da resposta do OFF -----

interface RespostaProdutoOff {
  code?: string;
  product_name?: string;
  brands?: string | string[];
  quantity?: string;
  image_front_url?: string;
  nutriments?: Record<string, unknown>;
}

export function lerProdutoOff(raw: RespostaProdutoOff, categoria: string): ProdutoOff {
  let volume = (raw.quantity ?? '').trim();
  // "269" sem unidade, num produto de bebida, quer dizer mililitros.
  if (/^\d+$/.test(volume) && Number(volume) >= 50 && setorDa(categoria) === 'Bebidas') volume = `${volume} ml`;
  const alcool = raw.nutriments?.alcohol_100g ?? raw.nutriments?.alcohol;
  return {
    codigo: String(raw.code ?? ''),
    nome: (raw.product_name ?? '').trim(),
    marca: limparMarcaOff(raw.brands),
    volume,
    teorAlcoolico: typeof alcool === 'number' && alcool > 0 && alcool < 100 ? alcool : null,
    categoria,
    fotoUrl: raw.image_front_url ? raw.image_front_url : null,
  };
}

// ---------------------------------------------------------------------------
// Rotina que fala com a internet (só roda pelo "pnpm catalogo:montar")
// ---------------------------------------------------------------------------

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..');
const PASTA_CACHE = path.join(AQUI, 'off-cache');
const PASTA_SAIDA = path.join(RAIZ, 'apps/caixa/resources/catalogo');
const PASTA_FOTOS = path.join(PASTA_SAIDA, 'fotos');
const CAMPOS = 'code,product_name,brands,quantity,image_front_url,nutriments';
const USER_AGENT = 'OrigemCaixa/1.0';
const INTERVALO_MS = 700;

// Categorias do catálogo e as etiquetas do OFF que as completam (comida e bebida só).
export const BUSCAS_OFF: { categoria: string; tags: string[] }[] = [
  { categoria: 'Cervejas', tags: ['beers'] },
  { categoria: 'Refrigerantes', tags: ['sodas'] },
  { categoria: 'Energéticos', tags: ['energy-drinks'] },
  { categoria: 'Destilados', tags: ['spirits', 'hard-liquors', 'gins', 'liqueurs'] },
  { categoria: 'Águas', tags: ['waters'] },
  { categoria: 'Sucos', tags: ['fruit-juices'] },
  { categoria: 'Vinhos', tags: ['wines'] },
  { categoria: 'Chocolates', tags: ['chocolates'] },
  { categoria: 'Balas, chicletes e pirulitos', tags: ['candies', 'hard-candies', 'bonbons', 'chewing-gums', 'chewing-gum', 'lollipops'] },
  { categoria: 'Salgadinhos', tags: ['chips-and-fries', 'crisps'] },
  { categoria: 'Biscoitos', tags: ['biscuits'] },
];

let ultimaChamada = 0;
const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Uma chamada a cada 700 ms, no máximo, para qualquer endereço do OFF.
async function chamar(url: string): Promise<Response> {
  for (let tentativa = 1; ; tentativa++) {
    const falta = ultimaChamada + INTERVALO_MS - Date.now();
    if (falta > 0) await dormir(falta);
    ultimaChamada = Date.now();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30000) });
      if (r.status < 500 && r.status !== 429) return r;
      if (tentativa >= 4) throw new Error(`HTTP ${r.status} em ${url}`);
    } catch (e) {
      if (tentativa >= 4) throw e;
    }
    await dormir(2000 * tentativa);
  }
}

// Grava num arquivo temporário e renomeia, para uma queda no meio nunca deixar arquivo pela metade.
function gravarAtomico(destino: string, conteudo: string | Buffer, temporario: string): void {
  fs.writeFileSync(temporario, conteudo);
  fs.renameSync(temporario, destino);
}

async function jsonComCache(nomeCache: string, url: string): Promise<unknown> {
  const arquivo = path.join(PASTA_CACHE, `${nomeCache}.json`);
  if (fs.existsSync(arquivo)) {
    try {
      return JSON.parse(fs.readFileSync(arquivo, 'utf8')) as unknown;
    } catch {
      fs.rmSync(arquivo); // cache corrompido: busca de novo
    }
  }
  for (let tentativa = 1; ; tentativa++) {
    const r = await chamar(url);
    const texto = await r.text();
    try {
      const json = JSON.parse(texto) as unknown;
      gravarAtomico(arquivo, texto, `${arquivo}.tmp`);
      return json;
    } catch (e) {
      if (tentativa >= 3) throw new Error(`Resposta que não é JSON em ${url}: ${String(e)}`);
      await dormir(2000 * tentativa);
    }
  }
}

async function produtoDoOff(item: ItemDoPrint): Promise<ProdutoOff | null> {
  const codigo = normalizarCodigo(item.codigo) ?? item.codigo;
  const url = `https://world.openfoodfacts.org/api/v2/product/${codigo}.json?fields=${CAMPOS},categories_tags`;
  const resp = (await jsonComCache(`produto-${codigo}`, url)) as { status?: number; product?: RespostaProdutoOff };
  if (resp.status !== 1 || !resp.product) return null;
  return lerProdutoOff({ ...resp.product, code: codigo }, item.categoria);
}

async function buscaPorCategoria(categoria: string, tag: string): Promise<{ produtos: ProdutoOff[]; total: number }> {
  const produtos: ProdutoOff[] = [];
  let total = 0;
  const q = encodeURIComponent(`categories:"en:${tag}" AND countries:"en:brazil"`);
  for (let pagina = 1; ; pagina++) {
    const url = `https://search.openfoodfacts.org/search?q=${q}&page_size=100&page=${pagina}&fields=${CAMPOS}`;
    const resp = (await jsonComCache(`busca-${tag}-${pagina}`, url)) as {
      hits?: RespostaProdutoOff[];
      page_count?: number;
      count?: number;
    };
    total = resp.count ?? total;
    for (const hit of resp.hits ?? []) produtos.push(lerProdutoOff(hit, categoria));
    if (pagina >= (resp.page_count ?? 0) || (resp.hits ?? []).length === 0) break;
  }
  return { produtos, total };
}

async function fotoValida(arquivo: string): Promise<boolean> {
  try {
    const { default: sharp } = await import('sharp');
    const meta = await sharp(arquivo).metadata();
    return meta.format === 'jpeg' && (meta.width ?? 0) > 0;
  } catch {
    return false;
  }
}

// Baixa a foto da frente, reduz para 400 px e grava em fotos/<código>.jpg. Devolve se a foto existe.
// Só 404 e imagem ilegível viram marca .falhou; erro de rede ou do servidor é tentado de novo na próxima rodada.
async function baixarFoto(codigo: string, url: string): Promise<boolean> {
  const destino = path.join(PASTA_FOTOS, `${codigo}.jpg`);
  if (fs.existsSync(destino)) {
    if (await fotoValida(destino)) return true;
    fs.rmSync(destino); // arquivo quebrado de uma rodada interrompida: baixa de novo
  }
  const semFoto = path.join(PASTA_CACHE, `foto-${codigo}.falhou`);
  if (fs.existsSync(semFoto)) return false;
  try {
    const r = await chamar(url);
    if (r.status === 404 || r.status === 410) {
      fs.writeFileSync(semFoto, `HTTP ${r.status}`);
      return false;
    }
    if (!r.ok) return false;
    const bytes = Buffer.from(await r.arrayBuffer());
    const { default: sharp } = await import('sharp');
    const temporario = path.join(PASTA_FOTOS, `${codigo}.tmp.jpg`);
    try {
      await sharp(bytes)
        .rotate()
        .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 80, mozjpeg: true })
        .toFile(temporario);
    } catch {
      fs.rmSync(temporario, { force: true });
      fs.writeFileSync(semFoto, 'imagem ilegível');
      return false;
    }
    fs.renameSync(temporario, destino);
    return true;
  } catch (e) {
    console.warn(`  foto ${codigo} adiada (${String(e)})`);
    return false;
  }
}

function tamanhoDaPasta(pasta: string): number {
  return fs.readdirSync(pasta).reduce((soma, f) => soma + fs.statSync(path.join(pasta, f)).size, 0);
}

function contar<T>(itens: T[], por: (i: T) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const i of itens) m.set(por(i), (m.get(por(i)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

async function principal(): Promise<void> {
  fs.mkdirSync(PASTA_CACHE, { recursive: true });
  fs.mkdirSync(PASTA_FOTOS, { recursive: true });
  // Sobras de uma rodada que caiu no meio da gravação.
  for (const [pasta, fim] of [[PASTA_CACHE, '.tmp'], [PASTA_FOTOS, '.tmp.jpg']] as const) {
    for (const nome of fs.readdirSync(pasta)) if (nome.endsWith(fim)) fs.rmSync(path.join(pasta, nome));
  }
  const dosPrints = (JSON.parse(fs.readFileSync(path.join(AQUI, 'dos-prints.json'), 'utf8')) as unknown[]).map(conferirItem);
  console.log(`Prints: ${dosPrints.length} itens`);

  // 1. Cada código dos prints no OFF (foto e teor).
  const doOff: ProdutoOff[] = [];
  let achados = 0;
  for (const [i, item] of dosPrints.entries()) {
    const p = await produtoDoOff(item);
    if (p) {
      achados++;
      doOff.push(p);
    }
    if ((i + 1) % 25 === 0) console.log(`  códigos dos prints: ${i + 1}/${dosPrints.length} (${achados} no OFF)`);
  }

  // 2. Busca por categoria, para completar.
  const buscas: { categoria: string; tag: string; recebidos: number; total: number }[] = [];
  const candidatosOff: ProdutoOff[] = [];
  for (const { categoria, tags } of BUSCAS_OFF) {
    for (const tag of tags) {
      const { produtos, total } = await buscaPorCategoria(categoria, tag);
      buscas.push({ categoria, tag, recebidos: produtos.length, total });
      candidatosOff.push(...produtos);
      console.log(`  busca ${tag}: ${produtos.length} produtos`);
    }
  }

  // 3. Fotos: dos itens dos prints que o OFF conhece e, na ordem de prioridade, dos só-OFF até o teto.
  const todos = [...doOff, ...candidatosOff];
  const { aceitos, descartados } = triarOff(dosPrints, todos, Number.MAX_SAFE_INTEGER);
  const comFoto: ProdutoOff[] = [];
  let tentadas = 0;
  for (const p of doOff) {
    if (p.fotoUrl && !(await baixarFoto(normalizarCodigo(p.codigo) ?? p.codigo, p.fotoUrl))) p.fotoUrl = null;
  }
  const falhas: DescarteOff[] = [];
  for (const p of aceitos) {
    if (comFoto.length >= TETO_OFF) break;
    tentadas++;
    if (await baixarFoto(p.codigo, p.fotoUrl as string)) comFoto.push(p);
    else falhas.push({ codigo: p.codigo, motivo: 'sem foto' });
    if (tentadas % 100 === 0) console.log(`  fotos do OFF: ${comFoto.length} baixadas de ${tentadas} tentadas`);
  }

  // 4. Junta, confere e grava.
  const produtos = juntar(dosPrints, [...doOff, ...comFoto]);
  for (const p of produtos) {
    if (p.foto && !fs.existsSync(path.join(PASTA_FOTOS, `${p.codigo}.jpg`))) throw new Error(`Foto faltando: ${p.codigo}`);
  }
  const usadas = new Set(produtos.filter((p) => p.foto).map((p) => `${p.codigo}.jpg`));
  for (const f of fs.readdirSync(PASTA_FOTOS)) if (!usadas.has(f)) fs.rmSync(path.join(PASTA_FOTOS, f));

  const arquivo: ArquivoCatalogo = { versao: 1, geradoEm: new Date().toISOString(), produtos };
  const linhas = produtos.map((p) => `    ${JSON.stringify(p)}`).join(',\n');
  fs.writeFileSync(
    path.join(PASTA_SAIDA, 'catalogo.json'),
    `{\n  "versao": ${arquivo.versao},\n  "geradoEm": ${JSON.stringify(arquivo.geradoEm)},\n  "produtos": [\n${linhas}\n  ]\n}\n`,
  );

  // 5. Resumo.
  const bytes = tamanhoDaPasta(PASTA_FOTOS);
  const dosPrintsFinal = produtos.filter((p) => p.fonte === 'prints');
  const dosOffFinal = produtos.filter((p) => p.fonte === 'off');
  const todosDescartes = [...descartados.filter((d) => d.motivo !== 'acima do teto'), ...falhas];
  const resumo = [
    '# Resumo do catálogo Origem',
    '',
    `Gerado por \`pnpm catalogo:montar\` em ${arquivo.geradoEm.slice(0, 10)}. Fonte dos dados e das fotos: Open Food Facts (openfoodfacts.org), licença ODbL e CC BY-SA.`,
    '',
    '## Produtos',
    '',
    `- Total: ${produtos.length}`,
    `- Dos prints: ${dosPrintsFinal.length} (${dosPrintsFinal.filter((p) => p.foto).length} com foto do OFF, ${dosPrintsFinal.filter((p) => !p.foto).length} sem foto)`,
    `- Só do Open Food Facts: ${dosOffFinal.length} (todos com foto)`,
    `- Do OFF sem marca: ${dosOffFinal.filter((p) => p.marca === '').length}; sem volume: ${dosOffFinal.filter((p) => p.volume === '').length}`,
    `- Com foto: ${produtos.filter((p) => p.foto).length}`,
    `- Pasta de fotos: ${(bytes / 1024 / 1024).toFixed(1)} MB em ${usadas.size} arquivos (limite 40 MB)`,
    `- Dos ${dosPrints.length} códigos dos prints, ${achados} existem no Open Food Facts.`,
    '',
    '## Por setor e categoria',
    '',
    '| Setor | Categoria | Prints | OFF |',
    '| --- | --- | ---: | ---: |',
    ...contar(produtos, (p) => `${p.setor}|${p.categoria}`)
      .sort((a, b) => comparar(a[0], b[0]))
      .map(([k]) => {
        const [setor, categoria] = k.split('|');
        const nelas = produtos.filter((p) => p.setor === setor && p.categoria === categoria);
        return `| ${setor} | ${categoria} | ${nelas.filter((p) => p.fonte === 'prints').length} | ${nelas.filter((p) => p.fonte === 'off').length} |`;
      }),
    '',
    '## Descartados do Open Food Facts',
    '',
    'Filtros de qualidade, só para itens vindos apenas do OFF (os dos prints nunca são filtrados): código que não começa com 789 ou 790 (menos importados da lista, como Red Bull, Monster e Heineken); sem foto; nome vazio, genérico (agua, chocolate…), só número, de uma palavra sem marca e volume, igual à marca sem volume ou em espanhol; marca obrigatória quando o nome tem menos de 3 palavras. Um mesmo código achado em duas buscas conta como repetido.',
    '',
    ...contar(todosDescartes, (d) => d.motivo).map(([m, n]) => `- ${m}: ${n}`),
    '',
    'Itens dos prints nunca foram descartados: todos os códigos já tinham passado pelo dígito verificador na leitura dos prints.',
    '',
    '## Buscas por categoria',
    '',
    'A busca clássica (`/api/v2/search`) exige conta; foi usado o serviço de busca do próprio Open Food Facts (`search.openfoodfacts.org`), com `categories:"en:<etiqueta>" AND countries:"en:brazil"`.',
    '',
    '| Categoria | Etiqueta do OFF | Produtos no Brasil | Recebidos |',
    '| --- | --- | ---: | ---: |',
    ...buscas.map((b) => `| ${b.categoria} | ${b.tag} | ${b.total} | ${b.recebidos} |`),
    '',
    ...(buscas.some((b) => b.total === 0)
      ? [`Sem nenhum produto no Brasil: ${buscas.filter((b) => b.total === 0).map((b) => b.tag).join(', ')}.`, '']
      : []),
  ].join('\n');
  fs.writeFileSync(path.join(AQUI, 'resumo.md'), resumo);
  console.log(`Pronto: ${produtos.length} produtos, fotos ${(bytes / 1024 / 1024).toFixed(1)} MB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
