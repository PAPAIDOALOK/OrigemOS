import { describe, expect, it } from 'vitest';
import { montarCancelamento, montarComprovanteAReceber, montarComprovanteFiado, montarConferencia, montarPedidoCozinha, montarViaEntrega } from '../src';

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');
// só o que sai impresso (sem os comandos ESC/POS), uma linha por posição
const linhas = (b: Uint8Array) =>
  latin1(b).replace(/\x1b@|\x1b[!Ea][\s\S]|\x1dV[\s\S]/g, '').split('\n');

const pedido = {
  comanda: 'Mesa 4 · Cartão 57', garcom: 'Ana', hora: '20:15',
  itens: [
    { quantidade: 2, nome: 'Copão de Açaí', escolhas: ['Granola', 'Leite condensado'], observacao: 'sem canudo' },
    { quantidade: 1, nome: 'Pão de queijo muito mais comprido que a linha da impressora estreita', escolhas: [], observacao: '' },
  ],
};

describe('montarPedidoCozinha', () => {
  it('mostra o copão com escolhas indentadas e a observação, sem acentos', () => {
    const t = linhas(montarPedidoCozinha(pedido, 80));
    expect(t).toContain('2x Copao de Acai');
    expect(t).toContain('   - Granola');
    expect(t).toContain('   - Leite condensado');
    expect(t).toContain('   OBS: sem canudo');
    expect(t.join('\n')).toContain('Garcom: Ana');
    expect(latin1(montarPedidoCozinha(pedido, 80))).not.toMatch(/[^\x00-\x7f]/);
  });

  it('imprime a comanda em letra dupla como MESA 4 / CARTAO 57', () => {
    expect(latin1(montarPedidoCozinha(pedido, 80))).toContain('\x1b!\x30MESA 4 / CARTAO 57');
  });

  it('58 mm nunca passa de 32 colunas (80 mm, de 48)', () => {
    for (const [l, max] of [[58, 32], [80, 48]] as const) {
      for (const t of linhas(montarPedidoCozinha(pedido, l))) expect(t.length).toBeLessThanOrEqual(max);
    }
  });

  it('termina com GS V (corte de papel)', () => {
    const b = montarPedidoCozinha(pedido, 58);
    expect(Array.from(b.slice(-3))).toEqual([0x1d, 0x56, 0x00]);
  });
});

describe('montarPedidoCozinha com o que tira', () => {
  it('cada removido vira "- sem X" depois das escolhas e antes da observação', () => {
    const t = linhas(montarPedidoCozinha({ ...pedido, itens: [
      { quantidade: 1, nome: 'Suco de laranja', escolhas: ['500 ml'], removidos: ['Açúcar', 'Gelo'], observacao: 'bem gelado' },
    ] }, 80));
    const k = t.indexOf('   - 500 ml');
    expect(t.slice(k, k + 4)).toEqual(['   - 500 ml', '   - sem Acucar', '   - sem Gelo', '   OBS: bem gelado']);
  });
});

describe('montarPedidoCozinha com combinação', () => {
  it('cada unidade sai "- 1/2 Batata + 1/2 Calabresa" (½ ⅓ ¼ viram 1/2 1/3 1/4), antes das escolhas', () => {
    const t = linhas(montarPedidoCozinha({ ...pedido, itens: [
      { quantidade: 2, nome: 'Meio a meio', sabores: ['½ Batata + ½ Calabresa', '⅓ A + ⅓ B + ¼ C'], escolhas: ['Cheddar'], observacao: '' },
    ] }, 80));
    const k = t.indexOf('2x Meio a meio');
    expect(t.slice(k + 1, k + 4)).toEqual(['   - 1/2 Batata + 1/2 Calabresa', '   - 1/3 A + 1/3 B + 1/4 C', '   - Cheddar']);
  });
});

describe('montarConferencia com combinação', () => {
  it('os sabores de cada unidade logo abaixo da linha', () => {
    const t = linhas(montarConferencia({
      comanda: 'Mesa 4', linhas: [{ quantidade: 1, nome: 'Meio a meio', totalCentavos: 3500, sabores: ['½ Batata + ½ Calabresa'] }],
      totalCentavos: 3500, pagoCentavos: 0, restanteCentavos: 3500,
    }, 58));
    const k = t.findIndex((l) => l.startsWith('1x Meio a meio'));
    expect(t[k + 1]).toBe('   - 1/2 Batata + 1/2 Calabresa');
  });
});

