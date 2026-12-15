// Servidor da loja: o caixa serve a tela do garçom e a API das comandas no Wi-Fi (HTTP + WebSocket em /ws).
// Toda regra vem do core e toda gravação do db, as mesmas da tela do caixa. O celular é sempre `origem: 'celular'`.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  brutoDaLinha, descontosDaComanda, ErroComando, ErroEscolha, textoDoItemPorPeso, textosDosSabores,
  type Autor, type Comando, type Conta, type Contexto, type EstadoComanda, type Pessoa, type Produto, variaveisDoTema,
} from '@origem/core';
import {
  comandasAbertas, comandoJaExecutado, contaComanda, executarComando, gravarEventos, lerComanda, listarMesas, listarPessoas, nomesDosRemovidos, repo,
  sessaoAberta, temaDaLojaNoBanco, type SqlDriver,
} from '@origem/db';
import type { Conferencia } from '@origem/impressao';
import { MSG_BLOQUEADO, MSG_RESTAURANDO } from '../shared/api';
import {
  chaveEntrar, chaveGerente, criarLimitador, criarSessoes, entrarComPin, ErroAcesso, MSG_AGUARDANDO, MSG_DESCONHECIDO,
  MSG_ENTRE, MSG_GERENTE, pedirAcesso, pinDeGerente, situacaoAparelho,
} from './acesso';
import { criarRotasCliente } from './cliente';
import { arquivoDaFoto, idDeFotoSeguro } from './fotos';
import { arquivoDoLogo, tipoDoLogo } from './marca';
import { nomeComanda, resumoPainel } from './painel';

export const PORTA_PADRAO = 5000;
export const LIMITE_CORPO = 256 * 1024;
const MSG_GRANDE = 'Pedido grande demais';
const MSG_COMANDO_INVALIDO = 'Comando inválido';
const MSG_NAO_ENCONTRADA = 'Comanda não encontrada';

// ---------- serviços usados pelo servidor e pelo IPC ----------

/** Conta da comanda (com todos os produtos, inclusive os desativados depois do lançamento). */
export function comandaComConta(
  db: SqlDriver, lojaId: string, comandaId: string, produtos = mapaProdutos(db, lojaId),
): { estado: EstadoComanda; conta: Conta } {
  const estado = lerComanda(db, lojaId, comandaId);
  if (!estado) throw new ErroComando(MSG_NAO_ENCONTRADA);
  return { estado, conta: contaComanda(db, lojaId, estado, produtos) };
}

/** id → nome dos insumos removíveis destes produtos (só deles: o celular não precisa do resto do estoque). */
function nomesRemoviveis(db: SqlDriver, lojaId: string, produtos: Produto[]): Record<string, string> {
  const ids = new Set(produtos.flatMap((p) => p.ficha.removiveis ?? []));
  if (ids.size === 0) return {};
  return Object.fromEntries(repo.listarInsumos(db, lojaId).filter((i) => ids.has(i.id)).map((i) => [i.id, i.nome]));
}

function mapaProdutos(db: SqlDriver, lojaId: string): Map<string, Produto> {
  return new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
}

/**
 * Põe a conferência da comanda na fila do papel `caixa` (sem impressora, ela aparece na fila da tela do caixa). As linhas
 * vão com o valor bruto e os descontos numa linha `Desconto`: Σ linhas − desconto = total, como na tela.
 * Com `quem` e a comanda aberta, grava também `conta_pedida` (o mapa mostra "Pediu a conta"); devolve se gravou.
 */
