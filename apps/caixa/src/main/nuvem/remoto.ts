// O lado da nuvem da loja online: o que o caixa lê e grava no Supabase com a service_role (só no processo principal).
import { createHash, randomBytes } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ErroDaNuvem as TipoErroNuvem, ResultadoConferir, VisitasOnline } from '../../shared/api';
import type { CredenciaisNuvem } from './credenciais';

export interface RemotoLoja {
  /** grava o cardápio publicado (um jsonb por loja) e o `publicado_em` da loja */
  publicar(lojaId: string, versao: string, dados: unknown): Promise<void>;
  /**
   * Envia a foto ao bucket público `fotos-loja` como `<nome>.jpg` (ou `.png` com `tipo` PNG, para os logos) e devolve a
   * URL pública, com a versão do conteúdo (`?v=`) para o navegador não guardar a antiga. Pula o envio se esse hash já foi.
   */
  enviarFoto(produtoId: string, jpg: Buffer, hash: string, tipo?: 'image/jpeg' | 'image/png'): Promise<string>;
  /** `aceita_ate` da loja (null = não aceita pedido); cria a linha com o sal na primeira vez, sem nunca trocar o sal */
  batimento(lojaId: string, aceitaAte: string | null): Promise<void>;
  /** as linhas `novo` da loja, na ordem do número */
  pedidosNovos(lojaId: string): Promise<unknown[]>;
  marcar(id: string, status: string, motivo?: string): Promise<void>;
  /**
   * apaga nome, celular, endereço, troco, IP e as observações dos itens dos pedidos acabados (ou parados no meio do
   * caminho) antes de `antesDe`, guardando o resumo do celular; devolve quantos
   */
  limparPessoais(lojaId: string, antesDe: string): Promise<number>;
  /** visitas de `de` a `ate` (AAAA-MM-DD, inclusivos), com o total por origem */
  visitas(lojaId: string, de: string, ate: string): Promise<VisitasOnline>;
  conferir(): Promise<ResultadoConferir>;
}

/** Um erro da nuvem já com o tipo que a aba mostra. */
export class ErroNuvem extends Error {
  constructor(readonly tipo: TipoErroNuvem, mensagem: string) {
    super(mensagem);
  }
}

/** O tipo de um erro do Supabase (ou da rede): tabela que falta, chave errada; o resto é a internet. */
export function tipoDoErro(e: unknown): TipoErroNuvem {
  if (e instanceof ErroNuvem) return e.tipo;
  const o = (typeof e === 'object' && e !== null ? e : {}) as { code?: unknown; message?: unknown; status?: unknown; statusCode?: unknown; tipo?: unknown };
  if (o.tipo === 'sem_tabelas' || o.tipo === 'chave_invalida' || o.tipo === 'sem_internet') return o.tipo;
  const codigo = String(o.code ?? '');
  const msg = String(o.message ?? '');
  const status = Number(o.status ?? o.statusCode ?? 0);
  if (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(codigo) || /does not exist|schema cache|bucket not found/i.test(msg)) return 'sem_tabelas';
  if (codigo === 'PGRST301' || status === 401 || status === 403 || /invalid api key|jwt|unauthorized|signature/i.test(msg)) return 'chave_invalida';
  return 'sem_internet';
}

/**
 * Veio da nuvem ou da rede? `ErroNuvem` (resposta do Supabase), falha do fetch, tempo esgotado ou erro de socket. O resto
 * (banco do caixa, arquivo) é erro local.
 */
export function ehErroDeRede(e: unknown): boolean {
  if (e instanceof ErroNuvem) return true;
  if (typeof e !== 'object' || e === null) return false;
  const o = e as { name?: unknown; message?: unknown; code?: unknown; tipo?: unknown; cause?: unknown };
  if (o.tipo === 'sem_tabelas' || o.tipo === 'chave_invalida' || o.tipo === 'sem_internet') return true;
  if (o.name === 'AbortError' || o.name === 'TimeoutError') return true;
  if (e instanceof TypeError && /fetch|network/i.test(String(o.message))) return true;
  if (typeof o.code === 'string' && /^(ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|ENETUNREACH|EHOSTUNREACH|UND_ERR)/.test(o.code)) return true;
  return o.cause !== undefined && o.cause !== e && ehErroDeRede(o.cause);
}

/** O resultado do supabase-js: lança o erro com o tipo, ou devolve os dados. */
function dados<T>(r: { data: T; error: unknown; status?: number }): T {
  if (r.error) {
    // campo a campo: num Error a mensagem não é enumerável (um spread a perderia)
    const e = r.error as { message?: string; code?: string; status?: number; statusCode?: number | string };
    const tipo = tipoDoErro({ code: e.code, message: e.message, status: r.status ?? e.status ?? e.statusCode });
    throw new ErroNuvem(tipo, e.message ?? 'Erro da nuvem');
  }
  return r.data;
}

