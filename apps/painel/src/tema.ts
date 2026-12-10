// O tema da loja no painel: aplica ao abrir e de novo quando a janela volta a ter foco (o painel não tem WebSocket).
// O sol/lua vale só neste navegador. Sem tema salvo (ou com o caixa fora do ar) ficam as variáveis do estilo.css.
import { useCallback, useEffect, useRef, useState } from 'react';
import { aplicarVariaveis, guardarEscolhaLocal, modoAoChegarTema, modoInicial, type TemaPublico } from '@origem/ui';
import type { Cliente } from './cliente';

export const CHAVE_TEMA = 'origem.painel.tema';

/** o painel guardava só 'dark' ou 'light'; passa para o formato novo (sem modo salvo da loja: versaoModo null) */
export function migrarEscolhaAntiga(): void {
  try {
    const antigo = localStorage.getItem(CHAVE_TEMA);
    if (antigo === 'dark' || antigo === 'light') guardarEscolhaLocal(CHAVE_TEMA, antigo === 'dark' ? 'escuro' : 'claro', null);
  } catch { /* sem Storage */ }
}

export interface TemaPainel {
  escuro: boolean;
  tema: TemaPublico | null;
  trocarTema: () => void;
}

export function useTema(cliente: Cliente): TemaPainel {
  const [tema, setTema] = useState<TemaPublico | null>(null);
  const [escuro, setEscuro] = useState(() => {
    migrarEscolhaAntiga();
    return modoInicial(CHAVE_TEMA, 'sistema') === 'escuro'; // sem apagar a escolha local: o tema da loja ainda não chegou
  });
  /** a escolha do sol/lua feita antes de o tema chegar: grava com o versaoModo de verdade quando ele vier */
  const pendente = useRef<'claro' | 'escuro' | null>(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const recarregar = useCallback(() => {
    void cliente.tema().then((t) => {
      if (!t || !vivo.current) return;
      setTema(t);
      const modo = modoAoChegarTema({ modo: t.modo, versaoModo: t.versaoModo }, CHAVE_TEMA, 'sistema', pendente.current);
      pendente.current = null;
      setEscuro(modo === 'escuro');
    });
  }, [cliente]);
  useEffect(() => {
    recarregar();
    window.addEventListener('focus', recarregar);
    return () => window.removeEventListener('focus', recarregar);
  }, [recarregar]);

  useEffect(() => {
    document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light';
    aplicarVariaveis(tema && tema.versao !== null ? tema.variaveis[escuro ? 'escuro' : 'claro'] : {});
  }, [escuro, tema]);

  const trocarTema = () => {
    const novo = escuro ? 'claro' : 'escuro';
    if (tema) guardarEscolhaLocal(CHAVE_TEMA, novo, tema.versaoModo);
    else pendente.current = novo;
    setEscuro(!escuro);
  };
  return { escuro, tema, trocarTema };
}
