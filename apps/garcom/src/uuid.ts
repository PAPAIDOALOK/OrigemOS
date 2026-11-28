// No Wi-Fi da loja a página vem por http:// (sem contexto seguro) e o navegador não oferece crypto.randomUUID,
// que o app e o LancarItem usam para os ids gerados no celular. getRandomValues existe mesmo assim.

type Uuid = `${string}-${string}-${string}-${string}-${string}`;

/** UUID versão 4 (RFC 9562) a partir de 16 bytes aleatórios. */
function uuidV4(c: Crypto): Uuid {
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; // versão 4
  b[8] = (b[8]! & 0x3f) | 0x80; // variante 10xx
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Instala crypto.randomUUID se faltar; o do navegador, quando existe, fica. */
export function instalarRandomUUID(c: Crypto = globalThis.crypto): void {
  if (typeof c.randomUUID === 'function') return;
  Object.defineProperty(c, 'randomUUID', { configurable: true, writable: true, value: () => uuidV4(c) });
}
