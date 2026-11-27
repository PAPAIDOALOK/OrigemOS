/// <reference types="vite/client" />
import type { ApiCaixa } from '../../main/api';

declare global {
  interface Window { api: ApiCaixa }
}
