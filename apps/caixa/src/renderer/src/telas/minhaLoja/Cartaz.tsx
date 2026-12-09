import { useState } from 'react';
import { msgErro } from '@origem/ui';
import { Logo } from '@origem/ui';
import type { MinhaLojaDados } from '../../../../shared/api';

/** A prévia do cartaz (o que vai no papel A4): logo, título, os QRs e o subtítulo. Papel branco em qualquer tema. */
export function PreviaCartaz({ dados }: { dados: MinhaLojaDados }) {
  const { config, qrBalcao, qrWifi } = dados;
  const { titulo, subtitulo } = config.balcao.cartaz;
  return (
    <div className="mloja-folha" role="group" aria-label="Prévia do cartaz">
      <Logo className="mloja-folha-logo" />
      <strong className="mloja-folha-titulo">{titulo}</strong>
      <div className="mloja-folha-qrs">
        {qrWifi && (
          <figure><img src={qrWifi} alt="QR do Wi-Fi" /><figcaption>1. Conecte no Wi-Fi</figcaption></figure>
        )}
        {qrBalcao
          ? <figure><img src={qrBalcao} alt="QR do cardápio do balcão" />{qrWifi && <figcaption>2. Peça aqui</figcaption>}</figure>
          : <p className="mloja-folha-vazio">O servidor da loja não está no ar</p>}
      </div>
      <p className="mloja-folha-sub">{subtitulo}</p>
    </div>
  );
}

/**
 * Imprimir o cartaz (A4 em PDF) e Baixar (PNG): o main pede onde salvar e grava o endereço impresso. `aoSalvar` lê a aba
 * de novo (o aviso do endereço que mudou some).
 */
export function useCartaz(aoSalvar: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [recado, setRecado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  async function rodar(fazer: () => Promise<string | null>, texto: string): Promise<void> {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    setRecado(null);
    try {
      const caminho = await fazer();
      if (caminho !== null) { setRecado(`${texto} ${caminho}`); aoSalvar(); }
    } catch (e) {
      setErro(msgErro(e));
    } finally {
      setOcupado(false);
    }
  }
  return {
    ocupado, recado, erro,
    imprimir: () => rodar(() => window.api.imprimirCartaz(), 'Cartaz salvo em'),
    baixar: () => rodar(() => window.api.baixarCartaz(), 'Imagem salva em'),
    imprimirMesas: () => rodar(() => window.api.imprimirQrsDasMesas(), 'QRs das mesas salvos em'),
  };
}
