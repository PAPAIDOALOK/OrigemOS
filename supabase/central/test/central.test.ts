import { createHash } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { comoPapel, definirEmail, definirHoje, prepararCentral, SQL_CENTRAL } from './preparar';

const DONO = 'dono@origem.test';
// o "hoje" da central nos testes (fixo, para as contas de data não dependerem do dia em que o teste roda)
const HOJE = '2026-12-15';
const IP = '1.1.1.1';
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const RE_CODIGO = /^ORIG-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;

let db: PGlite;

const TABELAS = ['donos', 'planos', 'config', 'lojas_clientes', 'aparelhos', 'pagamentos', 'correcoes'];

/** Roda uma consulta como o dono logado (authenticated com o e-mail dele). */
async function comoDono<T = Record<string, unknown>>(sql: string, params: unknown[] = [], email: string | null = DONO): Promise<T[]> {
  await definirEmail(db, email);
  try {
    return await comoPapel(db, 'authenticated', async () => (await db.query<T>(sql, params)).rows);
  } finally {
    await definirEmail(db, null);
  }
}

const umValor = async <T>(sql: string, params: unknown[] = []): Promise<T> =>
  (await comoDono<{ r: T }>(`select ${sql} as r`, params))[0]!.r;

/** Consulta como o superusuário (o "dono do banco", fora da API). */
const direto = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

const pagoAte = async (loja: string) =>
  (await direto<{ d: string | null }>(`select to_char(pago_ate, 'YYYY-MM-DD') as d from lojas_clientes where id = $1`, [loja]))[0]!.d;

async function novaLoja(nome = 'Bar do Zé', plano = 'giro', dias = 7): Promise<{ loja_id: string; codigo: string }> {
  return umValor(`nova_loja($1, $2, $3)`, [nome, plano, dias]);
}

/** Chama uma função das Edge Functions como a service role. */
async function comoServico<T>(sql: string, params: unknown[]): Promise<T> {
  return comoPapel(db, 'service_role', async () => (await db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0]!.r);
}

beforeAll(async () => {
  db = await prepararCentral();
}, 60_000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await definirEmail(db, null);
  await definirHoje(db, HOJE);
  await db.exec(`
    truncate ativacao_falhas, donos, planos, lojas_clientes, aparelhos, pagamentos, correcoes cascade;
    update config set whatsapp_vendas = '', implementacao = null;
    insert into donos (email) values ('${DONO}');
    insert into planos (id, nome, ordem, preco_mensal, preco_semestral, preco_anual, frase, itens, mais_escolhido) values
      ('balcao', 'Balcão', 1, 4900, 25000, 45000, 'Para começar', '["PDV"]', false),
      ('giro', 'Giro', 2, 9900, 50000, 90000, 'Para girar', '["PDV","Relatórios"]', true);
  `);
});

describe('central: o que o público (anon) alcança', () => {
  it.each(TABELAS)('anon não lê %s', async (t) => {
    await novaLoja();
    const linhas = await comoPapel(db, 'anon', () => db.query(`select * from ${t}`).then((r) => r.rows.length, () => 0));
    expect(linhas).toBe(0);
  });

  it.each([
    [`nova_loja('X', 'giro', 7)`],
    [`novo_codigo(gen_random_uuid())`],
    [`registrar_pagamento(gen_random_uuid(), 100, 'mensal', current_date)`],
    [`corrigir_pago_ate(gen_random_uuid(), current_date, 'erro')`],
    [`bloquear(gen_random_uuid())`],
    [`liberar(gen_random_uuid())`],
    [`vitalicia(gen_random_uuid(), true)`],
    [`_ativar('x', 'caixa', 'y', 'ip')`],
    [`_licenca_da_loja('y', '1.0')`],
    [`_desfazer_aparelho('y')`],
  ])('anon não chama %s', async (chamada) => {
    await expect(comoPapel(db, 'anon', () => db.query(`select ${chamada}`))).rejects.toThrow();
  });

  it('um authenticated que não está em donos não lê nada e não chama as funções do dono', async () => {
    await novaLoja();
    for (const t of TABELAS) {
      const linhas = await comoDono(`select * from ${t}`, [], 'outro@loja.test').then((r) => r.length, () => 0);
      expect(linhas, t).toBe(0);
    }
    await expect(comoDono(`select nova_loja('X', 'giro', 7)`, [], 'outro@loja.test')).rejects.toThrow('Acesso negado');
    await expect(comoDono(`select nova_loja('X', 'giro', 7)`, [], null)).rejects.toThrow('Acesso negado');
  });

  it('ninguém da API (nem o dono) lê as falhas de ativação', async () => {
    await comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256('ORIG-AAAA-AAAA'), sha256('t'), IP]);
    for (const papel of ['anon', 'authenticated'] as const) {
      await expect(comoPapel(db, papel, () => db.query(`select * from ativacao_falhas`))).rejects.toThrow();
    }
    await expect(comoDono(`select * from ativacao_falhas`)).rejects.toThrow();
  });

  it('authenticated (nem o dono) não chama as funções das Edge Functions', async () => {
    await expect(comoDono(`select _desfazer_aparelho('y')`)).rejects.toThrow();
    await expect(comoDono(`select _ativar('x', 'caixa', 'y', 'ip')`)).rejects.toThrow();
    await expect(comoDono(`select _licenca_da_loja('y', '1.0')`)).rejects.toThrow();
  });
});

