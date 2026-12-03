import { beforeEach, describe, expect, it } from 'vitest';
import { custoMedio, type Contexto, type Insumo } from '@origem/core';
import { driverNodeSqlite, migrar, MIGRACOES, produzir, registrarEntrada, repo, VERSAO_SCHEMA, type SqlDriver } from '../src';

const ins = (id: string, over: Partial<Insumo> = {}): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade: 'g', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
// molho da casa: 1 kg de tomate (R$ 5/kg) + 0,2 kg de cebola (R$ 4/kg) rende 1,5 kg
const molho = ins('molho', {
  nome: 'Molho da casa',
  receita: { componentes: [{ insumoId: 'tomate', quantidade: 1000 }, { insumoId: 'cebola', quantidade: 200 }], rendimento: 1500 },
  tarjas: ['zero_gluten', 'zero_lactose'],
});

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: '2026-12-02T10:00:00Z', novoId: () => `id${++n}` });
const prod = (over: Partial<Parameters<typeof produzir>[1]> = {}) => ({
  producaoId: 'p1', insumoId: 'molho', quantidade: 3000, modo: 'agora' as const, fabricadoEm: '2026-12-01', ...over,
});

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, ins('tomate')); repo.salvarInsumo(db, ins('cebola')); repo.salvarInsumo(db, molho);
  registrarEntrada(db, { insumoId: 'tomate', embalagem: null, quantidade: 5000, custoTotalCentavos: 2500 }, ctx());
  registrarEntrada(db, { insumoId: 'cebola', embalagem: null, quantidade: 1000, custoTotalCentavos: 400 }, ctx());
});

describe('insumo com receita e tarjas no banco', () => {
  it('grava e lê receita e tarjas; insumo comum continua sem os campos', () => {
    const lidos = new Map(repo.listarInsumos(db, 'L1').map((i) => [i.id, i]));
    expect(lidos.get('molho')).toEqual(molho);
    expect(lidos.get('tomate')).toEqual(ins('tomate'));
    expect(lidos.get('tomate')).not.toHaveProperty('receita');
    expect(lidos.get('tomate')).not.toHaveProperty('tarjas');
    // tirar a receita volta ao insumo comum
    repo.salvarInsumo(db, { ...molho, receita: null, tarjas: [] });
    expect(repo.listarInsumos(db, 'L1').find((i) => i.id === 'molho')).not.toHaveProperty('receita');
  });
});