describe('montarCancelamento', () => {
  it('avisa o cancelamento com item e motivo e corta', () => {
    const b = montarCancelamento({ comanda: 'Mesa 4', garcom: 'Ana', hora: '20:20', item: '1x Pastel', motivo: 'cliente desistiu' }, 58);
    const t = linhas(b).join('\n');
    expect(t).toContain('*** CANCELADO ***');
    expect(t).toContain('1x Pastel');
    expect(t).toContain('Motivo: cliente desistiu');
    expect(Array.from(b.slice(-3))).toEqual([0x1d, 0x56, 0x00]);
  });

  it('combinação: os sabores de cada unidade cancelada saem abaixo do item', () => {
    const b = montarCancelamento({ comanda: 'Mesa 4', garcom: 'Ana', hora: '20:20', item: '1x Meio a meio', motivo: 'errou',
      sabores: ['½ Batata + ½ Calabresa'] }, 58);
    const t = linhas(b);
    const k = t.findIndex((l) => l.startsWith('1x Meio a meio'));
    expect(t[k + 1]).toBe('   - 1/2 Batata + 1/2 Calabresa');
  });
});

describe('montarConferencia', () => {
  it('lista linhas com valores alinhados à direita e totais', () => {
    const b = montarConferencia({
      comanda: 'Mesa 4', linhas: [{ quantidade: 2, nome: 'Cerveja', totalCentavos: 1600 }],
      totalCentavos: 1600, pagoCentavos: 1000, restanteCentavos: 600,
    }, 58);
    const t = linhas(b);
    expect(t.find((l) => l.startsWith('2x Cerveja'))).toMatch(/R\$ 16,00$/);
    expect(t.some((l) => /^Restante\s+R\$ 6,00$/.test(l))).toBe(true);
    for (const l of t) expect(l.length).toBeLessThanOrEqual(32);
    expect(Array.from(b.slice(-3))).toEqual([0x1d, 0x56, 0x00]);
  });
});

describe('montarConferencia com desconto', () => {
  it('linha Desconto entre os itens e o Total; sem desconto, sem a linha', () => {
    const p = { comanda: 'Mesa 4', linhas: [{ quantidade: 2, nome: 'Cerveja', totalCentavos: 1600 }], totalCentavos: 1300, pagoCentavos: 0, restanteCentavos: 1300 };
    const t = linhas(montarConferencia({ ...p, descontoCentavos: 300 }, 58));
    const desconto = t.findIndex((l) => /^Desconto\s+-R\$ 3,00$/.test(l));
    expect(desconto).toBeGreaterThan(t.findIndex((l) => l.startsWith('2x Cerveja')));
    expect(desconto).toBeLessThan(t.findIndex((l) => l.startsWith('Total')));
    expect(linhas(montarConferencia(p, 58)).some((l) => l.startsWith('Desconto'))).toBe(false);
  });
});

describe('montarConferencia com o que tira', () => {
  it('"- sem X" logo abaixo da linha do item', () => {
    const t = linhas(montarConferencia({
      comanda: 'Mesa 4', linhas: [{ quantidade: 1, nome: 'Suco', totalCentavos: 1500, removidos: ['Açúcar'] },
        { quantidade: 1, nome: 'Cerveja', totalCentavos: 800 }],
      totalCentavos: 2300, pagoCentavos: 0, restanteCentavos: 2300,
    }, 58));
    const k = t.findIndex((l) => l.startsWith('1x Suco'));
    expect(t[k + 1]).toBe('   - sem Acucar');
    expect(t[k + 2]).toMatch(/^1x Cerveja/);
  });
});

