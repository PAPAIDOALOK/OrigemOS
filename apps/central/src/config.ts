// A URL e a chave anon (pública) da central, vindas do `config.json` ao lado do index.html.
export interface ConfigSite { url: string; anon: string }

export async function carregarConfig(buscar: typeof fetch = (u, i) => fetch(u, i)): Promise<ConfigSite> {
  let r: Response;
  try {
    r = await buscar('./config.json', { cache: 'no-store' });
  } catch {
    throw new Error('Não consegui ler o config.json');
  }
  if (!r.ok) throw new Error('Falta o config.json ao lado do index.html (copie o config.exemplo.json e preencha)');
  const c = (await r.json()) as Partial<ConfigSite>;
  if (typeof c.url !== 'string' || typeof c.anon !== 'string' || !c.url || !c.anon) {
    throw new Error('O config.json precisa de "url" e "anon"');
  }
  return { url: c.url, anon: c.anon };
}
