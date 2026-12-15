import { createHash, createPublicKey, verify as verificarNode } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assinarLicenca, importarChavePrivada, montarLicenca, type DadosDaLicenca } from '../functions/_shared/assinar.ts';
import { ativar, conferir, ErroDaCentral, rpcDaCentral, type Rpc } from '../functions/_shared/central.ts';
import { verificar, type Licenca, type LicencaAssinada } from '../functions/_shared/licenca.ts';

const ler = (caminho: string) => readFileSync(new URL(caminho, import.meta.url));
const vetor = JSON.parse(ler('../../../packages/core/src/licenca/vetor.json').toString('utf8')) as {
  chavePrivadaTeste: string; chavePublica: string; licenca: Licenca; canonico: string; assinatura: string;
};
const b64url = (b64: string) => Buffer.from(b64, 'base64').toString('base64url');
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

const JWK_TESTE = JSON.stringify({ kty: 'OKP', crv: 'Ed25519', d: b64url(vetor.chavePrivadaTeste), x: b64url(vetor.chavePublica) });
const chavePublica = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64url(vetor.chavePublica) }, format: 'jwk' });
const conferirNode = (a: unknown) => verificar(a, (dados, sig) => verificarNode(null, dados, chavePublica, sig));

describe('_shared/licenca.ts', () => {
  it('é cópia byte a byte do core (rode `pnpm central:funcoes` se mudou)', () => {
    expect(ler('../functions/_shared/licenca.ts').equals(ler('../../../packages/core/src/licenca/licenca.ts'))).toBe(true);
  });
});

describe('_shared/assinar.ts: chave e assinatura (Web Crypto, o mesmo código do Deno)', () => {
  it.each([
    ['JWK (o que o chaves.ts imprime)', JWK_TESTE],
    ['base64 cru de 32 bytes', vetor.chavePrivadaTeste],
    ['JWK com espaços em volta', `  ${JWK_TESTE}\n`],
  ])('com a chave em %s, assina o vetor de ouro com os mesmos bytes do core', async (_, segredo) => {
    const chave = await importarChavePrivada(segredo);
    const a = await assinarLicenca(vetor.licenca, chave);
    expect(a.assinatura).toBe(vetor.assinatura);
    expect(a.licenca).toEqual(vetor.licenca);
    expect(conferirNode(a)).toEqual(vetor.licenca);
  });

  it.each([
    ['vazio', ''],
    ['lixo', 'não é chave'],
    ['base64 curto', Buffer.alloc(16).toString('base64')],
    ['JWK de outra curva', JSON.stringify({ kty: 'EC', crv: 'P-256', d: 'abc', x: 'abc' })],
    ['JWK sem d', JSON.stringify({ kty: 'OKP', crv: 'Ed25519', x: b64url(vetor.chavePublica) })],
  ])('recusa a chave %s', async (_, segredo) => {
    await expect(importarChavePrivada(segredo)).rejects.toThrow('Chave privada inválida');
  });
});

const dadosBase = (loja: Partial<DadosDaLicenca['loja']> = {}): DadosDaLicenca => ({
  loja: { id: 'loja-1', nome: 'Bar do Zé', plano_id: 'giro', situacao_manual: null, teste_ate: '2026-12-20', pago_ate: null, ...loja },
  planos: [{
    id: 'giro', nome: 'Giro', ordem: 1, preco_mensal: 9900, preco_semestral: 50000, preco_anual: 90000,
    frase: 'Para girar', itens: ['PDV', 'Relatórios'], mais_escolhido: true,
  }],
  config: { whatsapp_vendas: '5511999999999', implementacao: { titulo: 'Implantação', texto: 'Nós fazemos', precoCentavos: 30000 } },
  pagamentos: [{ pago_em: '2026-12-01', valor_centavos: 9900, periodo: 'mensal' }],
});
// 15/12/2026 às 12h em São Paulo
const AGORA = new Date('2026-12-15T15:00:00.000Z');

