import { useCallback, useEffect, useRef, useState } from 'react';
import type { EstadoLeitorCelular } from '../../../../shared/api';
import { Icone } from '../../casca/Menu';
import { msgErro } from '../formato';

/** enquanto o servidor do leitor sobe (o certificado é gerado na primeira vez), pergunta de novo a cada 1 s */
export const ESPERA_LEITOR_MS = 1000;

type Tela = EstadoLeitorCelular | { estado: 'carregando' } | { estado: 'erro'; erro: string };

/**
 * Aba LEITOR NO CELULAR (print `Leitor pelo Celular.PNG`): o QR que leva o celular à página do leitor, com o token.
 * Clicar no QR gera um novo (depois de confirmar: desliga os celulares ligados). Quando o caixa foi reaberto, o QR em uso
 * não pode ser mostrado de novo (só o hash ficou guardado): o quadrado diz "Selecione para recarregar o QR code".
 */
export function LeitorCelular() {
  const [tela, setTela] = useState<Tela>({ estado: 'carregando' });
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const vivo = useRef(true);

  const carregar = useCallback(async () => {
    try {
      const e = await window.api.leitorCelular();
      if (vivo.current) setTela(e);
    } catch (e) {
      if (vivo.current) setTela({ estado: 'erro', erro: msgErro(e) });
    }
  }, []);

  useEffect(() => {
    vivo.current = true;
    void carregar();
    return () => { vivo.current = false; };
  }, [carregar]);

  useEffect(() => {
    if (tela.estado !== 'abrindo') return;
    const t = setTimeout(() => void carregar(), ESPERA_LEITOR_MS);
    return () => clearTimeout(t);
  }, [tela, carregar]);

  async function recarregar() {
    if (ocupado) return;
    setOcupado(true);
    try {
      const e = await window.api.recarregarLeitorCelular();
      if (vivo.current) setTela(e);
    } catch (e) {
      if (vivo.current) setTela({ estado: 'erro', erro: msgErro(e) });
    } finally {
      if (vivo.current) {
        setOcupado(false);
        setConfirmar(false);
      }
    }
  }

  let quadro;
  if (confirmar) {
    quadro = (
      <div className="leitor-qr leitor-qr-confirmar" role="alertdialog" aria-label="Gerar um novo QR code">
        <p>Gerar um novo QR code desconecta os celulares já ligados. Continuar?</p>
        <button type="button" className="ped-primario" disabled={ocupado} onClick={() => void recarregar()}>GERAR NOVO QR CODE</button>
        <button type="button" className="leitor-texto" disabled={ocupado} onClick={() => setConfirmar(false)}>VOLTAR</button>
      </div>
    );
  } else if (tela.estado === 'pronto') {
    quadro = (
      <button type="button" className="leitor-qr leitor-qr-img" aria-label="Recarregar o QR code" title="Selecione para recarregar o QR code"
        onClick={() => setConfirmar(true)}>
        <img src={tela.qrDataUrl} alt="QR code do leitor no celular" />
      </button>
    );
  } else if (tela.estado === 'sem_qr') {
    quadro = (
      <button type="button" className="leitor-qr" onClick={() => setConfirmar(true)}>
        <Icone nome="recarregar" />
        <span>Selecione para recarregar o QR code</span>
      </button>
    );
  } else {
    const texto = tela.estado === 'fora' || tela.estado === 'erro' ? tela.erro : 'Abrindo o leitor no celular…';
    quadro = (
      <div className="leitor-qr" role={tela.estado === 'fora' || tela.estado === 'erro' ? 'alert' : 'status'}>
        <span>{texto}</span>
      </div>
    );
  }

  return (
    <div className="leitor-celular">
      <div className="leitor-celular-qr">
        {quadro}
        {tela.estado === 'pronto' && !confirmar && <p className="leitor-url">{tela.url}</p>}
      </div>
      <div className="leitor-celular-como">
        <p className="leitor-como">Como funciona</p>
        <ul className="leitor-itens">
          <li><Icone nome="camera" /><span>Aponte a <strong>câmera do celular</strong> para o QR code.</span></li>
          <li><Icone nome="escudo" /><span>O celular entra <strong>autenticado</strong> pela sessão deste computador.</span></li>
          <li><Icone nome="bipe" /><span>A leitura usa a câmera — <strong>sem leitor físico</strong> e sem instalar app.</span></li>
          <li><Icone nome="celular" /><span>Para usar <strong>mais de um celular</strong>, leia este mesmo QR code em cada aparelho.</span></li>
        </ul>
        <p className="leitor-aviso" role="note">
          <Icone nome="alerta" />
          <span>Gerar um novo QR code <strong>desconecta os dispositivos já ligados</strong>.</span>
        </p>
      </div>
    </div>
  );
}
