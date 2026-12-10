import { useMemo, useRef, useState, type FormEvent } from 'react';
import { parseReais, type ConfigMinhaLoja, type EntregaConfig } from '@origem/core';
import { msgErro } from '@origem/ui';
import { usePagina } from '../../casca/navegacao';
import { ErroTela } from '../comum';
import { ComGerente } from '../financeiro/Dialogos';
import { Traco, TRACOS } from '../financeiro/pecas';
import { MapaEntrega, type Pino } from './MapaEntrega';
import { emReais } from './PedidoMinimo';
import { Interruptor } from './pecas';

export const TEXTO_TAXA_E_AREA = 'Quanto o cliente paga pela entrega, até onde a loja entrega e onde fica o pino. O que cada entregador recebe fica na ficha dele, em Equipe.';
export const MSG_TAXA_NAO_DEFINIDA = 'Hoje o cliente da loja online vê frete grátis. Diga quanto cobrar logo abaixo, por faixa de km ou fixa + por km.';
export const MSG_SEM_CENTRO = 'Nenhum centro definido ainda. Use o endereço da loja, ou toque em Mover o pino.';
export const MSG_NAO_ACHOU = 'Não achei esse endereço. Tente o CEP, ou toque em Mover o pino e escolha o ponto no mapa.';

interface Rascunho {
  modo: EntregaConfig['modo']; faixas: { ate: string; taxa: string }[]; fixa: string; porKm: string; mostrar: boolean; raio: string; pino: Pino | null;
}
const numero = (t: string): number => Number(t.trim().replace(',', '.'));
const doConfig = (e: EntregaConfig): Rascunho => ({
  modo: e.modo, faixas: e.faixas.map((f) => ({ ate: String(f.ateKm).replace('.', ','), taxa: emReais(f.taxaCentavos) })),
  fixa: emReais(e.fixaCentavos), porKm: emReais(e.porKmCentavos), mostrar: e.mostrarNaLojaOnline, raio: String(e.raioKm).replace('.', ','), pino: e.pino,
});

/** O rascunho como a entrega que se grava, ou o texto do que está errado. A taxa só fica "definida" ao salvar. */
function paraEntrega(r: Rascunho): Omit<EntregaConfig, 'taxaDefinida'> | string {
  const raio = numero(r.raio);
  if (!(raio > 0) || raio > 200) return 'Informe o raio de entrega em km';
  const fixaCentavos = r.fixa.trim() === '' ? 0 : parseReais(r.fixa);
  const porKmCentavos = r.porKm.trim() === '' ? 0 : parseReais(r.porKm);
  if (fixaCentavos === null || fixaCentavos < 0 || porKmCentavos === null || porKmCentavos < 0) return 'Informe valores válidos nas taxas';
  const faixas: EntregaConfig['faixas'] = [];
  for (const f of r.faixas) {
    const ateKm = numero(f.ate);
    const taxaCentavos = f.taxa.trim() === '' ? 0 : parseReais(f.taxa);
    if (!(ateKm > 0) || taxaCentavos === null || taxaCentavos < 0) return 'Confira as faixas: cada uma tem os km e o valor';
    if (faixas.length > 0 && ateKm <= faixas[faixas.length - 1]!.ateKm) return 'Confira as faixas: cada uma vai até um km maior que a anterior';
    faixas.push({ ateKm, taxaCentavos });
  }
  return { modo: r.modo, faixas, fixaCentavos, porKmCentavos, mostrarNaLojaOnline: r.mostrar, raioKm: raio, pino: r.pino };
}
const chaveDe = (e: Omit<EntregaConfig, 'taxaDefinida'>): string => JSON.stringify([e.modo, e.faixas, e.fixaCentavos, e.porKmCentavos, e.mostrarNaLojaOnline, e.raioKm, e.pino]);

function CampoReais({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }) {
  return (
    <label className="mloja-taxa-campo">
      <span>{rotulo}</span>
      <span className="mloja-campo-reais"><span aria-hidden="true">R$</span>
        <input type="text" inputMode="decimal" aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </span>
    </label>
  );
}

/**
 * Taxa e área de entrega (print do 360giro, na paleta do Origem): quanto o cliente paga (por faixa de km ou fixa + por km),
 * o raio, o pino da loja e o mapa. Nada é cobrado nesta etapa. O rodapé diz "Tudo salvo" ou "Alterações não salvas" e
 * Salvar pede o PIN de um gerente. O aviso amarelo fica até a taxa ser definida (ao salvar).
 */
