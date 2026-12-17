import { randomUUID } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import electronUpdater from 'electron-updater';
import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, session, shell } from 'electron';
import type { Produto } from '@origem/core';
import { comandasAbertas, driverNodeSqlite, migrar, sessaoAberta, temaDaLojaNoBanco } from '@origem/db';
import { processarFila, type Imagem1Bit } from '@origem/impressao';
import cardapio from '../../../../dados/cardapio-origem.json';
import { criarApi, semearCardapio, transportesDaLoja } from './api';
import { INTERVALO_IMPRESSAO_MS, LOJA_ID } from './config';
import { pastaDoCatalogo } from './catalogo';
import { lerConfigCentral } from './central';
import { criarAtualizador } from './atualizacao';
import { lerEnv } from './env';
import { fixarPastaDeDados } from './pastaDados';
import { iniciarLicenca, semLicencaPermitido } from './licenca';
import { primeiraVezNoBanco } from './licenca/banco';
import { lerCupom } from './marca';
import { identificarPedidosDosMapas } from './mapas';
import { prepararJanela, protegerNavegacao } from './janela';
import { salvarRelatorioPdf, type JanelaPdf } from './relatorioPdf';
import { EVENTO_ATUALIZACAO, EVENTO_COMANDAS_MUDOU, EVENTO_PEDIDO_ONLINE, EVENTO_PEDIDO_QR, NOMES_API } from '../shared/api';
import {
  certificadoCobre, certificadoLeitor, criarChaveLeitor, ehLoopback, iniciarServidorLeitor, msgLeitorFora, portaDoLeitor,
  type ServidorLeitor,
} from './leitorCelular';
import { criarConexaoNuvem, type Cripto } from './nuvem/credenciais';
import { iniciarLojaOnline, METODOS_QUE_MUDAM_O_CARDAPIO } from './nuvem/lojaOnline';
import { remotoSupabase } from './nuvem/remoto';
import { iniciarServidor, ipLocal, PORTA_PADRAO, type ServidorLoja } from './servidor';
import { iniciarSync, lerCredenciais } from './sync';
import { enfileirarViaEntrega } from './viaEntrega';

/** As chaves da nuvem cifradas pelo Windows (DPAPI, pelo `safeStorage`): só este usuário deste computador decifra. */
const criptoDoWindows: Cripto = {
  cifrar(s) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Não foi possível guardar as chaves com segurança neste computador');
    return safeStorage.encryptString(s);
  },
  decifrar: (b) => safeStorage.decryptString(b),
};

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
  prepararJanela(win);
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

/** A janela escondida do PDF dos Relatórios: sem preload, sem scripts; o HTML vai por um arquivo temporário. */
function janelaPdf(): JanelaPdf {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
  protegerNavegacao(win.webContents);
  const arquivo = join(app.getPath('temp'), `origem-relatorio-${randomUUID()}.html`);
  return {
    async carregarHtml(html) {
      await writeFile(arquivo, html, 'utf8');
      await win.loadFile(arquivo);
    },
    printToPDF: async (opcoes) => new Uint8Array(await win.webContents.printToPDF(opcoes)),
    destroy() {
      win.destroy();
      void rm(arquivo, { force: true });
    },
  };
}

/**
 * O cartaz em PNG: o mesmo HTML do PDF numa janela escondida (A4 a 96 dpi, 794 x 1123), fotografado com o dobro de
 * resolução pelo depurador do Chromium. A página não roda scripts; o diálogo "Salvar como" é do dono.
 */
async function fotografarHtml(html: string): Promise<Buffer> {
  const win = new BrowserWindow({
    show: false, width: 794, height: 1123, useContentSize: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false },
  });
  protegerNavegacao(win.webContents);
  const arquivo = join(app.getPath('temp'), `origem-cartaz-${randomUUID()}.html`);
  try {
    await writeFile(arquivo, html, 'utf8');
    await win.loadFile(arquivo);
    win.webContents.debugger.attach('1.3');
    const r = (await win.webContents.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png', clip: { x: 0, y: 0, width: 794, height: 1123, scale: 2 },
    })) as { data: string };
    return Buffer.from(r.data, 'base64');
  } finally {
    if (!win.isDestroyed()) {
      try { win.webContents.debugger.detach(); } catch { /* já solto */ }
      win.destroy();
    }
    void rm(arquivo, { force: true });
  }
}

