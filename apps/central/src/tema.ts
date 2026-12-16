import { useEffect, useState } from 'react';
import { guardarEscolhaLocal, modoInicial } from '@origem/ui';

export const CHAVE_TEMA = 'origem.central.tema';

/** Claro/escuro deste navegador (começa pelo que ele guardou ou pelo sistema). */
export function useTema(): { escuro: boolean; trocar: () => void } {
  const [escuro, setEscuro] = useState(() => modoInicial(CHAVE_TEMA, 'sistema') === 'escuro');
  useEffect(() => { document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light'; }, [escuro]);
  return {
    escuro,
    trocar: () => {
      guardarEscolhaLocal(CHAVE_TEMA, escuro ? 'claro' : 'escuro', null);
      setEscuro(!escuro);
    },
  };
}