export function pedirConferencia(
  db: SqlDriver, lojaId: string, comandaId: string, agoraIso: string, quem?: { pessoaId: string; aparelho: string },
): boolean {
  const produtos = mapaProdutos(db, lojaId);
  const { estado, conta } = comandaComConta(db, lojaId, comandaId, produtos);
  const ativos = new Map(estado.itens.filter((i) => !i.cancelado).map((i) => [i.id, i]));
  const descontoCentavos = descontosDaComanda(estado).reduce((t, d) => t + d.centavos, 0);
  const nomesRemovidos = nomesDosRemovidos(db, lojaId);
  const conferencia: Conferencia = {
    comanda: nomeComanda(estado, listarMesas(db, lojaId)),
    linhas: conta.linhas.flatMap((l) => {
      const item = ativos.get(l.itemId);
      if (!item) return [];
      const removidos = nomesRemovidos(item.removidos);
      const sabores = textosDosSabores(item.sabores, item.quantidade, produtos);
      const peso = textoDoItemPorPeso(item, produtos);
      return [{
        quantidade: item.quantidade, nome: produtos.get(item.produtoId)?.nome ?? item.produtoId,
        totalCentavos: brutoDaLinha(item, l), ...(removidos.length > 0 ? { removidos } : {}),
        ...(sabores.length > 0 ? { sabores } : {}), ...(peso !== null ? { peso } : {}),
      }];
    }),
    ...(descontoCentavos > 0 ? { descontoCentavos } : {}),
    totalCentavos: conta.totalCentavos, pagoCentavos: conta.pagoCentavos, restanteCentavos: conta.restanteCentavos,
  };
  // a linha da impressão e o conta_pedida entram juntos (ou nenhum)
  return db.transaction(() => {
    db.run(
      "INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, ?, 'caixa', ?, '[]', ?)",
      [randomUUID(), lojaId, new TextEncoder().encode(JSON.stringify({ tipo: 'conferencia', ...conferencia })), agoraIso],
    );
    if (!quem || estado.situacao !== 'aberta') return false;
    gravarEventos(db, [{
      id: randomUUID(), lojaId, comandaId, sessaoId: sessaoAberta(db, lojaId)?.sessaoId ?? null,
      pessoaId: quem.pessoaId, aparelho: quem.aparelho, criadoEm: agoraIso, tipo: 'conta_pedida',
    }]);
    return true;
  });
}

// ---------- validação mínima do comando que vem da rede ----------

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const ehTexto = (x: unknown): x is string => typeof x === 'string';
const ehNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** inteiro maior que 0, ou ausente (campo opcional) */
const inteiroPositivoOuAusente = (x: unknown): boolean => x === undefined || (typeof x === 'number' && Number.isInteger(x) && x > 0);
const textoOuNulo = (x: unknown): boolean => x === null || ehTexto(x);
const listaDe = (x: unknown, ok: (i: Record<string, unknown>) => boolean): boolean => Array.isArray(x) && x.every((i) => ehObjeto(i) && ok(i));

const REGRAS: Record<Comando['tipo'], { textos: string[]; ok?: (c: Record<string, unknown>) => boolean }> = {
  abrir: {
    textos: [],
    ok: (c) => textoOuNulo(c['mesaId']) && (c['cartao'] === null || ehNumero(c['cartao']))
      && (c['nome'] === undefined || textoOuNulo(c['nome'])),
  },
  renomear: { textos: ['nome'] },
  lancar: {
    textos: ['loteId'],
    ok: (c) => listaDe(c['itens'], (i) => ehTexto(i['id']) && ehTexto(i['produtoId']) && ehNumero(i['quantidade'])
      && ehTexto(i['observacao']) && ehObjeto(i['escolhas'])
      && Object.values(i['escolhas']).every((v) => Array.isArray(v) && v.every(ehTexto))
      // o que o cliente tirou: opcional (o celular antigo não manda)
      && (i['removidos'] === undefined || (Array.isArray(i['removidos']) && i['removidos'].every(ehTexto)))
      // os sabores da combinação: opcional (o celular antigo não manda; o core recusa a combinação sem eles)
      && (i['sabores'] === undefined || (Array.isArray(i['sabores']) && i['sabores'].every(ehTexto)))
      // por quilo: o peso (g) e o valor da etiqueta de preço (centavos), inteiros > 0; opcionais (o core exige no produto por quilo)
      && inteiroPositivoOuAusente(i['pesoGramas']) && inteiroPositivoOuAusente(i['valorEtiquetaCentavos'])),
  },
  cancelar_item: { textos: ['itemId', 'motivo'] },
  transferir: {
    textos: ['paraComandaId'],
    ok: (c) => listaDe(c['itens'], (i) => ehTexto(i['itemId']) && ehTexto(i['novoItemId']) && ehNumero(i['quantidade'])),
  },
  juntar: { textos: ['paraComandaId'], ok: (c) => ehObjeto(c['novosIds']) && Object.values(c['novosIds']).every(ehTexto) },
  trocar_mesa: { textos: [], ok: (c) => textoOuNulo(c['mesaId']) },
  vincular_cliente: { textos: [], ok: (c) => textoOuNulo(c['clienteId']) },
  pagar: {
    textos: ['pagamentoId', 'forma'],
    ok: (c) => ehNumero(c['valorCentavos']) && (c['recebidoCentavos'] === null || ehNumero(c['recebidoCentavos']))
      && listaDe(c['itens'], (i) => ehTexto(i['itemId']) && ehNumero(i['quantidade'])),
  },
  estornar: { textos: ['pagamentoId', 'motivo'] },
  fechar: { textos: [] },
  reabrir: { textos: ['motivo'] },
  cancelar_comanda: { textos: ['motivo'] },
  aplicar_desconto: {
    textos: ['descontoId', 'alvo', 'modo', 'motivo'],
    ok: (c) => textoOuNulo(c['itemId']) && ehNumero(c['valor']),
  },
  remover_desconto: { textos: ['descontoId', 'motivo'] },
  // só o caixa (o core recusa o celular); está aqui porque a tabela cobre todos os comandos
  mudar_status_pedido: { textos: ['loteId', 'status'] },
};

