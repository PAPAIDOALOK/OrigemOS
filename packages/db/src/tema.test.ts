import { beforeEach, describe, expect, it } from 'vitest';
import { type Autor, type Contexto, type Pessoa } from '@origem/core';
import { driverNodeSqlite, migrar, type SqlDriver } from './index';
import { configurarMinhaLoja } from './minhaLoja';
import { configurarTema, temaDaLojaNoBanco } from './tema';

const AGORA = '2026-12-10T20:00:00Z';
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({ id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA, ...over });
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const caixaGerente: Autor = { ...caixa, gerente: pessoa({ id: 'gus', nome: 'Gus', gerente: true }) };

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};
const contar = (): number => db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'tema_configurado'")!.n;
const cores = { destaque: '#ff0000', alerta: '#0000ff', tomFundo: '#223344' };

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
});

describe('configurarTema', () => {
  it('sem gerente dá erro e não grava nada', () => {
    expect(() => configurarTema(db, { configId: 't1', parcial: { paleta: 'bandana' } }, caixa, ctx())).toThrow();
    expect(contar()).toBe(0);
  });

  it('repetir o mesmo configId não grava de novo', () => {
    const a = configurarTema(db, { configId: 't1', parcial: { paleta: 'bandana' } }, caixaGerente, ctx());
    const b = configurarTema(db, { configId: 't1', parcial: { paleta: 'origem' } }, caixaGerente, ctx());
    expect(a.jaExecutado).toBe(false);
    expect(b.jaExecutado).toBe(true);
    expect(b.tema.paleta).toBe('bandana');
    expect(contar()).toBe(1);
  });

  it('personalizada sem cores (neste parcial ou salvas antes) é recusada', () => {
    expect(erro(() => configurarTema(db, { configId: 't1', parcial: { paleta: 'personalizada' } }, caixaGerente, ctx()))).toBe('Escolha as cores da paleta');
    expect(contar()).toBe(0);
  });

  it('personalizada usa as cores já salvas antes', () => {
    configurarTema(db, { configId: 't1', parcial: { paleta: 'origem', personalizada: cores } }, caixaGerente, ctx());
    const r = configurarTema(db, { configId: 't2', parcial: { paleta: 'personalizada' } }, caixaGerente, ctx());
    expect(r.tema.paleta).toBe('personalizada');
    expect(r.tema.personalizada).toEqual(cores);
  });

  it('depois de salvar, a leitura devolve a escolha junta e a versão', () => {
    expect(temaDaLojaNoBanco(db, 'L1').versao).toBeNull();
    configurarTema(db, { configId: 't1', parcial: { paleta: 'personalizada', personalizada: cores } }, caixaGerente, ctx());
    configurarTema(db, { configId: 't2', parcial: { modo: 'claro', logoCupom: 70 } }, caixaGerente, ctx());
    const t = temaDaLojaNoBanco(db, 'L1');
    expect(t).toMatchObject({ paleta: 'personalizada', personalizada: cores, modo: 'claro', logoCupom: 70, versao: 't2', versaoModo: 't2' });
  });

  it('um evento minha_loja_configurada no meio não interfere', () => {
    configurarTema(db, { configId: 't1', parcial: { paleta: 'bandana' } }, caixaGerente, ctx());
    configurarMinhaLoja(db, { configId: 'm1', parcial: { balcao: { mostrarEsgotados: false } } }, caixa, ctx());
    const t = temaDaLojaNoBanco(db, 'L1');
    expect(t.paleta).toBe('bandana');
    expect(t.versao).toBe('t1');
  });
});
