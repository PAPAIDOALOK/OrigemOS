import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validarPedidoOnline } from '@origem/core';
import { ehErroDeRede, ErroNuvem, fetchComTempo, limpezaDoPedido, pedidoDaLinha, remotoSupabase, tipoDoErro } from '../src/main/nuvem/remoto';

type Op = [string, unknown[]];
interface Chamada { tabela: string; ops: Op[] }
type Resposta = { data: unknown; error: unknown; status?: number };

/** Um supabase-js de mentira: grava cada consulta (tabela e métodos encadeados) e responde pelo `responder`. */
function clienteFalso(responder: (c: Chamada) => Resposta = () => ({ data: null, error: null })) {
  const chamadas: Chamada[] = [];
  const consulta = (tabela: string) => {
    const c: Chamada = { tabela, ops: [] };
    chamadas.push(c);
    const b: object = new Proxy({}, {
      get(_alvo, k) {
        if (k === 'then') return (ok: (r: Resposta) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(responder(c)).then(ok, ko);
        return (...a: unknown[]) => { c.ops.push([String(k), a]); return b; };
      },
    });
    return b;
  };
  const cliente = {
    from: consulta,
    storage: {
      from: (bucket: string) => ({
        upload: async (...a: unknown[]) => { chamadas.push({ tabela: `storage:${bucket}`, ops: [['upload', a]] }); return { data: {}, error: null }; },
        getPublicUrl: (caminho: string) => ({ data: { publicUrl: `https://abc.supabase.co/storage/v1/object/public/${bucket}/${caminho}` } }),
      }),
    },
  };
  return { criar: () => cliente as unknown as SupabaseClient, chamadas };
}
const CRED = { url: 'https://abc.supabase.co', anon: 'a', servico: 's' };
const tem = (c: Chamada, metodo: string, ...args: unknown[]) => c.ops.some(([m, a]) => m === metodo && JSON.stringify(a.slice(0, args.length)) === JSON.stringify(args));

describe('pedidoDaLinha', () => {
  it('passa a linha do banco para o formato do core, que aceita', () => {
    const linha = {
      id: 'n1', numero: 7, criado_em: '2026-12-10T20:00:00.000Z', tipo: 'retirada', nome: 'Ana', telefone: '11987654321',
      endereco: null, pagamento: { forma: 'pix', trocoParaCentavos: null }, taxa_centavos: 0, de: 'qr',
      itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 }], total_visto_centavos: 5000, status: 'novo', ip: '1.2.3.4',
    };
    const p = validarPedidoOnline(pedidoDaLinha(linha));
    expect(p).toMatchObject({ id: 'n1', numero: 7, criadoEm: linha.criado_em, taxaCentavos: 0, totalVistoCentavos: 5000, de: 'qr' });
    expect(p).not.toHaveProperty('ip');
  });
});

describe('limpezaDoPedido', () => {
  it('nome, celular, endereço, troco e IP viram null; o celular vira sha256(sal || celular)', () => {
    const l = { telefone: '11987654321', celular_resumo: null, pagamento: { forma: 'dinheiro', trocoParaCentavos: 10000 } };
    expect(limpezaDoPedido(l, 'sal1')).toEqual({
      nome: null, telefone: null, endereco: null, ip: null, pagamento: { forma: 'dinheiro', trocoParaCentavos: null },
      celular_resumo: createHash('sha256').update('sal111987654321').digest('hex'),
    });
  });
  it('a observação de cada item sai; o resto do item fica', () => {
    const itens = [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, observacao: 'interfone 12, falar com Ana' }, { produtoId: 'p2', quantidade: 1, precoVistoCentavos: 900 }];
    expect(limpezaDoPedido({ telefone: null, celular_resumo: null, pagamento: {}, itens }, 's').itens).toEqual([
      { produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 }, { produtoId: 'p2', quantidade: 1, precoVistoCentavos: 900 },
    ]);
  });
  it('sem celular, mantém o resumo que já existe', () => {
    expect(limpezaDoPedido({ telefone: null, celular_resumo: 'abc', pagamento: {} }, 's').celular_resumo).toBe('abc');
  });
});

describe('tipoDoErro', () => {
  it('tabela que falta, chave errada e o resto (rede)', () => {
    expect(tipoDoErro({ code: 'PGRST205', message: "Could not find the table 'public.loja_online' in the schema cache" })).toBe('sem_tabelas');
    expect(tipoDoErro({ code: '42P01', message: 'relation does not exist' })).toBe('sem_tabelas');
    expect(tipoDoErro({ message: 'Invalid API key', status: 401 })).toBe('chave_invalida');
    expect(tipoDoErro(new TypeError('fetch failed'))).toBe('sem_internet');
    expect(tipoDoErro('qualquer coisa')).toBe('sem_internet');
  });
});

