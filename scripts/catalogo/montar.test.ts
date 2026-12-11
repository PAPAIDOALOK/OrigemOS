import { describe, expect, it } from 'vitest';
import { eanValido } from './ean';
import type { ItemDoPrint } from './esquema';
import {
  juntar,
  nomeLimpo,
  normalizarCodigo,
  normalizarVolume,
  setorDa,
  type ProdutoOff,
} from './montar';

// Gera um EAN-13 válido a partir de 12 dígitos.
function ean13(base12: string): string {
  const soma = [...base12].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return base12 + String((10 - (soma % 10)) % 10);
}

function doPrint(extra: Partial<ItemDoPrint> = {}): ItemDoPrint {
  return {
    codigo: ean13('789604550531'),
    nome: 'Amstel',
    marca: 'Amstel',
    volume: '269 ml',
    categoria: 'Cervejas',
    pacote: null,
    ...extra,
  };
}

function doOff(extra: Partial<ProdutoOff> = {}): ProdutoOff {
  return {
    codigo: ean13('789604550531'),
    nome: 'CERVEJA AMSTEL PURO MALTE LATA 269ML',
    marca: 'Amstel',
    volume: '269 ml',
    teorAlcoolico: 4.6,
    categoria: 'Cervejas',
    fotoUrl: 'https://exemplo/foto.jpg',
    ...extra,
  };
}

describe('setorDa', () => {
  it('põe cada categoria no setor certo', () => {
    expect(setorDa('Cervejas')).toBe('Bebidas');
    expect(setorDa('Cigarros')).toBe('Tabacaria');
    expect(setorDa('Chocolates')).toBe('Mercearia');
    expect(setorDa('Balas, chicletes e pirulitos')).toBe('Mercearia');
    expect(setorDa('Limpeza')).toBe('Limpeza');
  });

  it('não liga para acento nem maiúscula', () => {
    expect(setorDa('energeticos')).toBe('Bebidas');
    expect(setorDa('ÁGUAS')).toBe('Bebidas');
  });
});

describe('nomeLimpo', () => {
  it('passa para caixa normal e tira o volume repetido', () => {
    expect(nomeLimpo('CERVEJA AMSTEL PURO MALTE LATA 269ML', 'Amstel', '269 ml')).toBe(
      'Cerveja Amstel Puro Malte Lata',
    );
  });

  it('mantém nome que já está em caixa normal e tira o volume com vírgula', () => {
    expect(nomeLimpo('Guaraná Antarctica 1,5L', 'Antarctica', '1,5 L')).toBe('Guaraná Antarctica');
  });

  it('deixa preposições em minúsculas e devolve vazio sem nome', () => {
    expect(nomeLimpo('CHOPP DE VINHO 600 ML', '', '600 ml')).toBe('Chopp de Vinho');
    expect(nomeLimpo('   ', 'Skol', '350 ml')).toBe('');
  });
});

describe('normalizarVolume', () => {
  it('padroniza unidade e espaços', () => {
    expect(normalizarVolume('269ML')).toBe('269 ml');
    expect(normalizarVolume('350 ml (35 cl)')).toBe('350 ml');
    expect(normalizarVolume('1,5L')).toBe('1,5 L');
    expect(normalizarVolume('33 cl')).toBe('330 ml');
  });

  it('corrige o ponto de milhar lido como decimal', () => {
    expect(normalizarVolume('2.000 L')).toBe('2 L');
    expect(normalizarVolume('1.000 ml')).toBe('1000 ml');
  });

  it('devolve vazio quando não entende', () => {
    expect(normalizarVolume('')).toBe('');
    expect(normalizarVolume('um pacote')).toBe('');
  });
});

describe('normalizarCodigo', () => {
  it('aceita EAN-13 e EAN-8 válidos como estão', () => {
    expect(normalizarCodigo('7896045505319')).toBe('7896045505319');
    expect(normalizarCodigo('96385074')).toBe('96385074');
  });

  it('transforma UPC-A válido em EAN-13 com zero na frente', () => {
    expect(normalizarCodigo('036000291452')).toBe('0036000291452');
    expect(eanValido('0036000291452')).toBe(true);
  });

  it('recusa UPC-A com dígito errado e códigos de tamanho estranho', () => {
    expect(normalizarCodigo('036000291453')).toBeNull();
    expect(normalizarCodigo('12345')).toBeNull();
    expect(normalizarCodigo('7896045505310')).toBeNull();
  });
});

