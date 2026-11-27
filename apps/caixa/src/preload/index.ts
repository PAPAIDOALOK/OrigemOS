import { contextBridge, ipcRenderer } from 'electron';
import { NOMES_API } from '../shared/api';

type Resposta = { ok: true; valor: unknown } | { ok: false; erro: string };

const api = Object.fromEntries(
  NOMES_API.map((nome) => [
    nome,
    async (...args: unknown[]) => {
      const r = (await ipcRenderer.invoke(`api:${nome}`, ...args)) as Resposta;
      if (!r.ok) throw new Error(r.erro);
      return r.valor;
    },
  ]),
);

contextBridge.exposeInMainWorld('api', api);
window.addEventListener('online', () => ipcRenderer.send('rede:online'));
