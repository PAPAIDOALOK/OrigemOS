// Leitor de pedidos pelo celular (aba LEITOR NO CELULAR do "Modo leitor status").
//
// O celular lê o QR do caixa, que leva a `https://<ip da rede>:<porta do garçom + 1>/leitor#t=<token>`. O token vai no
// fragmento (o navegador não manda o fragmento na requisição, então ele não aparece em linha de log) e a página o envia
// no cabeçalho `Authorization: Bearer`. O caixa guarda só o sha256 do token, num arquivo do userData; o token em texto
// existe só na memória (para mostrar o QR) e some ao fechar o caixa. Gerar um novo QR troca o hash: os celulares com o
// token antigo recebem 401 na próxima leitura.
//
// A câmera do navegador exige HTTPS, então este é um servidor HTTPS separado do servidor do garçom (que segue em HTTP),
// com um certificado autoassinado gerado uma vez e guardado no userData. Ele serve só a página do leitor, o JS, o CSS e
// `POST /api/leitor/avancar`.
import { createHash, randomBytes, timingSafeEqual, X509Certificate } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { ErroComando, NOME_STATUS, type StatusPedido } from '@origem/core';
import { PAGINA_LEITOR_CSS, PAGINA_LEITOR_HTML, PAGINA_LEITOR_JS } from './leitorPagina';

export const ARQUIVO_TOKEN_LEITOR = 'leitor-celular.json';
export const ARQUIVO_CHAVE_TLS = 'leitor-celular-chave.pem';
export const ARQUIVO_CERT_TLS = 'leitor-celular-cert.pem';

export const MSG_QR_INVALIDO = 'QR code inválido — leia de novo no caixa';
export const MSG_SEM_OPERADOR_LEITOR = 'Abra o caixa com um operador para usar o leitor';
export const MSG_LEITURA_INVALIDA = 'Leitura inválida';
export const MSG_LEITURAS_DEMAIS = 'Leituras demais. Espere um segundo.';
export const MSG_SEM_REDE = 'Sem rede: conecte o caixa ao Wi-Fi para usar o leitor no celular';
/** o mesmo pedido lido de novo (Kanban ou celular, qualquer aparelho) dentro deste tempo é ignorado */
export const LEITURA_REPETIDA_MS = 3000;
export const msgJaLido = (numero: number): string => `Pedido ${numero} já foi lido agora`;
/** leituras por IP a cada segundo */
export const LIMITE_LEITURAS_POR_SEGUNDO = 10;
const LIMITE_CORPO_LEITOR = 1024;

/** A porta do leitor: a do servidor do garçom + 1 (5000 → 5001). */
export const portaDoLeitor = (portaGarcom: number): number => portaGarcom + 1;

export const urlDoLeitor = (base: string, token: string): string => `${base}/leitor#t=${token}`;

/** Mensagem da aba quando o servidor do leitor não sobe. */
export function msgLeitorFora(e: unknown, porta: number): string {
  const codigo = (e as { code?: unknown } | null)?.code;
  return codigo === 'EADDRINUSE' || codigo === 'EACCES'
    ? `Não foi possível abrir o leitor no celular (porta ${porta} ocupada)`
    : 'Não foi possível abrir o leitor no celular';
}

/** Erro com texto para o celular (422), como o ErroComando. */
export class ErroLeitor extends Error {}

// ---------- token ----------

export interface ChaveLeitor {
  /** o token em texto, só se foi gerado nesta execução do caixa (depois de reabrir, só o hash existe) */
  tokenAtual(): string | null;
  /** já existe um token (hash) guardado */
  temChave(): boolean;
  /** gera um token novo e troca o hash guardado: o anterior deixa de valer na hora */
  gerar(): string;
  confere(token: unknown): boolean;
}

const sha256 = (texto: string): Buffer => createHash('sha256').update(texto, 'utf8').digest();

function lerHash(arquivo: string): Buffer | null {
  try {
    const j = JSON.parse(readFileSync(arquivo, 'utf8')) as { hash?: unknown };
    return typeof j.hash === 'string' && /^[0-9a-f]{64}$/.test(j.hash) ? Buffer.from(j.hash, 'hex') : null;
  } catch {
    return null;
  }
}

export function criarChaveLeitor(pasta: string): ChaveLeitor {
  const arquivo = join(pasta, ARQUIVO_TOKEN_LEITOR);
  let hash = lerHash(arquivo);
  let token: string | null = null;
  return {
    tokenAtual: () => token,
    temChave: () => hash !== null,
    gerar() {
      const novo = randomBytes(32).toString('base64url');
      const h = sha256(novo);
      // grava antes de trocar na memória: se o disco falhar, o token anterior segue valendo
      const tmp = `${arquivo}.tmp`;
      writeFileSync(tmp, JSON.stringify({ hash: h.toString('hex') }), { mode: 0o600 });
      renameSync(tmp, arquivo);
      hash = h;
      token = novo;
      return novo;
    },
    confere(t) {
      if (!hash || typeof t !== 'string' || t.length === 0 || t.length > 128) return false;
      return timingSafeEqual(sha256(t), hash);
    },
  };
}

