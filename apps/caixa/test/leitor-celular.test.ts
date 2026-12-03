// Servidor HTTPS do leitor no celular: certificado gerado de verdade, servidor real em porta 0, cliente https que
// confia só nesse certificado.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:https';
import { connect as conectarTls } from 'node:tls';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErroComando } from '@origem/core';
import {
  ARQUIVO_TOKEN_LEITOR, certificadoCobre, certificadoLeitor, criarChaveLeitor, ErroLeitor, iniciarServidorLeitor, LIMITE_LEITURAS_POR_SEGUNDO,
  msgLeitorFora, MSG_QR_INVALIDO, portaDoLeitor, urlDoLeitor, type ChaveLeitor, type LeituraFeita, type ServidorLeitor, type Tls,
} from '../src/main/leitorCelular';

let pasta: string;
let tls: Tls;
let chave: ChaveLeitor;
let srv: ServidorLeitor;
let relogio = 1_000_000;
let avancar: ReturnType<typeof vi.fn<(codigo: string, comandoId: string) => Promise<LeituraFeita>>>;

interface Resposta { status: number; headers: Record<string, string | string[] | undefined>; texto: string; json: () => any }

function pedir(metodo: string, caminho: string, opcoes: { token?: string; corpo?: unknown; bruto?: string; tipo?: string } = {}): Promise<Resposta> {
  const corpo = opcoes.bruto ?? (opcoes.corpo === undefined ? undefined : JSON.stringify(opcoes.corpo));
  const headers: Record<string, string> = {};
  if (corpo !== undefined) headers['content-type'] = opcoes.tipo ?? 'application/json';
  if (opcoes.token !== undefined) headers['authorization'] = `Bearer ${opcoes.token}`;
  return new Promise((resolver, rejeitar) => {
    const req = request({ host: '127.0.0.1', port: srv.porta, method: metodo, path: caminho, headers, ca: tls.cert }, (res) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString('utf8');
        resolver({ status: res.statusCode ?? 0, headers: res.headers, texto, json: () => JSON.parse(texto) });
      });
    });
    req.on('error', rejeitar);
    req.end(corpo);
  });
}

const ID = '7f0c2a52-3c1e-4a51-9d0b-0a1b2c3d4e5f';
const ler = (token: string, codigo: unknown = '000123', comandoId: unknown = ID) => pedir('POST', '/api/leitor/avancar', { token, corpo: { codigo, comandoId } });

beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'leitor-'));
  tls = await certificadoLeitor(pasta, '127.0.0.1');
});
afterAll(() => rmSync(pasta, { recursive: true, force: true }));

beforeEach(async () => {
  relogio += 10_000;
  rmSync(join(pasta, ARQUIVO_TOKEN_LEITOR), { force: true });
  chave = criarChaveLeitor(pasta);
  avancar = vi.fn(async (codigo: string) => ({ numero: Number(codigo), de: 'novo' as const, para: 'em_preparo' as const }));
  srv = await iniciarServidorLeitor({ porta: 0, host: '127.0.0.1', chave, tls, avancar, agora: () => relogio });
});
afterEach(async () => { await srv.parar(); });

describe('certificado do leitor', () => {
  it('é gerado uma vez e reaproveitado (a chave privada fica no userData)', async () => {
    expect(tls.cert).toContain('BEGIN CERTIFICATE');
    expect(tls.key).toContain('PRIVATE KEY');
    expect(await certificadoLeitor(pasta, '127.0.0.1')).toEqual(tls);
  });

  it('sem rede não fica preso a 127.0.0.1: numa rede que o guardado não cobre, gera de novo com esse IP (e guarda)', async () => {
    const p = mkdtempSync(join(tmpdir(), 'leitor-cert-'));
    try {
      const semRede = await certificadoLeitor(p, '127.0.0.1');
      expect(certificadoCobre(semRede.cert, '127.0.0.1')).toBe(true);
      expect(certificadoCobre(semRede.cert, '192.168.0.10')).toBe(false);
      const naRede = await certificadoLeitor(p, '192.168.0.10');
      expect(naRede.cert).not.toBe(semRede.cert);
      expect(certificadoCobre(naRede.cert, '192.168.0.10')).toBe(true);
      expect(certificadoCobre(naRede.cert, '127.0.0.1')).toBe(true);
      // depois: o mesmo IP e o caixa sem rede reaproveitam o guardado
      expect(await certificadoLeitor(p, '192.168.0.10')).toEqual(naRede);
      expect(await certificadoLeitor(p, '127.0.0.1')).toEqual(naRede);
    } finally {
      rmSync(p, { recursive: true, force: true });
    }
  });

  it('o servidor troca o certificado sem cair', async () => {
    srv.trocarCertificado(tls);
    expect(srv.tls()).toEqual(tls);
    expect((await pedir('GET', '/leitor')).status).toBe(200);
  });
});

