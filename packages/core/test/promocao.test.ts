import { describe, expect, it } from 'vitest';
import { atacadoValeEm, normalizarRegraLeveN, promocaoVigente, regraVigente, retratoDe, validarCombo, validarRegraLeveN } from '../src/promocao';
import type { Produto, RegraLeveN } from '../src/tipos';

const produto = (extra: Partial<Produto> = {}): Produto => ({
  id: 'p', lojaId: 'L1', nome: 'P', categoria: 'Bebidas', precoCentavos: 1000, codigo: null,
  faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null,
  ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const copao = produto({
  id: 'copao', nome: 'Copão', precoCentavos: 2000,
  ficha: { fixos: [], grupos: [{ id: 'base', nome: 'Base', min: 1, max: 1, opcoes: [
    { id: 'redbull', nome: 'Red Bull lata', componentes: [], acrescimoCentavos: 300 },
    { id: 'agua', nome: 'Água', componentes: [], acrescimoCentavos: 0 }] }] },
});
const batata = produto({ id: 'batata', nome: 'Batata', precoCentavos: 1500 });
const mapa = (...ps: Produto[]) => new Map(ps.map((p) => [p.id, p]));
const combo = (componentes: { produtoId: string; quantidade: number }[]) => produto({ id: 'cb', combo: { componentes, utensilios: [] } });

describe('validarCombo', () => {
  it('aceita 1 copão + 1 batata', () => {
    const c = combo([{ produtoId: 'copao', quantidade: 1 }, { produtoId: 'batata', quantidade: 1 }]);
    expect(() => validarCombo(c, mapa(copao, batata, c))).not.toThrow();
  });
  it('exige pelo menos 2 unidades', () => {
    const c = combo([{ produtoId: 'copao', quantidade: 1 }]);
    expect(() => validarCombo(c, mapa(copao, c))).toThrow('Um combo precisa de pelo menos 2 produtos');
    const d = combo([{ produtoId: 'copao', quantidade: 2 }]);
    expect(() => validarCombo(d, mapa(copao, d))).not.toThrow();
  });
  it('não aceita combo dentro de combo nem o próprio produto', () => {
    const interno = combo([{ produtoId: 'copao', quantidade: 2 }]);
    const externo = produto({ id: 'ext', combo: { componentes: [{ produtoId: 'cb', quantidade: 1 }, { produtoId: 'batata', quantidade: 1 }], utensilios: [] } });
    expect(() => validarCombo(externo, mapa(interno, batata, externo))).toThrow('Combo não pode conter outro combo');
    const eu = produto({ id: 'eu', combo: { componentes: [{ produtoId: 'eu', quantidade: 2 }], utensilios: [] } });
    expect(() => validarCombo(eu, mapa(eu))).toThrow('Combo não pode conter outro combo');
  });
  it('não aceita uma combinação (meio a meio) dentro do combo', () => {
    const meia = produto({
      id: 'meia', precoCentavos: 0,
      ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Bebidas'], partes: 2, preco: 'mais_cara', utensilios: [] } },
    });
    const c = combo([{ produtoId: 'meia', quantidade: 1 }, { produtoId: 'batata', quantidade: 1 }]);
    expect(() => validarCombo(c, mapa(meia, batata, c))).toThrow('Combo não pode conter uma combinação');
  });
  it('quantidades inteiras maiores que zero', () => {
    const c = combo([{ produtoId: 'copao', quantidade: 1.5 }, { produtoId: 'batata', quantidade: 1 }]);
    expect(() => validarCombo(c, mapa(copao, batata, c))).toThrow('Quantidade inválida');
    const z = produto({ id: 'z', combo: { componentes: [{ produtoId: 'copao', quantidade: 2 }], utensilios: [{ insumoId: 'i', quantidade: 0 }] } });
    expect(() => validarCombo(z, mapa(copao, z))).toThrow('Quantidade inválida');
  });
});

const regra = (extra: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r', lojaId: 'L1', nome: 'Leve 3', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2000,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});

describe('validarRegraLeveN', () => {
  it('aceita regra válida', () => expect(() => validarRegraLeveN(regra())).not.toThrow());
  it('exige categoria ou produto', () => {
    expect(() => validarRegraLeveN(regra({ categorias: [] }))).toThrow('Escolha pelo menos uma categoria ou produto');
    expect(() => validarRegraLeveN(regra({ categorias: [], produtos: ['gin'] }))).not.toThrow();
  });
  it('acompanha: produto e quantidade > 0', () => {
    expect(() => validarRegraLeveN(regra({ acompanha: { produtoId: 'gelo', quantidade: 1 } }))).not.toThrow();
    expect(() => validarRegraLeveN(regra({ acompanha: { produtoId: 'gelo', quantidade: 0 } }))).toThrow('Quantidade inválida');
  });
  it('n inteiro >= 2', () => {
    expect(() => validarRegraLeveN(regra({ n: 1 }))).toThrow('N deve ser 2 ou mais');
    expect(() => validarRegraLeveN(regra({ n: 2.5 }))).toThrow('N deve ser 2 ou mais');
  });
  it('preço inteiro > 0', () => {
    expect(() => validarRegraLeveN(regra({ precoGrupoCentavos: 0 }))).toThrow('Preço do grupo inválido');
    expect(() => validarRegraLeveN(regra({ precoGrupoCentavos: 10.5 }))).toThrow('Preço do grupo inválido');
  });
  it('início antes do fim', () => {
    expect(() => validarRegraLeveN(regra({ inicio: '2026-01-02T00:00:00Z', fim: '2026-01-01T00:00:00Z' }))).toThrow('O fim deve ser depois do início');
    expect(() => validarRegraLeveN(regra({ inicio: '2026-01-01T00:00:00Z', fim: '2026-01-01T00:00:00Z' }))).toThrow('O fim deve ser depois do início');
    expect(() => validarRegraLeveN(regra({ inicio: '2026-01-01T00:00:00Z', fim: '2026-01-02T00:00:00Z' }))).not.toThrow();
  });
});

describe('vigência', () => {
  const promo = { precoCentavos: 800, inicio: '2026-01-01T10:00:00Z', fim: '2026-01-01T12:00:00Z' };
  it('promoção: início inclusivo, fim exclusivo', () => {
    expect(promocaoVigente(promo, '2026-01-01T09:59:59Z')).toBe(false);
    expect(promocaoVigente(promo, '2026-01-01T10:00:00Z')).toBe(true);
    expect(promocaoVigente(promo, '2026-01-01T11:59:59Z')).toBe(true);
    expect(promocaoVigente(promo, '2026-01-01T12:00:00Z')).toBe(false);
    expect(promocaoVigente(null, '2026-01-01T11:00:00Z')).toBe(false);
  });
  it('regra: ativa e dentro da janela (janela aberta vale sempre)', () => {
    expect(regraVigente(regra(), '2026-06-01T00:00:00Z')).toBe(true);
    expect(regraVigente(regra({ ativa: false }), '2026-06-01T00:00:00Z')).toBe(false);
    const r = regra({ inicio: promo.inicio, fim: promo.fim });
    expect(regraVigente(r, '2026-01-01T10:00:00Z')).toBe(true);
    expect(regraVigente(r, '2026-01-01T12:00:00Z')).toBe(false);
  });
});

describe('retratoDe', () => {
  it('produto simples: preço base, acréscimo das escolhas, promoção só se vigente', () => {
    const p = produto({ ...copao, promocao: { precoCentavos: 1500, inicio: '2026-01-01T10:00:00Z', fim: '2026-01-01T12:00:00Z' } });
    const dentro = retratoDe(p, { base: ['redbull'] }, null, mapa(p), '2026-01-01T11:00:00Z');
    expect(dentro).toEqual({ precoBaseCentavos: 2000, promocao: p.promocao, combo: null, acrescimoCentavos: 300, acrescimosPorUnidadeCentavos: null });
    expect(retratoDe(p, { base: ['agua'] }, null, mapa(p), '2026-01-01T13:00:00Z')).toMatchObject({ promocao: null, acrescimoCentavos: 0 });
  });
  it('combo com copão: o acréscimo do Red Bull lata fica na unidade de combo dele', () => {
    const c = produto({ id: 'cb', precoCentavos: 3200, combo: { componentes: [{ produtoId: 'copao', quantidade: 1 }, { produtoId: 'batata', quantidade: 1 }], utensilios: [] } });
    const redbull = { produtoId: 'copao', escolhas: { base: ['redbull'] } };
    const agua = { produtoId: 'copao', escolhas: { base: ['agua'] } };
    const semEscolha = { produtoId: 'batata', escolhas: {} };
    const r = retratoDe(c, {}, [redbull, semEscolha], mapa(copao, batata, c), '2026-01-01T11:00:00Z');
    expect(r).toEqual({ precoBaseCentavos: 3200, promocao: null, combo: c.combo, acrescimoCentavos: 0, acrescimosPorUnidadeCentavos: [300] });
    // 2 combos: um bloco de escolhas por unidade de combo
    expect(retratoDe(c, {}, [agua, semEscolha, redbull, semEscolha], mapa(copao, batata, c), '2026-01-01T11:00:00Z').acrescimosPorUnidadeCentavos)
      .toEqual([0, 300]);
    expect(r.combo).not.toBe(c.combo);
  });
});

describe('normalizarRegraLeveN', () => {
  it('regra antiga: sem produtos vira [], acompanha com insumoId vira null', () => {
    const antiga = { ...regra(), acompanha: { insumoId: 'gelo', quantidade: 1 } } as unknown as RegraLeveN;
    delete (antiga as Partial<RegraLeveN>).produtos;
    expect(normalizarRegraLeveN(antiga)).toEqual({ ...regra(), produtos: [], acompanha: null });
  });
  it('regra nova fica igual', () => {
    const nova = regra({ produtos: ['gin'], acompanha: { produtoId: 'gelo', quantidade: 2 } });
    expect(normalizarRegraLeveN(nova)).toEqual(nova);
  });
});

describe('atacadoValeEm', () => {
  const horario = (inicio: string, fim: string) => ({ modo: 'horario' as const, inicio, fim, fuso: 'America/Sao_Paulo' });
  it('sempre vale no modo sempre', () => {
    expect(atacadoValeEm({ modo: 'sempre', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' }, '2026-11-28T23:00:00Z')).toBe(true);
  });
  it('janela 08:00–17:00 no horário de Brasília (início inclusivo, fim exclusivo)', () => {
    const cfg = horario('08:00', '17:00');
    expect(atacadoValeEm(cfg, '2026-11-28T12:00:00Z')).toBe(true); // 09:00
    expect(atacadoValeEm(cfg, '2026-11-28T21:00:00Z')).toBe(false); // 18:00
    expect(atacadoValeEm(cfg, '2026-11-28T11:00:00Z')).toBe(true); // 08:00
    expect(atacadoValeEm(cfg, '2026-11-28T20:00:00Z')).toBe(false); // 17:00
  });
  it('janela que vira a noite: 22:00–02:00', () => {
    const cfg = horario('22:00', '02:00');
    expect(atacadoValeEm(cfg, '2026-11-29T04:00:00Z')).toBe(true); // 01:00
    expect(atacadoValeEm(cfg, '2026-11-29T02:00:00Z')).toBe(true); // 23:00
    expect(atacadoValeEm(cfg, '2026-11-29T06:00:00Z')).toBe(false); // 03:00
    expect(atacadoValeEm(cfg, '2026-11-28T20:00:00Z')).toBe(false); // 17:00
  });
  it('início igual ao fim vale sempre', () => {
    expect(atacadoValeEm(horario('10:00', '10:00'), '2026-11-28T03:00:00Z')).toBe(true);
  });
  it('fuso inválido usa America/Sao_Paulo', () => {
    expect(atacadoValeEm({ ...horario('08:00', '17:00'), fuso: 'Nada/Nenhum' }, '2026-11-28T12:00:00Z')).toBe(true);
    expect(atacadoValeEm({ ...horario('08:00', '17:00'), fuso: 'Nada/Nenhum' }, '2026-11-28T21:00:00Z')).toBe(false);
  });
});