describe('produzir', () => {
  it('Review Focus 1: 2 lotes de molho entram 3 kg a R$ 11,60; custo médio R$ 3,8667/kg sem arredondar', () => {
    const r = produzir(db, prod(), ctx());
    expect(r.jaExecutado).toBe(false);
    expect(r.avisos).toEqual([]);
    const ref = 'producao:p1:2026-12-01';
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: ref }).map((m) => [m.insumoId, m.quantidade, m.tipo, m.custoTotalCentavos]))
      .toEqual([
        ['tomate', -2000, 'producao', null],
        ['cebola', -400, 'producao', null],
        ['molho', 3000, 'entrada', 1160],
      ]);
    expect(r.movimentos).toHaveLength(3);
    const saldos = repo.saldos(db, 'L1');
    expect(saldos.get('tomate')?.principal).toBe(3000);
    expect(saldos.get('cebola')?.principal).toBe(600);
    expect(saldos.get('molho')?.principal).toBe(3000);
    const medio = custoMedio(repo.listarMovimentos(db, { lojaId: 'L1', insumoId: 'molho' }), 'molho');
    expect(medio).toBe(1160 / 3000); // c/g
    expect(medio * 1000).toBeCloseTo(386.6667, 4); // R$ 3,8667/kg
  });

  it('ingrediente sem custo volta em semCusto e o custo da entrada sai sem ele', () => {
    repo.salvarInsumo(db, ins('sal'));
    repo.salvarInsumo(db, { ...molho, receita: { componentes: [...molho.receita!.componentes, { insumoId: 'sal', quantidade: 10 }], rendimento: 1500 } });
    const r = produzir(db, prod(), ctx());
    expect(r.semCusto).toEqual(['sal']);
    expect(r.movimentos.at(-1)).toMatchObject({ insumoId: 'molho', tipo: 'entrada', custoTotalCentavos: 1160 });
    expect(produzir(db, prod({ producaoId: 'p2', modo: 'ja_tinha' }), ctx()).semCusto).toEqual(['sal']);
  });

  it('carga inicial "Já tinha pronto" sem custo de nenhum ingrediente não puxa o custo médio para zero', () => {
    // sopa: só ingredientes que ainda não têm compra com custo
    repo.salvarInsumo(db, ins('mandioca')); repo.salvarInsumo(db, ins('caldo'));
    const sopa = ins('sopa', { receita: { componentes: [{ insumoId: 'mandioca', quantidade: 800 }, { insumoId: 'caldo', quantidade: 400 }], rendimento: 1000 } });
    repo.salvarInsumo(db, sopa);
    const carga = produzir(db, prod({ producaoId: 'carga', insumoId: 'sopa', quantidade: 2000, modo: 'ja_tinha' }), ctx());
    expect(carga.semCusto).toEqual(['mandioca', 'caldo']);
    expect(carga.movimentos).toEqual([expect.objectContaining({ insumoId: 'sopa', tipo: 'entrada', custoTotalCentavos: null, custoUnitarioCentavos: null })]);
    // depois as compras chegam com custo e sai um lote custeado: 800 g × 0,3 + 400 g × 0,5 = 440 centavos por 1 kg
    registrarEntrada(db, { insumoId: 'mandioca', embalagem: null, quantidade: 1000, custoTotalCentavos: 300 }, ctx());
    registrarEntrada(db, { insumoId: 'caldo', embalagem: null, quantidade: 1000, custoTotalCentavos: 500 }, ctx());
    produzir(db, prod({ producaoId: 'lote', insumoId: 'sopa', quantidade: 1000, modo: 'agora' }), ctx());
    const medio = custoMedio(repo.listarMovimentos(db, { lojaId: 'L1', insumoId: 'sopa' }), 'sopa');
    expect(medio).toBeCloseTo(440 / 1000, 10); // o custo do lote custeado, não (440 + 0) / 3000
    expect(repo.saldos(db, 'L1').get('sopa')?.principal).toBe(3000);
  });

  it('Review Focus 2: Já tinha pronto não baixa nada, mas a entrada leva o custo da receita', () => {
    const r = produzir(db, prod({ modo: 'ja_tinha' }), ctx());
    expect(r.movimentos.map((m) => [m.insumoId, m.quantidade, m.tipo, m.custoTotalCentavos])).toEqual([['molho', 3000, 'entrada', 1160]]);
    const saldos = repo.saldos(db, 'L1');
    expect(saldos.get('tomate')?.principal).toBe(5000);
    expect(saldos.get('cebola')?.principal).toBe(1000);
    expect(saldos.get('molho')?.principal).toBe(3000);
  });

  it('Review Focus 3: repetir o mesmo producaoId não duplica', () => {
    produzir(db, prod(), ctx());
    const r = produzir(db, prod(), ctx());
    expect(r).toEqual({ movimentos: [], avisos: [], semCusto: [], jaExecutado: true });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'producao' })).toHaveLength(2);
    expect(repo.saldos(db, 'L1').get('molho')?.principal).toBe(3000);
    // outro id produz de novo
    expect(produzir(db, prod({ producaoId: 'p2' }), ctx()).jaExecutado).toBe(false);
    expect(repo.saldos(db, 'L1').get('molho')?.principal).toBe(6000);
  });

  it('ingrediente que fica negativo avisa e grava mesmo assim', () => {
    const r = produzir(db, prod({ quantidade: 9000 }), ctx()); // 6 lotes: 6 kg de tomate (tem 5) e 1,2 kg de cebola (tem 1)
    expect(r.avisos).toEqual([{ tipo: 'estoque_negativo', insumoId: 'tomate' }, { tipo: 'estoque_negativo', insumoId: 'cebola' }]);
    expect(repo.saldos(db, 'L1').get('tomate')?.principal).toBe(-1000);
    expect(repo.saldos(db, 'L1').get('cebola')?.principal).toBe(-200);
    expect(repo.saldos(db, 'L1').get('molho')?.principal).toBe(9000);
  });

  it('garrafa como ingrediente: baixa em ml da parte aberta, abrindo garrafa', () => {
    repo.salvarInsumo(db, ins('vodka', { unidade: 'un', tipo: 'garrafa', volumeMl: 1000 }));
    registrarEntrada(db, { insumoId: 'vodka', embalagem: null, quantidade: 2, custoTotalCentavos: 8000 }, ctx()); // 4 c/ml
    repo.salvarInsumo(db, ins('batida', { unidade: 'ml', receita: { componentes: [{ insumoId: 'vodka', quantidade: 300 }], rendimento: 1000 } }));
    const r = produzir(db, prod({ producaoId: 'b1', insumoId: 'batida', quantidade: 1000 }), ctx());
    expect(r.movimentos.map((m) => [m.insumoId, m.parte, m.quantidade, m.tipo, m.custoTotalCentavos])).toEqual([
      ['vodka', 'principal', -1, 'abertura_garrafa', null],
      ['vodka', 'aberta', 1000, 'abertura_garrafa', null],
      ['vodka', 'aberta', -300, 'producao', null],
      ['batida', 'principal', 1000, 'entrada', 1200],
    ]);
    expect(repo.saldos(db, 'L1').get('vodka')).toEqual({ insumoId: 'vodka', principal: 1, abertaMl: 700 });
  });

  it('recusa insumo que não existe, sem receita, data inválida; nada fica gravado', () => {
    expect(() => produzir(db, prod({ insumoId: 'x' }), ctx())).toThrow('Insumo não encontrado');
    expect(() => produzir(db, prod({ insumoId: 'tomate' }), ctx())).toThrow('Insumo sem receita');
    expect(() => produzir(db, prod({ fabricadoEm: '01/12/2026' }), ctx())).toThrow('Data de fabricação inválida');
    expect(() => produzir(db, prod({ quantidade: -1 }), ctx())).toThrow('Quantidade inválida');
    expect(repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'producao' })).toEqual([]);
    // o erro não queima a chave: corrigido, o mesmo id produz
    expect(produzir(db, prod(), ctx()).jaExecutado).toBe(false);
  });
});

