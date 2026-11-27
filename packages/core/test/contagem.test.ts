import { describe, expect, it } from 'vitest';
import { ajusteContagem } from '../src/contagem';
import type { Contexto, Insumo, Saldo } from '../src/tipos';

const ins = (extra: Partial<Insumo> = {}): Insumo => ({
  id: 'i1', lojaId: 'L1', nome: 'X', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const garrafa = (ml: number | null = 1000) => ins({ tipo: 'garrafa', volumeMl: ml });
const saldo = (principal: number, abertaMl: number): Saldo => ({ insumoId: 'i1', principal, abertaMl });
function ctx(): Contexto {
  let n = 0;
  return { lojaId: 'L1', aparelho: 'A1', agora: '2026-02-02T10:00:00Z', novoId: () => `m${++n}` };
}

describe('ajusteContagem', () => {
  it('garrafa: 2 fechadas e meia contra 400 ml abertos gera +100 na aberta', () => {
    const r = ajusteContagem(garrafa(), saldo(2, 400), { principal: 2, aberta: { fracao: 0.5 } }, 3, 'cont1', ctx());
    expect(r.movimentos).toHaveLength(1);
    expect(r.movimentos[0]).toMatchObject({
      id: 'm1', lojaId: 'L1', insumoId: 'i1', parte: 'aberta', quantidade: 100, tipo: 'ajuste_contagem',
      custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 'cont1', aparelho: 'A1', criadoEm: '2026-02-02T10:00:00Z',
    });
    expect(r.divergencia).toEqual({ quantidadeBase: 100, valorCentavos: 300 });
  });

  it('garrafa: 1 fechada e vazia gera principal -1 e aberta -400', () => {
    const r = ajusteContagem(garrafa(), saldo(2, 400), { principal: 1, aberta: { fracao: 0 } }, 3, 'c', ctx());
    expect(r.movimentos.map((m) => [m.parte, m.quantidade])).toEqual([['principal', -1], ['aberta', -400]]);
    expect(r.divergencia).toEqual({ quantidadeBase: -1400, valorCentavos: -4200 });
  });

  it('simples: igual ao sistema não gera movimento', () => {
    const r = ajusteContagem(ins(), saldo(10, 0), { principal: 10 }, 5, 'c', ctx());
    expect(r.movimentos).toEqual([]);
    expect(r.divergencia.quantidadeBase).toBe(0);
    expect(r.divergencia.valorCentavos).toBe(0);
  });

  it('simples: ignora aberta e ajusta principal', () => {
    const r = ajusteContagem(ins(), saldo(10, 0), { principal: 8, aberta: { ml: 50 } }, 5, 'c', ctx());
    expect(r.movimentos).toHaveLength(1);
    expect(r.movimentos[0]).toMatchObject({ parte: 'principal', quantidade: -2 });
    expect(r.divergencia).toEqual({ quantidadeBase: -2, valorCentavos: -10 });
  });

  it('aceita estimativa em ml', () => {
    const r = ajusteContagem(garrafa(), saldo(2, 400), { principal: 2, aberta: { ml: 250 } }, 1, 'c', ctx());
    expect(r.movimentos).toHaveLength(1);
    expect(r.movimentos[0]).toMatchObject({ parte: 'aberta', quantidade: -150 });
    expect(r.divergencia.quantidadeBase).toBe(-150);
  });

  it('garrafa sem aberta informada mantém a aberta', () => {
    const r = ajusteContagem(garrafa(), saldo(2, 400), { principal: 3 }, 1, 'c', ctx());
    expect(r.movimentos.map((m) => [m.parte, m.quantidade])).toEqual([['principal', 1]]);
    expect(r.divergencia.quantidadeBase).toBe(1000);
  });

  it('ruído de ponto flutuante não gera ajuste; diferenças vão a 6 casas', () => {
    const r = ajusteContagem(ins(), saldo(0.1 + 0.2, 0), { principal: 0.3 }, 5, 'c', ctx());
    expect(r.movimentos).toEqual([]);
    expect(r.divergencia).toEqual({ quantidadeBase: 0, valorCentavos: 0 });
    const g = ajusteContagem(garrafa(), saldo(1, 0.1 + 0.2), { principal: 1, aberta: { ml: 0.3 } }, 5, 'c', ctx());
    expect(g.movimentos).toEqual([]);
    const s = ajusteContagem(ins(), saldo(1.1, 0), { principal: 2.2 }, 1, 'c', ctx());
    expect(s.movimentos[0]?.quantidade).toBe(1.1); // 2.2 - 1.1 = 1.1000000000000003 sem arredondar
  });

  it('arredonda o valor', () => {
    const r = ajusteContagem(garrafa(), saldo(0, 0), { principal: 0, aberta: { ml: 10 } }, 0.25, 'c', ctx());
    expect(r.divergencia.valorCentavos).toBe(3);
  });

  it('entradas inválidas lançam erro', () => {
    expect(() => ajusteContagem(ins(), saldo(1, 0), { principal: -1 }, 1, 'c', ctx())).toThrow();
    expect(() => ajusteContagem(garrafa(), saldo(1, 0), { principal: 1, aberta: { ml: -5 } }, 1, 'c', ctx())).toThrow();
    expect(() => ajusteContagem(garrafa(null), saldo(1, 0), { principal: 1 }, 1, 'c', ctx())).toThrow();
    expect(() => ajusteContagem(garrafa(0), saldo(1, 0), { principal: 1 }, 1, 'c', ctx())).toThrow();
  });
});
