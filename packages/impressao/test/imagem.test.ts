import { beforeEach, describe, expect, it } from 'vitest';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { ALTURA_MAX_LOGO, escalarImagem, larguraDoLogo, logoNoPapel, montarConferencia, processarFila, rasterGsV0, type Imagem1Bit } from '../src';

const GS_V_0 = Buffer.from([0x1d, 0x76, 0x30, 0x00]);
const tem = (b: Uint8Array) => Buffer.from(b).includes(GS_V_0);
const AGORA = '2026-11-28T20:15:00Z';
const logo: Imagem1Bit = { largura: 16, altura: 8, bits: new Uint8Array(16).fill(0xff) };

describe('imagem 1 bit', () => {
  it('rasterGsV0 de 8x2: cabeçalho e os 2 bytes de dados', () => {
    expect(rasterGsV0({ largura: 8, altura: 2, bits: Uint8Array.from([0xf0, 0x0f]) })).toEqual(
      [0x1d, 0x76, 0x30, 0x00, 1, 0, 2, 0, 0xf0, 0x0f],
    );
  });
  it('larguraDoLogo: múltiplo de 8 e no máximo a largura do papel', () => {
    expect(larguraDoLogo(58, 100)).toBe(384);
    expect(larguraDoLogo(80, 100)).toBe(576);
    expect(larguraDoLogo(80, 55)).toBe(312);
    expect(larguraDoLogo(58, 20)).toBe(72);
    for (const l of [58, 80] as const) for (let p = 20; p <= 100; p++) {
      expect(larguraDoLogo(l, p) % 8).toBe(0);
      expect(larguraDoLogo(l, p)).toBeLessThanOrEqual(l === 58 ? 384 : 576);
    }
  });
  it('escalarImagem mantém a proporção e não passa da largura pedida', () => {
    const e = escalarImagem({ largura: 600, altura: 300, bits: new Uint8Array(75 * 300) }, 384);
    expect(e.largura).toBe(384);
    expect(e.altura).toBe(192);
    expect(e.bits.length).toBe(48 * 192);
  });
  it('escalarImagem preserva o desenho (preto fica preto, branco fica branco)', () => {
    // metade esquerda preta
    const e = escalarImagem({ largura: 8, altura: 1, bits: Uint8Array.from([0xf0]) }, 16);
    expect(e.altura).toBe(2);
    expect([...e.bits]).toEqual([0xff, 0x00, 0xff, 0x00]);
  });
});

describe('montarConferencia com logo', () => {
  const base = { comanda: 'Mesa 4', linhas: [], totalCentavos: 0, pagoCentavos: 0, restanteCentavos: 0 };
  it('com logo leva GS v 0; sem logo não leva', () => {
    expect(tem(montarConferencia({ ...base, logo }, 58))).toBe(true);
    expect(tem(montarConferencia(base, 58))).toBe(false);
  });
  it('logo enorme (576x4000) não estoura a pilha ao montar', () => {
    const enorme: Imagem1Bit = { largura: 576, altura: 4000, bits: new Uint8Array(72 * 4000).fill(0xaa) };
    const b = montarConferencia({ ...base, logo: enorme }, 80);
    expect(b.length).toBeGreaterThan(72 * 4000);
  });
});

describe('logoNoPapel', () => {
  const alto = (largura: number, altura: number): Imagem1Bit => ({ largura, altura, bits: new Uint8Array(Math.ceil(largura / 8) * altura) });
  it('logo comum: só escala para a % do papel', () => {
    const l = logoNoPapel(alto(600, 300), 80, 100);
    expect(l.largura).toBe(576);
    expect(l.altura).toBe(288);
  });
  it(`logo alto demais: reduz até caber em ${ALTURA_MAX_LOGO} linhas, largura múltipla de 8`, () => {
    const l = logoNoPapel(alto(576, 4000), 80, 100);
    expect(l.altura).toBeLessThanOrEqual(ALTURA_MAX_LOGO);
    expect(l.largura % 8).toBe(0);
    expect(l.largura).toBeLessThanOrEqual(576);
    expect(l.bits.length).toBe((l.largura / 8) * l.altura);
  });
  it('logo de 1 ponto de largura e muito alto: ainda cabe', () => {
    const l = logoNoPapel(alto(1, 100000), 58, 20);
    expect(l.altura).toBeLessThanOrEqual(ALTURA_MAX_LOGO);
    expect(l.largura).toBeGreaterThanOrEqual(8);
  });
});

