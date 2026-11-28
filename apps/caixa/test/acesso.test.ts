import { beforeEach, describe, expect, it } from 'vitest';
import type { Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, salvarMesa, type SqlDriver } from '@origem/db';
import {
  aparelhosPendentes, aprovarAparelho, criarLimitador, criarSessoes, entrarComPin, pedirAcesso, pinDeGerente,
  situacaoAparelho,
} from '../src/main/acesso';
import { criarApi } from '../src/main/api';
import { semearPessoas } from './fixtures/pessoas';

const produto = (): Produto => ({
  id: 'lata', lojaId: 'origem', nome: 'Lata', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});

let db: SqlDriver;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
});

describe('aparelhos', () => {
  it('pedido de acesso fica pendente e guarda só o hash do token', () => {
    const { aparelhoId, token } = pedirAcesso(db, 'origem', 'Celular da Ana', '2026-11-28T20:00:00Z');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes em base64url
    const linha = db.get<{ token_hash: string; aprovado: number }>('SELECT token_hash, aprovado FROM aparelhos WHERE id = ?', [aparelhoId]);
    expect(linha?.aprovado).toBe(0);
    expect(linha?.token_hash).not.toContain(token);
    expect(situacaoAparelho(db, 'origem', aparelhoId, token)).toBe('pendente');
    expect(aparelhosPendentes(db, 'origem')).toEqual([{ id: aparelhoId, nome: 'Celular da Ana', criadoEm: '2026-11-28T20:00:00Z' }]);

    aprovarAparelho(db, 'origem', aparelhoId, 'Ana');
    expect(situacaoAparelho(db, 'origem', aparelhoId, token)).toBe('aprovado');
    expect(aparelhosPendentes(db, 'origem')).toEqual([]);
    expect(situacaoAparelho(db, 'origem', aparelhoId, 'outro-token')).toBe('desconhecido');
    expect(situacaoAparelho(db, 'outra-loja', aparelhoId, token)).toBe('desconhecido');
  });

  it('aprovar aparelho inexistente dá erro', () => {
    expect(() => aprovarAparelho(db, 'origem', 'nada', 'X')).toThrow('Aparelho não encontrado');
  });
});

describe('sessões do garçom', () => {
  it('valem 12 h e só no aparelho que entrou', () => {
    let agora = 0;
    const s = criarSessoes(() => agora);
    const token = s.criar('ana', 'cel-1');
    expect(s.ler(token, 'cel-1')).toBe('ana');
    expect(s.ler(token, 'cel-2')).toBeNull();
    expect(s.ler('inventado', 'cel-1')).toBeNull();
    agora = 12 * 3600_000 - 1;
    expect(s.ler(token, 'cel-1')).toBe('ana');
    agora = 12 * 3600_000;
    expect(s.ler(token, 'cel-1')).toBeNull();
  });
});

describe('limite de tentativas de PIN', () => {
  it('5 PINs errados em 5 minutos bloqueiam por 5 minutos, até o PIN certo', () => {
    let agora = 0;
    const lim = criarLimitador(() => agora);
    for (let i = 0; i < 4; i++) expect(() => entrarComPin(db, 'origem', lim, 'cel-1', '0000')).toThrow('PIN inválido');
    expect(() => entrarComPin(db, 'origem', lim, 'cel-1', '0000')).toThrow('PIN inválido');
    expect(() => entrarComPin(db, 'origem', lim, 'cel-1', '1234')).toThrow('Muitas tentativas. Aguarde 5 minutos.');
    // outro aparelho não é afetado
    expect(entrarComPin(db, 'origem', lim, 'cel-2', '1234').id).toBe('ana');
    agora = 5 * 60_000;
    expect(entrarComPin(db, 'origem', lim, 'cel-1', '1234').id).toBe('ana');
  });

  it('erros espalhados por mais de 5 minutos não bloqueiam', () => {
    let agora = 0;
    const lim = criarLimitador(() => agora);
    for (let i = 0; i < 4; i++) expect(() => entrarComPin(db, 'origem', lim, 'cel-1', '0000')).toThrow('PIN inválido');
    agora = 5 * 60_000 + 1;
    expect(() => entrarComPin(db, 'origem', lim, 'cel-1', '0000')).toThrow('PIN inválido');
    expect(entrarComPin(db, 'origem', lim, 'cel-1', '1234').id).toBe('ana');
  });

  it('PIN de gerente: só gerente vale; PIN de garçom conta como erro', () => {
    const lim = criarLimitador(() => 0);
    expect(pinDeGerente(db, 'origem', lim, 'cel-1', '9999').id).toBe('bia');
    for (let i = 0; i < 5; i++) {
      expect(() => pinDeGerente(db, 'origem', lim, 'cel-1', '1234')).toThrow('Precisa do PIN de um gerente');
    }
    expect(() => pinDeGerente(db, 'origem', lim, 'cel-1', '9999')).toThrow('Muitas tentativas. Aguarde 5 minutos.');
  });
});

describe('operador do caixa (IPC)', () => {
  const abrir = { tipo: 'abrir', comandaId: 'c1', mesaId: 'm1', cartao: null } as const;
  beforeEach(() => {
    repo.salvarProduto(db, produto());
    salvarMesa(db, { id: 'm1', lojaId: 'origem', numero: 1, nome: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  });

  it('sem operador, comandos do caixa pedem PIN', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await expect(api.executarComando(abrir)).rejects.toThrow('Entre com seu PIN');
    await expect(api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 })).rejects.toThrow('Entre com seu PIN');
  });

  it('com operador, grava com origem caixa e avisa as comandas alteradas', async () => {
    const mudou: string[][] = [];
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoMudar: (ids) => mudou.push(ids) });
    expect((await api.entrarOperador('1234')).id).toBe('ana');
    expect(await api.operadorAtual()).toMatchObject({ id: 'ana' });
    await api.executarComando(abrir);
    expect(mudou).toEqual([['c1']]);
    const c = await api.lerComanda('c1');
    expect(c?.abertaPor).toBe('ana');
    // o caixa pode receber
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 });
    await api.executarComando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [
      { id: 'i1', produtoId: 'lata', quantidade: 1, escolhas: {}, observacao: '' },
    ] });
    expect((await api.contaDe('c1')).restanteCentavos).toBe(800);
    await api.executarComando({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'p1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] });
    expect((await api.contaDe('c1')).restanteCentavos).toBe(0);
    expect((await api.sessaoAberta())?.porForma.pix).toBe(800);
  });

  it('PIN errado no caixa: 5 vezes bloqueia', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    for (let i = 0; i < 5; i++) await expect(api.entrarOperador('0000')).rejects.toThrow('PIN inválido');
    await expect(api.entrarOperador('1234')).rejects.toThrow('Muitas tentativas. Aguarde 5 minutos.');
  });

  it('gerentePin no caixa precisa ser de gerente', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.entrarOperador('1234');
    await api.executarComando(abrir);
    const cancelar = { tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'teste' } as const;
    await expect(api.executarComando(cancelar)).rejects.toThrow('Precisa do PIN de um gerente');
    await expect(api.executarComando(cancelar, '1234')).rejects.toThrow('Precisa do PIN de um gerente');
    await api.executarComando(cancelar, '9999');
    expect((await api.lerComanda('c1'))?.situacao).toBe('cancelada');
    expect(await api.comandasAbertas()).toEqual([]);
  });
});
