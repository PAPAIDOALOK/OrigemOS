import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Produto } from '@origem/core';
import { driverNodeSqlite, executarComando, migrar, repo, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { pedirConferencia } from '../src/main/servidor';
import { pessoa, semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-12-02T20:00:00Z';
const porQuilo = (id: string, codigoBalanca: number, over: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome: id, categoria: 'Açougue', precoCentavos: 5990, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca, balancaId: null } }, combo: null, promocao: null, ativo: true,
  atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
let api: ApiCaixa;
beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
  await api.entrarOperador('9999');
});

describe('salvarProduto: código da balança único', () => {
  it('recusa o código de outro produto por quilo ativo; o próprio, inativo ou comum passam', async () => {
    await api.salvarProduto(porQuilo('picanha', 109));
    await expect(api.salvarProduto(porQuilo('alcatra', 109))).rejects.toThrow('Este código já é de outro produto da balança');
    await api.salvarProduto(porQuilo('picanha', 109, { nome: 'Picanha' }));
    await api.salvarProduto(porQuilo('alcatra', 110));
    await api.salvarProduto(porQuilo('velha', 109, { ativo: false }));
    await expect(api.salvarProduto(porQuilo('zero', 0))).rejects.toThrow('Informe o código do produto na balança');
    expect((await api.listarProdutos()).map((p) => p.id)).toEqual(['picanha', 'alcatra', 'velha']);
  });
  it('um repetido que veio da nuvem não trava salvar outro campo dele', async () => {
    repo.salvarProduto(db, porQuilo('picanha', 109));
    repo.salvarProduto(db, porQuilo('nuvem', 109));
    await api.salvarProduto(porQuilo('nuvem', 109, { nome: 'Nuvem' }));
    expect((await api.buscarProduto('nuvem'))?.nome).toBe('Nuvem');
  });
});

describe('conferência com item por quilo', () => {
  it('leva o texto do peso na linha', () => {
    repo.salvarProduto(db, porQuilo('picanha', 109, { nome: 'Picanha' }));
    const caixa: Autor = { pessoa: pessoa('bia', true), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
    let n = 0;
    const ctx = { lojaId: 'origem', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` };
    executarComando(db, { tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 1 }, caixa, ctx);
    executarComando(db, { tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [
      { id: 'i1', produtoId: 'picanha', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, pesoGramas: 679 },
    ] }, caixa, ctx);
    pedirConferencia(db, 'origem', 'c1', AGORA);
    const l = db.get<{ conteudo: Uint8Array }>("SELECT conteudo FROM fila_impressao WHERE papel = 'caixa'")!;
    expect(JSON.parse(new TextDecoder().decode(l.conteudo)).linhas).toEqual([
      { quantidade: 1, nome: 'Picanha', totalCentavos: 4067, peso: '0,679 kg × R$ 59,90/kg' },
    ]);
  });
});