export function TaxaEArea({ config, aoVoltar, aoSalvar }: { config: ConfigMinhaLoja; aoVoltar: () => void; aoSalvar: () => void | Promise<void> }) {
  usePagina('Taxa e área de entrega', aoVoltar);
  const [base, setBase] = useState<EntregaConfig>(config.online.entrega);
  const [r, setR] = useState<Rascunho>(() => doConfig(config.online.entrega));
  const [endereco, setEndereco] = useState('');
  const [moverPino, setMoverPino] = useState(false);
  const [recado, setRecado] = useState<string | null>(null);
  const [procurando, setProcurando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pedindoPin, setPedindoPin] = useState(false);
  const configId = useRef(crypto.randomUUID());
  const mudar = (p: Partial<Rascunho>) => { setR((x) => ({ ...x, ...p })); setErro(null); };

  const pronto = useMemo(() => paraEntrega(r), [r]);
  const sujo = typeof pronto === 'string' || chaveDe(pronto) !== chaveDe(base);
  const raio = typeof pronto === 'string' ? (numero(r.raio) > 0 ? numero(r.raio) : base.raioKm) : pronto.raioKm;

  async function procurar(e?: FormEvent) {
    e?.preventDefault();
    if (procurando) return;
    setRecado(null);
    setErro(null);
    if (endereco.trim() === '') { setErro('Informe o endereço ou o CEP da loja'); return; }
    setProcurando(true);
    try {
      const achou = await window.api.localizarEndereco(endereco);
      if (!achou) { setRecado(MSG_NAO_ACHOU); return; }
      mudar({ pino: { lat: achou.lat, lng: achou.lng } });
      setRecado(`Pino posto em ${achou.rotulo}. Se não for aqui, toque em Mover o pino.`);
    } catch (x) {
      setErro(msgErro(x));
    } finally {
      setProcurando(false);
    }
  }

  function salvar() {
    setErro(null);
    if (typeof pronto === 'string') { setErro(pronto); return; }
    setPedindoPin(true);
  }
  const entregaNova = (): EntregaConfig => ({ ...(pronto as Omit<EntregaConfig, 'taxaDefinida'>), taxaDefinida: true });

  const tem = (m: EntregaConfig['modo']) => r.modo === m;
  const fixa = r.modo === 'fixa_km';

  return (
    <div className="mloja-taxa">
      <header className="mloja-taxa-cabecalho">
        <h2 className="mloja-taxa-titulo">Taxa e área de entrega</h2>
        <p>{TEXTO_TAXA_E_AREA}</p>
      </header>
      {!base.taxaDefinida && (
        <p className="mloja-aviso mloja-taxa-aviso" role="alert"><span><strong>Você ainda não definiu a taxa de entrega.</strong> {MSG_TAXA_NAO_DEFINIDA}</span></p>
      )}
      <div className="mloja-taxa-colunas">
        <div className="mloja-taxa-esquerda">
          <section className="mloja-bloco" aria-labelledby="mloja-taxa-paga">
            <div>
              <h3 id="mloja-taxa-paga" className="mloja-taxa-h3">Quanto o cliente paga pela entrega</h3>
              <p className="mloja-bloco-sub">É com esta conta que a loja online calcula a taxa do pedido. O que cada entregador recebe é outro número, e fica na ficha dele, em Equipe.</p>
            </div>
            <div className="mloja-segmentos" role="group" aria-label="Como cobrar">
              <button type="button" aria-pressed={tem('faixa')} className={tem('faixa') ? 'ativa' : ''} onClick={() => mudar({ modo: 'faixa' })}>Por faixa de km</button>
              <button type="button" aria-pressed={tem('fixa_km')} className={tem('fixa_km') ? 'ativa' : ''} onClick={() => mudar({ modo: 'fixa_km' })}>Fixa + por km</button>
            </div>
            {fixa ? (
              <div className="mloja-taxa-duas">
                <CampoReais rotulo="Taxa fixa" valor={r.fixa} aoMudar={(v) => mudar({ fixa: v })} />
                <CampoReais rotulo="Por km" valor={r.porKm} aoMudar={(v) => mudar({ porKm: v })} />
              </div>
            ) : (
              <div className="mloja-faixas">
                {r.faixas.length === 0 && <p className="mloja-apagado">Nenhuma faixa ainda. Adicione a primeira: até quantos km e quanto cobrar.</p>}
                {r.faixas.map((f, k) => (
                  <div key={k} className="mloja-faixa">
                    <label className="mloja-taxa-campo"><span>Até (km)</span>
                      <input type="text" inputMode="decimal" aria-label={`Faixa ${k + 1}: até quantos km`} value={f.ate}
                        onChange={(e) => mudar({ faixas: r.faixas.map((x, j) => (j === k ? { ...x, ate: e.target.value } : x)) })} />
                    </label>
                    <CampoReais rotulo={`Faixa ${k + 1}: valor`} valor={f.taxa} aoMudar={(v) => mudar({ faixas: r.faixas.map((x, j) => (j === k ? { ...x, taxa: v } : x)) })} />
                    <button type="button" className="mloja-mini" aria-label={`Tirar a faixa ${k + 1}`} onClick={() => mudar({ faixas: r.faixas.filter((_, j) => j !== k) })}>Tirar</button>
                  </div>
                ))}
                <button type="button" className="mloja-mini mloja-faixa-nova"
                  onClick={() => mudar({ faixas: [...r.faixas, { ate: r.faixas.length ? String(Math.floor(numero(r.faixas[r.faixas.length - 1]!.ate) || 0) + 2) : '2', taxa: '' }] })}>
                  <Traco d={TRACOS.mais} />Adicionar faixa
                </button>
              </div>
            )}
            <p className="mloja-apagado">Zerado: a loja online entrega de graça dentro da área.</p>
            <div className="mloja-linha-caixa">
              <div><strong>Mostrar as taxas e o mapa na loja online</strong><span className="mloja-apagado">O cliente vê a tabela e os círculos antes de pedir.</span></div>
              <Interruptor ligado={r.mostrar} nome="Mostrar as taxas e o mapa na loja online" aoMudar={(v) => mudar({ mostrar: v })} />
            </div>
          </section>

          <section className="mloja-bloco" aria-labelledby="mloja-taxa-ate">
            <h3 id="mloja-taxa-ate" className="mloja-taxa-h3">Até onde a loja entrega</h3>
            <div className="mloja-raio-linha"><strong>Raio de entrega</strong><span className="mloja-raio-valor">{`${r.raio.trim() || '0'} km`}</span></div>
            <div className="mloja-raio-controles">
              <input type="range" aria-label="Raio de entrega (barra)" min={0.5} max={30} step={0.5} value={Math.min(30, Math.max(0.5, numero(r.raio) || 0.5))}
                onChange={(e) => mudar({ raio: e.target.value.replace('.', ',') })} />
              <input type="text" inputMode="decimal" aria-label="Raio de entrega em km" className="mloja-raio-numero" value={r.raio} onChange={(e) => mudar({ raio: e.target.value })} />
            </div>
          </section>

          <section className="mloja-bloco" aria-labelledby="mloja-taxa-pino">
            <div>
              <h3 id="mloja-taxa-pino" className="mloja-taxa-h3">Pino da loja</h3>
              <p className="mloja-bloco-sub">É dele que sai a distância de cada pedido: a taxa, o limite e a previsão de chegada.</p>
            </div>
            <strong>Centro da cobertura</strong>
            <form className="mloja-pino-linha" onSubmit={(e) => void procurar(e)}>
              <input type="text" aria-label="Endereço ou CEP da loja" placeholder="Endereço ou CEP da loja" value={endereco} onChange={(e) => setEndereco(e.target.value)} />
              <button type="submit" disabled={procurando}>{procurando ? 'Procurando…' : 'Usar o endereço'}</button>
              <button type="button" aria-pressed={moverPino} className={moverPino ? 'ativa' : ''} onClick={() => setMoverPino((v) => !v)}>Mover o pino</button>
            </form>
            {moverPino && <p className="mloja-apagado">Toque no mapa onde fica a loja (ou arraste o pino).</p>}
            {recado && <p className="mloja-apagado" role="status">{recado}</p>}
            <p className="mloja-apagado">{r.pino ? `Centro em ${r.pino.lat.toFixed(5)}, ${r.pino.lng.toFixed(5)}` : MSG_SEM_CENTRO}</p>
          </section>
        </div>
        <div className="mloja-taxa-direita">
          <MapaEntrega pino={r.pino} raioKm={raio} mover={moverPino} aoMoverPino={(p) => { mudar({ pino: p }); setMoverPino(false); }} />
        </div>
      </div>

      <div className="mloja-taxa-rodape">
        <div className="mloja-taxa-estado">
          <span role="status">{sujo ? 'Alterações não salvas' : 'Tudo salvo'}</span>
          <ErroTela erro={erro} />
        </div>
        <div className="mloja-botoes">
          <button type="button" onClick={aoVoltar}>Voltar</button>
          <button type="button" className="primario" disabled={!sujo && base.taxaDefinida} onClick={salvar}><Traco d="M5 3h12l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8" />Salvar</button>
        </div>
      </div>

      {pedindoPin && (
        <ComGerente titulo="Salvar a taxa e a área de entrega?" linha="A taxa e a área de entrega só mudam com o PIN de um gerente." botao="Salvar" motivo={false}
          fazer={async (_m, pin) => {
            const entrega = entregaNova();
            await window.api.configurarMinhaLoja({ configId: configId.current, parcial: { online: { entrega } } }, pin);
            configId.current = crypto.randomUUID();
            setBase(entrega);
          }}
          aoConcluir={async () => { setPedindoPin(false); await aoSalvar(); }} aoFechar={() => setPedindoPin(false)} />
      )}
    </div>
  );
}