// ---------- certificado ----------

export interface Tls { key: string; cert: string }

/** 127.x ou ::1: o caixa sem rede (o celular não alcança esse endereço). */
export const ehLoopback = (ip: string): boolean => ip.startsWith('127.') || ip === '::1';

/** O certificado vale para este IP (está no SAN)? */
export function certificadoCobre(cert: string, ip: string): boolean {
  try {
    return new X509Certificate(cert).checkIP(ip) !== undefined;
  } catch {
    return false;
  }
}

/**
 * O certificado autoassinado do leitor, guardado no userData e reaproveitado. É gerado de novo quando o caixa está numa
 * rede cujo IP não está no SAN do guardado (primeira vez, IP trocado, ou o guardado foi feito sem rede, só com 127.0.0.1).
 */
export async function certificadoLeitor(pasta: string, ip: string): Promise<Tls> {
  const arqChave = join(pasta, ARQUIVO_CHAVE_TLS);
  const arqCert = join(pasta, ARQUIVO_CERT_TLS);
  if (existsSync(arqChave) && existsSync(arqCert)) {
    const guardado = { key: readFileSync(arqChave, 'utf8'), cert: readFileSync(arqCert, 'utf8') };
    if (ehLoopback(ip) || certificadoCobre(guardado.cert, ip)) return guardado;
  }
  const { generate } = await import('selfsigned');
  const agora = new Date();
  const ips = [...new Set([ip, '127.0.0.1'])];
  const pems = await generate([{ name: 'commonName', value: 'Origem caixa' }], {
    keyType: 'ec', curve: 'P-256', algorithm: 'sha256',
    notBeforeDate: new Date(agora.getTime() - 24 * 3600_000),
    notAfterDate: new Date(agora.getTime() + 10 * 365 * 24 * 3600_000),
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...ips.map((i) => ({ type: 7 as const, ip: i }))] },
    ],
  });
  writeFileSync(arqChave, pems.private, { mode: 0o600 });
  writeFileSync(arqCert, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

// ---------- servidor ----------

export interface LeituraFeita { numero: number; de: StatusPedido; para: StatusPedido }

export interface OpcoesServidorLeitor {
  porta: number;
  /** padrão 0.0.0.0 (toda a rede local); os testes usam 127.0.0.1 */
  host?: string;
  chave: ChaveLeitor;
  tls: Tls;
  /** avança o pedido do código lido; erros de texto: ErroComando ou ErroLeitor */
  avancar(codigo: string, comandoId: string): Promise<LeituraFeita>;
  /** relógio em ms (testes) */
  agora?: () => number;
}

export interface ServidorLeitor {
  porta: number;
  /** o certificado em uso */
  tls(): Tls;
  /** troca o certificado sem derrubar o servidor (o IP da rede mudou) */
  trocarCertificado(tls: Tls): void;
  parar(): Promise<void>;
}

class ErroHttp extends Error {
  constructor(readonly status: number, mensagem: string) { super(mensagem); }
}

const SEGURANCA: Record<string, string> = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; "
    + "media-src 'self' blob: mediastream:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'permissions-policy': 'camera=(self)',
};

const ARQUIVOS: Record<string, { tipo: string; corpo: string }> = {
  '/leitor': { tipo: 'text/html; charset=utf-8', corpo: PAGINA_LEITOR_HTML },
  '/leitor.js': { tipo: 'text/javascript; charset=utf-8', corpo: PAGINA_LEITOR_JS },
  '/leitor.css': { tipo: 'text/css; charset=utf-8', corpo: PAGINA_LEITOR_CSS },
};

function responder(res: ServerResponse, status: number, corpo: unknown, extras: Record<string, string> = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, { ...SEGURANCA, 'content-type': 'application/json; charset=utf-8', ...extras });
  res.end(JSON.stringify(corpo));
}

function lerCorpo(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return Promise.reject(new ErroHttp(415, 'Envie JSON'));
  if (Number(req.headers['content-length']) > LIMITE_CORPO_LEITOR) return Promise.reject(new ErroHttp(413, MSG_LEITURA_INVALIDA));
  return new Promise((resolver, rejeitar) => {
    const partes: Buffer[] = [];
    let total = 0;
    req.on('data', (c: Buffer) => {
      total += c.length;
      if (total <= LIMITE_CORPO_LEITOR) partes.push(c);
      else rejeitar(new ErroHttp(413, MSG_LEITURA_INVALIDA));
    });
    req.on('end', () => {
      if (total > LIMITE_CORPO_LEITOR) return;
      try {
        resolver(JSON.parse(Buffer.concat(partes).toString('utf8')));
      } catch {
        rejeitar(new ErroHttp(400, MSG_LEITURA_INVALIDA));
      }
    });
    req.on('error', rejeitar);
  });
}