/** A linha de `pedidos_online` (snake_case) no formato do `PedidoOnlineNuvem` (o core confere depois). */
export function pedidoDaLinha(l: unknown): unknown {
  if (typeof l !== 'object' || l === null) return l;
  const r = l as Record<string, unknown>;
  return {
    id: r['id'], numero: r['numero'], criadoEm: r['criado_em'], tipo: r['tipo'], nome: r['nome'], telefone: r['telefone'],
    endereco: r['endereco'], pagamento: r['pagamento'], taxaCentavos: r['taxa_centavos'], de: r['de'], itens: r['itens'],
    totalVistoCentavos: r['total_visto_centavos'],
  };
}

/** sha256(sal || celular) em hex: o celular some, mas "Clientes que voltaram" continua contando. */
export const resumoDoCelular = (sal: string, telefone: string): string => createHash('sha256').update(sal + telefone).digest('hex');

/** Os itens sem a observação (texto livre do cliente, que pode ter dado pessoal); o resto do item fica. */
function itensSemObservacao(itens: unknown): unknown {
  if (!Array.isArray(itens)) return itens;
  return itens.map((i: unknown) => {
    if (typeof i !== 'object' || i === null || Array.isArray(i)) return i;
    const { observacao: _fora, ...resto } = i as Record<string, unknown>;
    return resto;
  });
}

/**
 * O que a limpeza grava num pedido: os dados pessoais e o IP viram null, o troco e a observação dos itens saem e o
 * celular vira resumo.
 */
export function limpezaDoPedido(
  l: { telefone: string | null; celular_resumo: string | null; pagamento: unknown; itens?: unknown }, sal: string,
): Record<string, unknown> {
  const pagamento = typeof l.pagamento === 'object' && l.pagamento !== null ? { ...(l.pagamento as object), trocoParaCentavos: null } : l.pagamento;
  return {
    nome: null, telefone: null, endereco: null, ip: null, pagamento,
    ...(l.itens !== undefined ? { itens: itensSemObservacao(l.itens) } : {}),
    celular_resumo: l.telefone ? resumoDoCelular(sal, l.telefone) : l.celular_resumo,
  };
}

/** Os status limpos depois de 30 dias: os acabados e os que pararam no meio do caminho (nunca finalizados no caixa). */
export const STATUS_LIMPOS = ['finalizado', 'cancelado', 'recusado', 'recebido', 'em_preparo', 'em_entrega'] as const;

const COLUNAS_PEDIDO = 'id, numero, criado_em, tipo, nome, telefone, endereco, pagamento, taxa_centavos, itens, total_visto_centavos, de';
const BUCKET = 'fotos-loja';
const PAGINA = 1000;
/** a limpeza para depois de tantas páginas numa rodada (o resto fica para a próxima) */
const MAX_PAGINAS_LIMPEZA = 100;
/** nenhuma chamada ao Supabase espera mais que isto: sem resposta, a rodada acaba como "sem internet" */
export const TEMPO_MAXIMO_NUVEM_MS = 20_000;

/** O `fetch` do supabase-js com o tempo máximo (junta com o sinal que ele já mandar). */
export function fetchComTempo(f: typeof fetch = fetch, ms = TEMPO_MAXIMO_NUVEM_MS): typeof fetch {
  return (entrada, init) => {
    const limite = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, limite]) : limite;
    return f(entrada, { ...init, signal });
  };
}

