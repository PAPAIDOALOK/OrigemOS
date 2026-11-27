import { describe, expect, it } from 'vitest';
import { calcularSaldos } from '../src/saldo';
import type { Movimento } from '../src/tipos';

const mov = (insumoId: string, parte: 'principal' | 'aberta', quantidade: number, tipo: Movimento['tipo'] = 'venda'): Movimento => ({
  id: `${insumoId}-${parte}-${quantidade}`, lojaId: 'L1', insumoId, parte, quantidade, tipo,
  custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: null, aparelho: 'caixa-1', criadoEm: '2026-01-01T00:00:00Z',
});

describe('calcularSaldos', () => {
  it('soma por insumo e por parte', () => {
    const s = calcularSaldos([
      mov('vodka', 'principal', 5, 'entrada'), mov('vodka', 'principal', -1, 'abertura_garrafa'),
      mov('vodka', 'aberta', 1000, 'abertura_garrafa'), mov('vodka', 'aberta', -50),
      mov('copo', 'principal', 10, 'entrada'), mov('copo', 'principal', -1),
    ]);
    expect(s.get('vodka')).toEqual({ insumoId: 'vodka', principal: 4, abertaMl: 950 });
    expect(s.get('copo')).toEqual({ insumoId: 'copo', principal: 9, abertaMl: 0 });
    expect(s.size).toBe(2);
  });

  it('insumo só com parte aberta aparece', () => {
    expect(calcularSaldos([mov('x', 'aberta', 30)]).get('x')).toEqual({ insumoId: 'x', principal: 0, abertaMl: 30 });
  });

  it('sem movimentos é vazio', () => {
    expect(calcularSaldos([]).size).toBe(0);
  });
});