/** Formato do comando (tipos e ids); as regras de negócio ficam no core. */
export function comandoValido(x: unknown): x is Comando {
  if (!ehObjeto(x) || !ehTexto(x['tipo']) || !Object.hasOwn(REGRAS, x['tipo']) || !ehTexto(x['comandaId'])) return false;
  const regra = REGRAS[x['tipo'] as Comando['tipo']];
  return regra.textos.every((k) => ehTexto(x[k])) && (regra.ok?.(x) ?? true);
}

// ---------- rede ----------

const PRIVADO = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** Primeiro IPv4 privado da máquina (o que os celulares no Wi-Fi alcançam); sem rede, 127.0.0.1. */
export function ipLocal(): string {
  for (const lista of Object.values(networkInterfaces())) {
    for (const i of lista ?? []) if (i.family === 'IPv4' && !i.internal && PRIVADO.test(i.address)) return i.address;
  }
  return '127.0.0.1';
}

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const PAGINA_SEM_PAINEL = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Origem</title></head>
<body style="font-family:sans-serif;padding:24px"><p>Painel do dono ainda não instalado.</p></body></html>`;

const PAGINA_SEM_CARDAPIO = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Origem</title></head>
<body><p>Cardápio ainda não instalado.</p></body></html>`;

/** Só o próprio servidor: scripts, estilos e imagens (as fotos vêm daqui, e `data:` para ícones embutidos). */
const CSP_CARDAPIO = "default-src 'self'; img-src 'self' data:";

const PAGINA_SEM_APP = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Origem</title></head>
<body style="font-family:sans-serif;padding:24px"><p>App do garçom ainda não instalado.</p></body></html>`;

function responder(res: ServerResponse, status: number, corpo: unknown, extras: Record<string, string> = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extras });
  res.end(JSON.stringify(corpo));
}

/** Joga fora o resto de um corpo recusado (para o cliente receber a resposta); passou de 4 MB, derruba a conexão. */
function descartar(req: IncomingMessage): void {
  let total = 0;
  req.on('data', (c: Buffer) => {
    total += c.length;
    if (total > 4 * 1024 * 1024) req.destroy();
  });
  req.resume();
}

function lerCorpo(req: IncomingMessage, limite = LIMITE_CORPO): Promise<unknown> {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return Promise.reject(new ErroAcesso(415, 'Envie JSON'));
  if (Number(req.headers['content-length']) > limite) return Promise.reject(new ErroAcesso(413, MSG_GRANDE));
  return new Promise((resolver, rejeitar) => {
    const partes: Buffer[] = [];
    let total = 0;
    const aoDado = (c: Buffer) => {
      total += c.length;
      if (total <= limite) return void partes.push(c);
      req.off('data', aoDado);
      rejeitar(new ErroAcesso(413, MSG_GRANDE));
    };
    req.on('data', aoDado);
    req.on('end', () => {
      if (total > limite) return;
      try {
        resolver(JSON.parse(Buffer.concat(partes).toString('utf8')));
      } catch {
        rejeitar(new ErroAcesso(400, 'JSON inválido'));
      }
    });
    req.on('error', rejeitar);
  });
}

/** Comanda que não existe vira 404 (e não 422). */
function achar<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof ErroComando && e.message === MSG_NAO_ENCONTRADA) throw new ErroAcesso(404, MSG_NAO_ENCONTRADA);
    throw e;
  }
}

/** O caminho da URL da requisição, ou null quando ela não dá para ler (ex.: `GET //`). */
export function caminhoDaUrl(url: string | undefined): string | null {
  try {
    return new URL(url ?? '/', 'http://loja').pathname;
  } catch {
    return null;
  }
}

