import { describe, expect, it } from 'vitest';
import { configPadrao } from '../minhaLoja/config';
import { distanciaKm, taxaDeEntrega } from './entrega';

const pino = { lat: -23.55, lng: -46.63 };
const config = (parcial: Partial<ReturnType<typeof configPadrao>['online']['entrega']>) =>
  ({ ...configPadrao().online.entrega, pino, raioKm: 5, ...parcial });

describe('distanciaKm', () => {
  it('(-23.55,-46.63) a (-23.56,-46.64) fica entre 1,4 e 1,6 km', () => {
    const d = distanciaKm({ lat: -23.55, lng: -46.63 }, { lat: -23.56, lng: -46.64 });
    expect(d).toBeGreaterThan(1.4);
    expect(d).toBeLessThan(1.6);
  });
  it('o mesmo ponto fica a zero', () => expect(distanciaKm(pino, pino)).toBe(0));
});

describe('taxaDeEntrega', () => {
  // 1 grau de latitude = 111,19 km
  const a = (km: number) => ({ lat: pino.lat + km / 111.19, lng: pino.lng });
  const faixa = config({ modo: 'faixa', faixas: [{ ateKm: 2, taxaCentavos: 500 }, { ateKm: 5, taxaCentavos: 900 }] });

  it('faixa: 1 km dá 500, 3 km dá 900, 6 km fica fora', () => {
    expect(taxaDeEntrega(faixa, a(1))).toEqual({ taxaCentavos: 500 });
    expect(taxaDeEntrega(faixa, a(3))).toEqual({ taxaCentavos: 900 });
    expect(taxaDeEntrega(faixa, a(6))).toEqual({ fora: true });
  });
  it('sem pino fica fora', () => {
    expect(taxaDeEntrega({ ...faixa, pino: null }, a(1))).toEqual({ fora: true });
  });
  it('fixa_km: 300 mais 150 por km, a 2,4 km dá 660', () => {
    const c = config({ modo: 'fixa_km', fixaCentavos: 300, porKmCentavos: 150 });
    expect(taxaDeEntrega(c, a(2.4))).toEqual({ taxaCentavos: 300 + Math.round(2.4 * 150) });
    expect(taxaDeEntrega(c, a(2.4))).toEqual({ taxaCentavos: 660 });
  });
  it('fixa_km acima do raio fica fora', () => {
    expect(taxaDeEntrega(config({ modo: 'fixa_km', fixaCentavos: 300, porKmCentavos: 150 }), a(5.5))).toEqual({ fora: true });
  });
});
