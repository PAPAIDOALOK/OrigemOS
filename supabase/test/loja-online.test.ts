import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { taxaDeEntrega } from '../../packages/core/src/lojaOnline/entrega';
import type { EntregaConfig } from '../../packages/core/src/minhaLoja/config';
import { comoPapel, definirCabecalhos, prepararBanco, SQL_0009 } from './preparar';

const pino = { lat: -23.55, lng: -46.63 };
// 1 grau de latitude = 111,19 km (como nos testes da Tarefa 1)
const a = (km: number) => ({ lat: pino.lat + km / 111.19, lng: pino.lng });

const entregaFaixa: EntregaConfig = {
  modo: 'faixa', faixas: [{ ateKm: 5, taxaCentavos: 900 }, { ateKm: 2, taxaCentavos: 500 }], fixaCentavos: 0, porKmCentavos: 0,
  mostrarNaLojaOnline: true, raioKm: 5, pino, taxaDefinida: true,
};
const entregaFixaKm: EntregaConfig = { ...entregaFaixa, modo: 'fixa_km', faixas: [], fixaCentavos: 300, porKmCentavos: 150 };

const dadosBase = (parcial: Record<string, unknown> = {}) => ({
  loja: { nome: 'Origem Porções', endereco: 'Rua das Flores, 10' },
  cardapio: { categorias: [] },
  precos: { p1: 2500, p2: 1000, p3: 500 },
  esgotados: ['p3'],
  pedidoMinimoCentavos: 3000,
  entrega: entregaFaixa,
  retirada: true,
  tema: null,
  horarioTexto: 'Aberto até 23:00',
  ...parcial,
});

const pedido = (parcial: Record<string, unknown> = {}) => ({
  tipo: 'retirada', nome: 'Ana', telefone: '11912345678', endereco: null,
  pagamento: { forma: 'pix', trocoParaCentavos: null },
  itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 }],
  totalVistoCentavos: 5000, de: 'whatsapp',
  ...parcial,
});

const endereco = (ponto: { lat: number; lng: number }) => ({
  cep: '01310100', rua: 'Av. Paulista', numero: '1000', complemento: 'ap 12', bairro: 'Bela Vista', cidade: 'São Paulo',
  referencia: 'perto do metrô', ...ponto,
});

let db: PGlite;

async function publicar(loja: string, dados: unknown, aberta = true): Promise<void> {
  await db.query(
    `insert into cardapio_publicado (loja_id, versao, dados, publicado_em) values ($1, 'v1', $2, now())
     on conflict (loja_id) do update set dados = excluded.dados`, [loja, JSON.stringify(dados)]);
  await db.query(
    `insert into loja_online (loja_id, aceita_ate) values ($1, case when $2 then now() + interval '3 minutes' end)
     on conflict (loja_id) do update set aceita_ate = excluded.aceita_ate`, [loja, aberta]);
}

/** Chama uma função pública como o site (papel anon). */
async function rpc<T = unknown>(sql: string, params: unknown[]): Promise<T> {
  return comoPapel(db, 'anon', async () => {
    const r = await db.query<{ r: T }>(`select ${sql} as r`, params);
    return r.rows[0]!.r;
  });
}
const fazerPedido = (p: unknown, loja = 'origem') =>
  rpc<{ numero: number; codigo: string }>('fazer_pedido($1, $2::jsonb)', [loja, JSON.stringify(p)]);

beforeAll(async () => { db = await prepararBanco(); }, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec('truncate pedidos_online, visitas_online, cardapio_publicado, loja_online, contador_pedidos_online');
  await definirCabecalhos(db, null);
  await publicar('origem', dadosBase());
});