describe('central: o dono', () => {
  it('o SQL roda de novo sem erro e sem perder dados', async () => {
    const { loja_id } = await novaLoja();
    await db.exec(SQL_CENTRAL);
    expect(await direto(`select id from lojas_clientes`)).toEqual([{ id: loja_id }]);
    expect(await direto(`select count(*)::int as n from config`)).toEqual([{ n: 1 }]);
    await expect(comoPapel(db, 'anon', () => db.query(`select * from lojas_clientes`))).rejects.toThrow();
  });

  it('lê todas as tabelas', async () => {
    await novaLoja();
    for (const t of TABELAS) await expect(comoDono(`select * from ${t}`)).resolves.toBeDefined();
    expect(await comoDono(`select email from donos`)).toEqual([{ email: DONO }]);
  });

  it('nova_loja devolve o código ORIG-XXXX-XXXX uma vez; a tabela guarda só o sha256 e o teste_ate', async () => {
    const { loja_id, codigo } = await novaLoja('Bar do Zé', 'giro', 7);
    expect(codigo).toMatch(RE_CODIGO);
    const [l] = await direto<Record<string, unknown>>(`select *, to_char(teste_ate, 'YYYY-MM-DD') as teste from lojas_clientes where id = $1`, [loja_id]);
    expect(l!.codigo_hash).toBe(sha256(codigo));
    expect(l!.teste).toBe('2026-12-22');
    expect(l!.pago_ate).toBeNull();
    expect(JSON.stringify(l)).not.toContain(codigo);
    // nenhuma coluna de nenhuma tabela guarda o código
    const tudo = await direto(`select row_to_json(t)::text as j from lojas_clientes t`);
    expect(JSON.stringify(tudo)).not.toContain(codigo.slice(5));
  });

  it('os códigos variam', async () => {
    const codigos = new Set<string>();
    for (let i = 0; i < 20; i++) codigos.add((await novaLoja(`Loja ${i}`)).codigo);
    expect(codigos.size).toBe(20);
  });

  it('nova_loja recusa nome vazio e dias de teste fora da faixa', async () => {
    await expect(novaLoja('  ')).rejects.toThrow();
    await expect(novaLoja('X', 'giro', -1)).rejects.toThrow();
    await expect(novaLoja('X', 'giro', 400)).rejects.toThrow();
    await expect(novaLoja('X', 'nao-existe')).rejects.toThrow();
  });

  it('o dono não escreve direto nas colunas protegidas da loja', async () => {
    const { loja_id } = await novaLoja();
    await expect(comoDono(`update lojas_clientes set pago_ate = '2099-01-01' where id = $1`, [loja_id])).rejects.toThrow();
    await expect(comoDono(`update lojas_clientes set codigo_hash = 'x' where id = $1`, [loja_id])).rejects.toThrow();
    await expect(comoDono(`update lojas_clientes set situacao_manual = 'vitalicia' where id = $1`, [loja_id])).rejects.toThrow();
    await expect(comoDono(`insert into lojas_clientes (nome, codigo_hash) values ('x', 'y')`)).rejects.toThrow();
    // mudar o plano e o nome pode
    await comoDono(`update lojas_clientes set plano_id = 'balcao', nome = 'Bar Novo' where id = $1`, [loja_id]);
    expect(await direto(`select plano_id, nome from lojas_clientes where id = $1`, [loja_id])).toEqual([{ plano_id: 'balcao', nome: 'Bar Novo' }]);
  });

  it('o dono edita planos e config', async () => {
    await comoDono(`update planos set preco_mensal = 5900 where id = 'balcao'`);
    await comoDono(`insert into planos (id, nome, ordem) values ('fiscal', 'Fiscal', 3)`);
    await comoDono(`update config set whatsapp_vendas = '5511999999999'`);
    expect(await direto(`select whatsapp_vendas from config`)).toEqual([{ whatsapp_vendas: '5511999999999' }]);
    expect(await direto(`select count(*)::int as n from planos`)).toEqual([{ n: 3 }]);
  });

  it('registrar_pagamento anual com pago_ate futuro soma a partir dele', async () => {
    const { loja_id } = await novaLoja();
    await direto(`update lojas_clientes set pago_ate = '2026-12-15'::date + 30 where id = $1`, [loja_id]);
    const ate = await umValor<string>(`registrar_pagamento($1, 90000, 'anual', current_date)::text`, [loja_id]);
    expect(ate).toBe('2028-01-14');
    expect(await pagoAte(loja_id)).toBe('2028-01-14');
  });

  it('registrar_pagamento com pago_ate passado (ou sem pago_ate) soma a partir de hoje', async () => {
    const { loja_id } = await novaLoja();
    await direto(`update lojas_clientes set pago_ate = '2026-12-15'::date - 40 where id = $1`, [loja_id]);
    await umValor(`registrar_pagamento($1, 90000, 'anual', current_date)`, [loja_id]);
    expect(await pagoAte(loja_id)).toBe('2027-12-15');

    const outra = (await novaLoja('Outra')).loja_id;
    await umValor(`registrar_pagamento($1, 9900, 'mensal', current_date)`, [outra]);
    expect(await pagoAte(outra)).toBe('2027-01-15');
    await umValor(`registrar_pagamento($1, 50000, 'semestral', current_date)`, [outra]);
    expect(await pagoAte(outra)).toBe('2027-07-15');
  });

  it('registrar_pagamento grava o pagamento e recusa valor negativo e período estranho', async () => {
    const { loja_id } = await novaLoja();
    await umValor(`registrar_pagamento($1, 9900, 'mensal', '2026-12-01')`, [loja_id]);
    const pags = await comoDono<Record<string, unknown>>(`select valor_centavos, periodo, to_char(pago_em, 'YYYY-MM-DD') as pago_em, to_char(ate, 'YYYY-MM-DD') as ate from pagamentos`);
    expect(pags).toEqual([{ valor_centavos: 9900, periodo: 'mensal', pago_em: '2026-12-01', ate: '2027-01-15' }]);
    await expect(umValor(`registrar_pagamento($1, -1, 'mensal', current_date)`, [loja_id])).rejects.toThrow();
    await expect(umValor(`registrar_pagamento($1, 100, 'semanal', current_date)`, [loja_id])).rejects.toThrow();
    await expect(umValor(`registrar_pagamento(gen_random_uuid(), 100, 'mensal', current_date)`)).rejects.toThrow();
  });

  it('pagamentos e correções não se editam nem se apagam, nem pelo dono', async () => {
    const { loja_id } = await novaLoja();
    await umValor(`registrar_pagamento($1, 9900, 'mensal', current_date)`, [loja_id]);
    await umValor(`corrigir_pago_ate($1, current_date, 'pagamento lançado errado')`, [loja_id]);
    for (const t of ['pagamentos', 'correcoes']) {
      await expect(comoDono(`update ${t} set loja_id = loja_id`)).rejects.toThrow();
      await expect(comoDono(`delete from ${t}`)).rejects.toThrow();
      await expect(comoDono(`insert into ${t} (loja_id) values ($1)`, [loja_id])).rejects.toThrow();
    }
    expect(await direto(`select count(*)::int as n from pagamentos`)).toEqual([{ n: 1 }]);
  });

  it('corrigir_pago_ate sem motivo é recusado; com motivo muda e fica no histórico', async () => {
    const { loja_id } = await novaLoja();
    await umValor(`registrar_pagamento($1, 9900, 'mensal', current_date)`, [loja_id]);
    const antes = await pagoAte(loja_id);
    await expect(umValor(`corrigir_pago_ate($1, '2027-01-05', '')`, [loja_id])).rejects.toThrow('motivo');
    await expect(umValor(`corrigir_pago_ate($1, '2027-01-05', '   ')`, [loja_id])).rejects.toThrow('motivo');
    await expect(umValor(`corrigir_pago_ate($1, '2027-01-05', null)`, [loja_id])).rejects.toThrow('motivo');
    expect(await pagoAte(loja_id)).toBe(antes);

    await umValor(`corrigir_pago_ate($1, '2027-01-05', 'lançado errado')`, [loja_id]);
    expect(await pagoAte(loja_id)).toBe('2027-01-05');
    const corr = await comoDono(`select to_char(de, 'YYYY-MM-DD') as de, to_char(para, 'YYYY-MM-DD') as para, motivo from correcoes`);
    expect(corr).toEqual([{ de: antes, para: '2027-01-05', motivo: 'lançado errado' }]);
  });

  it('novo_codigo troca o código e apaga os aparelhos da loja (e só dela)', async () => {
    const a = await novaLoja('A');
    const b = await novaLoja('B');
    await comoServico(`_ativar($1, 'caixa 1', $2, '1.1.1.1')`, [sha256(a.codigo), sha256('tokA1')]);
    await comoServico(`_ativar($1, 'caixa 2', $2, '1.1.1.1')`, [sha256(a.codigo), sha256('tokA2')]);
    await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256(b.codigo), sha256('tokB')]);

    const novo = await umValor<string>(`novo_codigo($1)`, [a.loja_id]);
    expect(novo).toMatch(RE_CODIGO);
    expect(novo).not.toBe(a.codigo);
    expect(await direto(`select loja_id from aparelhos`)).toEqual([{ loja_id: b.loja_id }]);
    // o código velho não ativa mais; o novo ativa
    expect(await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256(a.codigo), sha256('t3')])).toBeNull();
    expect(await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256(novo), sha256('t4')])).toBe(a.loja_id);
    expect(await comoServico(`_licenca_da_loja($1, '1.0')`, [sha256('tokA1')])).toBeNull();
  });

  it('bloquear, liberar e vitalícia mudam a situação manual', async () => {
    const { loja_id } = await novaLoja();
    const manual = async () => (await direto<{ s: string | null }>(`select situacao_manual as s from lojas_clientes where id = $1`, [loja_id]))[0]!.s;
    await umValor(`bloquear($1)`, [loja_id]);
    expect(await manual()).toBe('bloqueada');
    await umValor(`liberar($1)`, [loja_id]);
    expect(await manual()).toBeNull();
    await umValor(`vitalicia($1, true)`, [loja_id]);
    expect(await manual()).toBe('vitalicia');
    await umValor(`liberar($1)`, [loja_id]); // liberar não tira a vitalícia
    expect(await manual()).toBe('vitalicia');
    await umValor(`vitalicia($1, false)`, [loja_id]);
    expect(await manual()).toBeNull();
    await expect(umValor(`bloquear(gen_random_uuid())`)).rejects.toThrow();
  });

  it('bloquear uma vitalícia e liberar devolve a vitalícia (mesmo bloqueando duas vezes)', async () => {
    const { loja_id } = await novaLoja();
    const manual = async () => (await direto<{ s: string | null }>(`select situacao_manual as s from lojas_clientes where id = $1`, [loja_id]))[0]!.s;
    await umValor(`vitalicia($1, true)`, [loja_id]);
    await umValor(`bloquear($1)`, [loja_id]);
    await umValor(`bloquear($1)`, [loja_id]);
    expect(await manual()).toBe('bloqueada');
    await umValor(`liberar($1)`, [loja_id]);
    expect(await manual()).toBe('vitalicia');
    // desligar a vitalícia enquanto bloqueada: liberar volta a seguir as datas
    await umValor(`bloquear($1)`, [loja_id]);
    await umValor(`vitalicia($1, false)`, [loja_id]);
    expect(await manual()).toBe('bloqueada');
    await umValor(`liberar($1)`, [loja_id]);
    expect(await manual()).toBeNull();
    // uma loja comum bloqueada e liberada não vira vitalícia
    await umValor(`bloquear($1)`, [loja_id]);
    await umValor(`liberar($1)`, [loja_id]);
    expect(await manual()).toBeNull();
  });
});

