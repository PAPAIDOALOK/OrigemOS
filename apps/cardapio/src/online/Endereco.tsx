// O endereço da entrega: o CEP preenche rua, bairro e cidade pelo ViaCEP, e o Nominatim (OpenStreetMap) acha o ponto.
// Os dois são chamados pelo navegador do próprio cliente. Sem achar o ponto, um mapa pequeno pede "Arraste o pino até a
// sua casa". O pino sempre se arrasta, para acertar a casa.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Buscar } from '../api';

export interface Ponto { lat: number; lng: number }

export interface EnderecoDigitado {
  cep: string; rua: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; referencia: string;
  ponto: Ponto | null;
}
export const ENDERECO_VAZIO: EnderecoDigitado = {
  cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', referencia: '', ponto: null,
};

export type ErrosEndereco = Partial<Record<'cep' | 'rua' | 'numero' | 'bairro' | 'cidade' | 'ponto', string>>;

export const MSG_ARRASTE_O_PINO = 'Arraste o pino até a sua casa';
const MSG_CEP_NAO_ACHADO = 'CEP não encontrado: preencha a rua, o bairro e a cidade';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const so = (t: string): string => t.replace(/\D/g, '');

/** 01310100 → 01310-100 (enquanto digita também) */
export const mascaraCep = (t: string): string => {
  const d = so(t).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

/** Os erros do endereço para enviar (vazio: pode enviar). */
export function errosDoEndereco(e: EnderecoDigitado): ErrosEndereco {
  const erros: ErrosEndereco = {};
  if (so(e.cep).length !== 8) erros.cep = 'CEP com 8 números';
  if (e.rua.trim() === '') erros.rua = 'Informe a rua';
  if (e.numero.trim() === '') erros.numero = 'Informe o número';
  if (e.bairro.trim() === '') erros.bairro = 'Informe o bairro';
  if (e.cidade.trim() === '') erros.cidade = 'Informe a cidade';
  if (!e.ponto) erros.ponto = MSG_ARRASTE_O_PINO;
  return erros;
}

/** O mapa pequeno com o pino arrastável (OpenStreetMap pelo Leaflet). Um toque no mapa também põe o pino ali. */
function MapaPino({ ponto, inicio, aoMover }: { ponto: Ponto | null; inicio: Ponto; aoMover: (p: Ponto) => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const marcador = useRef<L.Marker | null>(null);
  const mover = useRef(aoMover);
  mover.current = aoMover;
  const [falhou, setFalhou] = useState(false);

  // o mapa nasce uma vez; o ponto novo entra no efeito de baixo
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const centro = ponto ?? inicio;
    const m = L.map(el, { center: [centro.lat, centro.lng], zoom: 16, attributionControl: true });
    L.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).on('tileerror', () => setFalhou(true)).on('tileload', () => setFalhou(false)).addTo(m);
    const mk = L.marker([centro.lat, centro.lng], { draggable: true, icon: L.divIcon({ className: 'pino-casa', html: '<span></span>', iconSize: [26, 26], iconAnchor: [13, 26] }) });
    mk.on('dragend', () => { const p = mk.getLatLng(); mover.current({ lat: p.lat, lng: p.lng }); });
    mk.addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => { mk.setLatLng(e.latlng); mover.current({ lat: e.latlng.lat, lng: e.latlng.lng }); });
    mapa.current = m;
    marcador.current = mk;
    return () => { m.remove(); mapa.current = null; marcador.current = null; };
  }, []);

  const lat = ponto?.lat;
  const lng = ponto?.lng;
  useEffect(() => {
    if (lat === undefined || lng === undefined) return;
    marcador.current?.setLatLng([lat, lng]);
    mapa.current?.setView([lat, lng], 16, { animate: false });
  }, [lat, lng]);

  return (
    <div className="mapa-quadro">
      <div ref={caixa} className="mapa-casa" role="application" aria-label="Mapa da entrega" />
      {falhou && <p className="aviso" role="status">O mapa precisa de internet</p>}
    </div>
  );
}

