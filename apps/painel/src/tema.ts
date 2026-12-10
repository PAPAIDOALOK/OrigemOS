// O tema da loja no painel: aplica ao abrir e de novo quando a janela volta a ter foco (o painel não tem WebSocket).
// O sol/lua vale só neste navegador. Sem tema salvo (ou com o caixa fora do ar) ficam as variáveis do estilo.css.
import { useEffect } from 'react';
import { guardarEscolhaLocal, useTemaDaLoja, type TemaDaLoja } from '@origem/ui';
import type { Cliente } from './cliente';

export const CHAVE_TEMA = 'origem.painel.tema';

/** o painel guardava (o main.tsx chama antes do primeiro desenho) só 'dark' ou 'light'; passa para o formato novo (sem modo salvo da loja: versaoModo null) */
export function migrarEscolhaAntiga(): void {
  try {
    const antigo = localStorage.getItem(CHAVE_TEMA);
    if (antigo === 'dark' || antigo === 'light') guardarEscolhaLocal(CHAVE_TEMA, antigo === 'dark' ? 'escuro' : 'claro', null);
  } catch { /* sem Storage */ }
}

export type TemaPainel = TemaDaLoja;

/** O tema da loja no painel: aplica ao abrir e de novo quando a janela volta a ter foco (não há WebSocket). */
export function useTema(cliente: Cliente): TemaPainel {
  const t = useTemaDaLoja({
    chave: CHAVE_TEMA, padrao: 'sistema',
    buscar: () => cliente.tema(),
  });
  const { recarregarTema } = t;
  useEffect(() => {
    window.addEventListener('focus', recarregarTema);
    return () => window.removeEventListener('focus', recarregarTema);
  }, [recarregarTema]);
  return t;
}
