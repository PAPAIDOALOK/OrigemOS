import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assinar, type Licenca, type LicencaAssinada } from '@origem/core';
import {
  CENTRAL_PADRAO, centralConfigurada, CHAVE_PUBLICA_PADRAO, lerConfigCentral, MSG_CENTRAL_NAO_CONFIGURADA, URL_CENTRAL_PADRAO,
} from '../src/main/central';
import { ARQUIVO_LICENCA } from '../src/main/licenca/arquivo';
import { verificadorEd25519 } from '../src/main/licenca/conferir';
import {
  iniciarLicenca, MSG_CODIGO_INVALIDO, MSG_LICENCA_NAO_CONFERE, MSG_SEM_INTERNET_LICENCA, semLicencaPermitido,
  type ControleLicenca, type OpcoesLicenca,
} from '../src/main/licenca';
import type { Cripto } from '../src/main/nuvem/credenciais';

const DIA = 86_400_000;
const AGORA = '2026-12-15T15:00:00.000Z';
const URL = 'https://central-teste.supabase.co';
const TOKEN = 'TOKEN-SECRETO-do-aparelho-1234567890abcdefgh';

const par = generateKeyPairSync('ed25519');
const chavePublica = Buffer.from(par.publicKey.export({ format: 'jwk' }).x!, 'base64url').toString('base64');
const assinarBytes = (d: Uint8Array) => new Uint8Array(sign(null, d, par.privateKey));

const licenca = (extra: Partial<Licenca> = {}): Licenca => ({
  lojaId: 'l1', nomeLoja: 'Bar', plano: 'giro', situacao: 'ativa', validaAte: '2027-01-31', emitidaEm: new Date().toISOString(),
  planos: [{ id: 'giro', nome: 'Giro', ordem: 1, precoMensal: 0, precoSemestral: 0, precoAnual: 0, frase: '', itens: [], maisEscolhido: false }],
  whatsappVendas: '', implementacao: null, pagamentos: [], ...extra,
});
const assinada = (extra: Partial<Licenca> = {}): LicencaAssinada => assinar(licenca(extra), assinarBytes);

// "cifra" invertendo e passando para hex: o texto puro nunca aparece no arquivo
const cripto: Cripto = {
  cifrar: (s) => Buffer.from(`c:${Buffer.from(s).reverse().toString('hex')}`),
  decifrar: (b) => Buffer.from(b.toString().slice(2), 'hex').reverse().toString(),
};

type Resposta = { status: number; corpo: unknown } | 'sem-rede';
let respostas: { ativar: Resposta; conferir: Resposta };
let buscar: ReturnType<typeof vi.fn>;
let pasta: string;
let controle: ControleLicenca | null;

const iniciar = (extra: Partial<OpcoesLicenca> = {}): ControleLicenca => {
  controle?.parar();
  controle = iniciarLicenca({
    pasta, cripto, buscar: buscar as unknown as typeof fetch, chavePublica, urlCentral: URL, anon: 'anon-123', versao: '1.2.3',
    aparelho: 'PC do bar', ...extra,
  });
  return controle;
};
const arquivo = (): Record<string, unknown> => JSON.parse(readFileSync(join(pasta, ARQUIVO_LICENCA), 'utf8')) as Record<string, unknown>;
const mexerNoArquivo = (f: (a: Record<string, unknown>) => void): void => {
  const a = arquivo();
  f(a);
  writeFileSync(join(pasta, ARQUIVO_LICENCA), JSON.stringify(a));
};
const andar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const chamadas = (funcao: string) => buscar.mock.calls.filter((c) => String(c[0]).endsWith(`/functions/v1/${funcao}`));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(AGORA));
  pasta = mkdtempSync(join(tmpdir(), 'origem-licenca-'));
  controle = null;
  respostas = {
    ativar: { status: 200, corpo: { token: TOKEN, licencaAssinada: assinada() } },
    conferir: { status: 200, corpo: { licencaAssinada: assinada() } },
  };
  buscar = vi.fn(async (url: string) => {
    const r = url.endsWith('/ativar') ? respostas.ativar : respostas.conferir;
    if (r === 'sem-rede') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => {
  controle?.parar();
  vi.useRealTimers();
  rmSync(pasta, { recursive: true, force: true });
});

describe('primeira vez', () => {
  it('sem licenca.json grava a primeiraVez e dá o prazo de ativação de 7 dias; a primeiraVez nunca muda', async () => {
    const l = iniciar();
    expect(l.estado()).toEqual({ tipo: 'prazo-ativacao', ate: '2026-12-22' });
    expect(arquivo()).toMatchObject({ primeiraVez: AGORA, tokenCifrado: null, licencaAssinada: null });
    expect(l.podeVender()).toBe(true);
    // sem token não há o que conferir
    await andar();
    expect(buscar).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(Date.parse(AGORA) + 2 * DIA));
    iniciar();
    expect(arquivo()['primeiraVez']).toBe(AGORA);
  });

  it('depois de 7 dias sem ativar, bloqueia com sem-ativacao', () => {
    iniciar();
    vi.setSystemTime(new Date(Date.parse(AGORA) + 8 * DIA));
    const l = iniciar();
    expect(l.estado()).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
    expect(l.podeVender()).toBe(false);
  });
});

