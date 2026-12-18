import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarAtualizador, INTERVALO_PROCURA_MS, MSG_FECHE_PARA_INSTALAR, PRIMEIRA_PROCURA_MS, type UpdaterLike } from '../src/main/atualizacao';
import type { EstadoAtualizacao } from '../src/shared/api';

class UpdaterFalso extends EventEmitter implements UpdaterLike {
  autoDownload = false;
  autoInstallOnAppQuit = false;
  procuras = 0;
  falharProcura = false;
  instalou: Array<[boolean | undefined, boolean | undefined]> = [];
  checkForUpdates(): Promise<unknown> {
    this.procuras++;
    return this.falharProcura ? Promise.reject(new Error('sem rede')) : Promise.resolve(null);
  }
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean) { this.instalou.push([isSilent, isForceRunAfter]); }
}

function montar(opcoes: { empacotado?: boolean; aberto?: boolean; baixaSozinho?: boolean } = {}) {
  const updater = new UpdaterFalso();
  const avisos: EstadoAtualizacao[] = [];
  const logs: string[] = [];
  let aberto = opcoes.aberto ?? false;
  const saidas: string[] = [];
  const atualizador = criarAtualizador({
    updater,
    sair: () => { saidas.push('sair'); },
    empacotado: opcoes.empacotado ?? true,
    ...(opcoes.baixaSozinho === undefined ? {} : { baixaSozinho: opcoes.baixaSozinho }),
    algoAberto: async () => aberto,
    avisar: (e) => avisos.push(e),
    log: (m) => logs.push(m),
  });
  return { updater, avisos, logs, saidas, atualizador, abrir: (v: boolean) => { aberto = v; } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('criarAtualizador', () => {
  it('no Mac (baixaSozinho false) só avisa que há versão nova: não baixa nem instala ao fechar', async () => {
    const { updater, avisos, atualizador } = montar({ baixaSozinho: false });
    expect(updater.autoDownload).toBe(false);
    expect(updater.autoInstallOnAppQuit).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(updater.procuras).toBe(1);
    updater.emit('update-available', { version: '0.5.0' });
    expect(avisos).toEqual([{ tipo: 'disponivel', versao: '0.5.0' }]);
    expect(atualizador.estado()).toEqual({ tipo: 'disponivel', versao: '0.5.0' });
    await expect(atualizador.instalarAgora()).rejects.toThrow('Nenhuma versão nova pronta');
  });

  it('não empacotado não procura', async () => {
    const { updater, atualizador } = montar({ empacotado: false });
    await vi.advanceTimersByTimeAsync(5 * 3600_000);
    expect(updater.procuras).toBe(0);
    expect(updater.autoDownload).toBe(false);
    expect(atualizador.estado()).toEqual({ tipo: 'nada' });
  });

  it('empacotado baixa sozinho, instala ao fechar e procura aos 60 s e depois a cada 4 h', async () => {
    const { updater } = montar();
    expect(PRIMEIRA_PROCURA_MS).toBe(60_000);
    expect(INTERVALO_PROCURA_MS).toBe(14_400_000);
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(true);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(updater.procuras).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(updater.procuras).toBe(1);
    await vi.advanceTimersByTimeAsync(14_400_000);
    expect(updater.procuras).toBe(2);
    await vi.advanceTimersByTimeAsync(14_400_000);
    expect(updater.procuras).toBe(3);
  });

  it('avisa quando começa a baixar e quando a versão fica pronta', () => {
    const { updater, avisos, atualizador } = montar();
    updater.emit('update-available', { version: '0.4.1' });
    expect(atualizador.estado()).toEqual({ tipo: 'baixando', versao: '0.4.1' });
    updater.emit('update-downloaded', { version: '0.4.1' });
    expect(atualizador.estado()).toEqual({ tipo: 'pronta', versao: '0.4.1' });
    expect(avisos).toEqual([{ tipo: 'baixando', versao: '0.4.1' }, { tipo: 'pronta', versao: '0.4.1' }]);
  });

  it('erro do updater não muda o estado', async () => {
    const { updater, atualizador, avisos, logs } = montar();
    updater.emit('update-downloaded', { version: '0.4.1' });
    updater.emit('error', new Error('download interrompido'));
    updater.falharProcura = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(atualizador.estado()).toEqual({ tipo: 'pronta', versao: '0.4.1' });
    expect(avisos).toHaveLength(1);
    expect(logs.join('\n')).toContain('download interrompido');
    expect(logs.join('\n')).toContain('sem rede');
  });

  it('instalarAgora recusa com caixa aberto', async () => {
    const { updater, atualizador } = montar({ aberto: true });
    updater.emit('update-downloaded', { version: '0.4.1' });
    await expect(atualizador.instalarAgora()).rejects.toThrow(MSG_FECHE_PARA_INSTALAR);
    expect(MSG_FECHE_PARA_INSTALAR).toBe('Feche o caixa e as comandas para instalar agora');
    expect(updater.instalou).toEqual([]);
  });

  it('instalarAgora só fecha o programa: o instalador começa depois de o banco fechar', async () => {
    const { updater, atualizador, saidas } = montar();
    updater.emit('update-downloaded', { version: '0.4.1' });
    await atualizador.instalarAgora();
    expect(saidas).toEqual(['sair']);
    expect(updater.instalou).toEqual([]);
    // o before-quit fecha servidor e banco e só então chama depoisDeFechar
    expect(atualizador.depoisDeFechar()).toBe(true);
    expect(updater.instalou).toEqual([[true, true]]);
  });

  it('depoisDeFechar sem o Instalar agora não instala (a versão pronta entra pelo autoInstallOnAppQuit)', () => {
    const { updater, atualizador } = montar();
    updater.emit('update-downloaded', { version: '0.4.1' });
    expect(atualizador.depoisDeFechar()).toBe(false);
    expect(updater.instalou).toEqual([]);
  });

  it('instalarAgora sem versão pronta recusa', async () => {
    const { updater, atualizador } = montar();
    updater.emit('update-available', { version: '0.4.1' });
    await expect(atualizador.instalarAgora()).rejects.toThrow('Nenhuma versão nova pronta');
    expect(updater.instalou).toEqual([]);
  });

  it('download cortado depois de achar a versão não deixa promessa rejeitada solta', async () => {
    const { updater, logs } = montar();
    // como no electron-updater: a procura resolve e o download, numa promessa à parte, falha depois
    updater.checkForUpdates = () => { updater.procuras++; return Promise.resolve({ downloadPromise: Promise.reject(new Error('conexão caiu no meio')) }); };
    await vi.advanceTimersByTimeAsync(60_000);
    await Promise.resolve();
    expect(updater.procuras).toBe(1);
    expect(logs.join('\n')).toContain('conexão caiu no meio');
  });

  it('parar() para de procurar', async () => {
    const { updater, atualizador } = montar();
    atualizador.parar();
    await vi.advanceTimersByTimeAsync(5 * 3600_000);
    expect(updater.procuras).toBe(0);
  });
});
