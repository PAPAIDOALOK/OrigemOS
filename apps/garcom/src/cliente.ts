// Conversa com o servidor da loja (apps/caixa/src/main/servidor.ts): HTTP + WebSocket em /ws.
// Credenciais do aparelho e a sessão ficam no Storage do celular; o PIN nunca é guardado.
import type { TemaPublico } from '@origem/ui';
import type { Comando, Conta, EstadoComanda, Mesa, Pessoa, Produto, RegraLeveN } from '@origem/core';

export const MSG_SEM_CONEXAO = 'Sem conexão com o caixa';
export const MSG_ENTRE = 'Entre com seu PIN';
/** mesmas mensagens de apps/caixa/src/main/acesso.ts */
export const MSG_GERENTE = 'Precisa do PIN de um gerente';
const MSG_AGUARDANDO = 'Aparelho aguardando aprovação no caixa';
const MSG_DESCONHECIDO = 'Aparelho não cadastrado: peça acesso de novo';

const CHAVE_APARELHO = 'origem.aparelho';
const CHAVE_SESSAO = 'origem.sessao';
const CHAVE_PESSOA = 'origem.pessoa';

/** Erro de um pedido ao caixa; `status` 0 = sem conexão. */
export class ErroHttp extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
    this.name = 'ErroHttp';
  }
}

/**
 * `produtos`: os ativos e os inativos que vão dentro de um combo ativo (com `ativo: false`; não entram no cardápio).
 * `regras`: as regras Leve N ativas, para o rótulo "Leve 3 por R$ 25" nas linhas (caixa antigo não manda).
 */
/** `nomesRemoviveis`: id → nome dos insumos que dá para tirar ("Sem Cebola"); um caixa antigo não manda (aparece o id). */
export interface Dados {
  mesas: Mesa[]; produtos: Produto[]; categorias: string[]; pessoas: Pessoa[]; regras?: RegraLeveN[]; nomesRemoviveis?: Record<string, string>;
}
export interface ComandaComConta { estado: EstadoComanda; conta: Conta }
/** sem_aparelho: nunca pediu acesso (ou foi recusado); pendente: falta aprovar no caixa; aprovado: falta o PIN. */
export type Acesso = 'sem_aparelho' | 'pendente' | 'aprovado' | 'logado';

export interface Cliente {
  acesso(): Promise<Acesso>;
  pedirAcesso(nome: string): Promise<void>;
  entrar(pin: string): Promise<Pessoa>;
  sair(): void;
  pessoa(): Pessoa | null;
  dados(): Promise<Dados>;
  comandas(): Promise<ComandaComConta[]>;
  comanda(id: string): Promise<ComandaComConta>;
  conferencia(id: string): Promise<void>;
  enviar(cmd: Comando, gerentePin?: string, comandoId?: string): Promise<void>;
  /** avisos do WebSocket: ids das comandas que mudaram ([] = reconectou, recarregue tudo) */
  aoMudar(fn: (ids: string[]) => void, aoPedidoQr?: (mesa: number) => void, aoTema?: () => void): () => void;
  /** o tema da loja (público); `null` se o caixa não responde: fica o CSS de reserva, sem erro na tela */
  tema(): Promise<TemaPublico | null>;
  /** a sessão acabou (caixa reiniciou, expirou) ou o aparelho saiu: voltar para o PIN/pedido de acesso */
  aoSair(fn: () => void): () => void;
}

interface Aparelho { aparelhoId: string; token: string }

export interface OpcoesCliente {
  fetch?: typeof fetch;
  WebSocket?: typeof WebSocket;
}

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
/** só aceita o que tem o formato de `TemaPublico` (um servidor antigo ou outra resposta vira `null`) */
const temaValido = (t: unknown): t is TemaPublico => ehObjeto(t) && ehObjeto(t['variaveis']) && ehObjeto(t['variaveis']['claro'])
  && ehObjeto(t['variaveis']['escuro']) && ehObjeto(t['logos']) && ehObjeto(t['logoMenu']);

