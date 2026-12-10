// O tema da loja no celular do garçom: as variáveis vêm de GET /api/tema e o sol/lua vale só neste aparelho.
// Sem tema salvo (ou com o caixa fora do ar) ficam as variáveis do estilo.css.
import { useCallback, useEffect, useRef, useState } from 'react';
import { aplicarVariaveis, guardarEscolhaLocal, modoAoChegarTema, modoInicial, type TemaPublico } from '@origem/ui';
import type { Cliente } from './cliente';

export const CHAVE_TEMA = 'origem.garcom.tema';

export interface TemaGarcom {
  escuro: boolean;
  tema: TemaPublico | null;
  trocarTema: () => void;
  /** busca o tema de novo e reaplica (o aviso `tema` do WebSocket chama isto) */
  recarregarTema: () => void;
}

export function useTema(cliente: Cliente): TemaGarcom {
  const [tema, setTema] = useState<TemaPublico | null>(null);
  // primeiro desenho: a escolha local ou o celular, sem apagar nada (o tema da loja ainda não chegou)
  const [escuro, setEscuro] = useState(() => modoInicial(CHAVE_TEMA, 'sistema') === 'escuro');
  /** a escolha do sol/lua feita antes de o tema chegar: grava com o versaoModo de verdade quando ele vier */
  const pendente = useRef<'claro' | 'escuro' | null>(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const recarregarTema = useCallback(() => {
    void cliente.tema().then((t) => {
      if (!t || !vivo.current) return;
      setTema(t);
      const modo = modoAoChegarTema({ modo: t.modo, versaoModo: t.versaoModo }, CHAVE_TEMA, 'sistema', pendente.current);
      pendente.current = null;
      setEscuro(modo === 'escuro');
    });
  }, [cliente]);
  useEffect(() => { recarregarTema(); }, [recarregarTema]);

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
  return { escuro, tema, trocarTema, recarregarTema };
}

export function BotaoTema({ escuro, aoTrocar }: { escuro: boolean; aoTrocar: () => void }) {
  return (
    <button type="button" className="botao-tema" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={aoTrocar}>
      {escuro
        ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>}
    </button>
  );
}