/** O caminho da URL da requisição; uma URL que não dá para ler vira 404. */
export function caminhoDe(url: string | undefined): string {
  try {
    return new URL(url ?? '/', 'https://leitor').pathname;
  } catch {
    throw new ErroHttp(404, 'Não encontrado');
  }
}

const CODIGO = /^\d{1,15}$/;
const COMANDO_ID = /^[0-9A-Za-z-]{16,64}$/;

/** No máximo `limite` requisições por chave a cada segundo (janela fixa). */
function criarLimiteRapido(agora: () => number, limite: number) {
  const janelas = new Map<string, { inicio: number; n: number }>();
  return (chave: string): boolean => {
    const t = agora();
    if (janelas.size > 1000) for (const [k, j] of janelas) if (t - j.inicio >= 1000) janelas.delete(k);
    const j = janelas.get(chave);
    if (!j || t - j.inicio >= 1000) {
      janelas.set(chave, { inicio: t, n: 1 });
      return true;
    }
    j.n += 1;
    return j.n <= limite;
  };
}

export function iniciarServidorLeitor(o: OpcoesServidorLeitor): Promise<ServidorLeitor> {
  const agora = o.agora ?? Date.now;
  const podeLer = criarLimiteRapido(agora, LIMITE_LEITURAS_POR_SEGUNDO);

  async function avancar(req: IncomingMessage): Promise<unknown> {
    if (!podeLer(req.socket.remoteAddress ?? '?')) throw new ErroHttp(429, MSG_LEITURAS_DEMAIS);
    const m = /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.headers.authorization ?? '');
    if (!m || !o.chave.confere(m[1])) throw new ErroHttp(401, MSG_QR_INVALIDO);
    const corpo = await lerCorpo(req);
    const c = typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo) ? corpo as Record<string, unknown> : null;
    const codigo = c?.['codigo'];
    const comandoId = c?.['comandoId'];
    if (typeof codigo !== 'string' || !CODIGO.test(codigo) || typeof comandoId !== 'string' || !COMANDO_ID.test(comandoId)) {
      throw new ErroHttp(400, MSG_LEITURA_INVALIDA);
    }
    // prefixo: o id vindo do celular nunca colide com o de outro comando (garçom, caixa)
    const r = await o.avancar(codigo, `leitor:${comandoId}`);
    return { numero: r.numero, de: r.de, para: r.para, texto: `Pedido ${r.numero} → ${NOME_STATUS[r.para]}` };
  }

  async function tratar(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const metodo = req.method ?? 'GET';
    let caminho = '?';
    try {
      // linha de requisição torta (ex.: GET //) faz o URL lançar: vira 404, nunca uma rejeição solta
      caminho = caminhoDe(req.url);
      if (metodo === 'POST' && caminho === '/api/leitor/avancar') return responder(res, 200, await avancar(req));
      const arquivo = (metodo === 'GET' || metodo === 'HEAD') ? ARQUIVOS[caminho] : undefined;
      if (!arquivo) throw new ErroHttp(404, 'Não encontrado');
      res.writeHead(200, { ...SEGURANCA, 'content-type': arquivo.tipo });
      res.end(metodo === 'HEAD' ? undefined : arquivo.corpo);
    } catch (e) {
      const fechar: Record<string, string> = req.complete ? {} : { connection: 'close' };
      if (!req.complete) req.resume();
      if (e instanceof ErroHttp) return responder(res, e.status, { erro: e.message }, fechar);
      if (e instanceof ErroComando || e instanceof ErroLeitor) return responder(res, 422, { erro: e.message }, fechar);
      // nunca loga corpo nem cabeçalhos (o token)
      console.error(`leitor no celular: ${metodo} ${caminho}:`, e instanceof Error ? e.message : String(e));
      responder(res, 500, { erro: 'Erro no servidor da loja' }, fechar);
    }
  }

  let tlsAtual = o.tls;
  const servidor: Server = createServer({ key: o.tls.key, cert: o.tls.cert }, (req, res) => void tratar(req, res));
  return new Promise((resolver, rejeitar) => {
    servidor.once('error', rejeitar);
    servidor.listen(o.porta, o.host ?? '0.0.0.0', () => {
      servidor.off('error', rejeitar);
      servidor.on('error', (e) => console.error('leitor no celular:', e.message));
      const endereco = servidor.address();
      resolver({
        porta: typeof endereco === 'object' && endereco ? endereco.port : o.porta,
        tls: () => tlsAtual,
        trocarCertificado: (novo) => {
          servidor.setSecureContext({ key: novo.key, cert: novo.cert });
          tlsAtual = novo;
        },
        parar: () => new Promise<void>((pronto) => {
          servidor.closeAllConnections();
          servidor.close(() => pronto());
        }),
      });
    });
  });
}