describe('juntar', () => {
  it('com o mesmo código nos dois, fica o nome dos prints e a foto e o teor do OFF', () => {
    const r = juntar([doPrint()], [doOff()]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      nome: 'Amstel',
      foto: true,
      teorAlcoolico: 4.6,
      fonte: 'prints',
      setor: 'Bebidas',
    });
  });

  it('item dos prints sem par no OFF fica sem foto e sem teor', () => {
    const r = juntar([doPrint()], []);
    expect(r[0]).toMatchObject({ foto: false, teorAlcoolico: null, fonte: 'prints' });
  });

  it('guarda o pacote com o código do pacote', () => {
    const cp = ean13('789604550632');
    const r = juntar([doPrint({ pacote: 12, codigoPacote: cp })], []);
    expect(r[0].pacote).toEqual({ quantidade: 12, codigo: cp });
    expect(juntar([doPrint({ pacote: 6 })], [])[0].pacote).toEqual({ quantidade: 6, codigo: null });
    expect(juntar([doPrint()], [])[0].pacote).toBeNull();
  });

  it('troca a marca errada dos prints pela do OFF', () => {
    const errada = doPrint({ nome: 'Cerveja Império Long Neck 210 ml', marca: 'Cerveja' });
    const r = juntar([errada], [doOff({ marca: 'Império' })]);
    expect(r[0].marca).toBe('Império');
    expect(r[0].nome).toBe('Cerveja Império Long Neck 210 ml');
  });

  it('mantém a marca dos prints quando ela está certa', () => {
    const r = juntar([doPrint()], [doOff({ marca: 'Outra' })]);
    expect(r[0].marca).toBe('Amstel');
  });

  it('normaliza o volume dos prints', () => {
    const r = juntar([doPrint({ volume: '2.000 L' })], []);
    expect(r[0].volume).toBe('2 L');
  });

  it('item só do OFF entra com nome limpo, setor e fonte off', () => {
    const codigo = ean13('789000000001');
    const r = juntar([], [doOff({ codigo })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      codigo,
      nome: 'Cerveja Amstel Puro Malte Lata',
      foto: true,
      fonte: 'off',
      setor: 'Bebidas',
      categoria: 'Cervejas',
      pacote: null,
    });
  });

  it('item do OFF sem foto, sem nome ou com código inválido não entra', () => {
    const r = juntar(
      [],
      [
        doOff({ codigo: ean13('789000000002'), fotoUrl: null }),
        doOff({ codigo: ean13('789000000003'), nome: '' }),
        doOff({ codigo: '7890000000009' }),
      ],
    );
    expect(r).toHaveLength(0);
  });

  it('UPC-A do OFF entra como EAN-13 e casa com o código dos prints', () => {
    const r = juntar([], [doOff({ codigo: '036000291452' })]);
    expect(r[0].codigo).toBe('0036000291452');
  });

  it('código repetido no OFF entra uma vez só', () => {
    const codigo = ean13('789000000004');
    expect(juntar([], [doOff({ codigo }), doOff({ codigo })])).toHaveLength(1);
  });

  it('corta o OFF em 1500, ficando os que têm marca e volume', () => {
    const completos = Array.from({ length: 1500 }, (_, i) =>
      doOff({ codigo: ean13(String(789100000000 + i)), nome: `Produto ${i}` }),
    );
    const incompletos = Array.from({ length: 50 }, (_, i) =>
      doOff({ codigo: ean13(String(789200000000 + i)), nome: `Sem dados ${i}`, marca: '', volume: '' }),
    );
    // Os incompletos vêm primeiro na entrada para provar que a ordem de chegada não manda.
    const r = juntar([], [...incompletos, ...completos]);
    expect(r).toHaveLength(1500);
    expect(r.every((p) => p.marca !== '' && p.volume !== '')).toBe(true);
  });

  it('o teto do OFF não corta itens dos prints', () => {
    const off = Array.from({ length: 1600 }, (_, i) =>
      doOff({ codigo: ean13(String(789300000000 + i)), nome: `Produto ${i}` }),
    );
    const r = juntar([doPrint()], off);
    expect(r.filter((p) => p.fonte === 'prints')).toHaveLength(1);
    expect(r.filter((p) => p.fonte === 'off')).toHaveLength(1500);
  });

  it('sai ordenado por setor, depois categoria, depois nome', () => {
    const r = juntar(
      [
        doPrint({ codigo: ean13('789000000010'), nome: 'Marlboro', categoria: 'Cigarros', marca: 'Marlboro' }),
        doPrint({ codigo: ean13('789000000011'), nome: 'Skol', categoria: 'Cervejas', marca: 'Skol' }),
        doPrint({ codigo: ean13('789000000012'), nome: 'Fanta', categoria: 'Refrigerantes', marca: 'Fanta' }),
        doPrint({ codigo: ean13('789000000013'), nome: 'Brahma', categoria: 'Cervejas', marca: 'Brahma' }),
      ],
      [],
    );
    expect(r.map((p) => p.nome)).toEqual(['Brahma', 'Skol', 'Fanta', 'Marlboro']);
  });
});