function decodificar(trecho: string): string {
  try {
    return decodeURIComponent(trecho);
  } catch {
    throw new ErroAcesso(404, 'Não encontrado');
  }
}

function arquivoDaPasta(pasta: string, caminho: string): string | null {
  let rel: string;
  try {
    rel = decodeURIComponent(caminho);
  } catch {
    return null;
  }
  const raiz = resolve(pasta);
  const alvo = resolve(raiz, `.${rel === '/' ? '/index.html' : rel}`);
  if (alvo !== raiz && !alvo.startsWith(raiz + sep)) return null;
  try {
    return statSync(alvo).isFile() ? alvo : null;
  } catch {
    return null;
  }
}

/**
 * Para o bloqueio da licença: o comando não traz nada novo (não é abrir nem lançar) ou já foi executado antes (a chave
 * de repetição `abrir:<comanda>` ou `lancar:<lote>` existe).
 */
export function jaEntrou(db: SqlDriver, lojaId: string, cmd: Comando): boolean {
  if (cmd.tipo === 'abrir') return comandoJaExecutado(db, lojaId, `abrir:${cmd.comandaId}`);
  if (cmd.tipo === 'lancar') return comandoJaExecutado(db, lojaId, `lancar:${cmd.loteId}`);
  return true;
}

// ---------- servidor ----------

export interface OpcoesServidor {
  db: SqlDriver;
  lojaId: string;
  porta: number;
  pastaGarcom: string;
  /** build do painel do dono, servido em /painel/ (sem ele, /painel/ mostra uma página avisando) */
  pastaPainel?: string;
  /** build do cardápio do cliente, servido em /cardapio/ (sem ele, /cardapio/ mostra uma página avisando) */
  pastaCardapio?: string;
  /** fotos dos produtos (`<id>.jpg`), servidas em /cardapio/fotos/ */
  pastaFotos?: string;
  /** logos da loja (`<userData>/marca`), servidos em /tema/logo-claro e /tema/logo-escuro */
  pastaMarca?: string;
  /** comandas alteradas por um comando vindo do celular (o caixa avisa a janela e roda a fila de impressão) */
  aoMudar: (comandaIds: string[]) => void;
  /** pedido de mesa feito pelo QR (o caixa mostra o aviso "Pedido do QR na Mesa N" na janela) */
  aoPedidoQr?: (mesa: number) => void;
  /** algo entrou na fila de impressão sem mudar comanda (conferência) */
  aoImprimir?: () => void;
  /** padrão 0.0.0.0 (toda a rede local); os testes usam 127.0.0.1 */
  host?: string;
  /** relógio em ms (testes) */
  agora?: () => number;
  /** reinstalação puxando dados da nuvem: comandos ficam recusados (503), como os registros de estoque */
  restaurando?: () => boolean;
  /** a licença deixa vender? Bloqueada, o garçom e o QR não abrem comanda nem lançam (422); padrão: sempre */
  podeVender?: () => boolean;
}

export interface ServidorLoja {
  endereco: string;
  parar(): Promise<void>;
  avisar(aviso: string[] | { tipo: 'pedido_qr'; mesa: number } | { tipo: 'tema' }): void;
  /** fecha na hora os WebSockets de um aparelho (revogado no caixa) */
  desconectar(aparelhoId: string): void;
}

interface Garcom { aparelhoId: string; pessoa: Pessoa }

