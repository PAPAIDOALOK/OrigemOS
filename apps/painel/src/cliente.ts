// Conversa com o servidor da loja (apps/caixa/src/main/servidor.ts). O aparelho é o mesmo do app do garçom neste
// navegador (mesma chave no Storage); a sessão do painel é à parte, porque só gerente entra aqui. O PIN nunca é guardado.
import type { Pessoa } from '@origem/core';
import type { TemaPublico } from '@origem/ui';

export const MSG_SEM_CONEXAO = 'Sem conexão com o caixa';
/** mesmas mensagens de apps/caixa/src/main/acesso.ts */
export const MSG_ENTRE = 'Entre com seu PIN';
export const MSG_GERENTE = 'Precisa do PIN de um gerente';
const MSG_AGUARDANDO = 'Aparelho aguardando aprovação no caixa';
const MSG_DESCONHECIDO = 'Aparelho não cadastrado: peça acesso de novo';

const CHAVE_APARELHO = 'origem.aparelho';
const CHAVE_SESSAO = 'origem.painel.sessao';
const CHAVE_PESSOA = 'origem.painel.pessoa';

export class ErroHttp extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
    this.name = 'ErroHttp';
  }
}

export type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado';
export type FormaRecebimento = Exclude<FormaPagamento, 'fiado'>;
/** espelho de ResumoPainel (apps/caixa/src/main/painel.ts) */
export interface ResumoPainel {
  geradoEm: string;
  caixa:
    | { aberto: false }
    | {
      aberto: true; abertaEm: string; operador: string; trocoCentavos: number;
      porForma: Record<FormaPagamento, number>; recebidoCentavos: number;
      recebimentosFiadoPorForma: Record<FormaRecebimento, number>;
      sangriasCentavos: number; suprimentosCentavos: number; esperadoDinheiroCentavos: number;
    };
  comandas: { id: string; nome: string; abertaEm: string; itens: number; totalCentavos: number; restanteCentavos: number }[];
  abertoCentavos: number;
  mesas: { total: number; ocupadas: number };
  estoqueBaixo: { id: string; nome: string; unidade: string; saldo: number; minimo: number }[];
  produtosAtivos: number;
  vendas: {
    totalCentavos: number; comandas: number; ticketMedioCentavos: number; porHora: number[];
    ultimos: { id: string; em: string; comanda: string; forma: FormaPagamento; valorCentavos: number }[];
  };
}

/** sem_aparelho: falta pedir acesso; pendente: falta aprovar no caixa; aprovado: falta o PIN de gerente. */
export type Acesso = 'sem_aparelho' | 'pendente' | 'aprovado' | 'logado';

export interface Cliente {
  acesso(): Promise<Acesso>;
  pedirAcesso(nome: string): Promise<void>;
  entrar(pin: string): Promise<Pessoa>;
  sair(): void;
  pessoa(): Pessoa | null;
  resumo(): Promise<ResumoPainel>;
  /** o tema da loja (público); `null` se o caixa não responde */
  tema(): Promise<TemaPublico | null>;
}

interface Aparelho { aparelhoId: string; token: string }
const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
/** só aceita o que tem o formato de `TemaPublico` (um servidor antigo ou outra resposta vira `null`) */
const temaValido = (t: unknown): t is TemaPublico => ehObjeto(t) && ehObjeto(t['variaveis']) && ehObjeto(t['variaveis']['claro'])
  && ehObjeto(t['variaveis']['escuro']) && ehObjeto(t['logos']) && ehObjeto(t['logoMenu']);

export function criarCliente(base: string, armazenamento: Storage, buscar: typeof fetch = (...a) => fetch(...a)): Cliente {
  const raiz = base.replace(/\/+$/, '');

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

  async function pedir<T>(metodo: string, caminho: string, corpo?: unknown, comSessao = true): Promise<T> {
    const headers: Record<string, string> = {};
    const ap = aparelho();
    if (ap) headers['x-aparelho'] = `${ap.aparelhoId}:${ap.token}`;
    const s = sessao();
    if (comSessao && s) headers['authorization'] = `Bearer ${s}`;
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
    if (r.status === 401 || (r.status === 403 && msg === MSG_GERENTE)) esquecerSessao();
    if (r.status === 403 && msg === MSG_DESCONHECIDO) {
      armazenamento.removeItem(CHAVE_APARELHO);
      esquecerSessao();
    }
    throw new ErroHttp(r.status, msg);
  }

  return {
    async acesso() {
      if (!aparelho()) return 'sem_aparelho';
      try {
        await pedir('GET', '/api/painel');
        return 'logado';
      } catch (e) {
        if (!(e instanceof ErroHttp) || e.status === 0) throw e;
        if (e.status === 401 || e.message === MSG_GERENTE) return 'aprovado';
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
      if (!r.pessoa.gerente) throw new ErroHttp(403, MSG_GERENTE);
      armazenamento.setItem(CHAVE_SESSAO, JSON.stringify(r.sessaoToken));
      armazenamento.setItem(CHAVE_PESSOA, JSON.stringify(r.pessoa));
      return r.pessoa;
    },
    sair: esquecerSessao,
    pessoa: () => ler<Pessoa>(CHAVE_PESSOA),
    resumo: () => pedir<ResumoPainel>('GET', '/api/painel'),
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
  };
}