describe('token do QR', () => {
  it('só o hash fica no arquivo; o texto do token vive só na memória desta execução', () => {
    expect(chave.temChave()).toBe(false);
    expect(chave.tokenAtual()).toBeNull();
    const t = chave.gerar();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes em base64url
    expect(chave.tokenAtual()).toBe(t);
    const arquivo = readFileSync(join(pasta, ARQUIVO_TOKEN_LEITOR), 'utf8');
    expect(arquivo).not.toContain(t);
    // caixa reaberto: o token antigo continua valendo, mas o texto dele não existe mais
    const depois = criarChaveLeitor(pasta);
    expect(depois.temChave()).toBe(true);
    expect(depois.tokenAtual()).toBeNull();
    expect(depois.confere(t)).toBe(true);
    expect(depois.confere(`${t}x`)).toBe(false);
    expect(depois.confere(undefined)).toBe(false);
  });

  it('o endereço do QR leva o token no fragmento; a porta do leitor é a do garçom + 1', () => {
    expect(urlDoLeitor('https://192.168.0.10:5001', 'abc')).toBe('https://192.168.0.10:5001/leitor#t=abc');
    expect(portaDoLeitor(5000)).toBe(5001);
    expect(msgLeitorFora(Object.assign(new Error('x'), { code: 'EADDRINUSE' }), 5001))
      .toBe('Não foi possível abrir o leitor no celular (porta 5001 ocupada)');
  });
});