describe('0009: o que o público alcança', () => {
  const tabelas = ['pedidos_online', 'loja_online', 'cardapio_publicado', 'visitas_online', 'contador_pedidos_online'];

  it.each(tabelas)('anon e authenticated não leem %s direto', async (t) => {
    await fazerPedido(pedido());
    for (const papel of ['anon', 'authenticated'] as const) {
      const linhas = await comoPapel(db, papel, () => db.query(`select * from ${t}`).then((r) => r.rows.length, () => 0));
      expect(linhas).toBe(0);
    }
  });

  it.each(tabelas)('anon não insere nem muda %s', async (t) => {
    await comoPapel(db, 'anon', async () => {
      await expect(db.query(`insert into ${t} (loja_id) values ('x')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`update ${t} set loja_id = 'x'`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`delete from ${t}`)).rejects.toThrow(/permission denied/);
    });
    const { rows } = await db.query<{ n: number }>(`select count(*)::int n from loja_online`);
    expect(rows[0]!.n).toBe(1);
  });

  it('a service_role lê e escreve as tabelas (ignora o RLS)', async () => {
    await fazerPedido(pedido());
    await comoPapel(db, 'service_role', async () => {
      expect((await db.query('select * from pedidos_online')).rows).toHaveLength(1);
      await db.query(`update pedidos_online set status = 'recebido'`);
      await db.query(`update loja_online set aceita_ate = null`);
    });
  });

  it('anon não chama as funções internas', async () => {
    const { rows } = await db.query<{ nome: string; sig: string }>(
      `select p.proname nome, p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like '\\_lo\\_%'`);
    expect(rows.length).toBeGreaterThan(3);
    for (const { sig } of rows) {
      const pode = await db.query<{ ok: boolean }>(`select has_function_privilege('anon', $1, 'execute') ok`, [sig]);
      expect(pode.rows[0]!.ok, sig).toBe(false);
    }
  });

  it('as 4 funções públicas são security definer com search_path fixo e anon pode chamá-las', async () => {
    const { rows } = await db.query<{ nome: string; definer: boolean; config: string[] | null; anon: boolean }>(
      `select p.proname nome, p.prosecdef definer, p.proconfig config, has_function_privilege('anon', p.oid, 'execute') anon
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('cardapio_online','fazer_pedido','status_pedido','contar_visita')`);
    expect(rows.map((r) => r.nome).sort()).toEqual(['cardapio_online', 'contar_visita', 'fazer_pedido', 'status_pedido']);
    for (const r of rows) {
      expect(r.definer, r.nome).toBe(true);
      expect(r.config, r.nome).toContain('search_path=public, pg_temp');
      expect(r.anon, r.nome).toBe(true);
    }
  });

  it('todas as funções da 0009 fixam o search_path', async () => {
    const { rows } = await db.query<{ nome: string; config: string[] | null }>(
      `select p.proname nome, p.proconfig config from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'`);
    for (const r of rows) expect(r.config, r.nome).toContain('search_path=public, pg_temp');
  });

  it('a 0009 pode ser colada de novo sem erro e sem perder dados', async () => {
    await fazerPedido(pedido());
    await db.exec(SQL_0009);
    const { rows } = await db.query<{ n: number }>('select count(*)::int n from pedidos_online');
    expect(rows[0]!.n).toBe(1);
  });

  it('o bucket fotos-loja é público e só ele é lido pelo anon', async () => {
    const b = await db.query<{ public: boolean }>(`select public from storage.buckets where id = 'fotos-loja'`);
    expect(b.rows[0]!.public).toBe(true);
    await db.exec(`insert into storage.buckets (id, name) values ('privado', 'privado');
      insert into storage.objects (bucket_id, name) values ('fotos-loja', 'p1.jpg'), ('privado', 'segredo.txt');`);
    const nomes = await comoPapel(db, 'anon', () => db.query<{ name: string }>('select name from storage.objects'));
    expect(nomes.rows.map((r) => r.name)).toEqual(['p1.jpg']);
    await comoPapel(db, 'anon', async () => {
      await expect(db.query(`insert into storage.objects (bucket_id, name) values ('fotos-loja', 'x.jpg')`)).rejects.toThrow();
    });
  });
});

describe('cardapio_online', () => {
  it('devolve os dados publicados e aberto:true com aceita_ate no futuro', async () => {
    const r = await rpc<Record<string, unknown>>('cardapio_online($1)', ['origem']);
    expect(r).toMatchObject({ loja: { nome: 'Origem Porções' }, precos: { p1: 2500 }, esgotados: ['p3'], aberto: true });
  });

  it('aberto:false com aceita_ate nulo', async () => {
    await publicar('origem', dadosBase(), false);
    expect(await rpc('cardapio_online($1)', ['origem'])).toMatchObject({ aberto: false });
  });

  it('aberto:false com aceita_ate que já passou', async () => {
    await db.exec(`update loja_online set aceita_ate = now() - interval '1 second'`);
    expect(await rpc('cardapio_online($1)', ['origem'])).toMatchObject({ aberto: false });
  });

  it('o aberto do banco vale mais que um "aberto" dentro dos dados', async () => {
    await publicar('origem', dadosBase({ aberto: true }), false);
    expect(await rpc('cardapio_online($1)', ['origem'])).toMatchObject({ aberto: false });
  });

  it('loja sem cardápio publicado devolve null', async () => {
    expect(await rpc('cardapio_online($1)', ['nenhuma'])).toBeNull();
  });
});

describe('fazer_pedido: recusas', () => {
  it('loja fechada (aceita_ate nulo, passado ou loja sem linha)', async () => {
    await publicar('origem', dadosBase(), false);
    await expect(fazerPedido(pedido())).rejects.toThrow('Loja fechada agora');
    await db.exec(`update loja_online set aceita_ate = now() - interval '1 second'`);
    await expect(fazerPedido(pedido())).rejects.toThrow('Loja fechada agora');
    await expect(fazerPedido(pedido(), 'nenhuma')).rejects.toThrow('Loja fechada agora');
  });

  it('item fora do publicado ou esgotado', async () => {
    await expect(fazerPedido(pedido({ itens: [{ produtoId: 'p9', quantidade: 2, precoVistoCentavos: 2500 }] })))
      .rejects.toThrow('Um item não está mais disponível');
    await expect(fazerPedido(pedido({
      itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 }, { produtoId: 'p3', quantidade: 1, precoVistoCentavos: 500 }],
    }))).rejects.toThrow('Um item não está mais disponível');
  });

  it('precoVisto acima do publicado (acréscimo, combo, sabores) passa: quem confere o preço é o caixa', async () => {
    const r = await fazerPedido(pedido({ itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 3000, escolhas: { g1: ['grande'] } }], totalVistoCentavos: 6000 }));
    const { rows } = await db.query<{ itens: unknown }>('select itens from pedidos_online where codigo = $1', [r.codigo]);
    expect(rows[0]!.itens).toEqual([{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 3000, escolhas: { g1: ['grande'] } }]);
    // abaixo do publicado também não é a nuvem que recusa
    await fazerPedido(pedido({ itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 1 }] }));
  });

  it('precoVisto ausente, negativo, quebrado ou texto', async () => {
    for (const precoVistoCentavos of [undefined, -1, 2500.5, '2500', null]) {
      const item: Record<string, unknown> = { produtoId: 'p1', quantidade: 2 };
      if (precoVistoCentavos !== undefined) item['precoVistoCentavos'] = precoVistoCentavos;
      await expect(fazerPedido(pedido({ itens: [item] })), String(precoVistoCentavos)).rejects.toThrow('Pedido inválido');
    }
  });

  it('a mesma chave devolve o pedido já gravado, sem gastar número nem contar no limite', async () => {
    const chave = '0b6f3c1e-2d4a-4f5b-9c8d-7e6f5a4b3c2d';
    const primeiro = await fazerPedido(pedido({ chave }));
    const deNovo = await fazerPedido(pedido({ chave }));
    expect(deNovo).toEqual(primeiro);
    // mesmo com a loja fechada no meio
    await publicar('origem', dadosBase(), false);
    expect(await fazerPedido(pedido({ chave }))).toEqual(primeiro);
    await publicar('origem', dadosBase());
    const { rows } = await db.query<{ n: number }>('select count(*)::int as n from pedidos_online');
    expect(rows[0]!.n).toBe(1);
    // as repetições não contam: ainda cabem 4 pedidos deste celular na hora
    for (let i = 0; i < 4; i++) await fazerPedido(pedido({ chave: `0b6f3c1e-2d4a-4f5b-9c8d-7e6f5a4b3c3${i}` }));
    await expect(fazerPedido(pedido())).rejects.toThrow('Muitos pedidos deste celular. Tente mais tarde');
    // o número seguinte não pulou
    const numeros = (await db.query<{ numero: number }>('select numero from pedidos_online order by numero')).rows.map((x) => x.numero);
    expect(numeros).toEqual([1, 2, 3, 4, 5]);
  });

  it('chave que não é uuid', async () => {
    for (const chave of ['abc', 123, '0b6f3c1e2d4a4f5b9c8d7e6f5a4b3c2d0', { a: 1 }]) {
      await expect(fazerPedido(pedido({ chave })), String(chave)).rejects.toThrow('Pedido inválido');
    }
    // sem chave (ou null) continua valendo
    await fazerPedido(pedido({ chave: null }));
  });

  it('31 unidades, 999 unidades, 0 unidades ou meia unidade', async () => {
    for (const quantidade of [31, 999, 0, 1.5, '2']) {
      await expect(fazerPedido(pedido({ itens: [{ produtoId: 'p1', quantidade, precoVistoCentavos: 2500 }] })), String(quantidade))
        .rejects.toThrow('Pedido inválido');
    }
  });

  it('formato e limites inválidos', async () => {
    const invalidos: Record<string, unknown>[] = [
      { tipo: 'mesa' },
      { nome: '' }, { nome: '   ' }, { nome: ' 　﻿ ' }, { nome: 'x'.repeat(61) }, { nome: '😀'.repeat(31) }, { nome: 5 },
      { telefone: '1191234567' + '89' }, { telefone: '119123456' }, { telefone: '(11)912345678' }, { telefone: 11912345678 },
      { itens: [] }, { itens: 'p1' },
      { itens: Array.from({ length: 41 }, () => ({ produtoId: 'p2', quantidade: 1, precoVistoCentavos: 1000 })) },
      { itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, observacao: 'x'.repeat(141) }] },
      { itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, observacao: null }] },
      { itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, sabores: 'calabresa' }] },
      { itens: [{ produtoId: '', quantidade: 2, precoVistoCentavos: 2500 }] },
      { itens: ['p1'] },
      { pagamento: { forma: 'boleto', trocoParaCentavos: null } },
      { pagamento: { forma: 'pix', trocoParaCentavos: 10000 } },
      { pagamento: { forma: 'dinheiro', trocoParaCentavos: 4999 } },
      { pagamento: null },
      { totalVistoCentavos: -1 }, { totalVistoCentavos: 10.5 },
      { de: 'x'.repeat(61) },
      // a retirada não leva endereço
      { endereco: endereco(a(1)) },
      // a entrega precisa do endereço completo
      { tipo: 'entrega' },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), cep: '0131010' } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), rua: '' } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), numero: '12345678901' } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), complemento: 'x'.repeat(61) } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), referencia: 'x'.repeat(101) } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), bairro: 'x'.repeat(81) } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), lat: 91 } },
      { tipo: 'entrega', endereco: { ...endereco(a(1)), lng: '-46.63' } },
    ];
    for (const parcial of invalidos) {
      await expect(fazerPedido(pedido(parcial)), JSON.stringify(parcial).slice(0, 120)).rejects.toThrow('Pedido inválido');
    }
    for (const p of [null, [], 'oi', 1]) {
      await expect(rpc('fazer_pedido($1, $2::jsonb)', ['origem', JSON.stringify(p)]), String(p)).rejects.toThrow('Pedido inválido');
    }
  });

  it('pedido maior que 64 KB', async () => {
    const enorme = pedido({ itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, escolhas: { lixo: 'x'.repeat(70_000) } }] });
    await expect(fazerPedido(enorme)).rejects.toThrow('Pedido inválido');
  });

  it('entrega desligada (sem "mostrar na loja online" ou sem taxa definida), mesmo com pino e faixas', async () => {
    const entrega = pedido({ tipo: 'entrega', endereco: endereco(a(1)) });
    await publicar('origem', dadosBase({ entrega: { ...entregaFaixa, mostrarNaLojaOnline: false } }));
    await expect(fazerPedido(entrega)).rejects.toThrow('Pedido inválido');
    await publicar('origem', dadosBase({ entrega: { ...entregaFaixa, taxaDefinida: false } }));
    await expect(fazerPedido(entrega)).rejects.toThrow('Pedido inválido');
    await publicar('origem', dadosBase({ entrega: { ...entregaFaixa, mostrarNaLojaOnline: undefined } }));
    await expect(fazerPedido(entrega)).rejects.toThrow('Pedido inválido');
  });

  it('coordenadas enormes ou minúsculas não estouram o double: Pedido inválido ou zero', async () => {
    const cru = (lat: string, lng: string) =>
      JSON.stringify(pedido({ tipo: 'entrega', endereco: endereco({ lat: 111, lng: 222 }) })).replace('111', lat).replace('222', lng);
    for (const [lat, lng] of [['1e400', '-46.63'], ['-23.55', '-1e400'], ['1e308', '-46.63']]) {
      await expect(rpc('fazer_pedido($1, $2::jsonb)', ['origem', cru(lat!, lng!)]), `${lat} ${lng}`).rejects.toThrow('Pedido inválido');
    }
    // 1e-400 vira 0: um ponto válido (aqui longe do pino, fora da área), sem erro do Postgres
    await expect(rpc('fazer_pedido($1, $2::jsonb)', ['origem', cru('1e-400', '-46.63')])).rejects.toThrow('Fora da área de entrega');
    await publicar('origem', dadosBase({ entrega: { ...entregaFaixa, pino: { lat: 0, lng: 0 } } }));
    const r = await rpc<{ codigo: string }>('fazer_pedido($1, $2::jsonb)', ['origem', cru('1e-400', '-1e-400')]);
    const { rows } = await db.query<{ endereco: { lat: number; lng: number }; taxa_centavos: number }>(
      'select endereco, taxa_centavos from pedidos_online where codigo = $1', [r.codigo]);
    expect(rows[0]).toMatchObject({ endereco: { lat: 0, lng: 0 }, taxa_centavos: 500 });
  });

  it('retirada com a retirada desligada', async () => {
    await publicar('origem', dadosBase({ retirada: false }));
    await expect(fazerPedido(pedido())).rejects.toThrow('Pedido inválido');
  });

  it('abaixo do mínimo, com o valor em reais', async () => {
    await expect(fazerPedido(pedido({ itens: [{ produtoId: 'p2', quantidade: 2, precoVistoCentavos: 1000 }], totalVistoCentavos: 2000 })))
      .rejects.toThrow('Pedido mínimo R$ 30,00');
    await publicar('origem', dadosBase({ pedidoMinimoCentavos: 123456 }));
    await expect(fazerPedido(pedido())).rejects.toThrow('Pedido mínimo R$ 1.234,56');
  });

  it('fora do raio, além da última faixa ou sem pino', async () => {
    const entrega = (ponto: { lat: number; lng: number }) => pedido({ tipo: 'entrega', endereco: endereco(ponto) });
    await expect(fazerPedido(entrega(a(6)))).rejects.toThrow('Fora da área de entrega');
    await publicar('origem', dadosBase({ entrega: { ...entregaFaixa, raioKm: 10 } }));
    await expect(fazerPedido(entrega(a(6)))).rejects.toThrow('Fora da área de entrega');
    await publicar('origem', dadosBase({ entrega: { ...entregaFaixa, pino: null } }));
    await expect(fazerPedido(entrega(a(1)))).rejects.toThrow('Fora da área de entrega');
    await publicar('origem', dadosBase({ entrega: { ...entregaFixaKm, raioKm: 5 } }));
    await expect(fazerPedido(entrega(a(5.5)))).rejects.toThrow('Fora da área de entrega');
  });

  it('6º pedido do mesmo celular na hora', async () => {
    for (let i = 0; i < 5; i++) await fazerPedido(pedido());
    await expect(fazerPedido(pedido())).rejects.toThrow('Muitos pedidos deste celular. Tente mais tarde');
    // outro celular ainda pede
    await fazerPedido(pedido({ telefone: '11999990000' }));
    // pedidos de mais de 1 hora atrás não contam
    await db.exec(`update pedidos_online set criado_em = now() - interval '61 minutes'`);
    await fazerPedido(pedido());
  });

  it('11º da mesma conexão (x-forwarded-for) na hora', async () => {
    await definirCabecalhos(db, { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' });
    for (let i = 0; i < 10; i++) await fazerPedido(pedido({ telefone: `1191234560${i}` }));
    await expect(fazerPedido(pedido({ telefone: '11999990000' }))).rejects.toThrow('Muitos pedidos desta conexão. Tente mais tarde');
    await definirCabecalhos(db, { 'x-forwarded-for': '5.6.7.8' });
    await fazerPedido(pedido({ telefone: '11999990000' }));
  });

  it('sem o cabeçalho, ou com um cabeçalho estragado, vale só o resto', async () => {
    await db.query(`select set_config('request.headers', 'não é json', false)`);
    for (let i = 0; i < 11; i++) await fazerPedido(pedido({ telefone: `119123456${String(i).padStart(2, '0')}` }));
  });

  it('61º pedido da loja na hora', async () => {
    for (let i = 0; i < 60; i++) await fazerPedido(pedido({ telefone: `119${String(i).padStart(8, '0')}` }));
    await expect(fazerPedido(pedido({ telefone: '11999990000' }))).rejects.toThrow('Muitos pedidos agora. Tente mais tarde');
  }, 60_000);

  it('uma recusa não grava nada nem gasta número', async () => {
    await expect(fazerPedido(pedido({ itens: [{ produtoId: 'p9', quantidade: 1, precoVistoCentavos: 1 }] }))).rejects.toThrow();
    const { numero } = await fazerPedido(pedido());
    expect(numero).toBe(1);
    const { rows } = await db.query<{ n: number }>('select count(*)::int n from pedidos_online');
    expect(rows[0]!.n).toBe(1);
  });
});

