import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain } from 'electron';
import type { Produto } from '@origem/core';
import { driverNodeSqlite, migrar } from '@origem/db';
import cardapio from '../../../../dados/cardapio-origem.json';
import { criarApi, semearCardapio } from './api';
import { LOJA_ID } from './config';
import { iniciarSync, lerCredenciais } from './sync';

const NOMES_API = [
  'listarInsumos', 'salvarInsumo', 'listarProdutos', 'salvarProduto', 'buscarProduto', 'saldos', 'listarMovimentos',
  'registrarVenda', 'simularVenda', 'registrarEntrada', 'registrarPerda', 'registrarContagem', 'custosBase', 'estadoSync',
] as const;

// .env simples (CHAVE=valor); nunca é commitado e nada dele vai para o log
function lerEnv(): Record<string, string> {
  const caminho = join(app.getAppPath(), '.env');
  const env: Record<string, string> = {};
  if (!existsSync(caminho)) return env;
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(linha);
    if (m?.[1]) env[m[1]] = (m[2] ?? '').replace(/^(["'])(.*)\1$/, '$2');
  }
  return env;
}

function aparelhoId(db: ReturnType<typeof driverNodeSqlite>): string {
  const l = db.get<{ valor: string }>("SELECT valor FROM sync_estado WHERE chave = 'aparelho'");
  if (l) return l.valor;
  const id = randomUUID();
  db.run("INSERT INTO sync_estado (chave, valor) VALUES ('aparelho', ?)", [id]);
  return id;
}

function criarJanela(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    const origem = process.env['ELECTRON_RENDERER_URL'];
    const permitido = origem ? url.startsWith(origem) : url.startsWith('file://');
    if (!permitido) e.preventDefault();
  });
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

void app.whenReady().then(() => {
  const db = driverNodeSqlite(join(app.getPath('userData'), 'origem.db'));
  migrar(db);
  semearCardapio(db, cardapio as Produto[], LOJA_ID);
  const sync = iniciarSync(db, lerCredenciais(lerEnv()));
  const api = criarApi(db, { lojaId: LOJA_ID, aparelho: aparelhoId(db) }, sync.estado);

  // resposta {ok, valor|erro}: o preload relança com a mensagem original em pt-BR
  for (const nome of NOMES_API) {
    ipcMain.handle(`api:${nome}`, async (_e, ...args: unknown[]) => {
      try {
        return { ok: true, valor: await (api[nome] as (...a: unknown[]) => Promise<unknown>)(...args) };
      } catch (e) {
        return { ok: false, erro: e instanceof Error ? e.message : String(e) };
      }
    });
  }
  ipcMain.on('rede:online', () => sync.disparar());

  criarJanela();
  app.on('before-quit', () => {
    sync.parar();
    db.close();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});

app.on('window-all-closed', () => app.quit());