describe('ehErroDeRede', () => {
  it('nuvem, fetch, tempo esgotado e socket são de rede; o resto é local', () => {
    expect(ehErroDeRede(new ErroNuvem('sem_tabelas', 'x'))).toBe(true);
    expect(ehErroDeRede(new TypeError('fetch failed'))).toBe(true);
    expect(ehErroDeRede(new DOMException('tempo', 'TimeoutError'))).toBe(true);
    expect(ehErroDeRede(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe(true);
    expect(ehErroDeRede(new Error('SQLITE_BUSY'))).toBe(false);
    expect(ehErroDeRede(Object.assign(new Error('ENOENT: foto'), { code: 'ENOENT' }))).toBe(false);
    expect(ehErroDeRede('x')).toBe(false);
  });
});

describe('fetchComTempo', () => {
  it('toda chamada leva um sinal que aborta sozinho no tempo máximo, junto com o sinal de quem chamou', async () => {
    let sinal: AbortSignal | undefined;
    const f = fetchComTempo(async (_u, init) => { sinal = init?.signal ?? undefined; return new Response('ok'); }, 20_000);
    await f('https://abc.supabase.co/rest/v1/x');
    expect(sinal).toBeInstanceOf(AbortSignal);
    const dono = new AbortController();
    await f('https://abc.supabase.co/rest/v1/x', { signal: dono.signal });
    dono.abort();
    expect(sinal!.aborted).toBe(true);
    const curto = fetchComTempo(async (_u, init) => new Promise<Response>((_ok, ko) => init!.signal!.addEventListener('abort', () => ko(init!.signal!.reason))), 5);
    await expect(curto('https://abc.supabase.co')).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});

describe('remotoSupabase', () => {
  it('cria o cliente com o fetch de tempo máximo e sem sessão', () => {
    let opcoes: { global?: { fetch?: unknown }; auth?: unknown } = {};
    remotoSupabase(CRED, ((_u: string, _c: string, o: object) => { opcoes = o; return clienteFalso().criar(); }) as never);
    expect(opcoes.global?.fetch).toBeTypeOf('function');
    expect(opcoes.auth).toEqual({ persistSession: false, autoRefreshToken: false });
  });

  it('limparPessoais: vai de 1000 em 1000 até vir uma página incompleta', async () => {
    let buscas = 0;
    const f = clienteFalso((c) => {
      if (c.ops.some(([m]) => m === 'maybeSingle')) return { data: { sal: 'S' }, error: null };
      if (c.tabela === 'pedidos_online' && c.ops.some(([m]) => m === 'select')) {
        buscas += 1;
        const n = buscas === 1 ? 1000 : 3;
        return { data: Array.from({ length: n }, (_x, i) => ({ id: `n${buscas}-${i}`, telefone: null, celular_resumo: null, pagamento: {} })), error: null };
      }
      return { data: null, error: null };
    });
    expect(await remotoSupabase(CRED, f.criar).limparPessoais('origem', '2026-11-10T00:00:00.000Z')).toBe(1003);
    expect(buscas).toBe(2);
  });

  it('pedidosNovos: só os novos da loja, na ordem do número', async () => {
    const f = clienteFalso(() => ({ data: [{ id: 'x' }], error: null }));
    expect(await remotoSupabase(CRED, f.criar).pedidosNovos('origem')).toEqual([{ id: 'x' }]);
    const c = f.chamadas[0]!;
    expect(c.tabela).toBe('pedidos_online');
    expect(tem(c, 'eq', 'loja_id', 'origem')).toBe(true);
    expect(tem(c, 'eq', 'status', 'novo')).toBe(true);
    expect(tem(c, 'order', 'numero')).toBe(true);
  });

  it('batimento: com o sal já lá, só grava aceita_ate (nunca o sal)', async () => {
    const f = clienteFalso((c) => (c.ops.some(([m]) => m === 'maybeSingle') ? { data: { sal: 'velho' }, error: null } : { data: [{ loja_id: 'origem' }], error: null }));
    const r = remotoSupabase(CRED, f.criar);
    await r.batimento('origem', '2026-12-10T20:03:00.000Z');
    await r.batimento('origem', null);
    const escritas = f.chamadas.flatMap((c) => c.ops.filter(([m]) => m === 'update' || m === 'upsert' || m === 'insert'));
    expect(escritas).toEqual([['update', [{ aceita_ate: '2026-12-10T20:03:00.000Z' }]], ['update', [{ aceita_ate: null }]]]);
    // o sal fica guardado: lê uma vez só
    expect(f.chamadas.filter((c) => c.ops.some(([m]) => m === 'maybeSingle'))).toHaveLength(1);
  });

  it('batimento sem a linha da loja: cria com um sal novo de 16 bytes, sem trocar um que já exista', async () => {
    let sal: string | null = null;
    const f = clienteFalso((c) => {
      const up = c.ops.find(([m]) => m === 'upsert');
      if (up) { sal = (up[1][0] as { sal: string }).sal; return { data: null, error: null }; }
      if (c.ops.some(([m]) => m === 'maybeSingle')) return { data: sal ? { sal } : null, error: null };
      return { data: [{ loja_id: 'origem' }], error: null };
    });
    await remotoSupabase(CRED, f.criar).batimento('origem', null);
    expect(sal).toMatch(/^[0-9a-f]{32}$/);
    const up = f.chamadas.flatMap((c) => c.ops).find(([m]) => m === 'upsert')!;
    expect(up[1][1]).toMatchObject({ onConflict: 'loja_id', ignoreDuplicates: true });
  });

  it('enviarFoto: <id>.jpg no bucket fotos-loja, URL pública com a versão; o mesmo hash não sobe de novo', async () => {
    const f = clienteFalso();
    const r = remotoSupabase(CRED, f.criar);
    const url = await r.enviarFoto('p1', Buffer.from([0xff, 0xd8, 0xff]), 'abcdef0123456789');
    expect(url).toBe('https://abc.supabase.co/storage/v1/object/public/fotos-loja/p1.jpg?v=abcdef012345');
    expect(await r.enviarFoto('p1', Buffer.from([0xff, 0xd8, 0xff]), 'abcdef0123456789')).toBe(url);
    expect(f.chamadas.filter((c) => c.tabela === 'storage:fotos-loja')).toHaveLength(1);
    const [, args] = f.chamadas[0]!.ops[0]!;
    expect(args[0]).toBe('p1.jpg');
    expect(args[2]).toMatchObject({ upsert: true, contentType: 'image/jpeg' });
  });

  it('limparPessoais: os acabados antes da data, com os campos pessoais e o IP nulos', async () => {
    const f = clienteFalso((c) => {
      if (c.ops.some(([m]) => m === 'maybeSingle')) return { data: { sal: 'S' }, error: null };
      if (c.ops.some(([m]) => m === 'select')) {
        return { data: [{ id: 'n1', telefone: '11987654321', celular_resumo: null, pagamento: { forma: 'pix', trocoParaCentavos: null }, itens: [{ produtoId: 'p1', quantidade: 1, precoVistoCentavos: 900, observacao: 'apto 3' }] }], error: null };
      }
      return { data: null, error: null };
    });
    expect(await remotoSupabase(CRED, f.criar).limparPessoais('origem', '2026-11-10T00:00:00.000Z')).toBe(1);
    const busca = f.chamadas.find((c) => c.tabela === 'pedidos_online' && c.ops.some(([m]) => m === 'select'))!;
    // os acabados e os parados no meio do caminho (recebido, em preparo, saiu para entrega) há mais de 30 dias
    expect(tem(busca, 'in', 'status', ['finalizado', 'cancelado', 'recusado', 'recebido', 'em_preparo', 'em_entrega'])).toBe(true);
    expect(tem(busca, 'select', 'id, telefone, celular_resumo, pagamento, itens')).toBe(true);
    expect(tem(busca, 'lt', 'atualizado_em', '2026-11-10T00:00:00.000Z')).toBe(true);
    const upd = f.chamadas.find((c) => c.tabela === 'pedidos_online' && c.ops.some(([m]) => m === 'update'))!;
    expect(upd.ops[0]![1][0]).toMatchObject({ nome: null, telefone: null, endereco: null, ip: null, itens: [{ produtoId: 'p1', quantidade: 1, precoVistoCentavos: 900 }] });
    expect(tem(upd, 'eq', 'id', 'n1')).toBe(true);
  });

  it('o erro do Supabase vira o tipo certo', async () => {
    const f = clienteFalso(() => ({ data: null, error: { code: 'PGRST205', message: 'schema cache' }, status: 404 }));
    expect(await remotoSupabase(CRED, f.criar).conferir()).toBe('sem_tabelas');
    await expect(remotoSupabase(CRED, f.criar).pedidosNovos('origem')).rejects.toMatchObject({ tipo: 'sem_tabelas' });
    // erro em forma de Error (o do Storage): a mensagem conta mesmo não sendo enumerável
    const g = clienteFalso(() => ({ data: null, error: Object.assign(new Error('Invalid API key'), { statusCode: '403' }) }));
    expect(await remotoSupabase(CRED, g.criar).conferir()).toBe('chave_invalida');
  });
});
