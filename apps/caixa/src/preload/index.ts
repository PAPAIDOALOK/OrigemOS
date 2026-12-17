import { contextBridge, ipcRenderer } from 'electron';
import { EVENTO_ATUALIZACAO, EVENTO_COMANDAS_MUDOU, EVENTO_PEDIDO_ONLINE, EVENTO_PEDIDO_QR, NOMES_API, type AvisoPedidoOnline, type EstadoAtualizacao } from '../shared/api';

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
contextBridge.exposeInMainWorld('eventos', {
  /** chama `f` com os ids das comandas que mudaram (no caixa ou num celular); devolve a função que para de ouvir */
  aoMudarComandas(f: (comandaIds: string[]) => void): () => void {
    const ouvinte = (_e: unknown, ids: string[]) => f(ids);
    ipcRenderer.on(EVENTO_COMANDAS_MUDOU, ouvinte);
    return () => ipcRenderer.off(EVENTO_COMANDAS_MUDOU, ouvinte);
  },
  /** chama `f` com o número da mesa quando chega um pedido pelo QR da mesa */
  aoPedidoQr(f: (mesa: number) => void): () => void {
    const ouvinte = (_e: unknown, mesa: number) => f(mesa);
    ipcRenderer.on(EVENTO_PEDIDO_QR, ouvinte);
    return () => ipcRenderer.off(EVENTO_PEDIDO_QR, ouvinte);
  },
  /** chama `f` quando um pedido da loja online vira comanda ("Pedido online N · Entrega · <bairro>") */
  aoPedidoOnline(f: (p: AvisoPedidoOnline) => void): () => void {
    const ouvinte = (_e: unknown, p: AvisoPedidoOnline) => f(p);
    ipcRenderer.on(EVENTO_PEDIDO_ONLINE, ouvinte);
    return () => ipcRenderer.off(EVENTO_PEDIDO_ONLINE, ouvinte);
  },
  /** chama `f` quando a versão nova começa a baixar ou fica pronta para instalar */
  aoMudarAtualizacao(f: (e: EstadoAtualizacao) => void): () => void {
    const ouvinte = (_e: unknown, e: EstadoAtualizacao) => f(e);
    ipcRenderer.on(EVENTO_ATUALIZACAO, ouvinte);
    return () => ipcRenderer.off(EVENTO_ATUALIZACAO, ouvinte);
  },
});
window.addEventListener('online', () => ipcRenderer.send('rede:online'));
