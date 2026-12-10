import { USER_AGENT } from './cep';

export const REFERER_MAPAS = 'https://origem.local/';
const FILTRO_TILES = { urls: ['https://tile.openstreetmap.org/*'] };

type Detalhes = { url: string; requestHeaders: Record<string, string> };
type Retorno = (r: { requestHeaders: Record<string, string> }) => void;
/** O pedaço da `session` do Electron que usamos (para testar com um falso). */
export interface SessaoComCabecalhos {
  webRequest: { onBeforeSendHeaders(filtro: { urls: string[] }, ouvinte: (d: Detalhes, cb: Retorno) => void): void };
}

/**
 * Os mapas do OpenStreetMap pedem um User-Agent e um Referer que identifiquem o app; o Electron empacotado (file://) não manda
 * Referer. Só os pedidos a tile.openstreetmap.org levam os dois, e com nome genérico (nada pessoal).
 */
export function identificarPedidosDosMapas(sessao: SessaoComCabecalhos): void {
  sessao.webRequest.onBeforeSendHeaders(FILTRO_TILES, (d, cb) => {
    let host = '';
    try { host = new URL(d.url).hostname; } catch { /* url ruim: segue sem mexer */ }
    cb({ requestHeaders: host === 'tile.openstreetmap.org' ? { ...d.requestHeaders, 'User-Agent': USER_AGENT, Referer: REFERER_MAPAS } : d.requestHeaders });
  });
}