describe('migração v7', () => {
  it('banco na v6 com insumo migra para a v7 e mantém os dados', () => {
    const v6 = driverNodeSqlite(':memory:');
    for (const m of MIGRACOES.slice(0, 6)) v6.exec(m);
    v6.exec('PRAGMA user_version = 6');
    v6.run(
      `INSERT INTO insumos (id, loja_id, nome, unidade, tipo, volume_ml, embalagens, estoque_minimo, ativo, atualizado_em)
       VALUES ('gelo', 'L1', 'Gelo', 'g', 'simples', NULL, '[{"nome":"saco","fator":5000}]', 1000, 1, '2026-11-30T00:00:00Z')`,
    );
    migrar(v6);
    expect(VERSAO_SCHEMA).toBeGreaterThanOrEqual(7);
    expect(v6.get<{ user_version: number }>('PRAGMA user_version')!.user_version).toBe(VERSAO_SCHEMA);
    expect(repo.listarInsumos(v6, 'L1')).toEqual([{
      id: 'gelo', lojaId: 'L1', nome: 'Gelo', unidade: 'g', tipo: 'simples', volumeMl: null,
      embalagens: [{ nome: 'saco', fator: 5000 }], estoqueMinimo: 1000, ativo: true, atualizadoEm: '2026-11-30T00:00:00Z',
    }]);
  });
});
