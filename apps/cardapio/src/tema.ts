// O tema da loja no cardápio do celular: aplica ao abrir. Sem escolha local (não há sol/lua aqui): o modo salvo da loja
// vale; 'sistema' ou sem modo seguem o celular. Sem tema salvo (ou com o caixa fora do ar) fica o estilo.css.
import { useEffect, useState } from 'react';
import { aplicarVariaveis, modoEfetivo, seguirSistema, type TemaPublico } from '@origem/ui';

const CHAVE_TEMA = 'origem.cardapio.tema';

export interface TemaCardapio {
  /** a imagem do logo da loja no modo em uso (ou null: fica o logo da Origem) */
  imagem: string | null;
}

/** `api.tema()`: o do caixa (QR) ou o publicado na nuvem (loja online). */
export function useTema(api: { tema: () => Promise<TemaPublico | null> }): TemaCardapio {
  const [tema, setTema] = useState<TemaPublico | null>(null);
  const [escuro, setEscuro] = useState(() => document.documentElement.dataset['theme'] === 'dark');
  useEffect(() => {
    let vivo = true;
    void api.tema().then((t) => {
      if (!t || !vivo) return;
      setTema(t);
      setEscuro(modoEfetivo({ modo: t.modo, versaoModo: t.versaoModo }, CHAVE_TEMA, 'sistema') === 'escuro');
    });
    return () => { vivo = false; };
  }, [api]);
  // 'sistema' (ou sem modo salvo): acompanha o celular trocando claro/escuro no meio do uso
  const seguir = (tema?.modo ?? 'sistema') === 'sistema';
  useEffect(() => (seguir ? seguirSistema(setEscuro) : undefined), [seguir]);
  useEffect(() => {
    document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light';
    aplicarVariaveis(tema && tema.versao !== null ? tema.variaveis[escuro ? 'escuro' : 'claro'] : {});
  }, [escuro, tema]);
  const modo = escuro ? 'escuro' : 'claro';
  return { imagem: tema?.logos[modo] ?? null };
}