export function Endereco({ buscar, valor, aoMudar, erros, inicioDoMapa }: {
  buscar: Buscar; valor: EnderecoDigitado; aoMudar: (e: EnderecoDigitado) => void; erros: ErrosEndereco;
  /** onde o pino começa quando não achou a casa (o pino da loja) */
  inicioDoMapa: Ponto;
}) {
  const [avisoCep, setAvisoCep] = useState<string | null>(null);
  const [procura, setProcura] = useState<'nada' | 'procurando' | 'achou' | 'falhou'>('nada');
  const atual = useRef(valor);
  atual.current = valor;
  const mudar = (parcial: Partial<EnderecoDigitado>) => aoMudar({ ...atual.current, ...parcial });

  async function localizar(e: EnderecoDigitado) {
    if (e.rua.trim() === '' || e.numero.trim() === '' || e.cidade.trim() === '') return;
    setProcura('procurando');
    const q = new URLSearchParams({
      format: 'jsonv2', limit: '1', countrycodes: 'br', street: `${e.numero.trim()} ${e.rua.trim()}`, city: e.cidade.trim(),
      ...(e.uf ? { state: e.uf } : {}),
    });
    try {
      const r = await buscar(`https://nominatim.openstreetmap.org/search?${q.toString()}`);
      const lista: unknown = r.ok ? await r.json() : [];
      const primeiro = Array.isArray(lista) ? (lista[0] as { lat?: unknown; lon?: unknown } | undefined) : undefined;
      const lat = Number(primeiro?.lat);
      const lng = Number(primeiro?.lon);
      if (primeiro && Number.isFinite(lat) && Number.isFinite(lng)) {
        mudar({ ponto: { lat, lng } });
        setProcura('achou');
        return;
      }
    } catch { /* sem rede: o cliente arrasta o pino */ }
    mudar({ ponto: null });
    setProcura('falhou');
  }

  async function trocarCep(texto: string) {
    const cep = mascaraCep(texto);
    mudar({ cep, ponto: null });
    setAvisoCep(null);
    const d = so(cep);
    if (d.length !== 8) return;
    try {
      const r = await buscar(`https://viacep.com.br/ws/${d}/json/`);
      const c = (r.ok ? await r.json() : { erro: true }) as Record<string, unknown>;
      if (c['erro']) { setAvisoCep(MSG_CEP_NAO_ACHADO); return; }
      const novo = {
        ...atual.current,
        rua: typeof c['logradouro'] === 'string' && c['logradouro'] !== '' ? c['logradouro'] : atual.current.rua,
        bairro: typeof c['bairro'] === 'string' && c['bairro'] !== '' ? c['bairro'] : atual.current.bairro,
        cidade: typeof c['localidade'] === 'string' ? c['localidade'] : atual.current.cidade,
        uf: typeof c['uf'] === 'string' ? c['uf'] : atual.current.uf,
      };
      aoMudar(novo);
      void localizar(novo);
    } catch {
      setAvisoCep(MSG_CEP_NAO_ACHADO);
    }
  }

  const campo = (nome: 'rua' | 'numero' | 'bairro' | 'cidade', rotulo: string, extra: { maxLength: number; autoComplete?: string; inputMode?: 'numeric' }) => (
    <>
      <label>{rotulo}
        <input type="text" className="campo" value={valor[nome]} aria-invalid={erros[nome] ? true : undefined}
          aria-describedby={erros[nome] ? `erro-${nome}` : undefined} {...extra}
          onChange={(e) => mudar({ [nome]: e.target.value, ponto: null })}
          onBlur={() => { if (!atual.current.ponto) void localizar(atual.current); }} />
      </label>
      {erros[nome] && <span className="erro-campo" id={`erro-${nome}`}>{erros[nome]}</span>}
    </>
  );

  // achou (o pino ajusta a casa), não achou (o cliente arrasta) ou tentou enviar sem o ponto
  const mostrarMapa = procura !== 'procurando' && (valor.ponto !== null || procura === 'falhou' || erros.ponto !== undefined);

  return (
    <div className="contato endereco">
      <label>CEP
        <input type="text" className="campo" inputMode="numeric" autoComplete="postal-code" value={valor.cep} placeholder="00000-000"
          aria-invalid={erros.cep ? true : undefined} aria-describedby={erros.cep ? 'erro-cep' : undefined}
          onChange={(e) => void trocarCep(e.target.value)} />
      </label>
      {erros.cep && <span className="erro-campo" id="erro-cep">{erros.cep}</span>}
      {avisoCep && <p className="aviso">{avisoCep}</p>}
      {campo('rua', 'Rua', { maxLength: 80, autoComplete: 'address-line1' })}
      {campo('numero', 'Número', { maxLength: 10 })}
      <label>Complemento (opcional)
        <input type="text" className="campo" maxLength={60} value={valor.complemento} onChange={(e) => mudar({ complemento: e.target.value })} />
      </label>
      {campo('bairro', 'Bairro', { maxLength: 80 })}
      {campo('cidade', 'Cidade', { maxLength: 80, autoComplete: 'address-level2' })}
      <label>Ponto de referência (opcional)
        <input type="text" className="campo" maxLength={100} value={valor.referencia} onChange={(e) => mudar({ referencia: e.target.value })} />
      </label>
      {procura === 'procurando' && <p className="aviso">Procurando o endereço no mapa…</p>}
      {mostrarMapa && (
        <>
          {!valor.ponto && <p className={erros.ponto ? 'erro-campo' : 'aviso'}>{MSG_ARRASTE_O_PINO}</p>}
          <MapaPino ponto={valor.ponto} inicio={inicioDoMapa} aoMover={(p) => mudar({ ponto: p })} />
        </>
      )}
    </div>
  );
}