describe('fazer_pedido: aceito', () => {
  it('devolve número sequencial por loja (começando em 1) e código de 32 hex; grava como novo', async () => {
    await definirCabecalhos(db, { 'x-forwarded-for': '1.2.3.4' });
    await publicar('outra', dadosBase());
    const r1 = await fazerPedido(pedido());
    const r2 = await fazerPedido(pedido({ telefone: '11999990000' }));
    const r3 = await fazerPedido(pedido(), 'outra');
    expect([r1.numero, r2.numero, r3.numero]).toEqual([1, 2, 1]);
    for (const r of [r1, r2, r3]) expect(r.codigo).toMatch(/^[0-9a-f]{32}$/);
    expect(new Set([r1.codigo, r2.codigo, r3.codigo]).size).toBe(3);
    expect(Object.keys(r1).sort()).toEqual(['codigo', 'numero']);

    const { rows } = await db.query<Record<string, unknown>>(`select * from pedidos_online where codigo = $1`, [r1.codigo]);
    expect(rows[0]).toMatchObject({
      loja_id: 'origem', numero: 1, tipo: 'retirada', nome: 'Ana', telefone: '11912345678', endereco: null, status: 'novo',
      taxa_centavos: 0, total_visto_centavos: 5000, de: 'whatsapp', ip: '1.2.3.4',
      pagamento: { forma: 'pix', trocoParaCentavos: null },
      itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 }],
    });
  });

  it('guarda as escolhas e a observação do item, e não guarda chaves estranhas', async () => {
    const item = {
      produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, observacao: 'sem cebola',
      escolhas: [{ grupoId: 'g', opcaoId: 'o' }], sabores: ['a', 'b'], escolhasCombo: { x: 1 }, removidos: ['cebola'], lixo: 'x',
    };
    const { codigo } = await fazerPedido({ ...pedido({ itens: [item] }), lixo: 'y' });
    const { rows } = await db.query<{ itens: unknown[] }>(`select itens from pedidos_online where codigo = $1`, [codigo]);
    const { lixo: _, ...semLixo } = item;
    expect(rows[0]!.itens).toEqual([semLixo]);
  });

  it('a taxa calculada no banco confere com taxaDeEntrega do core', async () => {
    const casos: [EntregaConfig, number][] = [
      [entregaFaixa, 1], [entregaFaixa, 3], [entregaFaixa, 2], [entregaFaixa, 0],
      [entregaFixaKm, 2.4], [entregaFixaKm, 0.1], [entregaFixaKm, 4.99], [entregaFixaKm, 3.3333],
    ];
    let n = 0;
    for (const [config, km] of casos) {
      await publicar('origem', dadosBase({ entrega: config }));
      const ponto = a(km);
      const esperado = taxaDeEntrega(config, ponto);
      if (!('taxaCentavos' in esperado)) throw new Error(`caso fora: ${km}`);
      const { codigo } = await fazerPedido(pedido({
        tipo: 'entrega', endereco: endereco(ponto), telefone: `1190000000${n++}`,
        pagamento: { forma: 'dinheiro', trocoParaCentavos: 10000 },
      }));
      const { rows } = await db.query<{ taxa_centavos: number }>(`select taxa_centavos from pedidos_online where codigo = $1`, [codigo]);
      expect(rows[0]!.taxa_centavos, `${config.modo} ${km} km`).toBe(esperado.taxaCentavos);
    }
    // os números dos testes da Tarefa 1
    expect(taxaDeEntrega(entregaFaixa, a(1))).toEqual({ taxaCentavos: 500 });
    expect(taxaDeEntrega(entregaFaixa, a(3))).toEqual({ taxaCentavos: 900 });
    expect(taxaDeEntrega(entregaFixaKm, a(2.4))).toEqual({ taxaCentavos: 660 });
  });

  it('entrega grava o endereço só com os campos conhecidos', async () => {
    const { codigo } = await fazerPedido(pedido({ tipo: 'entrega', endereco: { ...endereco(a(1)), extra: 'x' } }));
    const { rows } = await db.query<{ endereco: unknown; taxa_centavos: number }>(
      `select endereco, taxa_centavos from pedidos_online where codigo = $1`, [codigo]);
    expect(rows[0]).toEqual({ endereco: endereco(a(1)), taxa_centavos: 500 });
  });

  it('o troco conta a taxa: precisa ser ao menos itens + taxa', async () => {
    const entrega = (troco: number) => pedido({
      tipo: 'entrega', endereco: endereco(a(1)), pagamento: { forma: 'dinheiro', trocoParaCentavos: troco },
    });
    await expect(fazerPedido(entrega(5499))).rejects.toThrow('Pedido inválido');
    await fazerPedido(entrega(5500));
  });

  it('o pedido mínimo é pela soma dos preços publicados (não pelo total visto)', async () => {
    await fazerPedido(pedido({ totalVistoCentavos: 0 }));
    await expect(fazerPedido(pedido({
      telefone: '11999990000', itens: [{ produtoId: 'p2', quantidade: 2, precoVistoCentavos: 1000 }], totalVistoCentavos: 999999,
    }))).rejects.toThrow('Pedido mínimo R$ 30,00');
  });
});