describe('ativar', () => {
  it('com o código certo chama a central e grava o token cifrado e a licença assinada', async () => {
    const l = iniciar();
    const e = await l.ativar('ORIG-7K3M-9QXA');
    expect(e).toMatchObject({ tipo: 'liberado', selo: 'Plano Giro' });
    const [url, init] = chamadas('ativar')[0]! as [string, RequestInit];
    expect(url).toBe(`${URL}/functions/v1/ativar`);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ authorization: 'Bearer anon-123', apikey: 'anon-123' });
    expect(JSON.parse(String(init.body))).toEqual({ codigo: 'ORIG-7K3M-9QXA', aparelho: 'PC do bar' });
    const texto = readFileSync(join(pasta, ARQUIVO_LICENCA), 'utf8');
    expect(texto).not.toContain(TOKEN);
    expect(arquivo()['licencaAssinada']).toEqual(JSON.parse(JSON.stringify((respostas.ativar as { corpo: { licencaAssinada: unknown } }).corpo.licencaAssinada)));
    expect(cripto.decifrar(Buffer.from(arquivo()['tokenCifrado'] as string, 'base64'))).toBe(TOKEN);
  });

  it('licencaEstado (resumo) traz a conferidaEm e nunca o token', async () => {
    const l = iniciar();
    await l.ativar('ORIG-7K3M-9QXA');
    const r = l.resumo();
    expect(r).toMatchObject({ tipo: 'liberado', conferidaEm: AGORA, relogioAtrasado: false, semLicenca: false });
    expect(JSON.stringify(r)).not.toContain(TOKEN);
    expect(JSON.stringify(r)).not.toContain('tokenCifrado');
  });

  it('código errado, limite e sem internet dão a mensagem certa e não gravam nada', async () => {
    const l = iniciar();
    respostas.ativar = { status: 401, corpo: { erro: 'Código inválido' } };
    await expect(l.ativar('ORIG-AAAA-BBBB')).rejects.toThrow(MSG_CODIGO_INVALIDO);
    respostas.ativar = { status: 400, corpo: { erro: 'Código inválido' } };
    await expect(l.ativar('xyz')).rejects.toThrow(MSG_CODIGO_INVALIDO);
    respostas.ativar = { status: 429, corpo: { erro: 'Muitas tentativas. Tente de novo em uma hora' } };
    await expect(l.ativar('ORIG-AAAA-BBBB')).rejects.toThrow('Muitas tentativas. Tente de novo em uma hora');
    respostas.ativar = 'sem-rede';
    await expect(l.ativar('ORIG-AAAA-BBBB')).rejects.toThrow(MSG_SEM_INTERNET_LICENCA);
    await expect(l.ativar('   ')).rejects.toThrow(MSG_CODIGO_INVALIDO);
    expect(arquivo()).toMatchObject({ tokenCifrado: null, licencaAssinada: null });
    expect(l.estado().tipo).toBe('prazo-ativacao');
  });

  it('com a central de fábrica (não configurada) recusa sem chamar a rede', async () => {
    const l = iniciar({ urlCentral: URL_CENTRAL_PADRAO });
    await expect(l.ativar('ORIG-7K3M-9QXA')).rejects.toThrow(MSG_CENTRAL_NAO_CONFIGURADA);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('licença assinada por outra chave não vale (o token fica para a próxima conferência)', async () => {
    const outro = generateKeyPairSync('ed25519');
    respostas.ativar = { status: 200, corpo: { token: TOKEN, licencaAssinada: assinar(licenca(), (d) => new Uint8Array(sign(null, d, outro.privateKey))) } };
    const l = iniciar();
    await expect(l.ativar('ORIG-7K3M-9QXA')).rejects.toThrow(MSG_LICENCA_NAO_CONFERE);
    expect(l.estado().tipo).toBe('prazo-ativacao');
    expect(arquivo()['tokenCifrado']).not.toBeNull();
  });
});