describe('_shared/assinar.ts: montarLicenca', () => {
  it('monta a licença com os nomes do caixa e a situação do dia da loja', () => {
    expect(montarLicenca(dadosBase(), AGORA)).toEqual({
      lojaId: 'loja-1', nomeLoja: 'Bar do Zé', plano: 'giro', situacao: 'teste', validaAte: '2026-12-20',
      emitidaEm: '2026-12-15T15:00:00.000Z',
      planos: [{
        id: 'giro', nome: 'Giro', ordem: 1, precoMensal: 9900, precoSemestral: 50000, precoAnual: 90000,
        frase: 'Para girar', itens: ['PDV', 'Relatórios'], maisEscolhido: true,
      }],
      whatsappVendas: '5511999999999',
      implementacao: { titulo: 'Implantação', texto: 'Nós fazemos', precoCentavos: 30000 },
      pagamentos: [{ pagoEm: '2026-12-01', valorCentavos: 9900, periodo: 'mensal' }],
    });
  });

  it.each([
    ['ativa (pago até depois de hoje)', { pago_ate: '2027-01-10' }, 'ativa', '2027-01-10'],
    ['ativa no último dia pago', { pago_ate: '2026-12-15', teste_ate: null }, 'ativa', '2026-12-15'],
    ['vencida', { pago_ate: '2026-12-10', teste_ate: '2026-12-01' }, 'vencida', '2026-12-10'],
    ['vencida no teste', { pago_ate: null, teste_ate: '2026-12-14' }, 'vencida', '2026-12-14'],
    ['bloqueada vence o pago', { situacao_manual: 'bloqueada' as const, pago_ate: '2027-05-01' }, 'bloqueada', '2027-05-01'],
    ['vitalícia sem data', { situacao_manual: 'vitalicia' as const }, 'vitalicia', null],
  ])('%s', (_, loja, situacao, validaAte) => {
    const l = montarLicenca(dadosBase(loja), AGORA);
    expect(l.situacao).toBe(situacao);
    expect(l.validaAte).toBe(validaAte);
  });

  it('usa o dia de São Paulo (às 23h30 de lá, em UTC já é amanhã)', () => {
    const l = montarLicenca(dadosBase({ teste_ate: '2026-12-15' }), new Date('2026-12-16T02:30:00.000Z'));
    expect(l.situacao).toBe('teste');
  });

  it('config vazia e implementação malformada viram texto vazio e null', () => {
    const d = dadosBase();
    d.config = { whatsapp_vendas: null, implementacao: { titulo: 1 } };
    const l = montarLicenca(d, AGORA);
    expect(l.whatsappVendas).toBe('');
    expect(l.implementacao).toBeNull();
  });
});

// ------------------------------------------------------------------------------------- as Edge Functions (Request → Response)

