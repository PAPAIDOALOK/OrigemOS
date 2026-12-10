// Arquivos da marca da loja (`<userData>/marca`): os logos enviados (histórico, até 12) e o logo do cupom em 1 bit.
// O renderer já entrega o logo reduzido (até 600 px); aqui só se confere a assinatura e o tamanho antes de gravar.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import type { Imagem1Bit } from '@origem/impressao';

export const LIMITE_LOGO = 2 * 1024 * 1024;
export const MSG_LOGO_INVALIDO = 'O logo precisa ser PNG ou JPG';
export const MSG_LOGO_GRANDE = 'O logo passa de 2 MB';
export const MAX_HISTORICO = 12;
/** Quantos arquivos de logo do cupom ficam na pasta. */
export const MAX_CUPONS = 5;
/** Maior largura aceita no logo do cupom (pontos do papel de 80 mm). */
export const LARGURA_MAXIMA_CUPOM = 576;
/** Altura máxima do logo do cupom, em pontos (acima disso o arquivo é recusado). */
export const ALTURA_MAXIMA_CUPOM = 4000;
const ID_SEGURO = /^[A-Za-z0-9_-]{1,80}$/;
const CABECALHO_CUPOM = 8;

const idSeguro = (id: unknown): id is string => typeof id === 'string' && ID_SEGURO.test(id);

// ids em ordem crescente de criação (milissegundos em base 36, sempre maior que o anterior) + sufixo aleatório
let ultimoInstante = 0;
function novoId(): string {
  ultimoInstante = Math.max(Date.now(), ultimoInstante + 1);
  return `${ultimoInstante.toString(36).padStart(10, '0')}${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
}

const pastaHistorico = (pasta: string): string => join(pasta, 'historico');
const pastaCupom = (pasta: string): string => join(pasta, 'cupom');

function extensaoDaAssinatura(b: Buffer): 'png' | 'jpg' | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
}

/** Apaga os arquivos mais antigos de `dir` até sobrar `max`, pulando os ids protegidos (em uso). */
function podar(dir: string, padrao: RegExp, max: number, protegidos: ReadonlySet<string>): void {
  const arquivos = readdirSync(dir)
    .map((nome) => ({ nome, id: padrao.exec(nome)?.[1] }))
    .filter((a): a is { nome: string; id: string } => a.id !== undefined)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  let sobram = arquivos.length;
  for (const a of arquivos) {
    if (sobram <= max) break;
    if (protegidos.has(a.id)) continue;
    rmSync(join(dir, a.nome), { force: true });
    sobram--;
  }
}

/** Os ids do histórico (nome do arquivo sem a extensão), do mais novo ao mais antigo. */
export function historicoDeLogos(pasta: string): string[] {
  let nomes: string[] = [];
  try { nomes = readdirSync(pastaHistorico(pasta)); } catch { return []; }
  return nomes
    .map((n) => /^(.+)\.(png|jpg)$/.exec(n)?.[1])
    .filter((id): id is string => id !== undefined && idSeguro(id))
    .sort()
    .reverse()
    .slice(0, MAX_HISTORICO);
}

/** Grava o logo (PNG ou JPG, até 2 MB) no histórico e apaga os mais antigos que passarem de 12, menos os `protegidos` (em uso). Devolve o id. */
export function salvarLogo(pasta: string, bytes: Buffer, protegidos: ReadonlySet<string> = new Set()): string {
  if (bytes.length > LIMITE_LOGO) throw new Error(MSG_LOGO_GRANDE);
  const ext = extensaoDaAssinatura(bytes);
  if (!ext) throw new Error(MSG_LOGO_INVALIDO);
  const dir = pastaHistorico(pasta);
  mkdirSync(dir, { recursive: true });
  const id = novoId();
  writeFileSync(join(dir, `${id}.${ext}`), bytes);
  podar(dir, /^(.+)\.(png|jpg)$/, MAX_HISTORICO, new Set([...protegidos, id]));
  return id;
}

/** O arquivo do logo, ou null (id fora do padrão, nulo ou arquivo que não existe mais). */
export function arquivoDoLogo(pasta: string, id: string | null): string | null {
  if (!idSeguro(id)) return null;
  for (const ext of ['png', 'jpg']) {
    const arquivo = join(pastaHistorico(pasta), `${id}.${ext}`);
    if (existsSync(arquivo)) return arquivo;
  }
  return null;
}

/** O content-type do arquivo de logo (pela extensão). */
export const tipoDoLogo = (arquivo: string): string => (extname(arquivo).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg');

/** O logo como `data:image/...;base64,...` para o renderer (a tela não lê arquivos), ou null se não existe. */
export function logoComoDataUrl(pasta: string, id: string | null): string | null {
  const arquivo = arquivoDoLogo(pasta, id);
  if (arquivo === null) return null;
  try {
    return `data:${tipoDoLogo(arquivo)};base64,${readFileSync(arquivo).toString('base64')}`;
  } catch {
    return null;
  }
}

/** A imagem serve para o cupom? (largura e altura positivas, altura até 4000 e bits do tamanho certo) */
function imagemValida(largura: number, altura: number, bits: number): boolean {
  return Number.isInteger(largura) && Number.isInteger(altura) && largura > 0 && altura > 0 && altura <= ALTURA_MAXIMA_CUPOM
    && bits === Math.ceil(largura / 8) * altura;
}

/** Grava o logo do cupom (cabeçalho: largura e altura em 4 bytes cada, little-endian; depois os bits), largura até 576. Guarda só os 5 mais novos, menos os `protegidos`. Devolve o id. */
export function salvarCupom(pasta: string, img: Imagem1Bit, protegidos: ReadonlySet<string> = new Set()): string {
  if (!imagemValida(img.largura, img.altura, img.bits.length) || img.largura > LARGURA_MAXIMA_CUPOM) throw new Error('Logo do cupom inválido');
  const dir = pastaCupom(pasta);
  mkdirSync(dir, { recursive: true });
  const id = novoId();
  const c = Buffer.alloc(CABECALHO_CUPOM + img.bits.length);
  c.writeUInt32LE(img.largura, 0);
  c.writeUInt32LE(img.altura, 4);
  c.set(img.bits, CABECALHO_CUPOM);
  writeFileSync(join(dir, `${id}.bin`), c);
  podar(dir, /^(.+)\.bin$/, MAX_CUPONS, new Set([...protegidos, id]));
  return id;
}

/** O logo do cupom, ou null se o id é ruim, o arquivo falta ou está corrompido (nunca lança). */
export function lerCupom(pasta: string, id: string | null): Imagem1Bit | null {
  if (!idSeguro(id)) return null;
  try {
    const c = readFileSync(join(pastaCupom(pasta), `${id}.bin`));
    if (c.length < CABECALHO_CUPOM) return null;
    const largura = c.readUInt32LE(0);
    const altura = c.readUInt32LE(4);
    if (!imagemValida(largura, altura, c.length - CABECALHO_CUPOM)) return null;
    return { largura, altura, bits: new Uint8Array(c.subarray(CABECALHO_CUPOM)) };
  } catch {
    return null;
  }
}
