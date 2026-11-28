import { beforeEach, describe, expect, it } from 'vitest';
import type { Produto } from '@origem/core';
import { driverNodeSqlite, listarMesas, listarPessoas, migrar, repo, salvarMesa, type SqlDriver } from '@origem/db';
import {
  aparelhosAprovados, aparelhosPendentes, aprovarAparelho, criarLimitador, criarSessoes, entrarComPin, pedirAcesso, pinDeGerente,
  rejeitarAparelho, revogarAparelho, situacaoAparelho,
} from '../src/main/acesso';
import { criarApi } from '../src/main/api';
import { MSG_RESTAURANDO, ESTADO_SYNC_DESLIGADO } from '../src/shared/api';
import { pessoa, semearPessoas } from './fixtures/pessoas';

const produto = (): Produto => ({
  id: 'lata', lojaId: 'origem', nome: 'Lata', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null, promocao: null,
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
      { id: 'i1', produtoId: 'lata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null },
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

describe('revisão: limites, pedidos, restauração e cadastros', () => {
  const mesa = { id: 'm1', lojaId: 'origem', numero: 1, nome: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
  const cancelar = { tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'x' } as const;

  it('acertar o PIN não zera as falhas (só a janela de 5 minutos)', () => {
    let agora = 0;
    const lim = criarLimitador(() => agora);
    for (let i = 0; i < 4; i++) expect(() => entrarComPin(db, 'origem', lim, 'k', '0000')).toThrow('PIN inválido');
    expect(entrarComPin(db, 'origem', lim, 'k', '1234').id).toBe('ana');
    expect(() => entrarComPin(db, 'origem', lim, 'k', '0000')).toThrow('PIN inválido');
    expect(() => entrarComPin(db, 'origem', lim, 'k', '1234')).toThrow('Muitas tentativas. Aguarde 5 minutos.');
    agora = 5 * 60_000;
    expect(entrarComPin(db, 'origem', lim, 'k', '1234').id).toBe('ana');
  });

  it('IPC: 4 gerentePins errados, entrar de novo e mais 1 errado → bloqueado', async () => {
    repo.salvarProduto(db, produto());
    salvarMesa(db, mesa);
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.entrarOperador('1234');
    await api.executarComando({ tipo: 'abrir', comandaId: 'c1', mesaId: 'm1', cartao: null });
    for (let i = 0; i < 4; i++) await expect(api.executarComando(cancelar, '0000')).rejects.toThrow('Precisa do PIN de um gerente');
    await api.entrarOperador('1234');
    await expect(api.executarComando(cancelar, '0000')).rejects.toThrow('Precisa do PIN de um gerente');
    await expect(api.executarComando(cancelar, '9999')).rejects.toThrow('Muitas tentativas. Aguarde 5 minutos.');
    // entrar conta à parte
    expect((await api.entrarOperador('9999')).id).toBe('bia');
  });

  it('pedidos pendentes: no máximo 20; rejeitar apaga só o pendente', () => {
    const ids = Array.from({ length: 20 }, (_, i) => pedirAcesso(db, 'origem', `C${i}`, 'x').aparelhoId);
    expect(() => pedirAcesso(db, 'origem', 'mais', 'x')).toThrow('Muitos pedidos de acesso pendentes');
    rejeitarAparelho(db, 'origem', ids[0]!);
    expect(aparelhosPendentes(db, 'origem')).toHaveLength(19);
    expect(aparelhosPendentes(db, 'origem')[0]).toEqual({ id: ids[1], nome: 'C1', criadoEm: 'x' });
    pedirAcesso(db, 'origem', 'agora cabe', 'x');
    aprovarAparelho(db, 'origem', ids[1]!, 'Aprovado');
    expect(() => rejeitarAparelho(db, 'origem', ids[1]!)).toThrow('Pedido de acesso não encontrado');
  });

  it('aprovados: lista só os aprovados; revogar apaga o aprovado e ele vira desconhecido', () => {
    const a = pedirAcesso(db, 'origem', 'Cel A', '2026-11-28T20:00:00Z');
    const b = pedirAcesso(db, 'origem', 'Cel B', '2026-11-28T20:01:00Z');
    aprovarAparelho(db, 'origem', a.aparelhoId, 'Celular da Ana');
    expect(aparelhosAprovados(db, 'origem')).toEqual([{ id: a.aparelhoId, nome: 'Celular da Ana', criadoEm: '2026-11-28T20:00:00Z' }]);
    expect(aparelhosAprovados(db, 'outra')).toEqual([]);
    expect(() => revogarAparelho(db, 'origem', b.aparelhoId)).toThrow('Aparelho não encontrado'); // pendente: use rejeitar
    expect(() => revogarAparelho(db, 'outra', a.aparelhoId)).toThrow('Aparelho não encontrado');
    revogarAparelho(db, 'origem', a.aparelhoId);
    expect(aparelhosAprovados(db, 'origem')).toEqual([]);
    expect(situacaoAparelho(db, 'origem', a.aparelhoId, a.token)).toBe('desconhecido');
    expect(aparelhosPendentes(db, 'origem').map((p) => p.id)).toEqual([b.aparelhoId]);
  });

  it('IPC: revogar aparelho avisa o main (para derrubar o WebSocket dele)', async () => {
    const revogados: string[] = [];
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoRevogar: (id) => revogados.push(id) });
    const { aparelhoId } = pedirAcesso(db, 'origem', 'Cel', 'x');
    await api.entrarOperador('9999');
    await api.aprovarAparelho(aparelhoId, 'Cel');
    expect((await api.aparelhosAprovados()).map((a) => a.id)).toEqual([aparelhoId]);
    await api.revogarAparelho(aparelhoId);
    expect(revogados).toEqual([aparelhoId]);
    expect(await api.aparelhosAprovados()).toEqual([]);
  });

  it('IPC: restaurando recusa comandos da comanda e do caixa', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, () => ({ ...ESTADO_SYNC_DESLIGADO, restaurando: true }));
    await api.entrarOperador('9999');
    await expect(api.executarComando({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 1 })).rejects.toThrow(MSG_RESTAURANDO);
    await expect(api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 })).rejects.toThrow(MSG_RESTAURANDO);
  });

  it('IPC: com gerente na loja, cadastros só com operador gerente', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    const { aparelhoId } = pedirAcesso(db, 'origem', 'Cel', 'x');
    const outro = pedirAcesso(db, 'origem', 'Cel 2', 'x').aparelhoId;
    const aprovado = pedirAcesso(db, 'origem', 'Cel 3', 'x').aparelhoId;
    aprovarAparelho(db, 'origem', aprovado, 'Cel 3');
    const impressora = { id: 'i1', lojaId: 'origem', nome: 'Cozinha', tipo: 'rede', endereco: '10.0.0.5', largura: 80, papel: 'cozinha', gaveta: false } as const;
    const tentativas = [
      () => api.salvarPessoa(pessoa('caio'), '5555'),
      () => api.aprovarAparelho(aparelhoId, 'Cel'),
      () => api.rejeitarAparelho(outro),
      () => api.revogarAparelho(aprovado),
      () => api.salvarImpressora(impressora),
      () => api.removerImpressora('i1'),
      () => api.salvarMesa(mesa),
      () => api.definirCategoriasCozinha(['Porções']),
      () => api.salvarProduto(produto()),
    ];
    for (const f of tentativas) await expect(f()).rejects.toThrow('Precisa do PIN de um gerente');
    await api.entrarOperador('1234'); // garçom
    for (const f of tentativas) await expect(f()).rejects.toThrow('Precisa do PIN de um gerente');
    await api.entrarOperador('9999'); // gerente
    for (const f of tentativas) await f();
    expect(listarMesas(db, 'origem')).toHaveLength(1);
    expect(await api.aparelhosPendentes()).toEqual([]);
    expect((await api.aparelhosAprovados()).map((a) => a.id)).toEqual([aparelhoId]);
    expect(await api.listarImpressoras()).toEqual([]); // salva e depois removida
    expect(await api.categoriasCozinha()).toEqual(['Porções']);
  });

  it('IPC: loja sem gerente ativo libera os cadastros para criar o primeiro', async () => {
    const vazio = driverNodeSqlite(':memory:');
    migrar(vazio);
    const api = criarApi(vazio, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarMesa(mesa);
    await api.salvarPessoa(pessoa('dono', true), '4321');
    expect(listarPessoas(vazio, 'origem').map((p) => p.id)).toEqual(['dono']);
    // agora existe gerente: sem operador, recusa
    await expect(api.salvarMesa({ ...mesa, id: 'm2', numero: 2 })).rejects.toThrow('Precisa do PIN de um gerente');
    await api.entrarOperador('4321');
    await api.salvarMesa({ ...mesa, id: 'm2', numero: 2 });
  });
});