describe('central: as funções das Edge Functions (service role)', () => {
  it('_ativar com o hash certo grava o aparelho (só o hash do token) e devolve a loja; com o hash errado devolve null', async () => {
    const { loja_id, codigo } = await novaLoja();
    expect(await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256('ORIG-AAAA-AAAA'), sha256('t')])).toBeNull();
    expect(await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [codigo, sha256('t')])).toBeNull(); // o texto puro não vale
    expect(await direto(`select count(*)::int as n from aparelhos`)).toEqual([{ n: 0 }]);

    const token = 'token-do-caixa';
    expect(await comoServico(`_ativar($1, $2, $3, '1.1.1.1')`, [sha256(codigo), 'Caixa da frente', sha256(token)])).toBe(loja_id);
    const aps = await direto<Record<string, unknown>>(`select loja_id, nome, token_hash from aparelhos`);
    expect(aps).toEqual([{ loja_id, nome: 'Caixa da frente', token_hash: sha256(token) }]);
  });

  it('_licenca_da_loja de um token devolve só aquela loja, com planos, config e pagamentos, e atualiza o contato', async () => {
    await direto(`update config set whatsapp_vendas = '5511999999999', implementacao = '{"titulo":"Implantação","texto":"t","precoCentavos":30000}'`);
    const a = await novaLoja('Loja A', 'giro');
    const b = await novaLoja('Loja B', 'balcao');
    await umValor(`registrar_pagamento($1, 9900, 'mensal', '2026-12-01')`, [a.loja_id]);
    await umValor(`registrar_pagamento($1, 4900, 'mensal', '2026-12-02')`, [b.loja_id]);
    await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256(a.codigo), sha256('tokA')]);
    await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256(b.codigo), sha256('tokB')]);

    const versao = '1.2.3-' + 'x'.repeat(60);
    const dados = await comoServico<Record<string, any>>(`_licenca_da_loja($1, $2)`, [sha256('tokA'), versao]);
    expect(dados.loja).toEqual({
      id: a.loja_id, nome: 'Loja A', plano_id: 'giro', situacao_manual: null,
      teste_ate: '2026-12-22', pago_ate: '2027-01-15',
    });
    expect(dados.planos.map((p: { id: string }) => p.id)).toEqual(['balcao', 'giro']);
    expect(dados.planos[1]).toEqual({
      id: 'giro', nome: 'Giro', ordem: 2, preco_mensal: 9900, preco_semestral: 50000, preco_anual: 90000,
      frase: 'Para girar', itens: ['PDV', 'Relatórios'], mais_escolhido: true,
    });
    expect(dados.config).toEqual({ whatsapp_vendas: '5511999999999', implementacao: { titulo: 'Implantação', texto: 't', precoCentavos: 30000 } });
    expect(dados.pagamentos).toEqual([{ pago_em: '2026-12-01', valor_centavos: 9900, periodo: 'mensal' }]);
    expect(JSON.stringify(dados)).not.toContain('Loja B');

    const [l] = await direto<Record<string, unknown>>(`select ultimo_contato, versao_app from lojas_clientes where id = $1`, [a.loja_id]);
    expect(l!.ultimo_contato).not.toBeNull();
    expect(l!.versao_app).toBe(versao.slice(0, 40));
    const [ap] = await direto<Record<string, unknown>>(`select ultimo_contato from aparelhos where token_hash = $1`, [sha256('tokA')]);
    expect(ap!.ultimo_contato).not.toBeNull();
    const [lb] = await direto<Record<string, unknown>>(`select ultimo_contato from lojas_clientes where id = $1`, [b.loja_id]);
    expect(lb!.ultimo_contato).toBeNull();
  });

  it('_licenca_da_loja de um token desconhecido devolve null; versão null não apaga a anterior', async () => {
    const a = await novaLoja('Loja A');
    expect(await comoServico(`_licenca_da_loja($1, '1.0')`, [sha256('nada')])).toBeNull();
    await comoServico(`_ativar($1, 'caixa', $2, '1.1.1.1')`, [sha256(a.codigo), sha256('tokA')]);
    await comoServico(`_licenca_da_loja($1, '1.0')`, [sha256('tokA')]);
    await comoServico(`_licenca_da_loja($1, null)`, [sha256('tokA')]);
    expect(await direto(`select versao_app from lojas_clientes`)).toEqual([{ versao_app: '1.0' }]);
  });
});

