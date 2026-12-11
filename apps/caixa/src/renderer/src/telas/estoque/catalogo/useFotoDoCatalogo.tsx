import { useEffect, useRef, useState, type RefObject } from 'react';

// As fotos do catálogo vêm do caixa como data URL. Cada código é pedido uma vez (o mesmo padrão do useFoto da Galeria);
// guarda no máximo `LIMITE_CACHE_CATALOGO` fotos, as mais antigas saem primeiro (FIFO). Falha não fica guardada.
export const LIMITE_CACHE_CATALOGO = 300;
const cache = new Map<string, Promise<string | null>>();

function pedir(codigo: string): Promise<string | null> {
  let p = cache.get(codigo);
  if (!p) {
    const nova: Promise<string | null> = Promise.resolve().then(() => window.api.fotoDoCatalogo(codigo)).catch(() => {
      if (cache.get(codigo) === nova) cache.delete(codigo);
      return null;
    });
    p = nova;
    cache.set(codigo, p);
    while (cache.size > LIMITE_CACHE_CATALOGO) cache.delete(cache.keys().next().value as string);
  }
  return p;
}

/** A foto do catálogo (data URL) ou null (sem foto, ainda carregando ou fora do ar). `quando` false nem pede. */
export function useFotoDoCatalogo(codigo: string, quando: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!quando) { setUrl(null); return; }
    void pedir(codigo).then((u) => { if (vivo) setUrl(u); });
    return () => { vivo = false; };
  }, [codigo, quando]);
  return url;
}

/** Vira true na primeira vez que o elemento aparece na tela e fica true. Sem IntersectionObserver, é true de saída. */
export function useApareceu(ref: RefObject<Element | null>): boolean {
  const [viu, setViu] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const alvo = ref.current;
    if (viu || !alvo) return;
    const obs = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) { setViu(true); obs.disconnect(); }
    }, { rootMargin: '300px' });
    obs.observe(alvo);
    return () => obs.disconnect();
  }, [ref, viu]);
  return viu;
}

/** O quadro do produto: a foto quando há (pedida só quando o quadro aparece na tela), senão a inicial. */
export function QuadroFotoDoCatalogo({ codigo, nome, temFoto, classe = 'cat-foto' }: { codigo: string; nome: string; temFoto: boolean; classe?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const apareceu = useApareceu(ref);
  const url = useFotoDoCatalogo(codigo, temFoto && apareceu);
  return (
    <div ref={ref} className="cat-quadro">
      {url ? <img className={classe} src={url} alt="" /> : <span className={classe} aria-hidden="true">{nome.trim().charAt(0).toUpperCase()}</span>}
    </div>
  );
}
