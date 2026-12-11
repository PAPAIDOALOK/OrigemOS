import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lerNfe, eanValido, gtinNormal, mesmoGtin } from '../src/nfe';

const ler = (nome: string) =>
  readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), 'utf8');

describe('lerNfe', () => {
  test('nota completa dentro de nfeProc', () => {
    const n = lerNfe(ler('nfe-exemplo.xml'));
    expect(n.chave).toMatch(/^\d{44}$/);
    expect(n.numero).toBe('1234');
    expect(n.serie).toBe('1');
    expect(n.emitidaEm).toBe('2026-11-28T10:15:00-03:00');
    expect(n.emitente).toEqual({
      cnpj: '11222333000181',
      nome: 'DISTRIBUIDORA EXEMPLO LTDA',
      fantasia: 'DIST EXEMPLO',
      telefone: '1133334444',
      endereco: {
        cep: '01001000',
        rua: 'RUA DAS FLORES',
        numero: '100',
        complemento: 'GALPAO 2',
        bairro: 'CENTRO',
        cidade: 'SAO PAULO',
        uf: 'SP',
        referencia: '',
      },
    });
    expect(n.destinatarioCnpj).toBe('11444777000161');
    expect(n.itens.map((i) => i.ean)).toEqual(['7894900011517', null, '7891149103102']);
    expect(n.itens.map((i) => i.codigo)).toEqual(['1001', '2002', '3003']);
    expect(n.itens[0]).toMatchObject({ numero: 1, unidade: 'CX', quantidade: 10 });
    expect(n.itens.map((i) => i.custoCentavos)).toEqual([45800, 20800, 65400]);
    expect(n.itens.reduce((s, i) => s + i.custoCentavos, 0)).toBe(n.totalCentavos);
    expect(n.totalCentavos).toBe(132000);
    expect(n.duplicatas).toEqual([
      { numero: '001', vencimento: '2026-12-30', valorCentavos: 66000 },
      { numero: '002', vencimento: '2027-01-29', valorCentavos: 66000 },
    ]);
  });

  test('NFe sozinha, um item, sem cobrança', () => {
    const n = lerNfe(ler('nfe-sem-proc.xml'));
    expect(n.chave).toBe('35261111222333000181550010000056781000056785');
    expect(n.itens).toHaveLength(1);
    expect(n.itens[0]).toMatchObject({ codigo: '0042', ean: null, custoCentavos: 4000, quantidade: 8 });
    expect(n.duplicatas).toEqual([]);
    expect(n.destinatarioCnpj).toBeNull();
    expect(n.emitente.fantasia).toBeNull();
    expect(n.emitente.endereco).toBeNull();
  });

  test('chave do protNFe tem prioridade sobre o Id do infNFe', () => {
    const outra = '35261199999999999999550010000099991000099990';
    const xml = ler('nfe-exemplo.xml').replace(
      /<chNFe>\d{44}<\/chNFe>/,
      `<chNFe>${outra}</chNFe>`,
    );
    expect(lerNfe(xml).chave).toBe(outra);
  });

  test('uma duplicata só (objeto, não lista)', () => {
    const xml = ler('nfe-exemplo.xml').replace(/<dup><nDup>002<\/nDup>.*<\/dup>\s*/, '');
    expect(lerNfe(xml).duplicatas).toEqual([
      { numero: '001', vencimento: '2026-12-30', valorCentavos: 66000 },
    ]);
  });

  test('emitente pessoa física: o CPF vai no campo cnpj', () => {
    const xml = ler('nfe-exemplo.xml').replace('<CNPJ>11222333000181</CNPJ>', '<CPF>12345678909</CPF>');
    expect(lerNfe(xml).emitente.cnpj).toBe('12345678909');
  });

  test('chave que não tem 44 dígitos não é NF-e', () => {
    const sem = ler('nfe-exemplo.xml').replace(/<chNFe>\d{44}<\/chNFe>/, '<chNFe></chNFe>').replace(/Id="NFe\d{44}"/, 'Id=""');
    expect(() => lerNfe(sem)).toThrow('Este arquivo não é uma NF-e');
    const curta = ler('nfe-exemplo.xml').replace(/<chNFe>\d{44}<\/chNFe>/, '<chNFe>123</chNFe>');
    expect(() => lerNfe(curta)).toThrow('Este arquivo não é uma NF-e');
  });

  test('arquivo que não é NF-e', () => {
    expect(() => lerNfe('<html/>')).toThrow('Este arquivo não é uma NF-e');
    expect(() => lerNfe('lixo')).toThrow('Este arquivo não é uma NF-e');
  });
});

describe('eanValido', () => {
  test('dígito verificador', () => {
    expect(eanValido('7894900011517')).toBe(true);
    expect(eanValido('7894900011518')).toBe(false);
    expect(eanValido('SEM GTIN')).toBe(false);
    expect(eanValido('12345')).toBe(false);
  });

  test('UPC-A de 12 dígitos: aceita o certo e recusa o dígito errado', () => {
    expect(eanValido('070847022305')).toBe(true);
    expect(eanValido('611269991000')).toBe(true);
    expect(eanValido('070847022306')).toBe(false);
    expect(eanValido('036000291453')).toBe(false);
  });
});

describe('gtinNormal e mesmoGtin', () => {
  test('tira os zeros da frente para comparar', () => {
    expect(gtinNormal('0070847022305')).toBe('70847022305');
    expect(gtinNormal('070847022305')).toBe('70847022305');
    expect(gtinNormal(' 7894900011517 ')).toBe('7894900011517');
  });

  test('UPC-A de 12 e o mesmo com 0 na frente (13) são o mesmo código', () => {
    expect(mesmoGtin('070847022305', '0070847022305')).toBe(true);
    expect(mesmoGtin('611269991000', '0611269991000')).toBe(true);
    expect(mesmoGtin('7894900011517', '7894900011517')).toBe(true);
    expect(mesmoGtin('070847022305', '070847022306')).toBe(false);
    expect(mesmoGtin('7894900011517', '894900011517')).toBe(false);
  });

  test('texto que não é só número compara como está', () => {
    expect(mesmoGtin('ABC', 'ABC')).toBe(true);
    expect(mesmoGtin('0ABC', 'ABC')).toBe(false);
    expect(mesmoGtin('', '0')).toBe(false);
  });
});