describe('central: pago até no fim do mês', () => {
  /** Registra um pagamento com o "hoje" e o pago_ate dados; devolve o novo pago_ate. */
  async function pagar(pagoAteAtual: string | null, periodo: string, hoje = '2026-01-01'): Promise<string> {
    await definirHoje(db, hoje);
    const { loja_id } = await novaLoja();
    await direto(`update lojas_clientes set pago_ate = $1 where id = $2`, [pagoAteAtual, loja_id]);
    return umValor<string>(`registrar_pagamento($1, 100, $2, current_date)::text`, [loja_id, periodo]);
  }

  it.each([
    ['2027-01-31', 'mensal', '2027-02-28'],
    ['2027-02-28', 'mensal', '2027-03-31'],
    ['2028-01-31', 'mensal', '2028-02-29'],
    ['2028-02-29', 'mensal', '2028-03-31'],
    ['2027-08-31', 'semestral', '2028-02-29'],
    ['2026-08-31', 'semestral', '2027-02-28'],
    ['2027-04-30', 'mensal', '2027-05-31'],
    ['2027-03-30', 'mensal', '2027-04-30'],
    ['2027-01-15', 'anual', '2028-01-15'],
    ['2027-02-28', 'anual', '2028-02-29'],
  ])('pago até %s + %s = %s', async (atual, periodo, esperado) => {
    expect(await pagar(atual, periodo)).toBe(esperado);
  });

  it('31/01 + 1 mês = 28/02, e + 1 mês = 31/03 (seguidos)', async () => {
    await definirHoje(db, '2027-01-31');
    const { loja_id } = await novaLoja();
    expect(await umValor<string>(`registrar_pagamento($1, 100, 'mensal', current_date)::text`, [loja_id])).toBe('2027-02-28');
    expect(await umValor<string>(`registrar_pagamento($1, 100, 'mensal', current_date)::text`, [loja_id])).toBe('2027-03-31');
  });

  it('a partir de hoje no último dia do mês também cai no último dia', async () => {
    expect(await pagar(null, 'semestral', '2026-08-31')).toBe('2027-02-28');
  });
});

