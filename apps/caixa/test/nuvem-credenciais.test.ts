import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VERSAO_SITE_ONLINE } from '@origem/core';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { criarApi, linkExternoPermitido, type ApiCaixa } from '../src/main/api';
import {
  criarConexaoNuvem, lerCredenciaisNuvem, MSG_CHAVES_NUVEM, MSG_CHAVES_TROCADAS, MSG_URL_NUVEM, salvarCredenciaisNuvem, type ConexaoNuvem, type Cripto,
} from '../src/main/nuvem/credenciais';
import type { RemotoLoja } from '../src/main/nuvem/remoto';
import type { ResultadoConferir } from '../src/shared/api';
import { semearPessoas } from './fixtures/pessoas';

// "criptografia" de teste: inverte os bytes (o arquivo nunca tem o texto puro)
const cripto: Cripto = {
  cifrar: (s) => Buffer.from(s, 'utf8').reverse(),
  decifrar: (b) => Buffer.from(b).reverse().toString('utf8'),
};
/** uma chave do formato antigo (JWT) com o papel dado */
const jwt = (role: string): string => {
  const parte = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${parte({ alg: 'HS256', typ: 'JWT' })}.${parte({ iss: 'supabase', ref: 'abcdefgh', role })}.assinatura-${role}`;
};
const ANON = jwt('anon');
const SERVICO = jwt('service_role');
const CRED = { url: 'https://abcdefgh.supabase.co', anon: ANON, servico: SERVICO };

const remotoFalso = (): RemotoLoja => ({
  publicar: vi.fn(async () => {}), enviarFoto: vi.fn(async () => 'https://x/f.jpg'), batimento: vi.fn(async () => {}),
  pedidosNovos: vi.fn(async () => []), marcar: vi.fn(async () => {}), limparPessoais: vi.fn(async () => 0),
  visitas: vi.fn(async () => ({ total: 20, porOrigem: [{ de: 'whatsapp', visitas: 15 }, { de: 'direto', visitas: 5 }] })),
  conferir: vi.fn(async (): Promise<ResultadoConferir> => 'ok'),
});

let pasta: string;
beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'nuvem-')); });
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

describe('credenciais da nuvem', () => {
  it('sem arquivo: null', () => {
    expect(lerCredenciaisNuvem(pasta, cripto)).toBeNull();
  });

  it('salva e lê de volta; o arquivo não tem as chaves em texto puro', () => {
    salvarCredenciaisNuvem(pasta, CRED, cripto);
    expect(lerCredenciaisNuvem(pasta, cripto)).toEqual(CRED);
    const bruto = readFileSync(join(pasta, 'nuvem.json'), 'utf8');
    expect(bruto).not.toContain(CRED.servico);
    expect(bruto).not.toContain(CRED.anon);
  });

  it('recusa url que não seja https://<projeto>.supabase.co e chaves vazias', () => {
    for (const url of ['http://abc.supabase.co', 'https://abc.supabase.com', 'https://evil.com/?x=.supabase.co', 'https://supabase.co', 'abc']) {
      expect(() => salvarCredenciaisNuvem(pasta, { ...CRED, url }, cripto)).toThrow(MSG_URL_NUVEM);
    }
    expect(() => salvarCredenciaisNuvem(pasta, { ...CRED, anon: '  ' }, cripto)).toThrow(MSG_CHAVES_NUVEM);
    expect(() => salvarCredenciaisNuvem(pasta, { ...CRED, servico: '' }, cripto)).toThrow(MSG_CHAVES_NUVEM);
    expect(existsSync(join(pasta, 'nuvem.json'))).toBe(false);
  });

  it('aceita a url com barra no fim e apara as chaves', () => {
    salvarCredenciaisNuvem(pasta, { url: 'https://abc-1.supabase.co/', anon: ` ${ANON} `, servico: ` ${SERVICO} ` }, cripto);
    expect(lerCredenciaisNuvem(pasta, cripto)).toEqual({ url: 'https://abc-1.supabase.co', anon: ANON, servico: SERVICO });
  });

  it('aceita as chaves do formato novo (sb_publishable_ e sb_secret_)', () => {
    const novas = { url: CRED.url, anon: 'sb_publishable_abc123', servico: 'sb_secret_xyz789' };
    salvarCredenciaisNuvem(pasta, novas, cripto);
    expect(lerCredenciaisNuvem(pasta, cripto)).toEqual(novas);
  });

  it('recusa as chaves trocadas, iguais ou de formato errado, sem gravar nada', () => {
    const ruins: { anon: string; servico: string }[] = [
      // trocadas (JWT e formato novo)
      { anon: SERVICO, servico: ANON },
      { anon: 'sb_secret_xyz789', servico: 'sb_publishable_abc123' },
      // iguais
      { anon: ANON, servico: ANON },
      { anon: SERVICO, servico: SERVICO },
      { anon: 'sb_publishable_abc', servico: 'sb_publishable_abc' },
      // prefixo ou papel errado
      { anon: 'sb_secret_abc', servico: SERVICO },
      { anon: ANON, servico: 'sb_publishable_abc' },
      { anon: 'anon-publica-123', servico: SERVICO },
      { anon: ANON, servico: 'servico-secreta-456' },
      { anon: jwt('authenticated'), servico: SERVICO },
      { anon: 'a.b.c', servico: SERVICO },
    ];
    for (const c of ruins) expect(() => salvarCredenciaisNuvem(pasta, { url: CRED.url, ...c }, cripto)).toThrow(MSG_CHAVES_TROCADAS);
    expect(MSG_CHAVES_TROCADAS).toBe('As chaves estão trocadas ou inválidas: confira o passo 2');
    expect(existsSync(join(pasta, 'nuvem.json'))).toBe(false);
  });

  it('arquivo corrompido ou que não decifra: null (o dono conecta de novo)', () => {
    writeFileSync(join(pasta, 'nuvem.json'), '{nada');
    expect(lerCredenciaisNuvem(pasta, cripto)).toBeNull();
    salvarCredenciaisNuvem(pasta, CRED, cripto);
    expect(lerCredenciaisNuvem(pasta, { decifrar: () => { throw new Error('outra conta do Windows'); } })).toBeNull();
  });

  it('a conexão cria o remoto com as credenciais salvas e troca ao conectar de novo', () => {
    const criar = vi.fn(() => remotoFalso());
    const c = criarConexaoNuvem({ pasta, cripto, criarRemoto: criar });
    expect(c.remoto()).toBeNull();
    c.conectar(CRED);
    const r = c.remoto();
    expect(r).not.toBeNull();
    expect(c.remoto()).toBe(r);
    expect(criar).toHaveBeenCalledWith(CRED);
    c.conectar({ ...CRED, servico: 'sb_secret_outra' });
    expect(c.remoto()).not.toBe(r);
    // reabrir o caixa lê do arquivo
    expect(criarConexaoNuvem({ pasta, cripto, criarRemoto: criar }).credenciais()).toEqual({ url: CRED.url, anon: CRED.anon });
  });

  it('o endereço do site: só https e guardado fora das chaves', () => {
    const c = criarConexaoNuvem({ pasta, cripto, criarRemoto: remotoFalso });
    expect(() => c.definirSite('http://loja.pages.dev')).toThrow('O endereço do site precisa começar com https://');
    c.definirSite('https://origem.pages.dev/');
    expect(c.site()).toBe('https://origem.pages.dev');
    expect(criarConexaoNuvem({ pasta, cripto, criarRemoto: remotoFalso }).site()).toBe('https://origem.pages.dev');
  });
});

describe('a ponte da nuvem', () => {
  let db: SqlDriver;
  let api: ApiCaixa;
  let conexao: ConexaoNuvem;
  let remoto: RemotoLoja;
  let site: string;
  let escolhida: string | null;
  const aoConectar = vi.fn();
  const abrirExterno = vi.fn(async (_url: string) => {});
  beforeEach(async () => {
    db = driverNodeSqlite(':memory:');
    migrar(db);
    semearPessoas(db);
    remoto = remotoFalso();
    conexao = criarConexaoNuvem({ pasta, cripto, criarRemoto: () => remoto });
    site = join(pasta, 'site-montado');
    mkdirSync(join(site, 'assets'), { recursive: true });
    writeFileSync(join(site, 'index.html'), '<html></html>');
    writeFileSync(join(site, 'assets', 'app.js'), 'x');
    aoConectar.mockClear();
    escolhida = pasta;
    abrirExterno.mockClear();
    api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, {
      abrirExterno, qr: async (t) => `QR:${t}`,
      nuvem: {
        conexao, pastaSite: site, aoConectar, escolherPasta: async () => escolhida,
        estado: () => ({ conectado: conexao.remoto() !== null, publicadoEm: '2026-12-10T20:00:00.000Z', ultimoPedidoEm: null, erro: null }),
      },
    });
    await api.entrarOperador('1234');
  });

  it('nuvemEstado só tem o estado, nunca as chaves', async () => {
    await api.conectarNuvem(CRED, '9999');
    const e = await api.nuvemEstado();
    expect(e).toEqual({ conectado: true, publicadoEm: '2026-12-10T20:00:00.000Z', ultimoPedidoEm: null, erro: null, site: null, siteDesatualizado: false });
    const json = JSON.stringify(e);
    expect(json).not.toContain(CRED.servico);
    expect(json).not.toContain(CRED.anon);
  });

  it('conectarNuvem pede o gerente, mostra o erro da url e confere a conexão', async () => {
    await expect(api.conectarNuvem(CRED, '1234')).rejects.toThrow(/gerente/i);
    await expect(api.conectarNuvem({ ...CRED, url: 'https://x.com' }, '9999')).rejects.toThrow(MSG_URL_NUVEM);
    expect(conexao.remoto()).toBeNull();
    expect(await api.conectarNuvem(CRED, '9999')).toBe('ok');
    expect(aoConectar).toHaveBeenCalledTimes(1);
    expect(await api.conferirNuvem()).toBe('ok');
  });

  it('prepararSite pede o gerente, usa a pasta do diálogo, copia o site e escreve o config.json só com a chave anon', async () => {
    await api.conectarNuvem(CRED, '9999');
    const destino = join(pasta, 'escolhida');
    mkdirSync(destino);
    escolhida = destino;
    await expect(api.prepararSite('1234')).rejects.toThrow(/gerente/i);
    const feito = await api.prepararSite('9999');
    expect(feito).toBe(join(destino, 'site-loja-online'));
    expect(readFileSync(join(feito!, 'index.html'), 'utf8')).toBe('<html></html>');
    expect(existsSync(join(feito!, 'assets', 'app.js'))).toBe(true);
    const config = readFileSync(join(feito!, 'config.json'), 'utf8');
    expect(JSON.parse(config)).toEqual({ url: CRED.url, anon: CRED.anon, loja: 'origem', versaoSite: VERSAO_SITE_ONLINE });
    expect(config).not.toContain(CRED.servico);
    // desistiu no diálogo: nada
    escolhida = null;
    expect(await api.prepararSite('9999')).toBeNull();
  });

  it('prepararSite só depois do Conferir ok (passo 3)', async () => {
    vi.mocked(remoto.conferir).mockResolvedValue('sem_tabelas');
    expect(await api.conectarNuvem(CRED, '9999')).toBe('sem_tabelas');
    await expect(api.prepararSite('9999')).rejects.toThrow('Confira o banco (passo 3) antes de preparar o site');
    expect(await api.conferirNuvem()).toBe('sem_tabelas');
    await expect(api.prepararSite('9999')).rejects.toThrow('Confira o banco (passo 3) antes de preparar o site');
    vi.mocked(remoto.conferir).mockResolvedValue('ok');
    expect(await api.conferirNuvem()).toBe('ok');
    expect(await api.prepararSite('9999')).toBe(join(pasta, 'site-loja-online'));
  });

  it('prepararSite com o caixa recém-aberto confere antes (sem o Conferir desta sessão)', async () => {
    conexao.conectar(CRED);
    vi.mocked(remoto.conferir).mockResolvedValue('chave_invalida');
    await expect(api.prepararSite('9999')).rejects.toThrow('Confira o banco (passo 3) antes de preparar o site');
    expect(remoto.conferir).toHaveBeenCalledTimes(1);
    expect(existsSync(join(pasta, 'site-loja-online'))).toBe(false);
  });

  it('prepararSite recusa chaves trocadas já gravadas (nunca põe a service_role no config.json)', async () => {
    // um nuvem.json de antes da conferência das chaves, com a anon e a service_role trocadas
    const trocadas = { url: CRED.url, anon: SERVICO, servico: ANON };
    writeFileSync(join(pasta, 'nuvem.json'), JSON.stringify({ cifrado: cripto.cifrar(JSON.stringify(trocadas)).toString('base64') }));
    const c = criarConexaoNuvem({ pasta, cripto, criarRemoto: () => remoto });
    const a = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, {
      nuvem: { conexao: c, pastaSite: site, escolherPasta: async () => escolhida, estado: () => ({ conectado: true, publicadoEm: null, ultimoPedidoEm: null, erro: null }) },
    });
    await a.entrarOperador('1234');
    await expect(a.prepararSite('9999')).rejects.toThrow(MSG_CHAVES_TROCADAS);
    expect(existsSync(join(pasta, 'site-loja-online'))).toBe(false);
  });

  it('conectarNuvem com as chaves trocadas não grava e explica', async () => {
    await expect(api.conectarNuvem({ ...CRED, anon: SERVICO, servico: ANON }, '9999')).rejects.toThrow(MSG_CHAVES_TROCADAS);
    expect(conexao.remoto()).toBeNull();
  });

  it('prepararSite sem conectar ou sem o site montado explica o que falta', async () => {
    await expect(api.prepararSite('9999')).rejects.toThrow('Conecte à nuvem primeiro');
    await api.conectarNuvem(CRED, '9999');
    rmSync(join(site, 'index.html'));
    await expect(api.prepararSite('9999')).rejects.toThrow('O site da loja online não veio nesta versão do programa');
  });

  it('definirEnderecoSite pede o gerente e aparece no estado', async () => {
    await expect(api.definirEnderecoSite('https://origem.pages.dev', '1234')).rejects.toThrow(/gerente/i);
    await api.definirEnderecoSite('https://origem.pages.dev', '9999');
    expect((await api.nuvemEstado()).site).toBe('https://origem.pages.dev');
  });

  it('ligar a loja ou abrir e fechar o caixa manda o batimento na hora (fechar passa pela loja online)', async () => {
    const aoMudarSituacaoOnline = vi.fn();
    let fechouPelaLoja = 0;
    const aoFecharCaixa = async <T,>(fechar: () => T): Promise<T> => { fechouPelaLoja += 1; return fechar(); };
    const a = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoMudarSituacaoOnline, aoFecharCaixa });
    await a.entrarOperador('1234');
    await a.configurarMinhaLoja({ configId: 'ligar', parcial: { lojaOnlineLigada: true } }, '9999');
    expect(aoMudarSituacaoOnline).toHaveBeenCalledTimes(1);
    await a.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, undefined, '9999');
    expect(aoMudarSituacaoOnline).toHaveBeenCalledTimes(2);
    await a.executarComandoCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 }, undefined, '9999');
    expect(fechouPelaLoja).toBe(1);
    expect(aoMudarSituacaoOnline).toHaveBeenCalledTimes(3);
    expect(await a.sessaoAberta()).toBeNull();
  });

  it('"Atualize o site": com o site no ar e preparado por uma versão anterior (ou sem versão), até preparar de novo', async () => {
    await api.conectarNuvem(CRED, '9999');
    await api.definirEnderecoSite('https://origem.pages.dev', '9999');
    // site de antes da versão (o nuvem.json não tem sitePreparado)
    expect((await api.nuvemEstado()).siteDesatualizado).toBe(true);
    conexao.marcarSitePreparado(VERSAO_SITE_ONLINE - 1);
    expect((await api.nuvemEstado()).siteDesatualizado).toBe(true);
    await api.prepararSite('9999');
    expect(conexao.sitePreparado()).toBe(VERSAO_SITE_ONLINE);
    expect((await api.nuvemEstado()).siteDesatualizado).toBe(false);
    // a versão fica no nuvem.json, em claro e fora das chaves; reabrir o caixa lê de volta
    const arquivo = JSON.parse(readFileSync(join(pasta, 'nuvem.json'), 'utf8')) as Record<string, unknown>;
    expect(arquivo['sitePreparado']).toBe(VERSAO_SITE_ONLINE);
    expect(criarConexaoNuvem({ pasta, cripto, criarRemoto: () => remoto }).sitePreparado()).toBe(VERSAO_SITE_ONLINE);
  });

  it('sem o endereço do site, nada a atualizar', async () => {
    await api.conectarNuvem(CRED, '9999');
    expect((await api.nuvemEstado()).siteDesatualizado).toBe(false);
  });

  it('o SQL da 0009 para copiar', async () => {
    const sql = await api.sqlDaLojaOnline();
    expect(sql).toContain('create table if not exists loja_online');
    expect(sql).toContain('fotos-loja');
  });

  it('visitas pelo remoto (dias do período); sem conexão, zero', async () => {
    expect(await api.visitasOnline({ de: '2026-12-01', ate: '2026-12-10' })).toEqual({ total: 0, porOrigem: [] });
    await api.conectarNuvem(CRED, '9999');
    expect((await api.visitasOnline({ de: '2026-12-01', ate: '2026-12-10' })).total).toBe(20);
    expect(remoto.visitas).toHaveBeenCalledWith('origem', '2026-12-01', '2026-12-10');
  });

  it('definirEnderecoSite tira a barra do fim antes de salvar', async () => {
    await api.conectarNuvem(CRED, '9999');
    await api.definirEnderecoSite('https://origem.pages.dev//', '9999');
    expect((await api.nuvemEstado()).site).toBe('https://origem.pages.dev');
  });

  it('qrDoLink gera o QR de um endereço https e recusa o resto', async () => {
    expect(await api.qrDoLink('https://origem.pages.dev/?de=qr')).toBe('QR:https://origem.pages.dev/?de=qr');
    for (const ruim of ['javascript:alert(1)', 'file:///c:/x', 'origem', 'https://a b', '', 'http://origem.pages.dev', 'https://dono:senha@origem.pages.dev',
      `https://origem.pages.dev/?${'x'.repeat(300)}`]) await expect(api.qrDoLink(ruim)).rejects.toThrow('Endereço inválido');
  });

  it('abrirLinkExterno abre só WhatsApp, Supabase e Cloudflare por https', async () => {
    await api.abrirLinkExterno('https://wa.me/?text=https%3A%2F%2Forigem.pages.dev');
    await api.abrirLinkExterno('https://supabase.com/dashboard/new');
    expect(abrirExterno).toHaveBeenCalledTimes(2);
    for (const ruim of ['http://wa.me/?text=x', 'https://evil.com/wa.me', 'https://wa.me.evil.com/', 'https://user:senha@wa.me/', 'file:///c:/windows/system32/calc.exe', 'ftp://supabase.com']) {
      await expect(api.abrirLinkExterno(ruim)).rejects.toThrow('Este endereço não pode ser aberto por aqui');
    }
    expect(abrirExterno).toHaveBeenCalledTimes(2);
    expect(linkExternoPermitido('https://dash.cloudflare.com/sign-up')).toBe(true);
    expect(linkExternoPermitido('https://notcloudflare.com/')).toBe(false);
    expect(linkExternoPermitido(42)).toBe(false);
  });

  it('baixarAtualizacao abre só a página de downloads do Origem', async () => {
    await api.baixarAtualizacao();
    expect(abrirExterno).toHaveBeenLastCalledWith('https://github.com/PAPAIDOALOK/OrigemOS/releases/latest');
  });
});