describe('status_pedido', () => {
  it('com o código certo devolve o status e o resumo, sem telefone, endereço nem nome', async () => {
    const { codigo } = await fazerPedido(pedido({
      tipo: 'entrega', endereco: endereco(a(1)), pagamento: { forma: 'dinheiro', trocoParaCentavos: 10000 },
      itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500, observacao: 'interfone 12' }],
    }));
    const r = await rpc<Record<string, unknown>>('status_pedido($1)', [codigo]);
    expect(r).toMatchObject({
      numero: 1, status: 'novo', tipo: 'entrega', totalVistoCentavos: 5000, taxaCentavos: 500,
      pagamento: { forma: 'dinheiro', trocoParaCentavos: 10000 },
      itens: [{ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 }],
    });
    expect(Object.keys(r).sort()).toEqual(
      ['criadoEm', 'itens', 'motivo', 'numero', 'pagamento', 'status', 'taxaCentavos', 'tipo', 'totalVistoCentavos']);
    const texto = JSON.stringify(r);
    for (const proibido of ['telefone', 'endereco', 'nome', '11912345678', 'Paulista', '01310100', 'Ana', 'interfone', 'whatsapp', codigo]) {
      expect(texto).not.toContain(proibido);
    }
  });

  it('mostra o motivo de um pedido recusado', async () => {
    const { codigo } = await fazerPedido(pedido());
    await db.query(`update pedidos_online set status = 'recusado', motivo = 'Produto esgotado'`);
    expect(await rpc('status_pedido($1)', [codigo])).toMatchObject({ status: 'recusado', motivo: 'Produto esgotado' });
  });

  it('com o código errado, só o número ou vazio devolve null', async () => {
    const { codigo } = await fazerPedido(pedido());
    for (const c of ['1', '', '0'.repeat(32), codigo.toUpperCase(), `${codigo} `, `${codigo.slice(0, 31)}%`, null]) {
      expect(await rpc('status_pedido($1)', [c]), String(c)).toBeNull();
    }
  });
});

