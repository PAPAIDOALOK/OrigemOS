import { beforeEach, describe, expect, it } from 'vitest';
import type { Contexto, Insumo, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '../src';
import { registrarContagem, registrarEntrada, registrarPerda, registrarVenda, simularVenda } from '../src/servicos';

const insumo = (over: Partial<Insumo> = {}): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [{ nome: 'fardo', fator: 12 }], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});
const vodka = (): Insumo => insumo({ id: 'vodka', nome: 'Vodka', tipo: 'garrafa', volumeMl: 1000, embalagens: [] });
const produto = (qtd = 1): Produto => ({
  id: 'p1', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: qtd }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: '2026-02-01T00:00:00Z', novoId: () => `id${++n}` });
const venda = { id: 'v1', produtoId: 'p1', quantidade: 1, escolhas: {} };

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, insumo()); repo.salvarInsumo(db, vodka()); repo.salvarProduto(db, produto());
  registrarEntrada(db, { insumoId: 'cerveja', embalagem: 'fardo', quantidade: 2, custoTotalCentavos: 6000 }, ctx());
});

describe('servicos', () => {
  it('entrada de 2 fardos a R$ 60,00 → +24 un a 250 centavos', () => {
    const ms = repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'entrada' });
    expect(ms).toHaveLength(1);
    expect(ms[0]).toMatchObject({ quantidade: 24, custoUnitarioCentavos: 250, custoTotalCentavos: 6000, parte: 'principal', referencia: null });
    expect(repo.saldos(db, 'L1').get('cerveja')?.principal).toBe(24);
  });

  it('gelo 5.000 g por R$ 20,00: custo exato de 0,4 c/g; copão com 200 g soma 80 centavos', () => {
    repo.salvarInsumo(db, insumo({ id: 'gelo', nome: 'Gelo', unidade: 'g', embalagens: [{ nome: 'saco 5 kg', fator: 5000 }] }));
    const m = registrarEntrada(db, { insumoId: 'gelo', embalagem: 'saco 5 kg', quantidade: 1, custoTotalCentavos: 2000 }, ctx());
    expect(m).toMatchObject({ quantidade: 5000, custoTotalCentavos: 2000 });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', insumoId: 'gelo' })[0]?.custoUnitarioCentavos).toBeCloseTo(0.4, 12);
    repo.salvarProduto(db, { ...produto(), id: 'copao', nome: 'Copão', ficha: { fixos: [{ insumoId: 'gelo', quantidade: 200 }], grupos: [] } });
    expect(simularVenda(db, { produtoId: 'copao', quantidade: 1, escolhas: {} }, ctx()).custoTeoricoCentavos).toBe(80);
    // contagem: faltam 1.000 g → −400 centavos
    expect(registrarContagem(db, [{ insumoId: 'gelo', contado: { principal: 4000 } }], ctx())[0]?.valorCentavos).toBe(-400);
  });

  it('entrada sem embalagem usa fator 1; valida entradas', () => {
    registrarEntrada(db, { insumoId: 'cerveja', embalagem: null, quantidade: 3, custoTotalCentavos: 0 }, ctx());
    expect(repo.saldos(db, 'L1').get('cerveja')?.principal).toBe(27);
    const e = { insumoId: 'cerveja', embalagem: null, quantidade: 1, custoTotalCentavos: 1 };
    expect(() => registrarEntrada(db, { ...e, embalagem: 'caixa' }, ctx())).toThrow('Embalagem não encontrada');
    expect(() => registrarEntrada(db, { ...e, quantidade: 0 }, ctx())).toThrow();
    expect(() => registrarEntrada(db, { ...e, custoTotalCentavos: -1 }, ctx())).toThrow();
    expect(() => registrarEntrada(db, { ...e, custoTotalCentavos: 1.5 }, ctx())).toThrow('Custo inválido');
    expect(() => registrarEntrada(db, { ...e, insumoId: 'x' }, ctx())).toThrow('Insumo não encontrado');
  });

  it('mesma venda 2x gera uma baixa só', () => {
    expect(registrarVenda(db, venda, ctx()).jaRegistrada).toBe(false);
    const r = registrarVenda(db, venda, ctx());
    expect(r).toEqual({ avisos: [], jaRegistrada: true });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'v1' })).toHaveLength(1);
    expect(repo.saldos(db, 'L1').get('cerveja')?.principal).toBe(23);
  });

  it('editar a ficha depois da venda não muda o saldo', () => {
    registrarVenda(db, venda, ctx());
    repo.salvarProduto(db, produto(5));
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'v1' })[0]?.quantidade).toBe(-1);
    expect(repo.saldos(db, 'L1').get('cerveja')?.principal).toBe(23);
  });

  it('ErroEscolha em registrarVenda não grava nada', () => {
    const p = produto();
    p.ficha.grupos = [{ id: 'g', nome: 'G', min: 1, max: 1, opcoes: [{ id: 'o', nome: 'O', componentes: [], acrescimoCentavos: 0 }] }];
    repo.salvarProduto(db, p);
    expect(() => registrarVenda(db, venda, ctx())).toThrow();
    expect(repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'venda' })).toHaveLength(0);
  });

  it('contagem com insumo repetido lança sem gravar', () => {
    const it = { insumoId: 'cerveja', contado: { principal: 1 } };
    expect(() => registrarContagem(db, [it, it], ctx())).toThrow('Insumo repetido na contagem');
    expect(repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'ajuste_contagem' })).toHaveLength(0);
  });

  it('removidos: só os removíveis da ficha (registrar e simular); o removido não sai nem custa', () => {
    repo.salvarInsumo(db, insumo({ id: 'limao', nome: 'Limão', embalagens: [] }));
    registrarEntrada(db, { insumoId: 'limao', embalagem: null, quantidade: 10, custoTotalCentavos: 1000 }, ctx());
    repo.salvarProduto(db, { ...produto(), ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }, { insumoId: 'limao', quantidade: 1 }], grupos: [], removiveis: ['limao'] } });
    expect(() => registrarVenda(db, { ...venda, removidos: ['cerveja'] }, ctx())).toThrow('Não dá para tirar esse ingrediente');
    expect(() => simularVenda(db, { ...venda, removidos: ['xyz'] }, ctx())).toThrow('Não dá para tirar esse ingrediente');
    expect(repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'venda' })).toHaveLength(0);
    expect(simularVenda(db, { ...venda, removidos: ['limao'] }, ctx()).custoTeoricoCentavos).toBe(250);
    expect(simularVenda(db, venda, ctx()).custoTeoricoCentavos).toBe(350);
    registrarVenda(db, { ...venda, removidos: ['limao'] }, ctx());
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'v1' }).map((m) => m.insumoId)).toEqual(['cerveja']);
  });

  it('venda com produto inexistente lança', () => {
    expect(() => registrarVenda(db, { ...venda, produtoId: 'zz' }, ctx())).toThrow('Produto não encontrado');
  });

  it('simularVenda não altera saldos e devolve custo teórico', () => {
    const antes = repo.saldos(db, 'L1').get('cerveja')?.principal;
    const r = simularVenda(db, { produtoId: 'p1', quantidade: 2, escolhas: {} }, ctx());
    expect(r.movimentos).toHaveLength(1);
    expect(r.custoTeoricoCentavos).toBe(500);
    expect(repo.saldos(db, 'L1').get('cerveja')?.principal).toBe(antes);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'venda' })).toHaveLength(0);
  });

  it('perda de 30 ml na aberta', () => {
    const m = registrarPerda(db, { insumoId: 'vodka', parte: 'aberta', quantidade: 30, motivo: 'quebra' }, ctx());
    expect(m).toMatchObject({ tipo: 'perda', parte: 'aberta', quantidade: -30, referencia: 'perda:quebra' });
    expect(repo.saldos(db, 'L1').get('vodka')?.abertaMl).toBe(-30);
    expect(() => registrarPerda(db, { insumoId: 'vodka', parte: 'aberta', quantidade: 0, motivo: 'x' }, ctx())).toThrow();
    expect(() => registrarPerda(db, { insumoId: 'zz', parte: 'aberta', quantidade: 1, motivo: 'x' }, ctx())).toThrow('Insumo não encontrado');
  });

  it('contagem gera movimentos e devolve a divergência', () => {
    const r = registrarContagem(db, [{ insumoId: 'cerveja', contado: { principal: 20 } }, { insumoId: 'vodka', contado: { principal: 2 } }], ctx());
    expect(r).toEqual([
      { insumoId: 'cerveja', quantidadeBase: -4, valorCentavos: -1000 },
      { insumoId: 'vodka', quantidadeBase: 2000, valorCentavos: 0 },
    ]);
    const ms = repo.listarMovimentos(db, { lojaId: 'L1', tipo: 'ajuste_contagem' });
    expect(ms).toHaveLength(2);
    expect(new Set(ms.map((m) => m.referencia)).size).toBe(1);
    expect(repo.saldos(db, 'L1').get('cerveja')?.principal).toBe(20);
    expect(() => registrarContagem(db, [{ insumoId: 'zz', contado: { principal: 1 } }], ctx())).toThrow('Insumo não encontrado');
  });
});