describe('POST /api/leitor/avancar', () => {
  it('token inválido, ausente ou antigo → 401, sem avançar nada', async () => {
    const t = chave.gerar();
    for (const r of [await ler('errado'), await pedir('POST', '/api/leitor/avancar', { corpo: { codigo: '1', comandoId: ID } })]) {
      expect(r.status).toBe(401);
      expect(r.json()).toEqual({ erro: MSG_QR_INVALIDO });
    }
    const novo = chave.gerar(); // recarregar o QR
    const velho = await ler(t);
    expect(velho.status).toBe(401);
    expect(velho.json().erro).toBe('QR code inválido — leia de novo no caixa');
    expect(avancar).not.toHaveBeenCalled();
    expect((await ler(novo)).status).toBe(200);
  });

  it('sem QR gerado nenhum, nada passa', async () => {
    expect((await ler('qualquer')).status).toBe(401);
  });

  it('a leitura avança o pedido e responde número, de, para e o texto', async () => {
    const t = chave.gerar();
    const r = await ler(t);
    expect(r.status).toBe(200);
    expect(r.json()).toEqual({ numero: 123, de: 'novo', para: 'em_preparo', texto: 'Pedido 123 → Em preparo' });
    // o id vindo do celular ganha o prefixo leitor: (não colide com ids de outros comandos)
    expect(avancar).toHaveBeenCalledWith('000123', `leitor:${ID}`);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('corpo fora do formato → 400 Leitura inválida', async () => {
    const t = chave.gerar();
    const ruins: [unknown, unknown][] = [
      ['abc', ID], ['', ID], ['1234567890123456', ID], [123, ID], ['12 3', ID], [null, ID],
      ['123', null], ['123', 'curto'], ['123', 'x'.repeat(65)], ['123', 'a b c d e f g h i j k'],
    ];
    for (const [codigo, comandoId] of ruins) {
      relogio += 1000; // fora do limite por segundo
      const r = await ler(t, codigo, comandoId);
      expect(r.status, JSON.stringify([codigo, comandoId])).toBe(400);
      expect(r.json()).toEqual({ erro: 'Leitura inválida' });
    }
    relogio += 1000;
    expect((await pedir('POST', '/api/leitor/avancar', { token: t, bruto: '[1]' })).status).toBe(400);
    expect((await pedir('POST', '/api/leitor/avancar', { token: t, bruto: '{' })).status).toBe(400);
    expect((await pedir('POST', '/api/leitor/avancar', { token: t, bruto: 'codigo=1', tipo: 'text/plain' })).status).toBe(415);
    expect((await pedir('POST', '/api/leitor/avancar', { token: t, corpo: { codigo: '1', comandoId: ID, x: 'y'.repeat(2000) } })).status).toBe(413);
    expect(avancar).not.toHaveBeenCalled();
  });

  it(`no máximo ${LIMITE_LEITURAS_POR_SEGUNDO} leituras por segundo por IP (429); no segundo seguinte volta`, async () => {
    const t = chave.gerar();
    for (let i = 0; i < LIMITE_LEITURAS_POR_SEGUNDO; i++) expect((await ler(t)).status).toBe(200);
    const demais = await ler(t);
    expect(demais.status).toBe(429);
    // conta antes do token: um token errado também gasta o limite
    expect((await ler('errado')).status).toBe(429);
    relogio += 1000;
    expect((await ler(t)).status).toBe(200);
  });

  it('erro do pedido (ErroComando/ErroLeitor) → 422 com o texto; erro inesperado → 500 sem vazar a mensagem', async () => {
    const t = chave.gerar();
    avancar.mockRejectedValueOnce(new ErroComando('Pedido 9 não encontrado'));
    let r = await ler(t, '9');
    expect([r.status, r.json()]).toEqual([422, { erro: 'Pedido 9 não encontrado' }]);
    avancar.mockRejectedValueOnce(new ErroLeitor('Abra o caixa com um operador para usar o leitor'));
    r = await ler(t, '9');
    expect([r.status, r.json()]).toEqual([422, { erro: 'Abra o caixa com um operador para usar o leitor' }]);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    avancar.mockRejectedValueOnce(new Error('SQLITE_BUSY: segredo interno'));
    r = await ler(t, '9');
    expect([r.status, r.json()]).toEqual([500, { erro: 'Erro no servidor da loja' }]);
    expect(String(log.mock.calls[0])).not.toContain(t);
    log.mockRestore();
  });
});

describe('página do leitor', () => {
  it('serve /leitor, /leitor.js e /leitor.css com CSP só self; o resto é 404', async () => {
    const html = await pedir('GET', '/leitor');
    expect(html.status).toBe(200);
    expect(html.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(html.texto).toContain('<script src="/leitor.js" defer></script>');
    expect(html.texto).not.toMatch(/<script>|style=/);
    expect(html.headers['content-security-policy']).toContain("script-src 'self'");
    const js = await pedir('GET', '/leitor.js');
    expect([js.status, js.headers['content-type']]).toEqual([200, 'text/javascript; charset=utf-8']);
    expect(js.texto).toContain("getUserMedia({ video: { facingMode: 'environment' }");
    expect((await pedir('GET', '/leitor.css')).status).toBe(200);
    for (const c of ['/', '/api/leitor/avancar', '/painel/', '/../origem.db', '/leitor-celular-chave.pem']) {
      expect((await pedir('GET', c)).status, c).toBe(404);
    }
  });

  it('porta ocupada: o segundo servidor falha ao subir (o caixa mostra a mensagem na aba)', async () => {
    await expect(iniciarServidorLeitor({ porta: srv.porta, host: '127.0.0.1', chave, tls, avancar }))
      .rejects.toMatchObject({ code: 'EADDRINUSE' });
  });
});

describe('requisição torta (F1)', () => {
  it('GET // (URL que não dá para ler) responde 404 e o servidor segue no ar', async () => {
    const resposta = await new Promise<string>((resolver, rejeitar) => {
      const s = conectarTls({ host: '127.0.0.1', port: srv.porta, ca: tls.cert }, () => s.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
      const partes: Buffer[] = [];
      s.on('data', (d: Buffer) => partes.push(d));
      s.on('end', () => resolver(Buffer.concat(partes).toString('latin1')));
      s.on('error', rejeitar);
    });
    expect(resposta).toMatch(/^HTTP\/1\.1 404/);
    expect((await pedir('GET', '/leitor')).status).toBe(200);
  });
});