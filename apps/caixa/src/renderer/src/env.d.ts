/// <reference types="vite/client" />
import type { ApiCaixa } from '../../shared/api';

declare global {
  interface Window {
    api: ApiCaixa;
    eventos: { aoMudarComandas(f: (comandaIds: string[]) => void): () => void; aoPedidoQr?(f: (mesa: number) => void): () => void };
  }
}
