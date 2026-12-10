// O tema da loja num app React: variáveis aplicadas na raiz, `data-theme` e o sol/lua deste aparelho.
// Cada app decide quando buscar de novo (aviso do WebSocket, foco da janela) chamando `recarregarTema`.
// Sem tema salvo (ou com o caixa fora do ar) ficam as variáveis do estilo.css do app.
import { useCallback, useEffect, useRef, useState } from 'react';
import { aplicarVariaveis, escolhaLocal, guardarEscolhaLocal, modoAoChegarTema, modoInicial, seguirSistema } from './tema';
import type { TemaPublico } from './tema';

/** O que o hook usa do tema: as versões, o modo salvo e as variáveis dos dois modos. */
export type DadosDoTema = Pick<TemaPublico, 'versao' | 'versaoModo' | 'modo' | 'variaveis'>;

export interface OpcoesTemaDaLoja<T = TemaPublico> {
  /** chave local do sol/lua deste app, como `origem.garcom.tema` */
  chave: string;
  padrao: 'claro' | 'escuro' | 'sistema';
  /** devolve o tema ou `null` (nunca lança); pode mudar a cada desenho */
  buscar: () => Promise<T | null>;
  /** tira do tema o que o hook usa (o caixa tem outro formato); sem ela, o tema já é um `TemaPublico` */
  ler?: (t: T) => DadosDoTema;
}

export interface TemaDaLoja<T = TemaPublico> {
  tema: T | null;
  escuro: boolean;
  trocarTema: () => void;
  recarregarTema: () => void;
}

const lerPublico = (t: unknown): DadosDoTema => t as TemaPublico;

export function useTemaDaLoja<T = TemaPublico>({ chave, padrao, buscar, ler }: OpcoesTemaDaLoja<T>): TemaDaLoja<T> {
  const [tema, setTema] = useState<T | null>(null);
  // primeiro desenho: a escolha local ou o padrão do app, sem apagar nada (o tema da loja ainda não chegou)
  const [escuro, setEscuro] = useState(() => modoInicial(chave, padrao) === 'escuro');
  /** a escolha do sol/lua feita antes de o tema chegar: regrava com o versaoModo de verdade quando ele vier */
  const pendente = useRef<'claro' | 'escuro' | null>(null);
  const vivo = useRef(true);
  const ultimoBuscar = useRef(buscar);
  ultimoBuscar.current = buscar;
  const ultimoLer = useRef<(t: T) => DadosDoTema>(ler ?? lerPublico);
  ultimoLer.current = ler ?? lerPublico;
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const recarregarTema = useCallback(() => {
    void ultimoBuscar.current().then((t) => {
      if (!t || !vivo.current) return;
      const d = ultimoLer.current(t);
      setTema(t);
      const modo = modoAoChegarTema({ modo: d.modo, versaoModo: d.versaoModo }, chave, padrao, pendente.current);
      pendente.current = null;
      setEscuro(modo === 'escuro');
    });
  }, [chave, padrao]);
  useEffect(() => { recarregarTema(); }, [recarregarTema]);

  const dados = tema ? ultimoLer.current(tema) : null;
  useEffect(() => {
    document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light';
    aplicarVariaveis(dados && dados.versao !== null ? dados.variaveis[escuro ? 'escuro' : 'claro'] : {});
  }, [escuro, tema]); // eslint-disable-line react-hooks/exhaustive-deps

  // modo 'sistema' (salvo na loja ou, sem modo salvo, o padrão do app) e sem sol/lua local: acompanha o aparelho
  const modoDaLoja = dados?.modo ?? padrao;
  useEffect(() => {
    if (modoDaLoja !== 'sistema' || escolhaLocal(chave) !== null) return;
    return seguirSistema(setEscuro);
  }, [modoDaLoja, chave, escuro, tema]);

  const trocarTema = () => {
    const novo = escuro ? 'claro' : 'escuro';
    // sem tema carregado grava com o versaoModo que já estava guardado (ou null) e confirma quando o tema chegar
    guardarEscolhaLocal(chave, novo, dados ? dados.versaoModo : (escolhaLocal(chave)?.versaoModo ?? null));
    if (!tema) pendente.current = novo;
    setEscuro(!escuro);
  };
  return { tema, escuro, trocarTema, recarregarTema };
}
