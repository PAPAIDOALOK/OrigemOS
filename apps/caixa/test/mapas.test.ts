import { describe, expect, it } from 'vitest';
import { REFERER_MAPAS, identificarPedidosDosMapas, type SessaoComCabecalhos } from '../src/main/mapas';

function sessaoFalsa() {
  let filtro: { urls: string[] } | null = null;
  let ouvinte: Parameters<SessaoComCabecalhos['webRequest']['onBeforeSendHeaders']>[1] | null = null;
  const s: SessaoComCabecalhos = { webRequest: { onBeforeSendHeaders: (f, o) => { filtro = f; ouvinte = o; } } };
  const pedir = (url: string, h: Record<string, string> = { Accept: 'image/png' }) => {
    let saiu: Record<string, string> = {};
    ouvinte!({ url, requestHeaders: h }, (r) => { saiu = r.requestHeaders; });
    return saiu;
  };
  return { s, pedir, filtro: () => filtro };
}

describe('identificarPedidosDosMapas', () => {
  it('filtra só tile.openstreetmap.org e põe User-Agent e Referer genéricos', () => {
    const f = sessaoFalsa();
    identificarPedidosDosMapas(f.s);
    expect(f.filtro()).toEqual({ urls: ['https://tile.openstreetmap.org/*'] });
    const h = f.pedir('https://tile.openstreetmap.org/11/614/925.png');
    expect(h).toEqual({ Accept: 'image/png', 'User-Agent': 'OrigemCaixa/1.0', Referer: REFERER_MAPAS });
    expect(REFERER_MAPAS).toBe('https://origem.local/');
  });

  it('outros hosts passam sem mudar', () => {
    const f = sessaoFalsa();
    identificarPedidosDosMapas(f.s);
    expect(f.pedir('https://nominatim.openstreetmap.org/search?q=x')).toEqual({ Accept: 'image/png' });
    expect(f.pedir('https://tile.openstreetmap.org.evil.com/1.png')).toEqual({ Accept: 'image/png' });
    expect(f.pedir('lixo')).toEqual({ Accept: 'image/png' });
  });
});
