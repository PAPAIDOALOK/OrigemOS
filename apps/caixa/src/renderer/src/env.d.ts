/// <reference types="vite/client" />
import type { ApiCaixa, AvisoPedidoOnline, EstadoAtualizacao } from '../../shared/api';

declare global {
  interface Window {
    api: ApiCaixa;
    eventos: {
      aoMudarComandas(f: (comandaIds: string[]) => void): () => void;
      aoPedidoQr?(f: (mesa: number) => void): () => void;
      aoPedidoOnline?(f: (p: AvisoPedidoOnline) => void): () => void;
      aoMudarAtualizacao?(f: (e: EstadoAtualizacao) => void): () => void;
    };
  }
}