// a pasta de dados é sempre %APPDATA%\caixa, também no app instalado com o nome "Origem" (antes de qualquer getPath)
fixarPastaDeDados(app);

void app.whenReady().then(() => {
  // sem o menu padrão (e os atalhos dele, como o F11 de tela cheia): o PDV cuida das teclas
  Menu.setApplicationMenu(null);
  identificarPedidosDosMapas(session.defaultSession);
  const db = driverNodeSqlite(join(app.getPath('userData'), 'origem.db'));
  migrar(db);
  semearCardapio(db, (cardapio as unknown as Omit<Produto, 'combo' | 'promocao'>[]).map((p) => ({ ...p, combo: null, promocao: null })), LOJA_ID);
  const env = lerEnv([app.getPath('userData'), app.getAppPath()]);
  const sync = iniciarSync(db, lerCredenciais(env));

  // licença: confere na central ao abrir e a cada 6 h; bloqueada, nada novo entra (caixa, garçom, QR e loja online)
  // a chave pública do central.json só vale no desenvolvimento: no instalado, quem a trocasse assinaria a própria licença
  const central = lerConfigCentral(app.getPath('userData'), { aceitarChavePublica: !app.isPackaged });
  const licenca = iniciarLicenca({
    pasta: app.getPath('userData'), cripto: criptoDoWindows, buscar: globalThis.fetch,
    chavePublica: central.chavePublica, urlCentral: central.url, anon: central.anon,
    versao: app.getVersion(), aparelho: hostname().slice(0, 80) || 'Caixa',
    semLicenca: semLicencaPermitido(process.env, app.isPackaged),
    banco: primeiraVezNoBanco(db, LOJA_ID, aparelhoId(db)),
  });
  const podeVender = (): boolean => licenca.podeVender();

  // impressão: a cada 3 s e logo depois de cada lançamento/cancelamento/conferência (a fila não sobrepõe rodadas)
  const transportes = transportesDaLoja(db, LOJA_ID);
  const pastaMarca = join(app.getPath('userData'), 'marca');
  // o logo do cupom é lido a cada rodada: trocar o tema vale na próxima impressão (arquivo faltando ou corrompido: sem logo)
  const logoCupom = (): { imagem: Imagem1Bit; porcento: number } | null => {
    const t = temaDaLojaNoBanco(db, LOJA_ID);
    const imagem = lerCupom(pastaMarca, t.logos.cupom);
    return imagem ? { imagem, porcento: t.logoCupom } : null;
  };
  const imprimir = (): void => {
    processarFila(db, transportes, Date.now(), { logoCupom }).catch((e: unknown) => console.error('fila de impressão:', e instanceof Error ? e.message : e));
  };
  const timerImpressao = setInterval(imprimir, INTERVALO_IMPRESSAO_MS);

  let servidor: ServidorLoja | null = null;
  // leitor no celular: servidor HTTPS próprio (a câmera do celular exige HTTPS), na porta do garçom + 1
  const chaveLeitor = criarChaveLeitor(app.getPath('userData'));
  let leitor: ServidorLeitor | null = null;
  let erroLeitor: string | null = null;
  // o caixa entrou numa rede (ou trocou de IP) depois de subir: certificado novo com esse IP, sem derrubar o servidor
  let gerandoCertificado = false;
  const trocarCertificadoSePreciso = (s: ServidorLeitor, ip: string): void => {
    if (gerandoCertificado || ehLoopback(ip) || certificadoCobre(s.tls().cert, ip)) return;
    gerandoCertificado = true;
    certificadoLeitor(app.getPath('userData'), ip)
      .then((tls) => s.trocarCertificado(tls), (e: unknown) => console.error('certificado do leitor:', e instanceof Error ? e.message : e))
      .finally(() => { gerandoCertificado = false; });
  };
  const avisarJanelas = (ids: string[]): void => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send(EVENTO_COMANDAS_MUDOU, ids);
  };

  // loja online: a ligação com a nuvem (chaves cifradas no userData) e os laços de publicar, batimento, puxar e limpar
  const pastaFotos = join(app.getPath('userData'), 'fotos');
  const conexaoNuvem = criarConexaoNuvem({ pasta: app.getPath('userData'), cripto: criptoDoWindows, criarRemoto: (c) => remotoSupabase(c) });
  const lojaOnline = iniciarLojaOnline({
    db, lojaId: LOJA_ID, remoto: () => conexaoNuvem.remoto(), pastaFotos, pastaMarca, podeVender,
    aoMudar: (ids) => {
      servidor?.avisar(ids);
      avisarJanelas(ids);
      imprimir();
    },
    avisarPedido: (p) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(EVENTO_PEDIDO_ONLINE, p); },
    // a via do entregador vai para a fila do papel do caixa; a cozinha já sai pelo `aoMudar`. Erro aqui nunca segura o "recebido".
    imprimirVia: (comandaId) => {
      try {
        enfileirarViaEntrega(db, LOJA_ID, comandaId, new Date().toISOString());
        imprimir();
      } catch (e) {
        console.error('via do entregador:', e instanceof Error ? e.message : e);
      }
    },
  });

  // versão nova pelo GitHub Releases: baixa sozinho e instala ao fechar (só no app instalado)
  const atualizacao = criarAtualizador({
    updater: electronUpdater.autoUpdater,
    sair: () => app.quit(),
    empacotado: app.isPackaged,
    algoAberto: async () => sessaoAberta(db, LOJA_ID) !== null || comandasAbertas(db, LOJA_ID).length > 0,
    avisar: (e) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(EVENTO_ATUALIZACAO, e); },
    log: (m) => console.warn(m),
  });
  const api = criarApi(db, { lojaId: LOJA_ID, aparelho: aparelhoId(db) }, sync.estado, {
    aoMudar: (ids) => {
      servidor?.avisar(ids);
      avisarJanelas(ids);
      imprimir();
      // vendas e cancelamentos mexem no estoque (esgotados)
      lojaOnline.publicarJa();
    },
    aoImprimir: imprimir,
    endereco: () => servidor?.endereco ?? null,
    pastaFotos,
    // o catálogo Origem vai junto do app (dev: apps/caixa/resources/catalogo; instalado: recursos/catalogo)
    pastaCatalogo: pastaDoCatalogo({ isPackaged: app.isPackaged, appPath: app.getAppPath(), resourcesPath: process.resourcesPath }),
    pastaMarca,
    nuvem: {
      conexao: conexaoNuvem,
      estado: () => lojaOnline.estado(),
      aoConectar: () => { lojaOnline.publicarJa(); void lojaOnline.puxarJa(); },
      pastaSite: join(import.meta.dirname, '../cardapio-online'),
      escolherPasta: async () => {
        const pai = BrowserWindow.getFocusedWindow();
        const opcoesDialogo = { defaultPath: app.getPath('desktop'), properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[] };
        const r = pai ? await dialog.showOpenDialog(pai, opcoesDialogo) : await dialog.showOpenDialog(opcoesDialogo);
        return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
      },
    },
    aoFecharCaixa: (fechar) => lojaOnline.fecharCaixa(fechar),
    aoMudarSituacaoOnline: () => { void lojaOnline.batimentoJa(); },
    licenca,
    atualizacao,
    versao: app.getVersion(),
    aoTemaMudou: () => servidor?.avisar({ tipo: 'tema' }),
    aoRevogar: (id) => servidor?.desconectar(id),
    transportes,
    abrirExterno: (url) => shell.openExternal(url),
    fetch: globalThis.fetch,
    salvarPdf: (html, nome) => salvarRelatorioPdf(html, nome, {
      criarJanela: janelaPdf,
      escolherCaminho: async (sugerido) => {
        const pai = BrowserWindow.getFocusedWindow();
        const opcoesDialogo = { defaultPath: join(app.getPath('documents'), sugerido), filters: [{ name: 'PDF', extensions: ['pdf'] }] };
        const r = pai ? await dialog.showSaveDialog(pai, opcoesDialogo) : await dialog.showSaveDialog(opcoesDialogo);
        return r.canceled || !r.filePath ? null : r.filePath;
      },
      gravar: (caminho, dados) => writeFile(caminho, dados),
    }),
    salvarPng: async (html, nome) => {
      const png = await fotografarHtml(html);
      const pai = BrowserWindow.getFocusedWindow();
      const opcoesDialogo = { defaultPath: join(app.getPath('pictures'), nome), filters: [{ name: 'Imagem PNG', extensions: ['png'] }] };
      const r = pai ? await dialog.showSaveDialog(pai, opcoesDialogo) : await dialog.showSaveDialog(opcoesDialogo);
      if (r.canceled || !r.filePath) return null;
      await writeFile(r.filePath, png);
      return r.filePath;
    },
    leitor: () => {
      const ip = ipLocal();
      if (leitor) trocarCertificadoSePreciso(leitor, ip);
      return { chave: chaveLeitor, ip, porta: leitor?.porta ?? null, erro: erroLeitor };
    },
  });

  const portaEnv = Number(env['PORTA_LOJA'] ?? PORTA_PADRAO);
  const porta = Number.isInteger(portaEnv) && portaEnv > 0 && portaEnv < 65535 ? portaEnv : PORTA_PADRAO;
  iniciarServidor({
    db, lojaId: LOJA_ID, porta,
    pastaGarcom: join(import.meta.dirname, '../garcom'),
    pastaPainel: join(import.meta.dirname, '../painel'),
    pastaCardapio: join(import.meta.dirname, '../cardapio'),
    pastaFotos,
    pastaMarca,
    aoMudar: (ids) => {
      avisarJanelas(ids);
      imprimir();
      // pedido do QR mexe no estoque (esgotados do cardápio online)
      lojaOnline.publicarJa();
    },
    aoPedidoQr: (mesa) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(EVENTO_PEDIDO_QR, mesa); },
    aoImprimir: imprimir,
    restaurando: () => sync.estado().restaurando,
    podeVender,
  }).then((s) => { servidor = s; }, (e: unknown) => {
    // porta ocupada, por exemplo: o caixa segue funcionando, só sem os celulares
    console.error('servidor da loja não subiu:', e instanceof Error ? e.message : e);
  });
  const portaLeitor = portaDoLeitor(porta);
  certificadoLeitor(app.getPath('userData'), ipLocal())
    .then((tls) => iniciarServidorLeitor({
      porta: portaLeitor, chave: chaveLeitor, tls, avancar: (codigo, comandoId) => api.avancarPeloLeitor(codigo, comandoId),
    }))
    .then((s) => { leitor = s; }, (e: unknown) => {
      // porta ocupada, por exemplo: o caixa segue funcionando; a aba LEITOR NO CELULAR mostra o motivo
      erroLeitor = msgLeitorFora(e, portaLeitor);
      console.error('leitor no celular não subiu:', e instanceof Error ? e.message : e);
    });

  // resposta {ok, valor|erro}: o preload relança com a mensagem original em pt-BR
  for (const nome of NOMES_API) {
    ipcMain.handle(`api:${nome}`, async (_e, ...args: unknown[]) => {
      try {
        const valor = await (api[nome] as (...a: unknown[]) => Promise<unknown>)(...args);
        if (METODOS_QUE_MUDAM_O_CARDAPIO.has(nome)) lojaOnline.publicarJa();
        return { ok: true, valor };
      } catch (e) {
        return { ok: false, erro: e instanceof Error ? e.message : String(e) };
      }
    });
  }
  ipcMain.on('rede:online', () => {
    sync.disparar();
    // a conexão voltou: puxa os pedidos que esperavam na nuvem
    void lojaOnline.puxarJa();
  });

  criarJanela();
  // fecha o servidor (requisições em andamento) antes do banco; depois sai de verdade
  let saindo = false;
  app.on('before-quit', (e) => {
    if (saindo) return;
    saindo = true;
    e.preventDefault();
    sync.parar();
    lojaOnline.parar();
    licenca.parar();
    atualizacao.parar();
    clearInterval(timerImpressao);
    void Promise.all([servidor?.parar(), leitor?.parar()])
      .catch(() => {})
      .finally(() => {
        db.close();
        // "Instalar agora": o instalador só começa aqui, com o banco já fechado (e ele mesmo fecha o programa)
        if (!atualizacao.depoisDeFechar()) app.quit();
      });
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela();
  });
});

app.on('window-all-closed', () => app.quit());
