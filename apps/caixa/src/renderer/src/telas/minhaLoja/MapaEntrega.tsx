import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const MSG_MAPA_SEM_INTERNET = 'O mapa precisa de internet';
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
/** Sem pino ainda, o mapa abre numa cidade grande (como no print), só para não ficar em branco. */
const CENTRO_PADRAO: [number, number] = [-23.55, -46.63];

export interface Pino { lat: number; lng: number }

/**
 * O mapa do OpenStreetMap (Leaflet) com o pino da loja e o círculo do raio. O pino se arrasta; com `mover` ligado o
 * próximo toque no mapa também o põe ali. Sem internet (ou com os mapas falhando) mostra "O mapa precisa de internet".
 */
export function MapaEntrega({ pino, raioKm, mover, aoMoverPino }: { pino: Pino | null; raioKm: number; mover: boolean; aoMoverPino: (p: Pino) => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const marcador = useRef<L.Marker | null>(null);
  const circulo = useRef<L.Circle | null>(null);
  const aoMover = useRef(aoMoverPino);
  aoMover.current = aoMoverPino;
  const moverRef = useRef(mover);
  moverRef.current = mover;
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && navigator.onLine === false);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    const cai = () => setOffline(true);
    const volta = () => { setOffline(false); setFalhou(false); };
    window.addEventListener('offline', cai);
    window.addEventListener('online', volta);
    return () => { window.removeEventListener('offline', cai); window.removeEventListener('online', volta); };
  }, []);

  // o mapa nasce uma vez; pino e raio entram nos efeitos de baixo
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const m = L.map(el, { center: CENTRO_PADRAO, zoom: 11, zoomControl: true, attributionControl: true });
    L.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).on('tileerror', () => setFalhou(true)).on('tileload', () => setFalhou(false)).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => { if (moverRef.current) aoMover.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    mapa.current = m;
    return () => { m.remove(); mapa.current = null; marcador.current = null; circulo.current = null; };
  }, []);

  const lat = pino?.lat;
  const lng = pino?.lng;
  useEffect(() => {
    const m = mapa.current;
    if (!m) return;
    if (lat === undefined || lng === undefined) {
      marcador.current?.remove(); marcador.current = null;
      circulo.current?.remove(); circulo.current = null;
      return;
    }
    const ponto: [number, number] = [lat, lng];
    if (!marcador.current) {
      const mk = L.marker(ponto, { draggable: true, icon: L.divIcon({ className: 'mloja-pino', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 26] }) });
      mk.on('dragend', () => { const p = mk.getLatLng(); aoMover.current({ lat: p.lat, lng: p.lng }); });
      mk.addTo(m);
      marcador.current = mk;
    } else marcador.current.setLatLng(ponto);
    if (!circulo.current) circulo.current = L.circle(ponto, { radius: raioKm * 1000, weight: 2, className: 'mloja-raio' }).addTo(m);
    else { circulo.current.setLatLng(ponto); circulo.current.setRadius(raioKm * 1000); }
    m.fitBounds(circulo.current.getBounds(), { padding: [24, 24], animate: false });
  }, [lat, lng, raioKm]);

  return (
    <div className="mloja-mapa-quadro">
      <div ref={caixa} className={`mloja-mapa${mover ? ' mover' : ''}`} role="application" aria-label="Mapa da área de entrega" />
      {(offline || falhou) && <p className="mloja-mapa-sem" role="status">{MSG_MAPA_SEM_INTERNET}</p>}
    </div>
  );
}