describe('central: limite de tentativas de ativação', () => {
  const errado = sha256('ORIG-AAAA-AAAA');
  const falhas = async () => (await direto<{ n: number }>(`select count(*)::int as n from ativacao_falhas`))[0]!.n;

  it('só o erro conta como falha', async () => {
    const { codigo } = await novaLoja();
    await comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('t1'), IP]);
    expect(await falhas()).toBe(0);
    await comoServico(`_ativar($1, 'caixa', $2, $3)`, [errado, sha256('t2'), IP]);
    expect(await direto(`select ip from ativacao_falhas`)).toEqual([{ ip: IP }]);
  });

  it('10 erros do mesmo IP na última hora bloqueiam esse IP (até o código certo), e só ele', async () => {
    const { loja_id, codigo } = await novaLoja();
    for (let i = 0; i < 10; i++) {
      expect(await comoServico(`_ativar($1, 'caixa', $2, $3)`, [errado, sha256(`t${i}`), IP])).toBeNull();
    }
    await expect(comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('ok'), IP])).rejects.toThrow('limite');
    expect(await falhas()).toBe(10);
    expect(await comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('ok'), '2.2.2.2'])).toBe(loja_id);
    // passada a hora, libera
    await direto(`update ativacao_falhas set em = now() - interval '61 minutes'`);
    expect(await comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('ok2'), IP])).toBe(loja_id);
  });

  it('300 erros de qualquer IP na última hora bloqueiam todos', async () => {
    const { codigo } = await novaLoja();
    await direto(`insert into ativacao_falhas (ip) select 'ip-' || g from generate_series(1, 299) g`);
    expect(await comoServico(`_ativar($1, 'caixa', $2, $3)`, [errado, sha256('t'), '9.9.9.9'])).toBeNull();
    await expect(comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('ok'), '8.8.8.8'])).rejects.toThrow('limite');
  });

  it('apaga as falhas com mais de 1 dia', async () => {
    await direto(`insert into ativacao_falhas (ip, em) values ('velho', now() - interval '25 hours'), ('novo', now() - interval '23 hours')`);
    await comoServico(`_ativar($1, 'caixa', $2, $3)`, [errado, sha256('t'), IP]);
    expect(await direto(`select ip from ativacao_falhas order by em`)).toEqual([{ ip: 'novo' }, { ip: IP }]);
  });
});

describe('central: _desfazer_aparelho', () => {
  it('apaga só o aparelho daquele token', async () => {
    const { codigo } = await novaLoja();
    await comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('a'), IP]);
    await comoServico(`_ativar($1, 'caixa', $2, $3)`, [sha256(codigo), sha256('b'), IP]);
    await comoServico(`_desfazer_aparelho($1)`, [sha256('a')]);
    expect(await direto(`select token_hash from aparelhos`)).toEqual([{ token_hash: sha256('b') }]);
  });
});