describe('montarComprovanteFiado', () => {
  const comprovante = {
    cliente: 'João da Silva',
    compras: [{ data: '29/11/26', valorCentavos: 5000, quitadoCentavos: 2000 }, { data: '30/11/26', valorCentavos: 3000, quitadoCentavos: 0 }],
    recebimentos: [{ data: '01/12/26', valorCentavos: 2000, forma: 'pix' }],
    devidoCentavos: 6000,
  };

  it('lista compras a prazo, recebimentos e o que ainda deve, sem acentos', () => {
    const b = montarComprovanteFiado(comprovante, 58);
    const t = linhas(b);
    expect(t).toContain('COMPROVANTE DE FIADO');
    expect(t).toContain('JOAO DA SILVA');
    expect(t.find((l) => l.startsWith('29/11/26'))).toMatch(/R\$ 50,00$/);
    expect(t.find((l) => l.startsWith('01/12/26'))).toMatch(/Pix\s+R\$ 20,00$/);
    expect(t.some((l) => /^Deve\s+R\$ 60,00$/.test(l))).toBe(true);
    for (const l of t) expect(l.length).toBeLessThanOrEqual(32);
    expect(Array.from(b.slice(-3))).toEqual([0x1d, 0x56, 0x00]);
  });

  it('sem compras nem recebimentos não imprime as seções vazias', () => {
    const t = linhas(montarComprovanteFiado({ cliente: 'Ana', compras: [], recebimentos: [], devidoCentavos: 0 }, 80));
    expect(t).not.toContain('Compras a prazo');
    expect(t).not.toContain('Recebimentos');
    expect(t.some((l) => /^Deve\s+R\$ 0,00$/.test(l))).toBe(true);
  });
});

