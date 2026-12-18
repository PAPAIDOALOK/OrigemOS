import { spawn as spawnReal } from 'node:child_process';
import { connect } from 'node:net';

export interface Transporte {
  /** Rejeita com Error('Sem papel') | Error('Impressora desligada') | outro erro com a mensagem do sistema. */
  enviar(bytes: Uint8Array): Promise<void>;
}

const DLE_EOT_4 = Uint8Array.from([0x10, 0x04, 0x04]);

/** Resposta do DLE EOT 4 (status do papel): bits 5 e 6 ligados = acabou o papel. */
const semPapel = (status: number): boolean => (status & 0x60) !== 0;

/**
 * Impressora de rede (porta 9100). Antes de enviar, consulta o status do papel; impressora que não responde à
 * consulta recebe o pedido mesmo assim. Recusa, 3 s sem conectar ou 10 s parada durante o envio = desligada.
 */
export function transporteRede(
  host: string, porta = 9100, timeoutMs = 3000, esperaStatusMs = 1000, envioMs = 10_000,
): Transporte {
  return {
    enviar: (bytes) => new Promise<void>((resolve, reject) => {
      const socket = connect({ host, port: porta });
      let fim = false;
      const terminar = (erro?: Error) => {
        if (fim) return;
        fim = true;
        socket.destroy();
        if (erro) reject(erro); else resolve();
      };
      const desligada = () => terminar(new Error('Impressora desligada'));
      socket.setTimeout(timeoutMs, desligada);
      socket.on('error', (e: NodeJS.ErrnoException) => {
        terminar(['ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'ECONNRESET'].includes(e.code ?? '')
          ? new Error('Impressora desligada') : e);
      });
      socket.once('connect', () => {
        socket.setTimeout(envioMs, desligada); // impressora que aceita e não escoa não trava a fila
        let enviou = false;
        const enviar = () => {
          if (enviou || fim) return;
          enviou = true;
          socket.end(bytes, () => terminar());
        };
        const espera = setTimeout(enviar, esperaStatusMs);
        socket.once('data', (d: Buffer) => {
          clearTimeout(espera);
          if (semPapel(d[0] ?? 0)) terminar(new Error('Sem papel')); else enviar();
        });
        socket.write(DLE_EOT_4);
      });
    }),
  };
}

const CSHARP = `
using System;
using System.Runtime.InteropServices;
public class RawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DocInfo { [MarshalAs(UnmanagedType.LPStr)] public string Name; [MarshalAs(UnmanagedType.LPStr)] public string Output; [MarshalAs(UnmanagedType.LPStr)] public string Type; }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi)] static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi)] static extern bool StartDocPrinter(IntPtr h, int level, [In] DocInfo di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int count, out int written);
  public static void Send(string printer, byte[] bytes) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Impressora nao encontrada: " + printer);
    try {
      var di = new DocInfo { Name = "Origem", Type = "RAW" };
      if (!StartDocPrinter(h, 1, di)) throw new Exception("Falha ao iniciar o documento");
      StartPagePrinter(h);
      int w;
      bool ok = WritePrinter(h, bytes, bytes.Length, out w);
      EndPagePrinter(h);
      EndDocPrinter(h);
      if (!ok || w != bytes.Length) throw new Exception("Falha ao enviar para a impressora");
    } finally { ClosePrinter(h); }
  }
}`;

const aspas = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** Script PowerShell que manda os bytes crus (RAW) para a impressora instalada no Windows. */
export function scriptWindows(nomeImpressora: string, bytes: Uint8Array): string {
  const base64 = Buffer.from(bytes).toString('base64');
  return [
    "$ErrorActionPreference = 'Stop'",
    `Add-Type -TypeDefinition @'${CSHARP}\n'@`,
    `[RawPrinterHelper]::Send(${aspas(nomeImpressora)}, [Convert]::FromBase64String('${base64}'))`,
    '',
  ].join('\n');
}

type Spawn = typeof spawnReal;

/** Impressora instalada no Windows (USB ou compartilhada), via spooler. O script vai pelo stdin do PowerShell. */
export function transporteWindows(nomeImpressora: string, spawn: Spawn = spawnReal): Transporte {
  return {
    enviar: (bytes) => new Promise<void>((resolve, reject) => {
      const filho = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-']);
      let erro = '';
      filho.stderr?.on('data', (d: Buffer) => { erro += d.toString(); });
      filho.on('error', (e: Error) => reject(e));
      filho.on('close', (codigo: number | null) => {
        if (codigo === 0) resolve();
        else reject(new Error(erro.trim() || `PowerShell terminou com código ${codigo}`));
      });
      filho.stdin?.on('error', (e: Error) => reject(e));
      filho.stdin?.end(scriptWindows(nomeImpressora, bytes));
    }),
  };
}

export const MSG_SEM_CUPS = 'O sistema de impressão (CUPS) não foi encontrado: instale o CUPS e a impressora neste computador';

/**
 * Impressora instalada no Mac ou no Linux (USB ou compartilhada), pelo CUPS: `lp -d <nome> -o raw` recebe os bytes
 * ESC/POS crus pelo stdin, sem o CUPS converter nada. O nome é o da fila do CUPS (o que aparece em `lpstat -p`).
 */
export function transporteCups(nomeImpressora: string, spawn: Spawn = spawnReal): Transporte {
  return {
    enviar: (bytes) => new Promise<void>((resolve, reject) => {
      const filho = spawn('lp', ['-d', nomeImpressora, '-o', 'raw', '-t', 'Origem']);
      let erro = '';
      let fim = false;
      const falhar = (e: Error) => { if (!fim) { fim = true; reject(e); } };
      filho.stderr?.on('data', (d: Buffer) => { erro += d.toString(); });
      filho.on('error', (e: NodeJS.ErrnoException) => falhar(e.code === 'ENOENT' ? new Error(MSG_SEM_CUPS) : e));
      filho.on('close', (codigo: number | null) => {
        if (fim) return;
        fim = true;
        if (codigo === 0) resolve();
        else reject(new Error(erro.trim() || `lp terminou com código ${codigo}`));
      });
      filho.stdin?.on('error', (e: Error) => falhar(e));
      filho.stdin?.end(Buffer.from(bytes));
    }),
  };
}

/**
 * Impressora instalada neste computador, pelo nome: no Windows vai pelo spooler (PowerShell); no Mac e no Linux,
 * pelo CUPS. No banco o tipo continua `'windows'` (o nome antigo), para as impressoras já cadastradas seguirem iguais.
 */
export function transporteDoComputador(
  nomeImpressora: string, plataforma: NodeJS.Platform = process.platform, spawn: Spawn = spawnReal,
): Transporte {
  return plataforma === 'win32' ? transporteWindows(nomeImpressora, spawn) : transporteCups(nomeImpressora, spawn);
}
