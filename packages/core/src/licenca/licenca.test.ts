/// <reference types="node" />
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assinar, canonico, situacaoDaLoja, verificar, type Licenca } from './licenca';

const par = generateKeyPairSync('ed25519');
const assinarBytes = (d: Uint8Array) => new Uint8Array(sign(null, d, par.privateKey));
const verificarBytes = (d: Uint8Array, s: Uint8Array) => verify(null, d, par.publicKey, s);

const licenca = (extra: Partial<Licenca> = {}): Licenca => ({
  lojaId: 'loja-1', nomeLoja: 'Bar do Zé', plano: 'giro', situacao: 'ativa', validaAte: '2026-12-31',
  emitidaEm: '2026-12-15T12:00:00.000Z',
  planos: [{ id: 'giro', nome: 'Giro', ordem: 1, precoMensal: 9900, precoSemestral: 50000, precoAnual: 90000, frase: 'Para girar', itens: ['PDV', 'Relatórios'], maisEscolhido: true }],
  whatsappVendas: '5511999999999', implementacao: null,
  pagamentos: [{ pagoEm: '2026-12-01', valorCentavos: 9900, periodo: 'mensal' }],
  ...extra,
});

describe('canonico', () => {
  it('ordena as chaves em todos os níveis', () => {
    expect(canonico({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });
  it('mantém a ordem das listas e trata null, texto e números', () => {
    expect(canonico({ l: [{ z: 1, y: null }, 'á"x'], n: 1.5 })).toBe('{"l":[{"y":null,"z":1},"á\\"x"],"n":1.5}');
  });
  it('descarta chaves undefined, como o JSON', () => {
    expect(canonico({ a: undefined, b: 1 })).toBe('{"b":1}');
  });
});

describe('situacaoDaLoja', () => {
  const base = { situacaoManual: null, testeAte: null, pagoAte: null } as const;
  const hoje = '2026-12-15';
  it('bloqueada vence tudo', () => {
    expect(situacaoDaLoja({ situacaoManual: 'bloqueada', testeAte: '2027-01-01', pagoAte: '2027-01-01' }, hoje)).toBe('bloqueada');
  });
  it('vitalicia nunca vence', () => {
    expect(situacaoDaLoja({ ...base, situacaoManual: 'vitalicia' }, hoje)).toBe('vitalicia');
  });
  it('dentro do teste dá teste, inclusive no último dia', () => {
    expect(situacaoDaLoja({ ...base, testeAte: '2026-12-15' }, hoje)).toBe('teste');
    expect(situacaoDaLoja({ ...base, testeAte: '2026-12-20' }, hoje)).toBe('teste');
  });
  it('pago até hoje ou depois dá ativa', () => {
    expect(situacaoDaLoja({ ...base, pagoAte: '2026-12-15' }, hoje)).toBe('ativa');
    expect(situacaoDaLoja({ ...base, pagoAte: '2027-02-01' }, hoje)).toBe('ativa');
  });
  it('pago vence o teste que ainda corre', () => {
    expect(situacaoDaLoja({ ...base, testeAte: '2026-12-20', pagoAte: '2026-12-16' }, hoje)).toBe('ativa');
  });
  it('fora do teste e do pago dá vencida', () => {
    expect(situacaoDaLoja({ ...base, testeAte: '2026-12-14', pagoAte: '2026-12-14' }, hoje)).toBe('vencida');
    expect(situacaoDaLoja(base, hoje)).toBe('vencida');
  });
});

describe('assinar e verificar (Ed25519 real)', () => {
  it('devolve a licença de volta', () => {
    const a = assinar(licenca(), assinarBytes);
    expect(verificar(a, verificarBytes)).toEqual(licenca());
  });
  it('sobrevive a ir e voltar por JSON (o que o disco faz)', () => {
    const a = JSON.parse(JSON.stringify(assinar(licenca(), assinarBytes)));
    expect(verificar(a, verificarBytes)).toEqual(licenca());
  });
  it('a ordem das chaves no disco não importa', () => {
    const a = assinar(licenca(), assinarBytes);
    const embaralhada = { assinatura: a.assinatura, licenca: Object.fromEntries(Object.entries(a.licenca).reverse()) };
    expect(verificar(embaralhada, verificarBytes)).toEqual(licenca());
  });
  it('mudar validaAte depois de assinar invalida', () => {
    const a = assinar(licenca(), assinarBytes);
    expect(verificar({ ...a, licenca: { ...a.licenca, validaAte: '2030-01-01' } }, verificarBytes)).toBeNull();
  });
  it('mudar a situação ou um pagamento depois de assinar invalida', () => {
    const a = assinar(licenca({ situacao: 'vencida' }), assinarBytes);
    expect(verificar({ ...a, licenca: { ...a.licenca, situacao: 'vitalicia' } }, verificarBytes)).toBeNull();
  });
  it('assinatura de outra chave não vale', () => {
    const outra = generateKeyPairSync('ed25519');
    const a = assinar(licenca(), (d) => new Uint8Array(sign(null, d, outra.privateKey)));
    expect(verificar(a, verificarBytes)).toBeNull();
  });
  it('lixo, assinatura curta, base64 ruim e JSON quebrado dão null e nunca lançam', () => {
    const a = assinar(licenca(), assinarBytes);
    const lixos: unknown[] = [null, undefined, 42, 'texto', [], {}, { licenca: null, assinatura: 'x' }, { licenca: a.licenca },
      { licenca: a.licenca, assinatura: 123 }, { licenca: a.licenca, assinatura: '' }, { licenca: a.licenca, assinatura: 'AAAA' },
      { licenca: a.licenca, assinatura: '%%%não-é-base64%%%' }, '{"licenca":', { licenca: 'x', assinatura: a.assinatura }];
    for (const l of lixos) expect(() => verificar(l, verificarBytes)).not.toThrow();
    for (const l of lixos) expect(verificar(l, verificarBytes)).toBeNull();
  });
  it('exige planos e pagamentos em lista e validaAte texto ou null', () => {
    for (const mexida of [{ planos: 'x' }, { pagamentos: {} }, { validaAte: 5 }, { validaAte: undefined }] as unknown as Partial<Licenca>[]) {
      const a = assinar({ ...licenca(), ...mexida } as Licenca, assinarBytes);
      expect(verificar(a, verificarBytes)).toBeNull();
    }
    expect(verificar(assinar(licenca({ validaAte: null, situacao: 'vitalicia' }), assinarBytes), verificarBytes)).not.toBeNull();
  });
  it('se o verificador lançar, devolve null', () => {
    const a = assinar(licenca(), assinarBytes);
    expect(verificar(a, () => { throw new Error('boom'); })).toBeNull();
  });
  it('a assinatura é base64 de 64 bytes', () => {
    expect(Buffer.from(assinar(licenca(), assinarBytes).assinatura, 'base64')).toHaveLength(64);
  });
});

describe('vetor de ouro (reusado pela Task 2, no Deno)', () => {
  const v = JSON.parse(readFileSync(new URL('./vetor.json', import.meta.url), 'utf8')) as {
    chavePrivadaTeste: string; chavePublica: string; licenca: Licenca; canonico: string; assinatura: string;
  };
  const b64url = (s: string) => Buffer.from(s, 'base64').toString('base64url');
  const pub = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b64url(v.chavePublica) }, format: 'jwk' });
  const priv = createPrivateKey({ key: { kty: 'OKP', crv: 'Ed25519', d: b64url(v.chavePrivadaTeste), x: b64url(v.chavePublica) }, format: 'jwk' });

  it('o canônico dá exatamente os mesmos bytes', () => {
    expect(canonico(v.licenca)).toBe(v.canonico);
  });
  it('a assinatura fixa confere com a chave pública', () => {
    expect(verificar({ licenca: v.licenca, assinatura: v.assinatura }, (d, s) => verify(null, d, pub, s))).toEqual(v.licenca);
  });
  it('assinar de novo com a chave de teste dá a mesma assinatura (Ed25519 é determinístico)', () => {
    expect(assinar(v.licenca, (d) => new Uint8Array(sign(null, d, priv))).assinatura).toBe(v.assinatura);
  });
});