describe('montarComprovanteAReceber', () => {
  const comprovante = {
    emitidoEm: '02/12/26 15:30', cliente: 'João da Silva',
    itens: [{ quantidade: 2, descricao: 'Sanduíche', totalCentavos: 2000 }, { quantidade: 1, descricao: 'Taxa de entrega', totalCentavos: 500 }],
    totalCentavos: 2500,
    parcelas: [{ numero: 1, vencimento: '09/12/26', valorCentavos: 1250 }, { numero: 2, vencimento: '08/01/27', valorCentavos: 1250 }],
    observacao: 'Pagar no balcão', duasVias: true,
  };

  it('2 vias: o layout repetido com "1a via - loja" (assinatura) e "2a via - cliente", cada uma com o seu corte', () => {
    const b = montarComprovanteAReceber(comprovante, 80);
    const t = linhas(b);
    expect(t.filter((l) => l === 'COMPROVANTE A RECEBER')).toHaveLength(2);
    const loja = t.indexOf('1a via - loja');
    const cliente = t.indexOf('2a via - cliente');
    expect(loja).toBeGreaterThan(0);
    expect(cliente).toBeGreaterThan(loja);
    // assinatura só na 1ª via
    expect(t.slice(loja, cliente).filter((l) => l === '-'.repeat(48))).toHaveLength(4);
    expect(t.slice(cliente).filter((l) => l === '-'.repeat(48))).toHaveLength(3);
    expect(t.slice(loja, cliente)).toContain('João da Silva'.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const cortes = latin1(b).split('\x1dV\x00').length - 1;
    expect(cortes).toBe(2);
    expect(latin1(b)).not.toMatch(/[^\x00-\x7f]/);
  });

  it('itens, total e o bloco A prazo com as parcelas (vencimento e valor)', () => {
    const t = linhas(montarComprovanteAReceber({ ...comprovante, duasVias: false }, 58));
    expect(t).toContain('Cliente: Joao da Silva');
    expect(t).toContain(`2x Sanduiche${' '.repeat(32 - 12 - 8)}R$ 20,00`);
    expect(t).toContain(`Total${' '.repeat(32 - 5 - 8)}R$ 25,00`);
    const k = t.indexOf('A prazo');
    expect(t.slice(k + 1, k + 3)).toEqual([
      `1/2  vence 09/12/26${' '.repeat(32 - 19 - 8)}R$ 12,50`, `2/2  vence 08/01/27${' '.repeat(32 - 19 - 8)}R$ 12,50`,
    ]);
    expect(t).toContain('Obs: Pagar no balcao');
    expect(t).not.toContain('1a via - loja');
    for (const l of t) expect(l.length).toBeLessThanOrEqual(32);
  });

  it('sem cliente: sem a linha Cliente, a assinatura fica "Assinatura"', () => {
    const t = linhas(montarComprovanteAReceber({ ...comprovante, cliente: null, duasVias: false }, 80));
    expect(t.some((l) => l.startsWith('Cliente:'))).toBe(false);
    expect(t).toContain('Assinatura');
  });
});

describe('montarViaEntrega', () => {
  const via = {
    numeroCozinha: 12, numeroOnline: 31, nome: 'Ana Souza', telefone: '11912345678',
    endereco: {
      cep: '01001000', rua: 'Rua das Flores', numero: '120', complemento: 'apto 3', bairro: 'Centro', cidade: 'São Paulo',
      referencia: 'portão azul', lat: -23.5, lng: -46.6,
    },
    itens: [{ quantidade: 2, nome: 'Batata frita', totalCentavos: 6000 }, { quantidade: 1, nome: 'Chopp', totalCentavos: 1200 }],
    taxaCentavos: 500, totalCentavos: 7700,
    pagamento: { forma: 'dinheiro' as const, trocoParaCentavos: 10_000 },
  };

  it('título, nome, celular formatado, endereço em linhas, itens, taxa e total', () => {
    const t = linhas(montarViaEntrega(via, 80));
    expect(t).toContain('ENTREGA - Pedido 12');
    expect(t).toContain('Ana Souza');
    expect(t).toContain('(11) 91234-5678');
    expect(t).toContain('Rua das Flores, 120 - apto 3');
    expect(t).toContain('Centro - Sao Paulo');
    expect(t).toContain('CEP 01001-000');
    expect(t).toContain('Ref: portao azul');
    expect(t.some((l) => l.startsWith('2x Batata frita') && l.endsWith('R$ 60,00'))).toBe(true);
    expect(t.some((l) => l.startsWith('Taxa de entrega') && l.endsWith('R$ 5,00'))).toBe(true);
    expect(t.some((l) => l.startsWith('Total') && l.endsWith('R$ 77,00'))).toBe(true);
  });

  it('com número da cozinha, o do site sai à parte', () => {
    expect(linhas(montarViaEntrega(via, 80))).toContain('Pedido online 31');
  });

  it('sem número da cozinha: título com o número do site, sem "Pedido online" e sem código de barras', () => {
    const { numeroCozinha: _, ...semCozinha } = via;
    const b = montarViaEntrega(semCozinha, 80);
    expect(linhas(b)).toContain('ENTREGA - Pedido 31');
    expect(linhas(b).join(' ')).not.toContain('Pedido online');
    expect(latin1(b)).not.toContain('{B');
  });

  it('celular de 10 dígitos sai (11) 1234-5678', () => {
    expect(linhas(montarViaEntrega({ ...via, telefone: '1112345678' }, 58))).toContain('(11) 1234-5678');
  });

  it('dinheiro com troco: "Levar troco para R$ 100,00 (troco R$ 23,00)"', () => {
    const t = linhas(montarViaEntrega(via, 80));
    expect(t).toContain('Pagamento: Dinheiro na entrega');
    expect(t).toContain('Levar troco para R$ 100,00 (troco R$ 23,00)');
  });

  it('troco de centavos: R$ 23,50', () => {
    const t = linhas(montarViaEntrega({ ...via, totalCentavos: 7650, pagamento: { forma: 'dinheiro', trocoParaCentavos: 10_000 } }, 80));
    expect(t).toContain('Levar troco para R$ 100,00 (troco R$ 23,50)');
  });

  it('sem troco: "Pagamento: Cartão na entrega" e nada de troco', () => {
    const t = linhas(montarViaEntrega({ ...via, pagamento: { forma: 'cartao', trocoParaCentavos: null } }, 80));
    expect(t).toContain('Pagamento: Cartao na entrega');
    expect(t.join(' ')).not.toContain('troco');
  });

  it('o código de barras é o do pedido, com 6 dígitos', () => {
    expect(latin1(montarViaEntrega(via, 80))).toContain('{B000012');
  });

  it('o logo sai no topo; 58 mm nunca passa de 32 colunas; termina com o corte', () => {
    const logo = { largura: 8, altura: 1, bits: Uint8Array.from([0xff]) };
    expect(latin1(montarViaEntrega({ ...via, logo }, 58))).toContain('v0');
    for (const l of linhas(montarViaEntrega(via, 58))) expect(l.length).toBeLessThanOrEqual(32);
    expect(Array.from(montarViaEntrega(via, 58).slice(-3))).toEqual([0x1d, 0x56, 0x00]);
  });
});
