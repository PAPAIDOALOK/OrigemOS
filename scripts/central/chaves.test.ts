import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { gerarChaves } from './chaves';

describe('gerarChaves', () => {
  it('gera chaves cruas de 32 bytes em base64 que assinam e verificam', () => {
    const { publica, privada } = gerarChaves();
    expect(Buffer.from(publica, 'base64')).toHaveLength(32);
    expect(Buffer.from(privada, 'base64')).toHaveLength(32);
    const b64url = (s: string) => Buffer.from(s, 'base64').toString('base64url');
    const priv = createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: b64url(privada), x: b64url(publica) }, format: 'jwk' });
    const pub = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64url(publica) }, format: 'jwk' });
    const dados = Buffer.from('licença');
    expect(verify(null, dados, pub, sign(null, dados, priv))).toBe(true);
  });
});
