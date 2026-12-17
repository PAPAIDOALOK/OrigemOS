import { useEffect, useState } from 'react';
import type { EstadoAtualizacao } from '../../../shared/api';

/** O estado da atualização automática: lido ao abrir e trocado quando o main avisa (começou a baixar, ficou pronta). */
export function useAtualizacao(): EstadoAtualizacao {
  const [estado, setEstado] = useState<EstadoAtualizacao>({ tipo: 'nada' });
  useEffect(() => {
    let vivo = true;
    Promise.resolve()
      .then(() => window.api.atualizacaoEstado())
      .then((e) => { if (vivo) setEstado(e); }, () => {});
    const parar = window.eventos?.aoMudarAtualizacao?.((e) => { if (vivo) setEstado(e); });
    return () => { vivo = false; parar?.(); };
  }, []);
  return estado;
}
