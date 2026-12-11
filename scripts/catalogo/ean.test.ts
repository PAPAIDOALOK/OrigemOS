import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { eanValido } from './ean';
import { conferirItem } from './esquema';

describe('eanValido', () => {
  it('aceita EAN-13 com dígito verificador certo', () => {
    expect(eanValido('7896045505319')).toBe(true);
  });

  it('recusa EAN-13 com dígito verificador errado', () => {
    expect(eanValido('7896045505318')).toBe(false);
    // Código do pacote da Amstel como aparece no print: o verificador certo
    // para 789604550531 é 9, então o 1 final está errado.
    expect(eanValido('7896045505311')).toBe(false);
  });

  it('aceita EAN-8 com dígito verificador certo', () => {
    expect(eanValido('78905276')).toBe(true);
  });

  it('aceita UPC-A (12 dígitos) com dígito verificador certo e recusa o errado', () => {
    expect(eanValido('070847022305')).toBe(true);
    expect(eanValido('611269991000')).toBe(true);
    expect(eanValido('036000291452')).toBe(true);
    expect(eanValido('036000291453')).toBe(false);
  });

  it('recusa tamanho errado e caracteres que não são dígitos', () => {
    expect(eanValido('123')).toBe(false);
    expect(eanValido('78960455053a9')).toBe(false);
    expect(eanValido('')).toBe(false);
  });
});

describe('conferirItem', () => {
  const base = {
    codigo: '7896045505319',
    nome: 'Cerveja Amstel Lata',
    marca: 'Amstel',
    volume: '350ml',
    categoria: 'Cervejas',
    pacote: 12,
  };

  it('devolve o item quando está tudo certo', () => {
    expect(conferirItem(base)).toEqual(base);
    expect(conferirItem({ ...base, pacote: null })).toEqual({ ...base, pacote: null });
  });

  it('aceita codigoPacote válido e recusa inválido', () => {
    expect(conferirItem({ ...base, codigoPacote: '78905276' }).codigoPacote).toBe('78905276');
    expect(() => conferirItem({ ...base, codigoPacote: '7896045505311' })).toThrow();
  });

  it('recusa código inválido', () => {
    expect(() => conferirItem({ ...base, codigo: '7896045505318' })).toThrow();
  });

  it('recusa nome vazio', () => {
    expect(() => conferirItem({ ...base, nome: '   ' })).toThrow();
  });

  it('recusa pacote menor que 2 ou não inteiro', () => {
    expect(() => conferirItem({ ...base, pacote: 1 })).toThrow();
    expect(() => conferirItem({ ...base, pacote: 2.5 })).toThrow();
  });

  it('recusa campo faltando e valor que não é objeto', () => {
    const { categoria: _c, ...semCategoria } = base;
    expect(() => conferirItem(semCategoria)).toThrow();
    expect(() => conferirItem(null)).toThrow();
  });
});

describe('dos-prints.json', () => {
  const brutos = JSON.parse(
    readFileSync(new URL('./dos-prints.json', import.meta.url), 'utf8'),
  ) as unknown[];

  it('todo item passa na conferência', () => {
    expect(brutos.length).toBeGreaterThan(0);
    for (const x of brutos) expect(conferirItem(x)).toEqual(x);
  });

  it('não repete código', () => {
    const codigos = brutos.map((x) => conferirItem(x).codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  it('está ordenado por categoria e depois por nome', () => {
    const itens = brutos.map((x) => conferirItem(x));
    const cmp = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
    for (let i = 1; i < itens.length; i++) {
      const a = itens[i - 1]!;
      const b = itens[i]!;
      expect(cmp(a.categoria, b.categoria) || cmp(a.nome, b.nome) || cmp(a.codigo, b.codigo)).toBeLessThan(0);
    }
  });
});
