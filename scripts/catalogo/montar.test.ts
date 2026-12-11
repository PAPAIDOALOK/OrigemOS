import { describe, expect, it } from 'vitest';
import { eanValido } from './ean';
import type { ItemDoPrint } from './esquema';
import {
  juntar,
  triarOff,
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

  it('UPC-A válido fica com 12 dígitos (é o que o leitor manda no caixa)', () => {
    expect(normalizarCodigo('036000291452')).toBe('036000291452');
    expect(normalizarCodigo('070847022305')).toBe('070847022305');
  });

  it('EAN-13 com 0 na frente é um UPC-A e volta com 12 dígitos', () => {
    expect(normalizarCodigo('0036000291452')).toBe('036000291452');
    expect(normalizarCodigo('0070847022305')).toBe('070847022305');
    expect(normalizarCodigo('0611269991000')).toBe('611269991000');
  });

  it('recusa UPC-A com dígito errado e códigos de tamanho estranho', () => {
    expect(normalizarCodigo('036000291453')).toBeNull();
    expect(normalizarCodigo('0036000291453')).toBeNull();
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

  it('UPC-A do OFF casa com o mesmo código dos prints escrito com EAN-13, e fica com 12 dígitos', () => {
    const r = juntar([doPrint({ codigo: '0036000291452' })], [doOff({ codigo: '036000291452' })]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ codigo: '036000291452', foto: true, fonte: 'prints' });
  });

  it('UPC-A que o OFF manda como EAN-13 com 0 na frente entra com 12 dígitos', () => {
    const r = juntar([], [doOff({ codigo: '0070847022305', nome: 'Monster Energy Ultra', marca: 'Monster' })]);
    expect(r.map((p) => p.codigo)).toEqual(['070847022305']);
  });

  it('o mesmo UPC-A com 12 e com 13 dígitos no OFF entra uma vez só', () => {
    const r = juntar([], [doOff({ codigo: '070847022305', nome: 'Monster Energy Ultra', marca: 'Monster' }),
      doOff({ codigo: '0070847022305', nome: 'Monster Energy Ultra', marca: 'Monster' })]);
    expect(r).toHaveLength(1);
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

describe('filtros de qualidade do OFF (só itens do OFF)', () => {
  const entra = (p: Partial<ProdutoOff>) => juntar([], [doOff({ codigo: ean13('789500000001'), ...p })]).length === 1;

  it('nome só de palavra genérica sai, sem importar acento nem maiúscula', () => {
    expect(entra({ nome: 'agua' })).toBe(false);
    expect(entra({ nome: 'Chocolate' })).toBe(false);
    expect(entra({ nome: 'ÁGUA' })).toBe(false);
    expect(entra({ nome: 'Energético' })).toBe(false);
    expect(entra({ nome: 'Água Mineral' })).toBe(true);
  });

  it('código que não começa com 789 ou 790 sai, inclusive o chileno 780', () => {
    expect(entra({ codigo: ean13('780466627307'), nome: 'Prote Barra Cereal', marca: 'Prote' })).toBe(false);
    expect(entra({ codigo: ean13('790000000001') })).toBe(true);
  });

  it('UPC-A (12 dígitos) que começa com 789 não é do Brasil e sai', () => {
    expect(eanValido('789000000011')).toBe(true);
    expect(entra({ codigo: '789000000011' })).toBe(false);
  });

  it('EAN-8 brasileiro (789) entra e os EAN-8 duvidosos 18974799 e 18960457 saem', () => {
    expect(entra({ codigo: '78912939', nome: 'Coca-Cola Original', marca: 'Coca-Cola' })).toBe(true);
    expect(entra({ codigo: '18974799', nome: 'Brahma Chopp Lata', marca: 'Brahma' })).toBe(false);
    expect(entra({ codigo: '18960457', nome: 'Cerveja Pilsen Kaiser', marca: 'Kaiser' })).toBe(false);
  });

  it('importados da lista (Red Bull, Monster, Heineken) entram mesmo sem 789', () => {
    expect(entra({ codigo: '90446849', nome: 'Bebida Energética Tropical Lata', marca: 'Red Bull' })).toBe(true);
    expect(entra({ codigo: ean13('900249025882'), nome: 'Red Bull Energy Drink', marca: 'Red Bull' })).toBe(true);
    expect(entra({ codigo: ean13('007084702230'), nome: 'Monster Energy Ultra', marca: 'Monster' })).toBe(true);
    expect(entra({ codigo: '070847022305', nome: 'Monster Energy Ultra', marca: 'Monster' })).toBe(true);
    expect(entra({ codigo: '611269991000', nome: 'Red Bull Energy Drink', marca: 'Red Bull' })).toBe(true);
    expect(entra({ codigo: ean13('871200000001'), nome: 'Heineken Lager Beer', marca: 'Heineken' })).toBe(true);
  });

  it('nome com marcas de espanhol sai', () => {
    expect(entra({ nome: 'Cerveza Botella Lager', marca: 'Budweiser', volume: '660 ml' })).toBe(false);
    expect(entra({ nome: 'Jugo de Naranja Natural', marca: 'Afe' })).toBe(false);
    expect(entra({ nome: 'Bebida Sin Azúcar Zero', marca: 'Coca Cola' })).toBe(false);
    expect(entra({ nome: 'Galletas de Maíz Clásicas', marca: 'Sanissimo' })).toBe(false);
    expect(entra({ nome: 'Chocolate con Leche Bar', marca: 'Costa' })).toBe(false);
    expect(entra({ nome: 'Biscoito com Chocolate Bar', marca: 'Costa' })).toBe(true);
  });

  it('nome só de dígitos ou igual ao código sai', () => {
    const codigo = ean13('789500000002');
    expect(entra({ codigo, nome: codigo, marca: 'Marca', volume: '1 L' })).toBe(false);
    expect(entra({ nome: '123456', marca: 'Marca', volume: '1 L' })).toBe(false);
  });

  it('nome de uma palavra só entra se tiver marca e volume', () => {
    expect(entra({ nome: 'Sprite', marca: 'Sprite', volume: '350 ml' })).toBe(true);
    expect(entra({ nome: 'Sprite', marca: 'Sprite', volume: '' })).toBe(false);
    expect(entra({ nome: 'Sprite', marca: '', volume: '350 ml' })).toBe(false);
  });

  it('nome igual à marca e sem volume sai', () => {
    expect(entra({ nome: 'Brooklyn Brewery', marca: 'Brooklyn Brewery', volume: '' })).toBe(false);
    expect(entra({ nome: 'Brooklyn Brewery', marca: 'Brooklyn Brewery', volume: '355 ml' })).toBe(true);
  });

  it('marca é obrigatória quando o nome tem menos de 3 palavras', () => {
    expect(entra({ nome: 'Biscoito Wind', marca: '', volume: '' })).toBe(false);
    expect(entra({ nome: 'Biscoito Wind', marca: 'Panco', volume: '' })).toBe(true);
    expect(entra({ nome: 'Biscoito Recheado de Morango', marca: '', volume: '' })).toBe(true);
  });

  it('os filtros nunca tiram item dos prints', () => {
    const r = juntar([doPrint({ nome: 'Água', marca: '', volume: '' })], []);
    expect(r).toHaveLength(1);
  });

  it('o relatório diz o motivo de cada descarte', () => {
    const { descartados } = triarOff(
      [],
      [
        doOff({ codigo: ean13('780000000001'), nome: 'Prote Barra Cereal' }),
        doOff({ codigo: ean13('789500000003'), nome: 'agua' }),
        doOff({ codigo: ean13('789500000004'), nome: 'Cerveza Botella Lager' }),
      ],
    );
    expect(descartados.map((d) => d.motivo)).toEqual([
      'código de outro país',
      'nome genérico',
      'nome em espanhol',
    ]);
  });
});

describe('nomeLimpo: primeira letra', () => {
  it('nome todo em minúsculas ganha só a inicial maiúscula', () => {
    expect(nomeLimpo('bon o bon blanco', 'Arcor', '450 g')).toBe('Bon o bon blanco');
    expect(nomeLimpo('agua', '', '')).toBe('Agua');
  });
});
