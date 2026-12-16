import { useCallback, useEffect, useState } from 'react';
import { msg } from './formato';

/** Carrega dados ao abrir a tela; `recarregar` busca de novo (depois de uma ação). */
export function useCarga<T>(buscar: () => Promise<T>, chave: unknown): { dados: T | null; erro: string | null; recarregar: () => void } {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    buscar().then((d) => { if (vivo) { setDados(d); setErro(null); } }, (e: unknown) => { if (vivo) setErro(msg(e)); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, n]);
  const recarregar = useCallback(() => setN((x) => x + 1), []);
  return { dados, erro, recarregar };
}