export function criarCliente(base: string, armazenamento: Storage, opcoes: OpcoesCliente = {}): Cliente {
  const raiz = base.replace(/\/+$/, '');
  const buscar = opcoes.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const Ws = opcoes.WebSocket ?? globalThis.WebSocket;
  const saidas = new Set<() => void>();

  function ler<T>(chave: string): T | null {
    try {
      const t = armazenamento.getItem(chave);
      return t === null ? null : (JSON.parse(t) as T);
    } catch {
      return null;
    }
  }
  const aparelho = () => {
    const a = ler<Aparelho>(CHAVE_APARELHO);
    return a && typeof a.aparelhoId === 'string' && typeof a.token === 'string' ? a : null;
  };
  const sessao = () => ler<string>(CHAVE_SESSAO);

  function esquecerSessao(): void {
    armazenamento.removeItem(CHAVE_SESSAO);
    armazenamento.removeItem(CHAVE_PESSOA);
  }
  function avisarSaida(): void {
    for (const fn of saidas) fn();
  }

  async function pedir<T>(metodo: string, caminho: string, corpo?: unknown, autenticado = true): Promise<T> {
    const headers: Record<string, string> = {};
    const ap = aparelho();
    if (ap) headers['x-aparelho'] = `${ap.aparelhoId}:${ap.token}`;
    const s = sessao();
    if (autenticado) {
      if (!s) throw new ErroHttp(401, MSG_ENTRE);
      headers['authorization'] = `Bearer ${s}`;
    }
    if (corpo !== undefined) headers['content-type'] = 'application/json';
    let r: Response;
    try {
      r = await buscar(`${raiz}${caminho}`, {
        method: metodo, headers, cache: 'no-store', ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      });
    } catch {
      throw new ErroHttp(0, MSG_SEM_CONEXAO);
    }
    let dados: unknown = null;
    try {
      dados = await r.json();
    } catch {
      dados = null;
    }
    if (r.ok) return dados as T;
    const msg = ehObjeto(dados) && typeof dados['erro'] === 'string' ? dados['erro'] : `Erro ${r.status} no caixa`;
    if (autenticado && r.status === 401) {
      esquecerSessao();
      avisarSaida();
    } else if (r.status === 403 && msg === MSG_DESCONHECIDO) {
      armazenamento.removeItem(CHAVE_APARELHO);
      esquecerSessao();
      avisarSaida();
    }
    throw new ErroHttp(r.status, msg);
  }

  return {
    async acesso() {
      if (!aparelho()) return 'sem_aparelho';
      // sem sessão, a rota de dados responde só pelo aparelho: 403 (pendente/desconhecido) ou 401 (aprovado, falta o PIN)
      try {
        await pedir('GET', '/api/dados', undefined, sessao() !== null);
        return 'logado';
      } catch (e) {
        if (!(e instanceof ErroHttp) || e.status === 0) throw e;
        if (e.status === 401) return 'aprovado';
        if (e.message === MSG_AGUARDANDO) return 'pendente';
        if (e.status === 403) return 'sem_aparelho';
        throw e;
      }
    },
    async pedirAcesso(nome) {
      const r = await pedir<Aparelho>('POST', '/api/aparelho', { nome }, false);
      armazenamento.setItem(CHAVE_APARELHO, JSON.stringify({ aparelhoId: r.aparelhoId, token: r.token }));
      esquecerSessao();
    },
    async entrar(pin) {
      const r = await pedir<{ sessaoToken: string; pessoa: Pessoa }>('POST', '/api/entrar', { pin }, false);
      armazenamento.setItem(CHAVE_SESSAO, JSON.stringify(r.sessaoToken));
      armazenamento.setItem(CHAVE_PESSOA, JSON.stringify(r.pessoa));
      return r.pessoa;
    },
    sair() {
      esquecerSessao();
      avisarSaida();
    },
    pessoa: () => (sessao() ? ler<Pessoa>(CHAVE_PESSOA) : null),
    dados: () => pedir<Dados>('GET', '/api/dados'),
    comandas: () => pedir<ComandaComConta[]>('GET', '/api/comandas'),
    comanda: (id) => pedir<ComandaComConta>('GET', `/api/comandas/${encodeURIComponent(id)}`),
    async conferencia(id) {
      await pedir('POST', `/api/conferencia/${encodeURIComponent(id)}`, {});
    },
    async enviar(cmd, gerentePin, comandoId) {
      await pedir('POST', '/api/comando', { comando: cmd, gerentePin, comandoId });
    },
    async tema() {
      try {
        const r = await buscar(`${raiz}/api/tema`, { cache: 'no-store' });
        if (!r.ok) return null;
        const t: unknown = await r.json();
        return temaValido(t) ? t : null;
      } catch {
        return null;
      }
    },
    aoMudar(fn, aoPedidoQr, aoTema) {
      let parado = false;
      let ws: WebSocket | null = null;
      let espera = 1000;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const agendar = () => {
        if (parado) return;
        timer = setTimeout(conectar, espera);
        espera = Math.min(espera * 2, 30_000);
      };
      function conectar(): void {
        const ap = aparelho();
        const s = sessao();
        if (!ap || !s || !Ws) return agendar();
        try {
          ws = new Ws(`${raiz.replace(/^http/, 'ws')}/ws`);
        } catch {
          return agendar();
        }
        const atual = ws;
        atual.onopen = () => atual.send(JSON.stringify({ tipo: 'entrar', aparelho: `${ap.aparelhoId}:${ap.token}`, sessao: s }));
        atual.onmessage = (e: MessageEvent) => {
          let m: unknown;
          try {
            m = JSON.parse(String(e.data));
          } catch {
            return;
          }
          if (!ehObjeto(m)) return;
          if (m['tipo'] === 'pronto') {
            espera = 1000;
            fn([]); // pode ter perdido avisos enquanto estava fora
          } else if (m['tipo'] === 'mudou' && Array.isArray(m['comandaIds'])) {
            fn(m['comandaIds'].filter((x): x is string => typeof x === 'string'));
          } else if (m['tipo'] === 'pedido_qr' && typeof m['mesa'] === 'number') {
            aoPedidoQr?.(m['mesa']);
          } else if (m['tipo'] === 'tema') {
            aoTema?.();
          }
        };
        atual.onclose = () => {
          if (ws === atual) ws = null;
          agendar();
        };
        atual.onerror = () => atual.close();
      }
      conectar();
      return () => {
        parado = true;
        clearTimeout(timer);
        ws?.close();
      };
    },
    aoSair(fn) {
      saidas.add(fn);
      return () => void saidas.delete(fn);
    },
  };
}
