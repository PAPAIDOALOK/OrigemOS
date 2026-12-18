import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MSG_SEM_CUPS, scriptWindows, transporteCups, transporteDoComputador, transporteRede, transporteWindows } from '../src';

let server: Server | undefined;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

function ouvir(statusByte: number | null): Promise<{ porta: number; recebido: Buffer[] }> {
  const recebido: Buffer[] = [];
  return new Promise((resolve) => {
    server = createServer((s) => {
      s.on('data', (d) => {
        recebido.push(d);
        if (d.length === 3 && d[0] === 0x10 && d[1] === 0x04 && d[2] === 0x04 && statusByte !== null) s.write(Buffer.from([statusByte]));
      });
    }).listen(0, '127.0.0.1', () => {
      resolve({ porta: (server!.address() as { port: number }).port, recebido });
    });
  });
}
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('transporteRede', () => {
  it('consulta o status (DLE EOT 4) e envia os bytes', async () => {
    const { porta, recebido } = await ouvir(0x12);
    await transporteRede('127.0.0.1', porta).enviar(new Uint8Array([1, 2, 3, 4]));
    await esperar(50);
    const tudo = Buffer.concat(recebido);
    expect(Array.from(tudo.subarray(0, 3))).toEqual([0x10, 0x04, 0x04]);
    expect(Array.from(tudo.subarray(3))).toEqual([1, 2, 3, 4]);
  });

  it('bits 5/6 do status viram Sem papel e nada é enviado', async () => {
    const { porta, recebido } = await ouvir(0x72);
    await expect(transporteRede('127.0.0.1', porta).enviar(new Uint8Array([9]))).rejects.toThrow('Sem papel');
    await esperar(50);
    expect(Buffer.concat(recebido)).toHaveLength(3);
  });

  it('impressora que não responde ao status recebe os bytes mesmo assim', async () => {
    const { porta, recebido } = await ouvir(null);
    await transporteRede('127.0.0.1', porta, 3000, 100).enviar(new Uint8Array([7]));
    await esperar(50);
    expect(Array.from(Buffer.concat(recebido).subarray(3))).toEqual([7]);
  });

  it('conexão recusada vira Impressora desligada', async () => {
    const { porta } = await ouvir(0);
    await new Promise<void>((r) => server!.close(() => r()));
    server = undefined;
    await expect(transporteRede('127.0.0.1', porta).enviar(new Uint8Array([1]))).rejects.toThrow('Impressora desligada');
  });

  it('impressora que aceita a conexão e fica parada vira Impressora desligada (timeout de envio)', async () => {
    const { porta } = await ouvir(null); // não responde ao status; a espera do status é maior que o timeout de envio
    await expect(transporteRede('127.0.0.1', porta, 3000, 5000, 200).enviar(new Uint8Array([1])))
      .rejects.toThrow('Impressora desligada');
  });

  it('tempo esgotado ao conectar vira Impressora desligada', async () => {
    // endereço que não responde; timeout curto para o teste não esperar os 3 s
    await expect(transporteRede('10.255.255.1', 9100, 150).enviar(new Uint8Array([1]))).rejects.toThrow('Impressora desligada');
  });
});

function falsoSpawn(codigo: number, stderr = '') {
  const chamadas: { cmd: string; args: string[]; stdin: string }[] = [];
  const spawn = ((cmd: string, args: string[]) => {
    const c = { cmd, args, stdin: '' };
    chamadas.push(c);
    const handlers: Record<string, (x?: unknown) => void> = {};
    return {
      stdin: { on: () => {}, end: (s: string) => { c.stdin = s; setTimeout(() => handlers.close?.(codigo), 0); } },
      stderr: { on: (_: string, fn: (b: Buffer) => void) => { if (stderr) fn(Buffer.from(stderr)); } },
      on: (ev: string, fn: (x?: unknown) => void) => { handlers[ev] = fn; },
    };
  }) as never;
  return { spawn, chamadas };
}