describe('conferência', () => {
  const ativado = async (): Promise<void> => {
    await iniciar().ativar('ORIG-7K3M-9QXA');
    buscar.mockClear();
  };

  it('roda ao iniciar e a cada 6 h, com o token e a versão', async () => {
    await ativado();
    iniciar();
    await andar();
    expect(chamadas('conferir')).toHaveLength(1);
    const [url, init] = chamadas('conferir')[0]! as [string, RequestInit];
    expect(url).toBe(`${URL}/functions/v1/conferir`);
    expect(JSON.parse(String(init.body))).toEqual({ token: TOKEN, versao: '1.2.3' });
    await andar(6 * 3600_000 - 1000);
    expect(chamadas('conferir')).toHaveLength(1);
    await andar(1000);
    expect(chamadas('conferir')).toHaveLength(2);
    await andar(6 * 3600_000);
    expect(chamadas('conferir')).toHaveLength(3);
  });

  it('uma conferência boa troca a licença e a conferidaEm', async () => {
    await ativado();
    vi.setSystemTime(new Date(Date.parse(AGORA) + 3 * DIA));
    respostas.conferir = { status: 200, corpo: { licencaAssinada: assinada({ situacao: 'vencida', validaAte: '2026-12-17' }) } };
    const l = iniciar();
    await andar();
    expect(l.estado()).toMatchObject({ tipo: 'bloqueado', motivo: 'vencida' });
    expect(l.resumo().conferidaEm).toBe(new Date(Date.parse(AGORA) + 3 * DIA).toISOString());
  });

  it('sem internet o laço não lança e o estado fica; o botão "conferir agora" diz sem internet', async () => {
    await ativado();
    respostas.conferir = 'sem-rede';
    const l = iniciar();
    await andar();
    expect(l.estado()).toMatchObject({ tipo: 'liberado' });
    await andar(6 * 3600_000);
    expect(chamadas('conferir')).toHaveLength(2);
    expect(l.resumo().conferidaEm).toBe(AGORA);
    await expect(l.conferir()).rejects.toThrow(MSG_SEM_INTERNET_LICENCA);
  });

  it('erro 500 da central também não derruba o laço', async () => {
    await ativado();
    respostas.conferir = { status: 500, corpo: { erro: 'Erro na central' } };
    const l = iniciar();
    await andar();
    expect(l.estado().tipo).toBe('liberado');
    await expect(l.conferir()).rejects.toThrow('Erro na central');
  });

  it('sem internet por mais de 7 dias bloqueia como sem-conferencia', async () => {
    await ativado();
    respostas.conferir = 'sem-rede';
    const l = iniciar();
    await andar(6 * 3600_000);
    expect(chamadas('conferir')).toHaveLength(2);
    vi.setSystemTime(new Date(Date.parse(AGORA) + 7 * DIA + 3600_000));
    expect(l.estado()).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    expect(l.podeVender()).toBe(false);
  });

  it('token apagado na central (novo código): limpa token e licença, guarda a primeiraVez e pede ativação', async () => {
    await ativado();
    vi.setSystemTime(new Date(Date.parse(AGORA) + 10 * DIA));
    respostas.conferir = { status: 401, corpo: { erro: 'Licença não encontrada' } };
    const l = iniciar();
    await andar();
    expect(arquivo()).toMatchObject({ tokenCifrado: null, licencaAssinada: null, conferidaEm: null, primeiraVez: AGORA });
    expect(l.estado()).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
    // sem token, não confere mais até ativar
    buscar.mockClear();
    await andar(6 * 3600_000);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('resposta antiga repetida (emitidaEm mais velho que o guardado) é ignorada', async () => {
    await ativado();
    respostas.conferir = { status: 200, corpo: { licencaAssinada: assinada({ situacao: 'vitalicia', validaAte: null, emitidaEm: '2026-12-01T00:00:00.000Z' }) } };
    const l = iniciar();
    await andar();
    expect(l.estado()).toMatchObject({ tipo: 'liberado', licenca: { situacao: 'ativa', emitidaEm: AGORA } });
    expect(l.resumo().conferidaEm).toBe(AGORA);
  });

  it('licença emitida mais de 5 min à frente do relógio: guarda e avisa relogioAtrasado', async () => {
    const adiante = new Date(Date.parse(AGORA) + 10 * 60_000).toISOString();
    respostas.ativar = { status: 200, corpo: { token: TOKEN, licencaAssinada: assinada({ emitidaEm: adiante }) } };
    const l = iniciar();
    await l.ativar('ORIG-7K3M-9QXA');
    expect(l.resumo()).toMatchObject({ relogioAtrasado: true, conferidaEm: adiante });
    expect((arquivo()['licencaAssinada'] as LicencaAssinada).licenca.emitidaEm).toBe(adiante);
    vi.setSystemTime(new Date(Date.parse(adiante)));
    expect(l.resumo()).toMatchObject({ relogioAtrasado: false, tipo: 'liberado' });
  });
});

describe('disco e relógio', () => {
  it('validaAte adulterado no licenca.json vale como sem licença: prazo de ativação ou sem-ativacao', async () => {
    await iniciar().ativar('ORIG-7K3M-9QXA');
    controle?.parar();
    respostas.conferir = 'sem-rede';
    mexerNoArquivo((a) => { (a['licencaAssinada'] as { licenca: Licenca }).licenca.validaAte = '2099-12-31'; });
    expect(iniciar().estado()).toEqual({ tipo: 'prazo-ativacao', ate: '2026-12-22' });
    mexerNoArquivo((a) => { a['primeiraVez'] = new Date(Date.parse(AGORA) - 10 * DIA).toISOString(); });
    const l = iniciar();
    expect(l.estado()).toEqual({ tipo: 'bloqueado', motivo: 'sem-ativacao', licenca: null });
    expect(l.podeVender()).toBe(false);
  });

  it('licenca.json estragado não dá prazo novo', () => {
    iniciar();
    controle?.parar();
    writeFileSync(join(pasta, ARQUIVO_LICENCA), '{ não é json');
    expect(iniciar().estado()).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-ativacao' });
  });

  it('ultimoVisto sobe e é gravado no máximo uma vez por minuto; relógio voltado depois de reiniciar bloqueia', async () => {
    await iniciar().ativar('ORIG-7K3M-9QXA');
    respostas.conferir = 'sem-rede';
    const l = iniciar();
    await andar();
    vi.setSystemTime(new Date(Date.parse(AGORA) + 2 * 60_000));
    l.estado();
    const visto1 = arquivo()['ultimoVisto'];
    expect(visto1).toBe(new Date(Date.parse(AGORA) + 2 * 60_000).toISOString());
    vi.setSystemTime(new Date(Date.parse(AGORA) + 2 * 60_000 + 30_000));
    l.estado();
    expect(arquivo()['ultimoVisto']).toBe(visto1);
    vi.setSystemTime(new Date(Date.parse(AGORA) + 2 * DIA));
    l.estado();
    expect(arquivo()['ultimoVisto']).toBe(new Date(Date.parse(AGORA) + 2 * DIA).toISOString());
    // reinicia com o relógio voltado 1 dia
    vi.setSystemTime(new Date(Date.parse(AGORA) + 1 * DIA));
    const voltado = iniciar();
    expect(voltado.estado()).toMatchObject({ tipo: 'bloqueado', motivo: 'sem-conferencia' });
    expect(arquivo()['ultimoVisto']).toBe(new Date(Date.parse(AGORA) + 2 * DIA).toISOString());
  });

  it('o laço de 1 min também grava o ultimoVisto, sem ninguém perguntar o estado', async () => {
    iniciar();
    await andar(5 * 60_000);
    expect(arquivo()['ultimoVisto']).toBe(new Date(Date.parse(AGORA) + 5 * 60_000).toISOString());
  });
});

describe('ORIGEM_SEM_LICENCA', () => {
  it('vale só fora do programa instalado', () => {
    expect(semLicencaPermitido({ ORIGEM_SEM_LICENCA: '1' }, false)).toBe(true);
    expect(semLicencaPermitido({ ORIGEM_SEM_LICENCA: '1' }, true)).toBe(false);
    expect(semLicencaPermitido({}, false)).toBe(false);
    expect(semLicencaPermitido({ ORIGEM_SEM_LICENCA: 'true' }, false)).toBe(false);
  });

  it('com semLicenca libera vender mesmo bloqueado e não confere nada', async () => {
    iniciar();
    controle?.parar();
    mexerNoArquivo((a) => { a['primeiraVez'] = new Date(Date.parse(AGORA) - 10 * DIA).toISOString(); a['tokenCifrado'] = cripto.cifrar(TOKEN).toString('base64'); });
    const l = iniciar({ semLicenca: true });
    await andar(6 * 3600_000);
    expect(buscar).not.toHaveBeenCalled();
    expect(l.estado().tipo).toBe('bloqueado');
    expect(l.podeVender()).toBe(true);
    expect(l.resumo().semLicenca).toBe(true);
  });
});

describe('central.ts', () => {
  it('sem central.json usa os valores de fábrica (não configurada, chave de teste)', () => {
    expect(lerConfigCentral(pasta)).toEqual(CENTRAL_PADRAO);
    expect(centralConfigurada(CENTRAL_PADRAO)).toBe(false);
    expect(Buffer.from(CHAVE_PUBLICA_PADRAO, 'base64')).toHaveLength(32);
  });

  it('o central.json troca url, anon e chave pública; campo torto fica com o de fábrica', () => {
    mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, 'central.json'), JSON.stringify({ url: 'https://abc.supabase.co/', anon: 'a1', chavePublica: chavePublica }));
    const c = lerConfigCentral(pasta);
    expect(c).toEqual({ url: 'https://abc.supabase.co', anon: 'a1', chavePublica });
    expect(centralConfigurada(c)).toBe(true);
    writeFileSync(join(pasta, 'central.json'), JSON.stringify({ url: 'http://abc.supabase.co', anon: 5 }));
    expect(lerConfigCentral(pasta)).toEqual(CENTRAL_PADRAO);
    writeFileSync(join(pasta, 'central.json'), 'lixo');
    expect(lerConfigCentral(pasta)).toEqual(CENTRAL_PADRAO);
    expect(existsSync(join(pasta, 'central.json'))).toBe(true);
  });

  it('o verificador com chave pública inválida recusa tudo', () => {
    const d = new Uint8Array([1, 2, 3]);
    expect(verificadorEd25519('xx')(d, assinarBytes(d))).toBe(false);
    expect(verificadorEd25519(chavePublica)(d, assinarBytes(d))).toBe(true);
    expect(verificadorEd25519(chavePublica)(d, new Uint8Array(3))).toBe(false);
  });
});