type Chamada = { nome: string; params: Record<string, unknown> };
function rpcFalso(respostas: Record<string, unknown>): Rpc & { chamadas: Chamada[] } {
  const chamadas: Chamada[] = [];
  const rpc = (async (nome: string, params: Record<string, unknown>) => {
    chamadas.push({ nome, params });
    return respostas[nome] ?? null;
  }) as Rpc & { chamadas: Chamada[] };
  rpc.chamadas = chamadas;
  return rpc;
}
const post = (corpo: unknown, headers: Record<string, string> = {}) =>
  new Request('https://central.test/functions/v1/x', { method: 'POST', headers, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
const corpoDe = async (r: Response) => (await r.json()) as Record<string, unknown>;

describe('ativar', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('com o código certo gera o token, grava só o hash e devolve a licença assinada', async () => {
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'info')];
    const rpc = rpcFalso({ _ativar: 'loja-1', _licenca_da_loja: dadosBase({ pago_ate: '2027-01-10' }) });
    const r = await ativar(post({ codigo: ' orig-7k3m-9qxa ', aparelho: 'Caixa da frente' }, { 'x-forwarded-for': '200.1.2.3, 10.0.0.1' }), { rpc, chavePrivada: JWK_TESTE, agora: () => AGORA });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    const { token, licencaAssinada } = await corpoDe(r) as { token: string; licencaAssinada: LicencaAssinada };
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(conferirNode(licencaAssinada)).toMatchObject({ lojaId: 'loja-1', situacao: 'ativa', validaAte: '2027-01-10' });

    expect(rpc.chamadas).toEqual([
      { nome: '_ativar', params: { p_codigo_hash: sha256('ORIG-7K3M-9QXA'), p_aparelho: 'Caixa da frente', p_token_hash: sha256(token), p_ip: '200.1.2.3' } },
      { nome: '_licenca_da_loja', params: { p_token_hash: sha256(token), p_versao: null } },
    ]);
    // nunca registra o token nem o código
    for (const l of logs) expect(l).not.toHaveBeenCalled();
  });

  it.each([
    ['ORIG7K3M9QXA'], ['orig 7k3m 9qxa'], ['ORIG-7K3M9QXA'], [' Orig - 7K3M - 9QXA	'],
  ])('aceita o código %j com ou sem traços e espaços', async (codigo) => {
    const rpc = rpcFalso({ _ativar: 'loja-1', _licenca_da_loja: dadosBase() });
    const r = await ativar(post({ codigo, aparelho: 'x' }), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(200);
    expect(rpc.chamadas[0]!.params.p_codigo_hash).toBe(sha256('ORIG-7K3M-9QXA'));
  });

  it('sem x-forwarded-for, o IP vai como "desconhecido"', async () => {
    const rpc = rpcFalso({ _ativar: null });
    await ativar(post({ codigo: 'ORIG-7K3M-9QXA' }), { rpc, chavePrivada: JWK_TESTE });
    expect(rpc.chamadas[0]!.params.p_ip).toBe('desconhecido');
  });

  it('limite de tentativas da central: 429 "Muitas tentativas. Tente de novo em uma hora"', async () => {
    const rpc = (async () => { throw new ErroDaCentral('_ativar', 400, 'limite'); }) as Rpc;
    const r = await ativar(post({ codigo: 'ORIG-7K3M-9QXA' }), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(429);
    expect(await corpoDe(r)).toEqual({ erro: 'Muitas tentativas. Tente de novo em uma hora' });
  });

  it.each([
    ['a licença não vem', async () => null],
    ['a central falha', async () => { throw new Error('rpc _licenca_da_loja: 503'); }],
  ])('ativou mas %s: desfaz o aparelho e responde 500', async (_, licenca) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const chamadas: Chamada[] = [];
    const rpc: Rpc = async (nome, params) => {
      chamadas.push({ nome, params });
      if (nome === '_ativar') return 'loja-1';
      if (nome === '_licenca_da_loja') return licenca();
      return null;
    };
    const r = await ativar(post({ codigo: 'ORIG-7K3M-9QXA' }), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(500);
    const tokenHash = chamadas[0]!.params.p_token_hash;
    expect(chamadas.map((c) => c.nome)).toEqual(['_ativar', '_licenca_da_loja', '_desfazer_aparelho']);
    expect(chamadas[2]!.params).toEqual({ p_token_hash: tokenHash });
  });

  it('content-length acima do limite: 400 sem ler o corpo', async () => {
    const rpc = rpcFalso({});
    const req = post({ codigo: 'ORIG-7K3M-9QXA' }, { 'content-length': '5000' });
    const r = await ativar(req, { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(400);
    expect(req.bodyUsed).toBe(false);
    expect(rpc.chamadas).toEqual([]);
  });

  it('dois caixas ganham tokens diferentes', async () => {
    const rpc = rpcFalso({ _ativar: 'loja-1', _licenca_da_loja: dadosBase() });
    const deps = { rpc, chavePrivada: JWK_TESTE, agora: () => AGORA };
    const t1 = (await corpoDe(await ativar(post({ codigo: 'ORIG-7K3M-9QXA', aparelho: 'a' }), deps))).token;
    const t2 = (await corpoDe(await ativar(post({ codigo: 'ORIG-7K3M-9QXA', aparelho: 'b' }), deps))).token;
    expect(t1).not.toBe(t2);
  });

  it('código que a central não conhece: 401 "Código inválido"', async () => {
    const rpc = rpcFalso({ _ativar: null });
    const r = await ativar(post({ codigo: 'ORIG-7K3M-9QXA', aparelho: 'Caixa' }), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(401);
    expect(await corpoDe(r)).toEqual({ erro: 'Código inválido' });
    expect(rpc.chamadas.map((c) => c.nome)).toEqual(['_ativar']);
  });

  it.each([
    ['JSON quebrado', '{'],
    ['sem corpo', ''],
    ['lista', '[]'],
    ['sem código', { aparelho: 'x' }],
    ['código número', { codigo: 123, aparelho: 'x' }],
    ['código fora do formato', { codigo: 'ORIG-0000-OOOO', aparelho: 'x' }],
    ['código com letra proibida', { codigo: 'ORIG-7K3M-9QXI', aparelho: 'x' }],
    ['código enorme', { codigo: 'ORIG-7K3M-9QXA'.padEnd(5000, 'A'), aparelho: 'x' }],
    ['aparelho não texto', { codigo: 'ORIG-7K3M-9QXA', aparelho: { a: 1 } }],
    ['aparelho enorme', { codigo: 'ORIG-7K3M-9QXA', aparelho: 'x'.repeat(201) }],
  ])('%s: 400 "Código inválido" sem chamar a central', async (_, corpo) => {
    const rpc = rpcFalso({});
    const r = await ativar(post(corpo), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(400);
    expect(await corpoDe(r)).toEqual({ erro: 'Código inválido' });
    expect(rpc.chamadas).toEqual([]);
  });

  it('aparelho vazio vira "Caixa"; nome longo é cortado em 80', async () => {
    const rpc = rpcFalso({ _ativar: 'loja-1', _licenca_da_loja: dadosBase() });
    await ativar(post({ codigo: 'ORIG-7K3M-9QXA' }), { rpc, chavePrivada: JWK_TESTE });
    await ativar(post({ codigo: 'ORIG-7K3M-9QXA', aparelho: 'y'.repeat(150) }), { rpc, chavePrivada: JWK_TESTE });
    const aparelhos = rpc.chamadas.filter((c) => c.nome === '_ativar').map((c) => c.params.p_aparelho);
    expect(aparelhos).toEqual(['Caixa', 'y'.repeat(80)]);
  });

  it('sem a chave privada configurada: 500 e nada gravado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = rpcFalso({ _ativar: 'loja-1' });
    const r = await ativar(post({ codigo: 'ORIG-7K3M-9QXA', aparelho: 'x' }), { rpc, chavePrivada: '' });
    expect(r.status).toBe(500);
    expect(rpc.chamadas).toEqual([]);
  });

  it('OPTIONS responde o CORS; GET é 405', async () => {
    const rpc = rpcFalso({});
    const o = await ativar(new Request('https://central.test/x', { method: 'OPTIONS' }), { rpc, chavePrivada: JWK_TESTE });
    expect(o.status).toBe(204);
    expect(o.headers.get('access-control-allow-origin')).toBe('*');
    expect(o.headers.get('access-control-allow-headers')).toContain('authorization');
    const g = await ativar(new Request('https://central.test/x'), { rpc, chavePrivada: JWK_TESTE });
    expect(g.status).toBe(405);
  });
});

describe('conferir', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const TOKEN = Buffer.alloc(32, 7).toString('base64url');

  it('com o token certo devolve a licença assinada e manda a versão cortada em 40', async () => {
    const rpc = rpcFalso({ _licenca_da_loja: dadosBase() });
    const r = await conferir(post({ token: TOKEN, versao: '1.2.3'.padEnd(60, 'x') }), { rpc, chavePrivada: vetor.chavePrivadaTeste, agora: () => AGORA });
    expect(r.status).toBe(200);
    const { licencaAssinada } = await corpoDe(r) as { licencaAssinada: LicencaAssinada };
    expect(conferirNode(licencaAssinada)).toMatchObject({ lojaId: 'loja-1', situacao: 'teste', emitidaEm: AGORA.toISOString() });
    expect(rpc.chamadas).toEqual([{ nome: '_licenca_da_loja', params: { p_token_hash: sha256(TOKEN), p_versao: '1.2.3'.padEnd(40, 'x') } }]);
  });

  it('token desconhecido (ou de caixa desligado por um código novo): 401 "Licença não encontrada"', async () => {
    const rpc = rpcFalso({ _licenca_da_loja: null });
    const r = await conferir(post({ token: TOKEN, versao: '1.0' }), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(401);
    expect(await corpoDe(r)).toEqual({ erro: 'Licença não encontrada' });
  });

  it.each([
    ['JSON quebrado', 'x'],
    ['sem token', { versao: '1.0' }],
    ['token curto', { token: 'abc', versao: '1.0' }],
    ['token com caractere estranho', { token: TOKEN.slice(0, 42) + '=', versao: '1.0' }],
    ['versão não texto', { token: TOKEN, versao: 5 }],
  ])('%s: 400 "Licença não encontrada" sem chamar a central', async (_, corpo) => {
    const rpc = rpcFalso({});
    const r = await conferir(post(corpo), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(400);
    expect(await corpoDe(r)).toEqual({ erro: 'Licença não encontrada' });
    expect(rpc.chamadas).toEqual([]);
  });

  it('versão ausente vai como null', async () => {
    const rpc = rpcFalso({ _licenca_da_loja: dadosBase() });
    await conferir(post({ token: TOKEN }), { rpc, chavePrivada: JWK_TESTE });
    expect(rpc.chamadas[0]!.params.p_versao).toBeNull();
  });

  it('erro da central: 500 sem vazar detalhe nem o token no log', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rpc = (async () => { throw new Error('rpc _licenca_da_loja: 503'); }) as Rpc;
    const r = await conferir(post({ token: TOKEN, versao: '1.0' }), { rpc, chavePrivada: JWK_TESTE });
    expect(r.status).toBe(500);
    expect(await corpoDe(r)).toEqual({ erro: 'Erro na central' });
    expect(JSON.stringify(erro.mock.calls)).not.toContain(TOKEN);
  });
});

describe('rpcDaCentral', () => {
  it('chama o PostgREST com a service role e devolve o JSON', async () => {
    const buscar = vi.fn(async () => new Response('"loja-1"', { status: 200 }));
    const rpc = rpcDaCentral('https://abc.supabase.co/', 'chave-servico', buscar as unknown as typeof fetch);
    expect(await rpc('_ativar', { p_codigo_hash: 'h' })).toBe('loja-1');
    expect(buscar).toHaveBeenCalledWith('https://abc.supabase.co/rest/v1/rpc/_ativar', {
      method: 'POST',
      headers: { apikey: 'chave-servico', authorization: 'Bearer chave-servico', 'content-type': 'application/json' },
      body: JSON.stringify({ p_codigo_hash: 'h' }),
    });
  });

  it('lança ErroDaCentral com a mensagem do raise quando a resposta não é 2xx', async () => {
    const buscar = vi.fn(async () => new Response('{"code":"P0001","message":"limite"}', { status: 400 }));
    const rpc = rpcDaCentral('https://abc.supabase.co', 'k', buscar as unknown as typeof fetch);
    const e = await rpc('_ativar', {}).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErroDaCentral);
    expect(e).toMatchObject({ message: 'rpc _ativar: 400', status: 400, mensagem: 'limite' });
    const semJson = rpcDaCentral('https://abc.supabase.co', 'k', (async () => new Response('x', { status: 502 })) as unknown as typeof fetch);
    await expect(semJson('_ativar', {})).rejects.toMatchObject({ mensagem: null, status: 502 });
  });
});
