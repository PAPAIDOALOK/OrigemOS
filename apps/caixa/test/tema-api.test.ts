import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { temaDaLojaNoBanco, driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { variaveisDoTema } from '@origem/core';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { salvarCupom } from '../src/main/marca';
import { semearPessoas } from './fixtures/pessoas';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const IMG = { largura: 10, altura: 2, bits: new Uint8Array([0xff, 0xc0, 0x00, 0x40]) };

describe('Tema pela ponte', () => {
  let db: SqlDriver;
  let api: ApiCaixa;
  let pasta: string;
  let avisos: number;
  beforeEach(async () => {
    db = driverNodeSqlite(':memory:');
    migrar(db);
    semearPessoas(db);
    pasta = join(mkdtempSync(join(tmpdir(), 'tema-')), 'marca');
    avisos = 0;
    api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaMarca: pasta, aoTemaMudou: () => { avisos++; } });
    await api.entrarOperador('1234');
  });
  afterEach(() => { rmSync(join(pasta, '..'), { recursive: true, force: true }); });

  it('sem operador, nada abre', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { pastaMarca: pasta });
    for (const c of [sem.tema(), sem.enviarLogo(PNG), sem.enviarLogoCupom(IMG), sem.variaveisDaPrevia({} as never),
      sem.salvarTema({ configId: 'x', parcial: {} }, '9999')]) {
      await expect(c).rejects.toThrow(/PIN|entre/i);
    }
  });

  it('salvarTema com PIN errado ou de quem não é gerente não grava nem avisa', async () => {
    await expect(api.salvarTema({ configId: 't1', parcial: { paleta: 'bandana' } }, '0000')).rejects.toThrow();
    await expect(api.salvarTema({ configId: 't2', parcial: { paleta: 'bandana' } }, '1234')).rejects.toThrow(/gerente/i);
    expect(temaDaLojaNoBanco(db, 'origem').versao).toBeNull();
    expect(avisos).toBe(0);
  });

  it('salvarTema com o PIN do gerente grava e avisa; repetir o mesmo configId não avisa de novo', async () => {
    await api.salvarTema({ configId: 't1', parcial: { paleta: 'bandana', modo: 'claro' } }, '9999');
    expect(temaDaLojaNoBanco(db, 'origem')).toMatchObject({ paleta: 'bandana', modo: 'claro', versao: 't1' });
    expect(avisos).toBe(1);
    await api.salvarTema({ configId: 't1', parcial: { paleta: 'bandana', modo: 'claro' } }, '9999');
    expect(avisos).toBe(1);
  });

  it('tema(): sem nada salvo traz o padrão, as variáveis dos dois modos e logos nulos', async () => {
    const t = await api.tema();
    expect(t.escolha.paleta).toBe('origem');
    expect(t.variaveis.claro).toEqual(variaveisDoTema(t.escolha, 'claro'));
    expect(t.variaveis.escuro).toEqual(variaveisDoTema(t.escolha, 'escuro'));
    expect(t.aviso).toBeNull();
    expect(t.logos).toEqual({ claro: null, escuro: null });
    expect(t.historico).toEqual([]);
    expect(t.cupom).toBeNull();
  });

  it('logo: envia, aparece no histórico e, depois de salvarTema apontar, vira data URL; apagado volta a null', async () => {
    const id = await api.enviarLogo(PNG);
    let t = await api.tema();
    expect(t.logos.claro).toBeNull();
    expect(t.historico).toHaveLength(1);
    expect(t.historico[0]!.id).toBe(id);
    expect(t.historico[0]!.imagem).toMatch(/^data:image\/png;base64,/);
    await api.salvarTema({ configId: 't1', parcial: { logos: { claro: id } } }, '9999');
    t = await api.tema();
    expect(t.logos.claro).toMatch(/^data:image\/png;base64,/);
    expect(t.logos.escuro).toBeNull();
    rmSync(pasta, { recursive: true, force: true });
    t = await api.tema();
    expect(t.logos.claro).toBeNull();
  });

  it('logo inválido é recusado com a mensagem', async () => {
    await expect(api.enviarLogo(new Uint8Array([1, 2, 3, 4, 5]))).rejects.toThrow('O logo precisa ser PNG ou JPG');
  });

  it('logo do cupom: envia, salva e volta em tema(); corrompido vira null', async () => {
    const id = await api.enviarLogoCupom(IMG);
    expect((await api.tema()).cupom).toBeNull();
    await api.salvarTema({ configId: 't1', parcial: { logos: { cupom: id } } }, '9999');
    expect((await api.tema()).cupom).toEqual(IMG);
    await expect(api.enviarLogoCupom({ largura: 10, altura: 2, bits: new Uint8Array(1) })).rejects.toThrow();
    expect(salvarCupom).toBeTypeOf('function');
  });

  it('variaveisDaPrevia calcula sem gravar nada', async () => {
    const e = { ...(await api.tema()).escolha, paleta: 'bandana' as const };
    const p = await api.variaveisDaPrevia(e);
    expect(p.claro).toEqual(variaveisDoTema(e, 'claro'));
    expect(p.escuro).toEqual(variaveisDoTema(e, 'escuro'));
    expect(p.aviso).toBeNull();
    expect(temaDaLojaNoBanco(db, 'origem').versao).toBeNull();
    expect(avisos).toBe(0);
  });

  it('sem pastaMarca, enviar logo diz que não dá para guardar', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await sem.entrarOperador('1234');
    await expect(sem.enviarLogo(PNG)).rejects.toThrow('Não foi possível guardar o logo');
    expect((await sem.tema()).historico).toEqual([]);
  });
});
