import { describe, expect, it } from 'vitest';
import { calcularBaixa, ErroEscolha, type ItemVenda } from '../src/baixa';
import type { Contexto, Insumo, Produto, Saldo } from '../src/tipos';

const ins = (id: string, nome: string, extra: Partial<Insumo> = {}): Insumo => ({
  id, lojaId: 'L1', nome, unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const garrafa = (id: string, nome: string, ml: number) => ins(id, nome, { tipo: 'garrafa', volumeMl: ml });

function insumosBase(): Map<string, Insumo> {
  return new Map([
    ins('copo', 'Copo'), ins('gelo', 'Gelo de coco'),
    garrafa('vodka', 'Vodka', 1000), garrafa('51', '51', 965), garrafa('rb2l', 'Red Bull 2 L', 2000),
    ins('lata', 'Red Bull lata'),
  ].map((i) => [i.id, i]));
}

const copao: Produto = {
  id: 'p1', lojaId: 'L1', nome: 'Copão', categoria: 'Copões', precoCentavos: 3000, codigo: null,
  faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
  ficha: {
    fixos: [{ insumoId: 'copo', quantidade: 1 }],
    grupos: [
      { id: 'Álcool', nome: 'Álcool', min: 1, max: 1, opcoes: [
        { id: 'vodka', nome: 'Vodka', componentes: [{ insumoId: 'vodka', quantidade: 50 }], acrescimoCentavos: 0 },
        { id: '51', nome: '51', componentes: [{ insumoId: '51', quantidade: 50 }], acrescimoCentavos: 0 },
      ] },
      { id: 'Energético', nome: 'Energético', min: 1, max: 1, opcoes: [
        { id: 'dose', nome: 'Dose', componentes: [{ insumoId: 'rb2l', quantidade: 200 }], acrescimoCentavos: 0 },
        { id: 'lata', nome: 'Lata', componentes: [{ insumoId: 'lata', quantidade: 1 }], acrescimoCentavos: 0 },
      ] },
      { id: 'Gelo', nome: 'Gelo', min: 1, max: 1, opcoes: [
        { id: 'gelo', nome: 'Gelo de coco', componentes: [{ insumoId: 'gelo', quantidade: 1 }], acrescimoCentavos: 0 },
      ] },
    ],
  },
};

const ctx = (): Contexto => {
  let n = 0;
  return { lojaId: 'L1', aparelho: 'caixa-1', agora: '2026-11-27T20:00:00Z', novoId: () => `m${++n}` };
};
const saldo = (insumoId: string, principal: number, abertaMl = 0): [string, Saldo] => [insumoId, { insumoId, principal, abertaMl }];
const item = (escolhas: Record<string, string[]>, quantidade = 1): ItemVenda => ({ produto: copao, quantidade, escolhas });
const lata = { Álcool: ['vodka'], Energético: ['lata'], Gelo: ['gelo'] };
const resumo = (r: ReturnType<typeof calcularBaixa>) =>
  r.movimentos.map((m) => `${m.insumoId}:${m.parte}:${m.quantidade}:${m.tipo}`);

describe('calcularBaixa', () => {
  it('copão com lata baixa copo, dose, lata e gelo', () => {
    const saldos = new Map([saldo('copo', 10), saldo('vodka', 2, 300), saldo('lata', 5), saldo('gelo', 5)]);
    const r = calcularBaixa(item(lata), insumosBase(), saldos, 'venda-1', ctx());
    expect(resumo(r)).toEqual([
      'copo:principal:-1:venda', 'vodka:aberta:-50:venda', 'lata:principal:-1:venda', 'gelo:principal:-1:venda',
    ]);
    expect(r.avisos).toEqual([]);
  });

  it('dose sem garrafa aberta abre uma fechada', () => {
    const saldos = new Map([saldo('copo', 10), saldo('51', 2, 0), saldo('lata', 5), saldo('gelo', 5)]);
    const r = calcularBaixa(item({ ...lata, Álcool: ['51'] }), insumosBase(), saldos, 'v', ctx());
    expect(resumo(r).filter((s) => s.startsWith('51'))).toEqual([
      '51:principal:-1:abertura_garrafa', '51:aberta:965:abertura_garrafa', '51:aberta:-50:venda',
    ]);
    expect(r.avisos).toEqual([]);
  });

  it('dose maior que o resto abre outra', () => {
    const saldos = new Map([saldo('51', 1, 30)]);
    const r = calcularBaixa(item({ ...lata, Álcool: ['51'] }), insumosBase(), saldos, 'v', ctx());
    const v = r.movimentos.filter((m) => m.insumoId === '51');
    expect(v.map((m) => m.quantidade)).toEqual([-1, 965, -50]);
    const aberta = 30 + v.filter((m) => m.parte === 'aberta').reduce((a, m) => a + m.quantidade, 0);
    const fechadas = 1 + v.filter((m) => m.parte === 'principal').reduce((a, m) => a + m.quantidade, 0);
    expect(aberta).toBe(945);
    expect(fechadas).toBe(0);
  });

  it('2 copões da mesma garrafa somam antes', () => {
    const saldos = new Map([saldo('vodka', 1, 60)]);
    const r = calcularBaixa(item(lata, 2), insumosBase(), saldos, 'v', ctx());
    const v = r.movimentos.filter((m) => m.insumoId === 'vodka');
    expect(v.map((m) => `${m.parte}:${m.quantidade}:${m.tipo}`)).toEqual([
      'principal:-1:abertura_garrafa', 'aberta:1000:abertura_garrafa', 'aberta:-100:venda',
    ]);
  });

  it('dose maior que uma garrafa inteira abre várias', () => {
    const insumos = insumosBase();
    insumos.set('vodka', garrafa('vodka', 'Vodka', 100));
    const p: Produto = { ...copao, ficha: { fixos: [{ insumoId: 'vodka', quantidade: 250 }], grupos: [] } };
    const r = calcularBaixa({ produto: p, quantidade: 1, escolhas: {} }, insumos, new Map([saldo('vodka', 3, 0)]), 'v', ctx());
    const m = r.movimentos;
    expect(m.filter((x) => x.tipo === 'abertura_garrafa' && x.parte === 'principal')).toHaveLength(3);
    expect(m.filter((x) => x.tipo === 'venda').map((x) => x.quantidade)).toEqual([-250]);
    const aberta = m.filter((x) => x.parte === 'aberta').reduce((a, x) => a + x.quantidade, 0);
    expect(aberta).toBe(50);
    expect(r.avisos).toEqual([]);
  });

  it('sem garrafa nenhuma não bloqueia', () => {
    const saldos = new Map([saldo('vodka', 0, 0)]);
    const r = calcularBaixa(item(lata), insumosBase(), saldos, 'v', ctx());
    expect(resumo(r)).toContain('vodka:aberta:-50:venda');
    expect(r.avisos).toContainEqual({ tipo: 'garrafa_sem_estoque', insumoId: 'vodka' });
  });

  it('simples negativo avisa', () => {
    const saldos = new Map([saldo('copo', 0)]);
    const r = calcularBaixa(item(lata), insumosBase(), saldos, 'v', ctx());
    expect(resumo(r)).toContain('copo:principal:-1:venda');
    expect(r.avisos).toContainEqual({ tipo: 'estoque_negativo', insumoId: 'copo' });
  });

  it('escolha obrigatória faltando lança ErroEscolha', () => {
    let erro: unknown;
    try { calcularBaixa(item({ Energético: ['lata'], Gelo: ['gelo'] }), insumosBase(), new Map(), 'v', ctx()); }
    catch (e) { erro = e; }
    expect(erro).toBeInstanceOf(ErroEscolha);
    expect((erro as ErroEscolha).grupoId).toBe('Álcool');
    expect((erro as ErroEscolha).name).toBe('ErroEscolha');
    expect((erro as ErroEscolha).message).toBe('Escolha 1 em Álcool');
  });

  it('ErroEscolha para excesso, opção inexistente e grupo desconhecido', () => {
    const run = (e: Record<string, string[]>) => () => calcularBaixa(item(e), insumosBase(), new Map(), 'v', ctx());
    expect(run({ ...lata, Álcool: ['vodka', '51'] })).toThrow(ErroEscolha);
    expect(run({ ...lata, Álcool: ['nada'] })).toThrow(ErroEscolha);
    expect(run({ ...lata, Fantasma: ['x'] })).toThrow(ErroEscolha);
  });

  it('quantidade inválida lança Error simples', () => {
    for (const q of [0, -1, 1.5]) {
      const f = () => calcularBaixa(item(lata, q), insumosBase(), new Map(), 'v', ctx());
      expect(f).toThrow(Error);
      expect(f).not.toThrow(ErroEscolha);
    }
  });

  it('insumo inexistente ou inativo é pulado com aviso', () => {
    const insumos = insumosBase();
    insumos.delete('gelo');
    insumos.set('lata', ins('lata', 'Lata', { ativo: false }));
    const r = calcularBaixa(item(lata), insumos, new Map(), 'v', ctx());
    expect(r.movimentos.map((m) => m.insumoId)).toEqual(['copo', 'vodka']);
    expect(r.avisos).toEqual(expect.arrayContaining([
      { tipo: 'insumo_inexistente', insumoId: 'gelo' }, { tipo: 'insumo_inexistente', insumoId: 'lata' },
    ]));
  });

  it('garrafa com volume inválido é tratada como inexistente', () => {
    const insumos = insumosBase();
    insumos.set('vodka', ins('vodka', 'Vodka', { tipo: 'garrafa', volumeMl: null }));
    const r = calcularBaixa(item(lata), insumos, new Map(), 'v', ctx());
    expect(r.movimentos.some((m) => m.insumoId === 'vodka')).toBe(false);
    expect(r.avisos).toContainEqual({ tipo: 'insumo_inexistente', insumoId: 'vodka' });
  });

  it('movimentos têm referência, ids únicos, contexto e custo nulo; saldos não são mutados', () => {
    const saldos = new Map([saldo('vodka', 1, 0)]);
    const r = calcularBaixa(item(lata), insumosBase(), saldos, 'venda-9', ctx());
    expect(new Set(r.movimentos.map((m) => m.id)).size).toBe(r.movimentos.length);
    for (const m of r.movimentos) {
      expect(m.referencia).toBe('venda-9');
      expect(m.lojaId).toBe('L1');
      expect(m.aparelho).toBe('caixa-1');
      expect(m.criadoEm).toBe('2026-11-27T20:00:00Z');
      expect(m.custoUnitarioCentavos).toBeNull();
    }
    expect(saldos.get('vodka')).toEqual({ insumoId: 'vodka', principal: 1, abertaMl: 0 });
  });

  it('um aviso por insumo no máximo, somando repetidos', () => {
    const p: Produto = { ...copao, ficha: { fixos: [{ insumoId: 'copo', quantidade: 1 }, { insumoId: 'copo', quantidade: 1 }], grupos: [] } };
    const r = calcularBaixa({ produto: p, quantidade: 1, escolhas: {} }, insumosBase(), new Map(), 'v', ctx());
    expect(r.movimentos).toHaveLength(1);
    expect(r.movimentos[0]?.quantidade).toBe(-2);
    expect(r.avisos).toHaveLength(1);
  });
});
