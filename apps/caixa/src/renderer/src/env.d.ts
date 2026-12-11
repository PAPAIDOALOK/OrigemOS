/// <reference types="vite/client" />
import type { ApiCaixa, AvisoPedidoOnline } from '../../shared/api';

declare global {
  interface Window {
    api: ApiCaixa;
    eventos: {
      aoMudarComandas(f: (comandaIds: string[]) => void): () => void;
      aoPedidoQr?(f: (mesa: number) => void): () => void;
      aoPedidoOnline?(f: (p: AvisoPedidoOnline) => void): () => void;
    };
  }
}