describe('contar_visita', () => {
  const visitas = async () =>
    (await db.query<{ loja_id: string; visitante: string; de: string }>('select loja_id, visitante, de from visitas_online order by visitante')).rows;

  it('repetida no mesmo dia e com o mesmo visitante conta 1', async () => {
    for (let i = 0; i < 3; i++) await rpc('contar_visita($1, $2, $3)', ['origem', 'visitante-aaaa-1111', 'whatsapp']);
    await rpc('contar_visita($1, $2, $3)', ['origem', 'visitante-bbbb-2222', null]);
    expect(await visitas()).toEqual([
      { loja_id: 'origem', visitante: 'visitante-aaaa-1111', de: 'whatsapp' },
      { loja_id: 'origem', visitante: 'visitante-bbbb-2222', de: 'direto' },
    ]);
  });

  it('ignora loja sem cardápio publicado e visitante fora do formato', async () => {
    await rpc('contar_visita($1, $2, $3)', ['nenhuma', 'visitante-aaaa-1111', 'qr']);
    await rpc('contar_visita($1, $2, $3)', ['origem', 'x', 'qr']);
    await rpc('contar_visita($1, $2, $3)', ['origem', 'a'.repeat(65), 'qr']);
    await rpc('contar_visita($1, $2, $3)', ['origem', "'; drop table x; --", 'qr']);
    expect(await visitas()).toEqual([]);
  });

  it('corta a origem em 60 letras', async () => {
    await rpc('contar_visita($1, $2, $3)', ['origem', 'visitante-aaaa-1111', 'x'.repeat(200)]);
    expect((await visitas())[0]!.de).toBe('x'.repeat(60));
  });
});
