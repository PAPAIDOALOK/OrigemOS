import { useEffect, useState } from 'react';

// As fotos vêm do caixa como data URL (o renderer não lê arquivos). Cada produto é pedido uma vez; trocar ou remover
// a foto chama `fotoMudou` e quem está na tela pede de novo.
const cache = new Map<string, Promise<string | null>>();
const ouvintes = new Set<(produtoId: string) => void>();

export function fotoMudou(produtoId: string): void {
  cache.delete(produtoId);
  for (const f of ouvintes) f(produtoId);
}

function pedir(produtoId: string): Promise<string | null> {
  let p = cache.get(produtoId);
  if (!p) {
    p = Promise.resolve().then(() => window.api.fotoDoProduto(produtoId)).catch(() => null);
    cache.set(produtoId, p);
  }
  return p;
}

/** A foto do produto (data URL) ou null (sem foto, ainda carregando ou fora do ar). `quando` false nem pede. */
export function useFoto(produtoId: string, quando = true): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const f = (id: string) => { if (id === produtoId) setVersao((v) => v + 1); };
    ouvintes.add(f);
    return () => { ouvintes.delete(f); };
  }, [produtoId]);
  useEffect(() => {
    let vivo = true;
    if (!quando) { setUrl(null); return; }
    void pedir(produtoId).then((u) => { if (vivo) setUrl(u); });
    return () => { vivo = false; };
  }, [produtoId, quando, versao]);
  return url;
}

/** O quadro do produto: a foto quando há, senão a inicial. */
export function QuadroFoto({ produtoId, nome, quando = true, classe = 'mloja-foto' }: { produtoId: string; nome: string; quando?: boolean; classe?: string }) {
  const url = useFoto(produtoId, quando);
  return url
    ? <img className={classe} src={url} alt="" />
    : <span className={classe} aria-hidden="true">{nome.trim().charAt(0).toUpperCase()}</span>;
}
