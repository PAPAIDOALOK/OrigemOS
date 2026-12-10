import type { EntregaConfig } from '../minhaLoja/config';

type Ponto = { lat: number; lng: number };

const RAIO_DA_TERRA_KM = 6371;
const rad = (graus: number): number => (graus * Math.PI) / 180;

/** Distância em linha reta entre dois pontos (haversine), em km. */
export function distanciaKm(a: Ponto, b: Ponto): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_DA_TERRA_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * A taxa de entrega até o ponto do cliente, pelo `EntregaConfig` salvo. Sem pino da loja, acima do raio, ou (modo `faixa`)
 * além da última faixa: `{ fora: true }`.
 */
export function taxaDeEntrega(c: EntregaConfig, ponto: Ponto): { taxaCentavos: number } | { fora: true } {
  if (!c.pino) return { fora: true };
  const km = distanciaKm(c.pino, ponto);
  if (!Number.isFinite(km) || km > c.raioKm) return { fora: true };
  if (c.modo === 'fixa_km') return { taxaCentavos: c.fixaCentavos + Math.round(km * c.porKmCentavos) };
  const faixa = [...c.faixas].sort((x, y) => x.ateKm - y.ateKm).find((f) => km <= f.ateKm);
  return faixa ? { taxaCentavos: faixa.taxaCentavos } : { fora: true };
}