/** O `RemotoLoja` de verdade: supabase-js com a service_role (ignora o RLS), sem guardar sessão. */
export function remotoSupabase(c: CredenciaisNuvem, criar: (url: string, chave: string, o: object) => SupabaseClient = createClient): RemotoLoja {
  const sb = criar(c.url, c.servico, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchComTempo() } });
  const enviadas = new Map<string, { hash: string; url: string }>();
  const sais = new Map<string, string>();

  /** o sal da loja; cria a linha (com sal novo) se ainda não existe, sem nunca trocar um sal que já está lá */
  async function salDaLoja(lojaId: string): Promise<string> {
    const ja = sais.get(lojaId);
    if (ja) return ja;
    const ler = async () => (dados(await sb.from('loja_online').select('sal').eq('loja_id', lojaId).maybeSingle()) as { sal: string | null } | null);
    const l = await ler();
    let sal = l?.sal ?? null;
    if (!sal) {
      const novo = randomBytes(16).toString('hex');
      if (l) dados(await sb.from('loja_online').update({ sal: novo }).eq('loja_id', lojaId).is('sal', null));
      else dados(await sb.from('loja_online').upsert({ loja_id: lojaId, sal: novo }, { onConflict: 'loja_id', ignoreDuplicates: true }));
      // outra gravação pode ter chegado antes: vale o que ficou no banco
      sal = (await ler())?.sal ?? novo;
    }
    sais.set(lojaId, sal);
    return sal;
  }

  /** grava campos da linha da loja (nunca o sal); se a linha sumiu, cria de novo e grava */
  async function gravarLoja(lojaId: string, campos: Record<string, unknown>): Promise<void> {
    await salDaLoja(lojaId);
    const feitas = dados(await sb.from('loja_online').update(campos).eq('loja_id', lojaId).select('loja_id')) as unknown[] | null;
    if (feitas && feitas.length > 0) return;
    sais.delete(lojaId);
    await salDaLoja(lojaId);
    dados(await sb.from('loja_online').update(campos).eq('loja_id', lojaId));
  }

  return {
    async publicar(lojaId, versao, d) {
      const agora = new Date().toISOString();
      dados(await sb.from('cardapio_publicado').upsert({ loja_id: lojaId, versao, dados: d, publicado_em: agora }, { onConflict: 'loja_id' }));
      await gravarLoja(lojaId, { publicado_em: agora });
    },

    async enviarFoto(nome, bytes, hash, tipo = 'image/jpeg') {
      const caminho = `${nome}.${tipo === 'image/png' ? 'png' : 'jpg'}`;
      const ja = enviadas.get(caminho);
      if (ja?.hash === hash) return ja.url;
      dados(await sb.storage.from(BUCKET).upload(caminho, bytes, { upsert: true, contentType: tipo, cacheControl: '3600' }));
      const url = `${sb.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl}?v=${hash.slice(0, 12)}`;
      enviadas.set(caminho, { hash, url });
      return url;
    },

    async batimento(lojaId, aceitaAte) {
      await gravarLoja(lojaId, { aceita_ate: aceitaAte });
    },

    async pedidosNovos(lojaId) {
      return dados(await sb.from('pedidos_online').select(COLUNAS_PEDIDO).eq('loja_id', lojaId).eq('status', 'novo').order('numero')) ?? [];
    },

    async marcar(id, status, motivo) {
      dados(await sb.from('pedidos_online').update({ status, motivo: motivo ?? null }).eq('id', id));
    },

    async limparPessoais(lojaId, antesDe) {
      const sal = await salDaLoja(lojaId);
      let total = 0;
      // o que já foi limpo sai do filtro: cada página é a primeira do que falta, até vir uma página incompleta
      for (let i = 0; i < MAX_PAGINAS_LIMPEZA; i += 1) {
        const linhas = (dados(await sb.from('pedidos_online').select('id, telefone, celular_resumo, pagamento, itens')
          .eq('loja_id', lojaId).in('status', [...STATUS_LIMPOS]).lt('atualizado_em', antesDe)
          .or('nome.not.is.null,telefone.not.is.null,endereco.not.is.null,ip.not.is.null')
          .order('id').limit(PAGINA)) ?? []) as { id: string; telefone: string | null; celular_resumo: string | null; pagamento: unknown; itens: unknown }[];
        for (const l of linhas) dados(await sb.from('pedidos_online').update(limpezaDoPedido(l, sal)).eq('id', l.id));
        total += linhas.length;
        if (linhas.length < PAGINA) break;
      }
      return total;
    },

    async visitas(lojaId, de, ate) {
      const porOrigem = new Map<string, number>();
      let total = 0;
      for (let desde = 0; ; desde += PAGINA) {
        const pagina = (dados(await sb.from('visitas_online').select('de').eq('loja_id', lojaId).gte('dia', de).lte('dia', ate)
          .order('dia').order('visitante').range(desde, desde + PAGINA - 1)) ?? []) as { de: string }[];
        for (const v of pagina) porOrigem.set(v.de, (porOrigem.get(v.de) ?? 0) + 1);
        total += pagina.length;
        if (pagina.length < PAGINA) break;
      }
      return {
        total,
        porOrigem: [...porOrigem].map(([o, visitas]) => ({ de: o, visitas })).sort((a, b) => b.visitas - a.visitas || a.de.localeCompare(b.de)),
      };
    },

    async conferir() {
      try {
        dados(await sb.from('loja_online').select('loja_id').limit(1));
        dados(await sb.from('pedidos_online').select('id').limit(1));
        return 'ok';
      } catch (e) {
        return tipoDoErro(e);
      }
    },
  };
}
