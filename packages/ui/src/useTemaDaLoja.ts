// O tema da loja num app React: variáveis aplicadas na raiz, `data-theme` e o sol/lua deste aparelho.
// Cada app decide quando buscar de novo (aviso do WebSocket, foco da janela) chamando `recarregarTema`.
// Sem tema salvo (ou com o caixa fora do ar) ficam as variáveis do estilo.css do app.
import { useCallback, useEffect, useRef, useState } from 'react';
import { aplicarVariaveis, escolhaLocal, guardarEscolhaLocal, modoAoChegarTema, modoInicial } from './tema';
import type { TemaPublico } from './tema';

export interface OpcoesTemaDaLoja {
  /** chave local do sol/lua deste app, como `origem.garcom.tema` */
  chave: string;
  padrao: 'claro' | 'escuro' | 'sistema';
  /** devolve o tema ou `null` (nunca lança); pode mudar a cada desenho */
  buscar: () => Promise<TemaPublico | null>;
}

export interface TemaDaLoja {
  tema: TemaPublico | null;
  escuro: boolean;
  trocarTema: () => void;
  recarregarTema: () => void;
}

export function useTemaDaLoja({ chave, padrao, buscar }: OpcoesTemaDaLoja): TemaDaLoja {
  const [tema, setTema] = useState<TemaPublico | null>(null);
  // primeiro desenho: a escolha local ou o padrão do app, sem apagar nada (o tema da loja ainda não chegou)
  const [escuro, setEscuro] = useState(() => modoInicial(chave, padrao) === 'escuro');
  /** a escolha do sol/lua feita antes de o tema chegar: regrava com o versaoModo de verdade quando ele vier */
  const pendente = useRef<'claro' | 'escuro' | null>(null);
  const vivo = useRef(true);
  const ultimoBuscar = useRef(buscar);
  ultimoBuscar.current = buscar;
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const recarregarTema = useCallback(() => {
    void ultimoBuscar.current().then((t) => {
      if (!t || !vivo.current) return;
      setTema(t);
      const modo = modoAoChegarTema({ modo: t.modo, versaoModo: t.versaoModo }, chave, padrao, pendente.current);
      pendente.current = null;
      setEscuro(modo === 'escuro');
    });
  }, [chave, padrao]);
  useEffect(() => { recarregarTema(); }, [recarregarTema]);

  useEffect(() => {
    document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light';
    aplicarVariaveis(tema && tema.versao !== null ? tema.variaveis[escuro ? 'escuro' : 'claro'] : {});
  }, [escuro, tema]);

  const trocarTema = () => {
    const novo = escuro ? 'claro' : 'escuro';
    // sem tema carregado grava com o versaoModo que já estava guardado (ou null) e confirma quando o tema chegar
    guardarEscolhaLocal(chave, novo, tema ? tema.versaoModo : (escolhaLocal(chave)?.versaoModo ?? null));
    if (!tema) pendente.current = novo;
    setEscuro(!escuro);
  };
  return { tema, escuro, trocarTema, recarregarTema };
}