let db: SqlDriver;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  for (const [id, papel] of [['cz', 'cozinha'], ['cx', 'caixa']]) {
    db.run(
      `INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel) VALUES (?, 'L1', ?, 'rede', '10.0.0.1', 58, ?)`,
      [id, id, papel],
    );
  }
});
function enfileirar(id: string, papel: string, payload: object) {
  db.run(
    `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, 'L1', ?, ?, '[]', ?)`,
    [id, papel, new TextEncoder().encode(JSON.stringify(payload)), AGORA],
  );
}
const payloads: Record<string, [string, object]> = {
  conferencia: ['caixa', { tipo: 'conferencia', comanda: 'Mesa 4', linhas: [], totalCentavos: 0, pagoCentavos: 0, restanteCentavos: 0 }],
  via_entrega: ['caixa', {
    tipo: 'via_entrega', numeroCozinha: 12, numeroOnline: 31, nome: 'Ana', telefone: '11912345678', endereco: null, itens: [], taxaCentavos: 0, totalCentavos: 0,
    pagamento: { forma: 'pix', trocoParaCentavos: null },
  }],
  fiado: ['caixa', { tipo: 'comprovante_fiado', cliente: 'Joao', devidoCentavos: 0, compras: [], recebimentos: [] }],
  a_receber: ['caixa', {
    tipo: 'comprovante_a_receber', emitidoEm: '02/12/26 15:30', cliente: null, itens: [], totalCentavos: 0, parcelas: [], duasVias: false,
  }],
  pedido: ['cozinha', { tipo: 'pedido', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, itens: [{ produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' }] }],
  cancelamento: ['cozinha', {
    tipo: 'cancelamento', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, motivo: 'x',
    itens: [{ produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' }],
  }],
};
async function imprimir(nome: string, opcoes: Parameters<typeof processarFila>[3]) {
  const [papel, payload] = payloads[nome]!;
  enfileirar('x', papel, payload);
  const enviados: Uint8Array[] = [];
  const r = await processarFila(db, () => ({ async enviar(b) { enviados.push(b); } }), Date.now(), opcoes);
  return { r, bytes: enviados[0]! };
}

describe('processarFila com logoCupom', () => {
  const opcoes = { logoCupom: () => ({ imagem: logo, porcento: 100 }) };
  for (const nome of ['conferencia', 'via_entrega', 'fiado', 'a_receber']) {
    it(`${nome}: leva o logo`, async () => {
      const { r, bytes } = await imprimir(nome, opcoes);
      expect(r).toEqual({ impressos: 1, erros: 0 });
      expect(tem(bytes)).toBe(true);
    });
  }
  for (const nome of ['pedido', 'cancelamento']) {
    it(`${nome} (cozinha): não leva o logo`, async () => {
      const { bytes } = await imprimir(nome, opcoes);
      expect(tem(bytes)).toBe(false);
    });
  }
  it('logo muito alto: imprime com o logo reduzido (no máximo ALTURA_MAX_LOGO linhas)', async () => {
    const enorme: Imagem1Bit = { largura: 576, altura: 4000, bits: new Uint8Array(72 * 4000).fill(0xff) };
    const { r, bytes } = await imprimir('conferencia', { logoCupom: () => ({ imagem: enorme, porcento: 100 }) });
    expect(r).toEqual({ impressos: 1, erros: 0 });
    const i = Buffer.from(bytes).indexOf(GS_V_0);
    expect(i).toBeGreaterThan(-1);
    expect(bytes[i + 6]! | (bytes[i + 7]! << 8)).toBeLessThanOrEqual(ALTURA_MAX_LOGO);
  });
  it('logoCupom que devolve null: imprime sem logo', async () => {
    const { bytes } = await imprimir('conferencia', { logoCupom: () => null });
    expect(tem(bytes)).toBe(false);
  });
  it('logoCupom que lança erro: imprime sem logo e a linha não vai para erro', async () => {
    const { r, bytes } = await imprimir('conferencia', { logoCupom: () => { throw new Error('arquivo sumiu'); } });
    expect(r).toEqual({ impressos: 1, erros: 0 });
    expect(tem(bytes)).toBe(false);
    expect(db.get<{ estado: string }>("SELECT estado FROM fila_impressao WHERE id = 'x'")!.estado).toBe('impresso');
  });
});