describe('transporteWindows', () => {
  it('monta o script winspool RAW com os bytes em base64 e o manda pelo stdin do PowerShell', async () => {
    const { spawn, chamadas } = falsoSpawn(0);
    await transporteWindows("Cozinha 'A'", spawn).enviar(new Uint8Array([0x1b, 0x40, 0x41]));
    expect(chamadas[0]!.cmd).toBe('powershell');
    expect(chamadas[0]!.args).toEqual(['-NoProfile', '-NonInteractive', '-Command', '-']);
    const s = chamadas[0]!.stdin;
    expect(s).toContain('OpenPrinter');
    expect(s).toContain('WritePrinter');
    expect(s).toContain('"RAW"');
    expect(s).toContain(Buffer.from([0x1b, 0x40, 0x41]).toString('base64'));
    expect(s).toContain("'Cozinha ''A'''");
    expect(scriptWindows('X', new Uint8Array([1]))).toContain('FromBase64String');
  });

  it('erro no stdin do PowerShell rejeita em vez de estourar', async () => {
    const spawn = (() => {
      const h: Record<string, (x?: unknown) => void> = {};
      return {
        stdin: { on: (ev: string, fn: (x?: unknown) => void) => { h[`stdin:${ev}`] = fn; }, end: () => setTimeout(() => h['stdin:error']?.(new Error('EPIPE')), 0) },
        stderr: { on: () => {} },
        on: () => {},
      };
    }) as never;
    await expect(transporteWindows('X', spawn).enviar(new Uint8Array([1]))).rejects.toThrow('EPIPE');
  });

  it('código de saída diferente de zero rejeita com o stderr', async () => {
    const { spawn } = falsoSpawn(1, 'Impressora nao encontrada');
    await expect(transporteWindows('X', spawn).enviar(new Uint8Array([1]))).rejects.toThrow('Impressora nao encontrada');
  });
});

describe('transporteCups (Mac e Linux)', () => {
  it('chama lp -d <nome> -o raw e manda os bytes crus pelo stdin', async () => {
    const { spawn, chamadas } = falsoSpawn(0);
    await transporteCups('Cozinha_80mm', spawn).enviar(new Uint8Array([0x1b, 0x40, 0x41]));
    expect(chamadas[0]!.cmd).toBe('lp');
    expect(chamadas[0]!.args).toEqual(['-d', 'Cozinha_80mm', '-o', 'raw', '-t', 'Origem']);
    expect(Array.from(chamadas[0]!.stdin as unknown as Buffer)).toEqual([0x1b, 0x40, 0x41]);
  });

  it('código de saída diferente de zero rejeita com o stderr do lp', async () => {
    const { spawn } = falsoSpawn(1, 'lp: The printer or class does not exist.');
    await expect(transporteCups('X', spawn).enviar(new Uint8Array([1]))).rejects.toThrow('does not exist');
  });

  it('sem o comando lp (CUPS não instalado) explica o que falta', async () => {
    const spawn = (() => {
      const h: Record<string, (x?: unknown) => void> = {};
      setTimeout(() => h['error']?.(Object.assign(new Error('spawn lp ENOENT'), { code: 'ENOENT' })), 0);
      return { stdin: { on: () => {}, end: () => {} }, stderr: { on: () => {} }, on: (ev: string, fn: (x?: unknown) => void) => { h[ev] = fn; } };
    }) as never;
    await expect(transporteCups('X', spawn).enviar(new Uint8Array([1]))).rejects.toThrow(MSG_SEM_CUPS);
  });

  it.skipIf(process.platform === 'win32')('com um lp de verdade no PATH, os bytes chegam intactos', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'origem-lp-'));
    const lp = join(pasta, 'lp');
    writeFileSync(lp, `#!/bin/sh\nprintf '%s\\n' "$@" > "${pasta}/args"\ncat > "${pasta}/dados"\n`);
    chmodSync(lp, 0o755);
    const path = process.env['PATH'];
    process.env['PATH'] = `${pasta}:${path ?? ''}`;
    try {
      const bytes = Uint8Array.from([0x1b, 0x40, 0x00, 0xff, 0x0a, 0x1d, 0x56, 0x00]);
      await transporteCups('Caixa').enviar(bytes);
      expect(Array.from(readFileSync(join(pasta, 'dados')))).toEqual(Array.from(bytes));
      expect(readFileSync(join(pasta, 'args'), 'utf8').trim().split('\n')).toEqual(['-d', 'Caixa', '-o', 'raw', '-t', 'Origem']);
    } finally {
      process.env['PATH'] = path;
    }
  });
});

describe('transporteDoComputador', () => {
  it('no Windows usa o PowerShell; no Mac e no Linux, o lp do CUPS', async () => {
    for (const [plataforma, cmd] of [['win32', 'powershell'], ['darwin', 'lp'], ['linux', 'lp']] as const) {
      const { spawn, chamadas } = falsoSpawn(0);
      await transporteDoComputador('Caixa', plataforma, spawn).enviar(new Uint8Array([1]));
      expect(chamadas[0]!.cmd).toBe(cmd);
    }
  });
});
