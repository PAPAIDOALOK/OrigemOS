import { useState } from 'react';
import type { MinhaLojaDados } from '../../../../shared/api';
import { ErroTela } from '../comum';
import { Traco, TRACOS } from '../financeiro/pecas';
import { msgErro } from '@origem/ui';
import { PreviaCartaz, useCartaz } from './Cartaz';
import { CatalogoBalcao } from './CatalogoBalcao';
import { DesempenhoBalcao } from './DesempenhoBalcao';
import { HorarioBalcao } from './HorarioBalcao';
import { Aviso } from './pecas';
import { Personalizar } from './Personalizar';
import { QrMesas } from './QrMesas';

export const MSG_ENDERECO_MUDOU = 'O endereço do caixa mudou. Imprima o cartaz e os QRs das mesas de novo.';
export const MSG_WHATSAPP = 'O link só abre no Wi-Fi da loja. Para mandar pelo WhatsApp, ligue a loja online (próxima etapa).';
const TEXTO_BLOCO = 'Imprima e deixe no balcão, na mesa ou na vitrine. Quem aponta a câmera vê o seu catálogo com preço de balcão e retira na hora.';

const ICONES = {
  imprimir: 'M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M6 14h12v7H6z',
  whatsapp: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z',
  baixar: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  personalizar: 'M12 21a9 9 0 1 1 9-9c0 2-1.5 3-3.5 3H15a2 2 0 0 0-1.4 3.4c.6.7.2 2.6-1.6 2.6zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  copiar: 'M9 9h11v11H9zM5 15V4h11',
  abrir: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
} as const;

type Janela = 'horario' | 'personalizar' | 'whatsapp' | null;

/**
 * A aba Balcão (print do 360giro, na paleta do Origem): o bloco SEU QR DO BALCÃO com a prévia do cartaz, o QR das mesas, o
 * desempenho e o catálogo do balcão. `dados` vem da casca (relido ao salvar: `recarregar`).
 */
export function AbaBalcao({ dados, recarregar }: { dados: MinhaLojaDados; recarregar: () => Promise<void> }) {
  const [janela, setJanela] = useState<Janela>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const cartaz = useCartaz(() => void recarregar());
  const { urlBalcao, status } = dados;
  const noAr = urlBalcao !== null;

  async function copiar() {
    if (!urlBalcao) return;
    setErro(null);
    try {
      await navigator.clipboard.writeText(urlBalcao);
      setAviso('Endereço copiado');
    } catch {
      setErro('Não foi possível copiar o endereço');
    }
  }
  async function abrir() {
    setErro(null);
    try {
      await window.api.abrirCardapioBalcao();
    } catch (e) {
      setErro(msgErro(e));
    }
  }
  const salvou = async () => { setJanela(null); await recarregar(); };

  return (
    <div className="mloja-aba">
      {dados.enderecoMudou && <p className="mloja-aviso" role="alert"><Traco d="M12 3 2 21h20zM12 10v5M12 18h.01" />{MSG_ENDERECO_MUDOU}</p>}
      <section className="mloja-bloco mloja-destaque-bloco" aria-labelledby="mloja-qr-titulo">
        <div className="mloja-qr-texto">
          <span className="mloja-eyebrow">SEU QR DO BALCÃO</span>
          <h2 id="mloja-qr-titulo" className="mloja-qr-titulo">Mostre este QR e o cliente pede do celular</h2>
          <p className="mloja-qr-paragrafo">{TEXTO_BLOCO}</p>
          <div className="mloja-endereco">
            {noAr ? <code>{urlBalcao}</code> : <span className="mloja-apagado">O servidor da loja não está no ar</span>}
            <button type="button" className="mloja-mini" disabled={!noAr} onClick={() => void copiar()}><Traco d={ICONES.copiar} />copiar</button>
            <button type="button" className="mloja-mini" disabled={!noAr} onClick={() => void abrir()}><Traco d={ICONES.abrir} />abrir</button>
          </div>
          <div className="mloja-status">
            <span className={`mloja-ponto${status.aberto ? ' aberto' : ''}`} aria-hidden="true" />
            <strong>{status.texto}</strong>
            <button type="button" className="mloja-link" onClick={() => setJanela('horario')}>horário do balcão ›</button>
          </div>
          <div className="mloja-botoes">
            <button type="button" className="primario" disabled={!noAr || cartaz.ocupado} onClick={() => void cartaz.imprimir()}><Traco d={ICONES.imprimir} />Imprimir o cartaz</button>
            <button type="button" onClick={() => setJanela('whatsapp')}><Traco d={ICONES.whatsapp} />WhatsApp</button>
            <button type="button" disabled={!noAr || cartaz.ocupado} onClick={() => void cartaz.baixar()}><Traco d={ICONES.baixar} />Baixar</button>
            <button type="button" onClick={() => setJanela('personalizar')}><Traco d={ICONES.personalizar} />Personalizar</button>
          </div>
          <ErroTela erro={cartaz.erro ?? erro} />
          {(cartaz.recado ?? aviso) && <p className="ok" role="status">{cartaz.recado ?? aviso}</p>}
        </div>
        <PreviaCartaz dados={dados} />
      </section>

      <QrMesas dados={dados} imprimir={cartaz.imprimirMesas} ocupado={cartaz.ocupado} aoMudar={recarregar} />
      <DesempenhoBalcao />
      <CatalogoBalcao mostrarEsgotados={dados.config.balcao.mostrarEsgotados} />

      {janela === 'horario' && <HorarioBalcao config={dados.config} aoSalvar={salvou} aoFechar={() => setJanela(null)} />}
      {janela === 'personalizar' && <Personalizar config={dados.config} aoSalvar={salvou} aoFechar={() => setJanela(null)} />}
      {janela === 'whatsapp' && <Aviso titulo="WhatsApp" botao="Entendi" aoFechar={() => setJanela(null)}>{MSG_WHATSAPP}</Aviso>}
    </div>
  );
}
