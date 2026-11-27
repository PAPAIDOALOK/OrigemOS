import { contextBridge, ipcRenderer } from 'electron';

const NOMES = [
  'listarInsumos', 'salvarInsumo', 'listarProdutos', 'salvarProduto', 'buscarProduto', 'saldos', 'listarMovimentos',
  'registrarVenda', 'simularVenda', 'registrarEntrada', 'registrarPerda', 'registrarContagem', 'custosBase', 'estadoSync',
] as const;

type Resposta = { ok: true; valor: unknown } | { ok: false; erro: string };

const api = Object.fromEntries(
  NOMES.map((nome) => [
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