export function iniciarServidor(o: OpcoesServidor): Promise<ServidorLoja> {
  const { db, lojaId } = o;
  const agora = o.agora ?? Date.now;
  const limitador = criarLimitador(agora);
  // pedidos de acesso sem login: no máximo 5 por IP a cada 5 minutos (mesma regra do limitador de PIN)
  const pedidosPorIp = criarLimitador(agora);
  const sessoes = criarSessoes(agora);
  const agoraIso = () => new Date(agora()).toISOString();

  /** X-Aparelho: `<aparelhoId>:<token>` de um aparelho aprovado no caixa. */
  function aparelhoAprovado(valor: unknown): string {
    const [id, token] = typeof valor === 'string' ? valor.split(':') : [];
    const situacao = id && token ? situacaoAparelho(db, lojaId, id, token) : 'desconhecido';
    if (situacao === 'pendente') throw new ErroAcesso(403, MSG_AGUARDANDO);
    if (situacao !== 'aprovado') throw new ErroAcesso(403, MSG_DESCONHECIDO);
    return id!;
  }

  function pessoaDaSessao(token: string | undefined, aparelhoId: string): Pessoa {
    const pessoaId = token ? sessoes.ler(token, aparelhoId) : null;
    const pessoa = pessoaId ? listarPessoas(db, lojaId).find((p) => p.id === pessoaId && p.ativo) : undefined;
    if (!pessoa) throw new ErroAcesso(401, MSG_ENTRE);
    return pessoa;
  }

  function garcom(req: IncomingMessage): Garcom {
    const aparelhoId = aparelhoAprovado(req.headers['x-aparelho']);
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    return { aparelhoId, pessoa: pessoaDaSessao(m?.[1], aparelhoId) };
  }

  // ---- WebSocket: o primeiro recado tem que ser {tipo:'entrar', aparelho, sessao}; só então recebe os avisos ----
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const ouvintes = new Map<WebSocket, { aparelhoId: string; sessao: string }>();

  wss.on('connection', (ws) => {
    const prazo = setTimeout(() => ws.close(4401, MSG_ENTRE), 5000);
    ws.once('message', (dados) => {
      clearTimeout(prazo);
      try {
        const m = JSON.parse(String(dados)) as { tipo?: unknown; aparelho?: unknown; sessao?: unknown };
        if (m.tipo !== 'entrar' || typeof m.sessao !== 'string') throw new ErroAcesso(401, MSG_ENTRE);
        const aparelhoId = aparelhoAprovado(m.aparelho);
        pessoaDaSessao(m.sessao, aparelhoId);
        ouvintes.set(ws, { aparelhoId, sessao: m.sessao });
        ws.send(JSON.stringify({ tipo: 'pronto' }));
      } catch {
        ws.close(4401, MSG_ENTRE);
      }
    });
    ws.on('close', () => {
      clearTimeout(prazo);
      ouvintes.delete(ws);
    });
    ws.on('error', () => ws.terminate());
  });

  /** Comandas que mudaram, o aviso de pedido de mesa feito pelo QR ("Pedido do QR na Mesa N") ou `{ tipo: 'tema' }` (o tema foi salvo). */
  function avisar(aviso: string[] | { tipo: 'pedido_qr'; mesa: number } | { tipo: 'tema' }): void {
    if (Array.isArray(aviso) && aviso.length === 0) return;
    const msg = JSON.stringify(Array.isArray(aviso) ? { tipo: 'mudou', comandaIds: aviso } : aviso);
    for (const [ws, quem] of ouvintes) {
      try {
        pessoaDaSessao(quem.sessao, quem.aparelhoId);
        aparelhoAprovadoPorId(quem.aparelhoId);
        ws.send(msg);
      } catch {
        ws.close(4401, MSG_ENTRE);
      }
    }
  }

  function desconectar(aparelhoId: string): void {
    for (const [ws, quem] of ouvintes) {
      if (quem.aparelhoId === aparelhoId) {
        ouvintes.delete(ws);
        ws.close(4403, MSG_DESCONHECIDO);
      }
    }
  }

  /** O aparelho continua cadastrado e aprovado (sem conferir token: já foi conferido ao entrar). */
  function aparelhoAprovadoPorId(id: string): void {
    if (!db.get('SELECT 1 FROM aparelhos WHERE id = ? AND loja_id = ? AND aprovado = 1', [id, lojaId])) {
      throw new ErroAcesso(403, MSG_DESCONHECIDO);
    }
  }

  // ---- rotas do cliente (separadas da API da equipe: nunca usam sessão nem aparelho) ----
  const rotasCliente = criarRotasCliente({
    db, lojaId, agora, lerCorpo, ...(o.restaurando ? { restaurando: o.restaurando } : {}),
    ...(o.podeVender ? { podeVender: o.podeVender } : {}),
    aoPedido: (comandaId, mesa) => {
      avisar([comandaId]);
      if (mesa !== null) { avisar({ tipo: 'pedido_qr', mesa }); o.aoPedidoQr?.(mesa); }
      o.aoMudar([comandaId]);
    },
  });

  // ---- rotas ----
  async function api(req: IncomingMessage, metodo: string, caminho: string): Promise<unknown> {
    if (metodo === 'POST' && caminho === '/api/aparelho') {
      const ip = `ip:${req.socket.remoteAddress ?? '?'}`;
      pedidosPorIp.conferir(ip);
      pedidosPorIp.falhou(ip); // todo pedido conta, bom ou ruim
      const corpo = await lerCorpo(req);
      const nome = ehObjeto(corpo) && ehTexto(corpo['nome']) ? corpo['nome'].trim().slice(0, 60) : '';
      if (!nome) throw new ErroAcesso(400, 'Informe o nome do aparelho');
      return pedirAcesso(db, lojaId, nome, agoraIso());
    }
    if (metodo === 'POST' && caminho === '/api/entrar') {
      const aparelhoId = aparelhoAprovado(req.headers['x-aparelho']);
      const corpo = await lerCorpo(req);
      const pessoa = entrarComPin(db, lojaId, limitador, chaveEntrar(aparelhoId), ehObjeto(corpo) ? corpo['pin'] : undefined);
      return { sessaoToken: sessoes.criar(pessoa.id, aparelhoId), pessoa };
    }

    const conferencia = /^\/api\/conferencia\/([^/]+)$/.exec(caminho);
    const comanda = /^\/api\/comandas\/([^/]+)$/.exec(caminho);
    const rota = metodo === 'GET' && caminho === '/api/dados' ? 'dados'
      : metodo === 'GET' && caminho === '/api/comandas' ? 'comandas'
        : metodo === 'GET' && comanda ? 'comanda'
          : metodo === 'GET' && caminho === '/api/painel' ? 'painel'
            : metodo === 'POST' && caminho === '/api/comando' ? 'comando'
            : metodo === 'POST' && conferencia ? 'conferencia' : null;
    if (!rota) throw new ErroAcesso(404, 'Não encontrado');
    const g = garcom(req);

    if (rota === 'dados') {
      const todos = repo.listarProdutos(db, lojaId);
      const ativos = todos.filter((p) => p.ativo);
      // inativos que vão dentro de um combo ativo (ex.: copão vendido só no combo) seguem com ativo: false, para o
      // celular pedir as escolhas deles; o cardápio do celular mostra só os ativos
      const dentroDeCombo = new Set(ativos.flatMap((p) => p.combo?.componentes.map((c) => c.produtoId) ?? []));
      const produtos = todos.filter((p) => p.ativo || dentroDeCombo.has(p.id));
      return {
        mesas: listarMesas(db, lojaId).filter((m) => m.ativo),
        produtos,
        categorias: [...new Set(ativos.map((p) => p.categoria))],
        pessoas: listarPessoas(db, lojaId).filter((p) => p.ativo),
        // as regras Leve N ativas, para o celular mostrar "Leve 3 por R$ 25" nas linhas
        regras: repo.listarRegrasLeveN(db, lojaId).filter((r) => r.ativa),
        // o nome de cada insumo que dá para tirar (só desses), para o "Sem Cebola" do celular
        nomesRemoviveis: nomesRemoviveis(db, lojaId, produtos),
      };
    }
    if (rota === 'painel') {
      if (!g.pessoa.gerente) throw new ErroAcesso(403, MSG_GERENTE);
      return resumoPainel(db, lojaId, agoraIso());
    }
    if (rota === 'comandas') {
      const produtos = mapaProdutos(db, lojaId);
      return comandasAbertas(db, lojaId).map((c) => comandaComConta(db, lojaId, c.id, produtos));
    }
    if (rota === 'comanda') return achar(() => comandaComConta(db, lojaId, decodificar(comanda![1]!)));
    if (rota === 'conferencia') {
      const id = decodificar(conferencia![1]!);
      // em restauração não grava evento: só a impressão
      const quem = o.restaurando?.() ? undefined : { pessoaId: g.pessoa.id, aparelho: g.aparelhoId };
      const gravou = achar(() => pedirConferencia(db, lojaId, id, agoraIso(), quem));
      o.aoImprimir?.();
      if (gravou) {
        // celulares e o mapa do caixa mostram "Pediu a conta" na hora (a fila de impressão não roda duas vezes junto)
        avisar([id]);
        o.aoMudar([id]);
      }
      return { ok: true };
    }
    if (o.restaurando?.()) throw new ErroAcesso(503, MSG_RESTAURANDO);

    // comando: { comando, gerentePin?, comandoId? }. Origem e autor vêm da sessão, nunca do corpo.
    const corpo = await lerCorpo(req);
    if (!ehObjeto(corpo) || !comandoValido(corpo['comando'])) throw new ErroAcesso(400, MSG_COMANDO_INVALIDO);
    const comandoId = corpo['comandoId'];
    if (comandoId !== undefined && !ehTexto(comandoId)) throw new ErroAcesso(400, MSG_COMANDO_INVALIDO);
    // licença bloqueada: nada novo entra em comanda nenhuma (receber, fechar e o resto seguem); a repetição de um comando
    // que já entrou antes do bloqueio passa (devolve o que já foi feito)
    if (o.podeVender && !o.podeVender() && !jaEntrou(db, lojaId, corpo['comando'])) throw new ErroAcesso(422, MSG_BLOQUEADO);
    const gerente = corpo['gerentePin'] === undefined || corpo['gerentePin'] === null ? null
      : pinDeGerente(db, lojaId, limitador, chaveGerente(g.aparelhoId), corpo['gerentePin']);
    const autor: Autor = { pessoa: g.pessoa, gerente, origem: 'celular', aparelho: g.aparelhoId };
    const ctx: Contexto = { lojaId, aparelho: g.aparelhoId, agora: agoraIso(), novoId: () => randomUUID() };
    const r = executarComando(db, corpo['comando'], autor, ctx, comandoId);
    if (r.comandasAlteradas.length > 0) {
      avisar(r.comandasAlteradas);
      o.aoMudar(r.comandasAlteradas);
    }
    return { avisos: r.avisos, jaExecutado: r.jaExecutado, comandasAlteradas: r.comandasAlteradas };
  }

  function servirCardapio(res: ServerResponse, metodo: string, caminho: string): void {
    const csp = { 'content-security-policy': CSP_CARDAPIO };
    const foto = /^\/cardapio\/fotos\/([^/]+)\.jpg$/.exec(caminho);
    if (foto) {
      let id = '';
      try { id = decodeURIComponent(foto[1]!); } catch { /* id vazio: 404 */ }
      const arquivo = o.pastaFotos !== undefined && idDeFotoSeguro(id) ? arquivoDaFoto(o.pastaFotos, id) : null;
      if (!arquivo) return responder(res, 404, { erro: 'Não encontrado' }, csp);
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...csp });
      res.end(metodo === 'HEAD' ? undefined : readFileSync(arquivo));
      return;
    }
    const resto = caminho.slice('/cardapio'.length);
    const pasta = o.pastaCardapio;
    const temApp = pasta !== undefined && existsSync(join(pasta, 'index.html'));
    if (!temApp && resto === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...csp });
      res.end(metodo === 'HEAD' ? undefined : PAGINA_SEM_CARDAPIO);
      return;
    }
    const arquivo = temApp ? arquivoDaPasta(pasta, resto) : null;
    if (!arquivo) return responder(res, 404, { erro: 'Não encontrado' }, csp);
    res.writeHead(200, {
      'content-type': TIPOS[extname(arquivo).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': extname(arquivo) === '.html' ? 'no-cache' : 'public, max-age=3600',
      'x-content-type-options': 'nosniff', ...csp,
    });
    res.end(metodo === 'HEAD' ? undefined : readFileSync(arquivo));
  }

  function servirArquivo(res: ServerResponse, metodo: string, caminho: string): void {
    if (caminho === '/cardapio') {
      res.writeHead(301, { location: '/cardapio/' });
      res.end();
      return;
    }
    if (caminho.startsWith('/cardapio/')) return servirCardapio(res, metodo, caminho);
    if (caminho === '/painel') {
      res.writeHead(301, { location: '/painel/' });
      res.end();
      return;
    }
    const painel = caminho.startsWith('/painel/');
    const pasta = painel ? o.pastaPainel : o.pastaGarcom;
    const resto = painel ? caminho.slice('/painel'.length) : caminho;
    const temApp = pasta !== undefined && existsSync(join(pasta, 'index.html'));
    if (!temApp && resto === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(metodo === 'HEAD' ? undefined : painel ? PAGINA_SEM_PAINEL : PAGINA_SEM_APP);
      return;
    }
    const arquivo = temApp ? arquivoDaPasta(pasta, resto) : null;
    if (!arquivo) return responder(res, 404, { erro: 'Não encontrado' });
    res.writeHead(200, {
      'content-type': TIPOS[extname(arquivo).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': extname(arquivo) === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(metodo === 'HEAD' ? undefined : readFileSync(arquivo));
  }

  /** O tema da loja, público (o garçom, o painel e o cardápio pintam a tela antes de qualquer login): só o que pinta. */
  function temaPublico(): unknown {
    const t = temaDaLojaNoBanco(db, lojaId);
    const url = (lado: 'claro' | 'escuro'): string | null => {
      const id = t.logos[lado];
      return o.pastaMarca !== undefined && arquivoDoLogo(o.pastaMarca, id) !== null ? `/tema/logo-${lado}?v=${id}` : null;
    };
    return {
      versao: t.versao, versaoModo: t.versaoModo, modo: t.modo,
      variaveis: { claro: variaveisDoTema(t, 'claro'), escuro: variaveisDoTema(t, 'escuro') },
      logos: { claro: url('claro'), escuro: url('escuro') },
      logoMenu: t.logoMenu, login: t.login,
    };
  }

  function servirLogo(res: ServerResponse, metodo: string, lado: 'claro' | 'escuro'): void {
    const arquivo = o.pastaMarca === undefined ? null : arquivoDoLogo(o.pastaMarca, temaDaLojaNoBanco(db, lojaId).logos[lado]);
    if (!arquivo) return responder(res, 404, { erro: 'Não encontrado' });
    let bytes: Buffer;
    try { bytes = readFileSync(arquivo); } catch { return responder(res, 404, { erro: 'Não encontrado' }); }
    res.writeHead(200, { 'content-type': tipoDoLogo(arquivo), 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(metodo === 'HEAD' ? undefined : bytes);
  }

  async function tratar(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const metodo = req.method ?? 'GET';
    let caminho = '?';
    try {
      // linha de requisição torta (ex.: `GET //`) faz o URL lançar: vira 404, nunca uma rejeição solta
      caminho = caminhoDaUrl(req.url) ?? '?';
      if (caminho === '?') throw new ErroAcesso(404, 'Não encontrado');
      // o cliente anônimo só chega em /api/cliente/*, antes de qualquer rota da equipe
      if (caminho === '/api/cliente' || caminho.startsWith('/api/cliente/')) return responder(res, 200, await rotasCliente(req, metodo, caminho));
      // o tema da loja também é público (a tela de login já usa as cores e o logo), antes das rotas da equipe
      if (caminho === '/api/tema' || caminho === '/tema/logo-claro' || caminho === '/tema/logo-escuro') {
        if (metodo !== 'GET' && metodo !== 'HEAD') throw new ErroAcesso(404, 'Não encontrado');
        if (caminho === '/api/tema') return responder(res, 200, temaPublico());
        return servirLogo(res, metodo, caminho === '/tema/logo-claro' ? 'claro' : 'escuro');
      }
      if (caminho.startsWith('/api/')) return responder(res, 200, await api(req, metodo, caminho));
      if (metodo === 'GET' || metodo === 'HEAD') return servirArquivo(res, metodo, caminho);
      responder(res, 404, { erro: 'Não encontrado' });
    } catch (e) {
      if (!req.complete) descartar(req);
      const fechar: Record<string, string> = req.complete ? {} : { connection: 'close' };
      if (e instanceof ErroAcesso) return responder(res, e.status, { erro: e.message }, fechar);
      if (e instanceof ErroComando || e instanceof ErroEscolha) return responder(res, 422, { erro: e.message }, fechar);
      // nunca loga corpo nem cabeçalhos (PIN e tokens)
      console.error(`servidor da loja: ${metodo} ${caminho}:`, e instanceof Error ? e.message : String(e));
      responder(res, 500, { erro: 'Erro no servidor da loja' }, fechar);
    }
  }

  const servidor = createServer((req, res) => void tratar(req, res));
  servidor.on('upgrade', (req, socket, cabeca) => {
    if (caminhoDaUrl(req.url) !== '/ws') return void socket.destroy();
    wss.handleUpgrade(req, socket, cabeca, (ws) => wss.emit('connection', ws, req));
  });

  return new Promise((resolver, rejeitar) => {
    servidor.once('error', rejeitar);
    servidor.listen(o.porta, o.host ?? '0.0.0.0', () => {
      servidor.off('error', rejeitar);
      const endereco = servidor.address();
      const porta = typeof endereco === 'object' && endereco ? endereco.port : o.porta;
      resolver({
        endereco: `http://${ipLocal()}:${porta}`,
        avisar,
        desconectar,
        parar: () => new Promise<void>((pronto) => {
          for (const ws of wss.clients) ws.terminate();
          wss.close();
          servidor.closeAllConnections();
          servidor.close(() => pronto());
        }),
      });
    });
  });
}
