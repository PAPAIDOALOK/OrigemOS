import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Comando, Contexto, Insumo, Pessoa, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, registrarEntrada, repo, type SqlDriver } from '../src';
import {
  comandasAbertas, comandasFechadasDaSessao, executarComando, executarComandoCaixa, lerComanda, sessaoAberta,
} from '../src/comandas';
import { definirCategoriasCozinha, salvarMesa } from '../src/pessoas';

const AGORA = '2026-11-28T20:00:00Z';
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});

const garcom: Autor = { pessoa: pessoa(), gerente: null, origem: 'celular', aparelho: 'cel-1' };
const caixa: Autor = { pessoa: pessoa({ id: 'bia', nome: 'Bia' }), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const gerente = pessoa({ id: 'gil', nome: 'Gil', gerente: true });

let db: SqlDriver;
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const exec = (cmd: Comando, autor: Autor = garcom, comandoId?: string) => executarComando(db, cmd, autor, ctx(), comandoId);
const saldo = (id: string) => repo.saldos(db, 'L1').get(id)?.principal ?? 0;
const fila = () => db.all<{ id: string; papel: string; estado: string; conteudo: Uint8Array; itens: string }>(
  'SELECT id, papel, estado, conteudo, itens FROM fila_impressao ORDER BY rowid',
);
const conteudo = (c: Uint8Array) => JSON.parse(new TextDecoder().decode(c));

const abrir = (comandaId: string, cartao: number | null = null, mesaId: string | null = null) =>
  exec({ tipo: 'abrir', comandaId, mesaId, cartao });
const lancar = (comandaId: string, loteId: string, itens: { id: string; produtoId?: string; quantidade?: number; escolhas?: Record<string, string[]>; observacao?: string }[], autor: Autor = garcom) =>
  exec({
    tipo: 'lancar', comandaId, loteId,
    itens: itens.map((i) => ({ produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...i })),
  }, autor);

beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarInsumo(db, insumo({ id: 'batata', nome: 'Batata', unidade: 'g' }));
  repo.salvarInsumo(db, insumo({ id: 'vodka', nome: 'Vodka', unidade: 'ml' }));
  repo.salvarProduto(db, produto({}));
  repo.salvarProduto(db, produto({
    id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
  }));
  repo.salvarProduto(db, produto({
    id: 'p-copao', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2000,
    ficha: { fixos: [], grupos: [{ id: 'g-dest', nome: 'Destilado', min: 1, max: 1, opcoes: [
      { id: 'o-vodka', nome: 'Vodka', componentes: [{ insumoId: 'vodka', quantidade: 100 }], acrescimoCentavos: 0 },
    ] }] },
  }));
  registrarEntrada(db, { insumoId: 'cerveja', embalagem: null, quantidade: 24, custoTotalCentavos: 6000 }, ctx());
  registrarEntrada(db, { insumoId: 'batata', embalagem: null, quantidade: 5000, custoTotalCentavos: 5000 }, ctx());
  salvarMesa(db, { id: 'm5', lojaId: 'L1', numero: 5, nome: null, ativo: true, atualizadoEm: AGORA });
  definirCategoriasCozinha(db, 'L1', ['Porções']);
});

describe('executarComando: lançar e estoque', () => {
  it('Review Focus 1: mesmo loteId duas vezes → um item e uma baixa', () => {
    abrir('c1', 10);
    const r1 = lancar('c1', 'lote1', [{ id: 'i1' }]);
    expect(r1.jaExecutado).toBe(false);
    expect(r1.comandasAlteradas).toEqual(['c1']);
    const r2 = lancar('c1', 'lote1', [{ id: 'i1' }]);
    expect(r2).toEqual({ eventos: [], avisos: [], jaExecutado: true, comandasAlteradas: [] });
    expect(lerComanda(db, 'L1', 'c1')?.itens).toHaveLength(1);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'i1' })).toHaveLength(1);
    expect(saldo('cerveja')).toBe(23);
  });

  it('cada item baixa com referencia = itemId; estoque zerado não bloqueia e avisa', () => {
    abrir('c1', 10);
    const r = lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }, { id: 'i2', produtoId: 'p-copao', escolhas: { 'g-dest': ['o-vodka'] } }]);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'i1' }).map((m) => m.quantidade)).toEqual([-2]);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'i2' }).map((m) => m.quantidade)).toEqual([-100]);
    expect(r.avisos).toEqual([{ tipo: 'estoque_negativo', insumoId: 'vodka' }]);
    expect(lerComanda(db, 'L1', 'c1')?.itens.map((i) => i.id)).toEqual(['i1', 'i2']);
  });

  it('cancelar_item grava o oposto da baixa com referencia cancelamento:<itemId>', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 3 }]);
    expect(saldo('cerveja')).toBe(21);
    const r = exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(r.comandasAlteradas).toEqual(['c1']);
    const ms = repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1' });
    expect(ms.map((m) => [m.insumoId, m.quantidade, m.parte])).toEqual([['cerveja', 3, 'principal']]);
    expect(saldo('cerveja')).toBe(24);
    expect(lerComanda(db, 'L1', 'c1')?.itens[0]?.cancelado).toBe(true);
  });

  it('item transferido em parte: cancelar devolve na proporção, pela baixa do item original', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 4 }]);
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'devolveu' });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1b' }).map((m) => m.quantidade)).toEqual([1]);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'devolveu' });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1' }).map((m) => m.quantidade)).toEqual([3]);
    expect(saldo('cerveja')).toBe(24);
  });

  it('cancelar dose devolve só o consumo: a garrafa aberta continua aberta', () => {
    repo.salvarInsumo(db, insumo({ id: 'gin', nome: 'Gin', tipo: 'garrafa', volumeMl: 1000 }));
    repo.salvarProduto(db, produto({ id: 'p-dose', nome: 'Dose de gin', categoria: 'Drinks', ficha: { fixos: [{ insumoId: 'gin', quantidade: 50 }], grupos: [] } }));
    registrarEntrada(db, { insumoId: 'gin', embalagem: null, quantidade: 2, custoTotalCentavos: 10000 }, ctx());
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-dose', quantidade: 2 }]);
    const gin = () => repo.saldos(db, 'L1').get('gin');
    expect(gin()).toMatchObject({ principal: 1, abertaMl: 900 });
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1' }).map((m) => [m.tipo, m.parte, m.quantidade]))
      .toEqual([['venda', 'aberta', 100]]);
    expect(gin()).toMatchObject({ principal: 1, abertaMl: 1000 });
  });

  it('o mesmo aviso sai uma vez só por comando', () => {
    abrir('c1', 10);
    const copao = { produtoId: 'p-copao', escolhas: { 'g-dest': ['o-vodka'] } };
    const r = lancar('c1', 'lote1', [{ id: 'i1', ...copao }, { id: 'i2', ...copao }]);
    expect(r.avisos).toEqual([{ tipo: 'estoque_negativo', insumoId: 'vodka' }]);
  });

  it('cancelar_comanda devolve o estoque de todos os itens não cancelados', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }, { id: 'i2', quantidade: 1 }]);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i2', motivo: 'errado' });
    exec({ tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'foi embora' }, { ...caixa, gerente });
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1' }).map((m) => m.quantidade)).toEqual([2]);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i2' })).toHaveLength(1);
    expect(saldo('cerveja')).toBe(24);
    expect(lerComanda(db, 'L1', 'c1')?.situacao).toBe('cancelada');
    expect(comandasAbertas(db, 'L1')).toEqual([]);
  });

  it('cada evento ganha um seq crescente, na ordem de gravação', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    const seqs = db.all<{ seq: number }>('SELECT seq FROM eventos ORDER BY rowid').map((r) => r.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
    expect(seqs.length).toBeGreaterThan(2);
  });

  it('o estado segue o seq, não o id nem o rowid', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    const antes = lerComanda(db, 'L1', 'c1');
    // regrava as linhas em ordem inversa de rowid, mantendo o seq
    const linhas = db.all<Record<string, unknown>>('SELECT * FROM eventos ORDER BY seq DESC');
    db.run('DELETE FROM eventos');
    for (const l of linhas) {
      db.run(
        'INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em, sincronizado) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [l.id, l.seq, l.loja_id, l.comanda_id, l.sessao_id, l.tipo, l.dados, l.pessoa_id, l.aparelho, l.criado_em, l.sincronizado] as never,
      );
    }
    expect(lerComanda(db, 'L1', 'c1')).toEqual(antes);
  });

  it('transferir, juntar e trocar de mesa não criam movimentos', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }, { id: 'i2' }]);
    const antes = repo.listarMovimentos(db, { lojaId: 'L1' }).length;
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    exec({ tipo: 'trocar_mesa', comandaId: 'c2', mesaId: 'm5' });
    exec({ tipo: 'juntar', comandaId: 'c1', paraComandaId: 'c2', novosIds: { i1: 'i1c', i2: 'i2c' } }, caixa);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })).toHaveLength(antes);
    const c2 = lerComanda(db, 'L1', 'c2')!;
    expect(c2.mesaId).toBe('m5');
    expect(c2.itens.map((i) => [i.id, i.quantidade])).toEqual([['i1b', 1], ['i1c', 1], ['i2c', 1]]);
    expect(lerComanda(db, 'L1', 'c1')?.situacao).toBe('fechada');
    expect(comandasAbertas(db, 'L1').map((c) => c.id)).toEqual(['c2']);
  });
});

describe('executarComando: transferência e concorrência', () => {
  it('itens_transferidos é gravado uma vez por comanda envolvida; lerComanda das duas reflete', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 3 }]);
    const r = exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 2, novoItemId: 'i1b' }] });
    expect(r.eventos).toHaveLength(2);
    expect(r.comandasAlteradas).toEqual(['c1', 'c2']);
    const linhas = db.all<{ id: string; comanda_id: string; dados: string }>(
      "SELECT id, comanda_id, dados FROM eventos WHERE tipo = 'itens_transferidos' ORDER BY rowid",
    );
    expect(linhas.map((l) => l.comanda_id)).toEqual(['c1', 'c2']);
    expect(linhas[0]!.id).not.toBe(linhas[1]!.id);
    expect(JSON.parse(linhas[0]!.dados)).toEqual(JSON.parse(linhas[1]!.dados));
    expect(lerComanda(db, 'L1', 'c1')?.itens.map((i) => [i.id, i.quantidade])).toEqual([['i1', 1]]);
    expect(lerComanda(db, 'L1', 'c2')?.itens.map((i) => [i.id, i.quantidade, i.origemIds])).toEqual([['i1b', 2, ['i1']]]);
  });

  it('Review Focus 3: comando montado com estado velho é validado contra o estado novo', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    const a: Comando = { tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] };
    const b: Comando = { tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' };
    exec(a);
    expect(() => exec(b, caixa)).toThrow('Item não está nesta comanda');
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1' })).toHaveLength(0);
    expect(lerComanda(db, 'L1', 'c2')?.itens[0]?.cancelado).toBe(false);
  });

  it('id de item já usado na loja (lançado ou criado por transferência) é recusado; o comando não grava nada', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }]);
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    const antes = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos')!.n;
    expect(() => lancar('c2', 'lote2', [{ id: 'i1' }])).toThrow('Item repetido');
    expect(() => lancar('c1', 'lote3', [{ id: 'i1b' }])).toThrow('Item repetido');
    expect(() => exec({ tipo: 'transferir', comandaId: 'c2', paraComandaId: 'c1', itens: [{ itemId: 'i1b', quantidade: 1, novoItemId: 'i1' }] }))
      .toThrow('Item repetido');
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos')!.n).toBe(antes);
    // ids de outra loja não contam
    expect(executarComando(db, { tipo: 'abrir', comandaId: 'x1', mesaId: null, cartao: 1 }, garcom, { ...ctx(), lojaId: 'L2' }).jaExecutado).toBe(false);
  });

  it('eventos restaurados da nuvem também contam para item repetido', () => {
    abrir('c1', 10);
    repo.inserirEventosRecebidos(db, [{
      id: 'ev-nuvem', seq: 999, loja_id: 'L1', comanda_id: 'c-antiga', sessao_id: null, tipo: 'itens_lancados',
      dados: JSON.stringify({ loteId: 'lote-antigo', itens: [{ id: 'i-antigo', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '' }] }),
      pessoa_id: 'ana', aparelho: 'outro', criado_em: AGORA,
    }]);
    expect(() => lancar('c1', 'lote1', [{ id: 'i-antigo' }])).toThrow('Item repetido');
  });

  it('comando que falha não grava nada', () => {
    abrir('c1', 10);
    expect(() => abrir('c2', 10)).toThrow('Cartão 10 já está aberto');
    expect(lerComanda(db, 'L1', 'c2')).toBeUndefined();
    expect(() => lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'nada' }])).toThrow('Produto não encontrado');
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM comandos_executados')?.n).toBe(1);
    expect(lancar('c1', 'lote1', [{ id: 'i1' }]).jaExecutado).toBe(false);
  });
});

describe('executarComando: fila da cozinha', () => {
  it('lote com item de cozinha cria 1 linha (id = loteId, papel cozinha) só com os itens de cozinha', () => {
    abrir('c1', 10, 'm5');
    lancar('c1', 'lote1', [{ id: 'i1' }, { id: 'i2', produtoId: 'p-batata', observacao: 'sem sal' }]);
    const f = fila();
    expect(f.map((l) => [l.id, l.papel, l.estado])).toEqual([['lote1', 'cozinha', 'pendente']]);
    expect(JSON.parse(f[0]!.itens)).toEqual(['i2']);
    expect(conteudo(f[0]!.conteudo)).toEqual({
      tipo: 'pedido', comanda: 'Mesa 5 · Cartão 10', garcom: 'Ana', hora: AGORA, numeroCozinha: 1,
      itens: [{ produto: 'Batata frita', quantidade: 1, escolhas: [], observacao: 'sem sal' }],
    });
  });

  it('escolhas saem com o nome das opções', () => {
    definirCategoriasCozinha(db, 'L1', ['Drinks']);
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-copao', escolhas: { 'g-dest': ['o-vodka'] } }]);
    expect(conteudo(fila()[0]!.conteudo).itens[0].escolhas).toEqual(['Vodka']);
  });

  it('o que o cliente tirou sai como removidos (nome do insumo), depois das escolhas; sem removidos, sem o campo', () => {
    repo.salvarInsumo(db, insumo({ id: 'sal', nome: 'Sal', unidade: 'g' }));
    repo.salvarProduto(db, produto({
      id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
      ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }, { insumoId: 'sal', quantidade: 5 }], grupos: [], removiveis: ['sal'] },
    }));
    abrir('c1', 10);
    const lancarComRemovidos = (loteId: string, itemId: string, removidos?: string[]) => exec({
      tipo: 'lancar', comandaId: 'c1', loteId, itens: [{ id: itemId, produtoId: 'p-batata', quantidade: 1, escolhas: {}, observacao: '',
        escolhasCombo: null, ...(removidos ? { removidos } : {}) }],
    });
    lancarComRemovidos('lote1', 'i1', ['sal']);
    expect(conteudo(fila()[0]!.conteudo).itens).toEqual([{ produto: 'Batata frita', quantidade: 1, escolhas: [], removidos: ['Sal'], observacao: '' }]);
    // não baixa o sal
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'i1' }).map((m) => m.insumoId)).toEqual(['batata']);
    lancarComRemovidos('lote2', 'i2');
    expect(conteudo(fila()[1]!.conteudo).itens[0]).not.toHaveProperty('removidos');
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'i2' }).map((m) => m.insumoId)).toEqual(['batata', 'sal']);
    expect(() => lancarComRemovidos('lote3', 'i3', ['batata'])).toThrow('Não dá para tirar esse ingrediente');
  });

  it('lote sem item de cozinha não cria linha', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    expect(fila()).toHaveLength(0);
  });

  it('cancelar item impresso exige gerente e cria linha de cancelamento; não impresso não cria', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }, { id: 'i2', produtoId: 'p-batata' }]);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i2', motivo: 'errado' });
    expect(fila().map((l) => l.id)).toEqual(['lote1']);

    db.run("UPDATE fila_impressao SET estado = 'impresso', ja_impresso = 1 WHERE id = 'lote1'");
    expect(() => exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' })).toThrow('Precisa do PIN de um gerente');
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' }, { ...garcom, gerente });
    const f = fila();
    expect(f.map((l) => [l.id, l.papel, l.estado])).toEqual([['lote1', 'cozinha', 'impresso'], ['cancelamento:i1', 'cozinha', 'pendente']]);
    expect(conteudo(f[1]!.conteudo)).toMatchObject({ tipo: 'cancelamento', comanda: 'Cartão 10', motivo: 'errado', itens: [{ produto: 'Batata frita', quantidade: 1 }] });
  });

  it('cancelar item de pedido ainda não impresso tira o item do pedido, sem gerente e sem aviso de cancelamento', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }, { id: 'i2', produtoId: 'p-batata', quantidade: 2, observacao: 'sem sal' }]);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    let f = fila();
    expect(f.map((l) => [l.id, l.estado])).toEqual([['lote1', 'pendente']]);
    expect(JSON.parse(f[0]!.itens)).toEqual(['i2']);
    expect(conteudo(f[0]!.conteudo).itens).toEqual([{ produto: 'Batata frita', quantidade: 2, escolhas: [], observacao: 'sem sal' }]);

    // pedido com erro também: o último item cancelado deixa a linha dada por vista, sem imprimir
    db.run("UPDATE fila_impressao SET estado = 'erro', erro = 'Impressora desligada' WHERE id = 'lote1'");
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i2', motivo: 'errado' });
    f = fila();
    expect(f.map((l) => l.id)).toEqual(['lote1']);
    expect(JSON.parse(f[0]!.itens)).toEqual([]);
    expect(conteudo(f[0]!.conteudo).itens).toEqual([]);
    expect(db.get("SELECT visto, ja_impresso FROM fila_impressao WHERE id = 'lote1'")).toEqual({ visto: 1, ja_impresso: 0 });
  });

  it('pedido pendente: cancelar parte transferida só desconta a quantidade dela; cancelar a comanda limpa o resto', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata', quantidade: 3 }]);
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'errado' });
    expect(conteudo(fila()[0]!.conteudo).itens[0].quantidade).toBe(2);
    expect(JSON.parse(fila()[0]!.itens)).toEqual(['i1']);
    exec({ tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'foi embora' }, { ...caixa, gerente });
    expect(fila().map((l) => l.id)).toEqual(['lote1']); // nenhum aviso de cancelamento: nada tinha saído
    expect(conteudo(fila()[0]!.conteudo).itens).toEqual([]);
    expect(db.get<{ visto: number }>("SELECT visto FROM fila_impressao WHERE id = 'lote1'")!.visto).toBe(1);
  });

  it('item marcado como visto (sem impressora) conta como impresso, também depois de transferido', () => {
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata', quantidade: 2 }]);
    db.run("UPDATE fila_impressao SET visto = 1, ja_impresso = 1 WHERE id = 'lote1'");
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    expect(() => exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'errado' })).toThrow('Precisa do PIN de um gerente');
    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'errado' }, { ...garcom, gerente });
    expect(fila().map((l) => l.id)).toEqual(['lote1', 'cancelamento:i1b']);
    expect(repo.listarMovimentos(db, { lojaId: 'L1', referencia: 'cancelamento:i1b' }).map((m) => m.quantidade)).toEqual([300]);
  });
});

describe('executarComando: idempotência dos demais comandos', () => {
  it('abrir com o mesmo comandaId duas vezes → jaExecutado', () => {
    expect(abrir('c1', 10).jaExecutado).toBe(false);
    expect(abrir('c1', 10).jaExecutado).toBe(true);
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'comanda_aberta'")?.n).toBe(1);
  });

  it('pagar com o mesmo pagamentoId duas vezes → jaExecutado', () => {
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }]);
    const pagar: Comando = { tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] };
    expect(exec(pagar, caixa).jaExecutado).toBe(false);
    expect(exec(pagar, caixa).jaExecutado).toBe(true);
    expect(lerComanda(db, 'L1', 'c1')?.pagamentos).toHaveLength(1);
    expect(sessaoAberta(db, 'L1')?.porForma.pix).toBe(800);
  });

  it('aplicar e remover desconto com o mesmo descontoId duas vezes → jaExecutado', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }]);
    const comGerente = { ...caixa, gerente };
    const aplicar: Comando = { tipo: 'aplicar_desconto', comandaId: 'c1', descontoId: 'd1', alvo: 'conta', itemId: null,
      modo: 'reais', valor: 100, motivo: 'cortesia' };
    expect(exec(aplicar, comGerente).jaExecutado).toBe(false);
    expect(exec(aplicar, comGerente).jaExecutado).toBe(true);
    const remover: Comando = { tipo: 'remover_desconto', comandaId: 'c1', descontoId: 'd1', motivo: 'engano' };
    expect(exec(remover, caixa).jaExecutado).toBe(false);
    expect(exec(remover, caixa).jaExecutado).toBe(true);
    expect(lerComanda(db, 'L1', 'c1')?.itens[0]?.reducoes).toEqual([[], []]);
  });

  it('comandoId opcional protege os comandos sem id próprio', () => {
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', quantidade: 2 }]);
    const cancelar: Comando = { tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' };
    expect(exec(cancelar, garcom, 'k1').jaExecutado).toBe(false);
    expect(exec(cancelar, garcom, 'k1')).toEqual({ eventos: [], avisos: [], jaExecutado: true, comandasAlteradas: [] });
    expect(() => exec(cancelar, garcom, 'k2')).toThrow('Item não está nesta comanda');
  });
});

describe('caixa e leitura', () => {
  it('abrir, sangria e fechar o caixa; sessaoAberta some depois de fechar', () => {
    expect(sessaoAberta(db, 'L1')).toBeNull();
    const r = executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
    expect(r.eventos).toHaveLength(1);
    expect(r.resumo).toMatchObject({ sessaoId: 's1', trocoCentavos: 10000, fechada: false });
    executarComandoCaixa(db, { tipo: 'sangria', valorCentavos: 3000, motivo: 'banco' }, caixa, ctx());
    expect(sessaoAberta(db, 'L1')?.esperadoDinheiroCentavos).toBe(7000);
    const f = executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 6900 }, caixa, ctx());
    expect(f.resumo).toMatchObject({ fechada: true, diferencaCentavos: -100 });
    expect(sessaoAberta(db, 'L1')).toBeNull();
    expect(() => executarComandoCaixa(db, { tipo: 'sangria', valorCentavos: 1, motivo: 'x' }, caixa, ctx())).toThrow('Abra o caixa antes');
  });

  it('caixa_aberto repetido com o mesmo sessaoId não duplica', () => {
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
    const r = executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
    expect(r.eventos).toEqual([]);
    expect(r.jaExecutado).toBe(true);
    expect(r.resumo.sessaoId).toBe('s1');
  });

  it('sangria, suprimento e fechamento reenviados com o mesmo comandoId não duplicam', () => {
    const c = ctx();
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, c);
    const sangria = { tipo: 'sangria' as const, valorCentavos: 3000, motivo: 'banco' };
    expect(executarComandoCaixa(db, sangria, caixa, c, 'k1').jaExecutado).toBe(false);
    expect(executarComandoCaixa(db, sangria, caixa, c, 'k1')).toMatchObject({ eventos: [], jaExecutado: true });
    executarComandoCaixa(db, { tipo: 'suprimento', valorCentavos: 500, motivo: 'troco' }, caixa, c, 'k2');
    executarComandoCaixa(db, { tipo: 'suprimento', valorCentavos: 500, motivo: 'troco' }, caixa, c, 'k2');
    expect(sessaoAberta(db, 'L1')).toMatchObject({ sangriasCentavos: 3000, suprimentosCentavos: 500 });
    const fechar = { tipo: 'fechar_caixa' as const, contadoDinheiroCentavos: 7500 };
    executarComandoCaixa(db, fechar, caixa, c, 'k3');
    const r = executarComandoCaixa(db, fechar, caixa, c, 'k3');
    expect(r).toMatchObject({ eventos: [], jaExecutado: true, resumo: { sessaoId: 's1', fechada: true, diferencaCentavos: 0 } });
    expect(db.get<{ n: number }>("SELECT COUNT(*) AS n FROM eventos WHERE tipo IN ('sangria', 'suprimento', 'caixa_fechado')")?.n).toBe(3);
  });

  it('chave de idempotência é por loja', () => {
    abrir('c1', 10);
    const r = executarComando(db, { tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: 10 }, garcom, { ...ctx(), lojaId: 'L2' });
    expect(r.jaExecutado).toBe(false);
    expect(lerComanda(db, 'L2', 'c1')).toBeDefined();
  });

  it('lerComanda é por loja e devolve undefined para comanda inexistente', () => {
    abrir('c1', 10);
    expect(lerComanda(db, 'L1', 'nada')).toBeUndefined();
    expect(lerComanda(db, 'L2', 'c1')).toBeUndefined();
    expect(comandasAbertas(db, 'L2')).toEqual([]);
  });

  it('reabrir na mesma sessão volta a comanda para as abertas', () => {
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] }, caixa);
    exec({ tipo: 'fechar', comandaId: 'c1' }, caixa);
    expect(comandasAbertas(db, 'L1')).toEqual([]);
    exec({ tipo: 'reabrir', comandaId: 'c1', motivo: 'errou' }, { ...caixa, gerente }, 'r1');
    expect(comandasAbertas(db, 'L1').map((c) => c.id)).toEqual(['c1']);
  });

  it('estorno numa sessão posterior sai do dinheiro da sessão que estornou; a anterior fica como fechou', () => {
    const TROCO = 10000;
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: TROCO }, caixa, ctx());
    abrir('c1', 10);
    lancar('c1', 'lote1', [{ id: 'i1', produtoId: 'p-batata', quantidade: 2 }]); // 6000
    exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'dinheiro', valorCentavos: 5000, recebidoCentavos: 5000, itens: [] }, caixa);
    executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: TROCO + 5000 }, caixa, ctx());
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's2', trocoCentavos: TROCO }, caixa, ctx());
    exec({ tipo: 'estornar', comandaId: 'c1', pagamentoId: 'pg1', motivo: 'devolveu' }, caixa, 'e1');
    const s2 = sessaoAberta(db, 'L1')!;
    expect(s2.sessaoId).toBe('s2');
    expect(s2.porForma.dinheiro).toBe(-5000);
    expect(s2.esperadoDinheiroCentavos).toBe(TROCO - 5000);
    const fechada = executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: TROCO - 5000 }, caixa, ctx());
    expect(fechada.resumo.diferencaCentavos).toBe(0);
  });

  it('comanda fechada ao juntar não aparece entre as fechadas do caixa', () => {
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
    abrir('c1', 10); abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    exec({ tipo: 'juntar', comandaId: 'c1', paraComandaId: 'c2', novosIds: { i1: 'i1j' } }, caixa);
    expect(lerComanda(db, 'L1', 'c1')?.situacao).toBe('fechada');
    expect(comandasFechadasDaSessao(db, 'L1', 's1')).toEqual([]);
    expect(() => exec({ tipo: 'reabrir', comandaId: 'c1', motivo: 'errou' }, { ...caixa, gerente }, 'r1')).toThrow('Comanda sem itens');
  });

  it('comandasFechadasDaSessao lista só as fechadas na sessão e some quando reabre', () => {
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
    abrir('c1', 10);
    abrir('c2', 11);
    lancar('c1', 'lote1', [{ id: 'i1' }]);
    exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] }, caixa);
    exec({ tipo: 'fechar', comandaId: 'c1' }, caixa);
    expect(comandasFechadasDaSessao(db, 'L1', 's1').map((c) => c.id)).toEqual(['c1']);
    expect(comandasFechadasDaSessao(db, 'L1', 'outra')).toEqual([]);
    exec({ tipo: 'reabrir', comandaId: 'c1', motivo: 'errou' }, { ...caixa, gerente }, 'r1');
    expect(comandasFechadasDaSessao(db, 'L1', 's1')).toEqual([]);
  });
});

describe('comanda por nome', () => {
  const porNome = (comandaId: string, nome: string) => exec({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, nome });
  const cancelar = (comandaId: string) =>
    exec({ tipo: 'cancelar_comanda', comandaId, motivo: 'teste' }, { ...caixa, gerente });

  it('números seguem 1, 2, 3 na loja, inclusive depois de fechar uma', () => {
    porNome('n1', 'walter');
    porNome('n2', 'Marcelo Jr.');
    cancelar('n1');
    porNome('n3', 'Ana');
    abrir('c1', 10); // sem nome: não gasta número
    porNome('n4', 'Bia');
    expect(['n2', 'n3', 'n4'].map((id) => lerComanda(db, 'L1', id)!.numeroNome)).toEqual([2, 3, 4]);
    expect(lerComanda(db, 'L1', 'n1')).toMatchObject({ nome: 'walter', numeroNome: 1 });
    expect(lerComanda(db, 'L1', 'c1')!.numeroNome).toBeNull();
  });

  it('nome de comanda aberta não repete (maiúscula/acento); depois de fechada, pode', () => {
    porNome('n1', 'José');
    expect(() => porNome('n2', ' jose ')).toThrow('Já existe uma comanda aberta com esse nome');
    cancelar('n1');
    porNome('n2', 'JOSÉ');
    expect(lerComanda(db, 'L1', 'n2')).toMatchObject({ nome: 'JOSÉ', numeroNome: 2 });
  });

  it('renomear: grava o nome novo e recusa o de outra aberta', () => {
    porNome('n1', 'walter');
    porNome('n2', 'Ana');
    exec({ tipo: 'renomear', comandaId: 'n1' , nome: 'walter cavalo' }, garcom, 'r1');
    expect(lerComanda(db, 'L1', 'n1')!.nome).toBe('walter cavalo');
    expect(() => exec({ tipo: 'renomear', comandaId: 'n1', nome: 'ANA' }, caixa, 'r2')).toThrow('Já existe uma comanda aberta com esse nome');
  });

  it('pedido da cozinha sai com o nome da comanda', () => {
    porNome('n1', 'walter cavalo');
    lancar('n1', 'lote1', [{ id: 'i1', produtoId: 'p-batata' }]);
    expect(conteudo(fila()[0]!.conteudo)).toMatchObject({ tipo: 'pedido', comanda: 'walter cavalo' });
  });
});

describe('comanda por nome: reabrir', () => {
  it('reabrir com o nome já usado por outra aberta é recusado', () => {
    const porNome = (comandaId: string, nome: string) => exec({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, nome });
    executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
    porNome('n1', 'José');
    lancar('n1', 'l1', [{ id: 'i1' }]);
    exec({ tipo: 'pagar', comandaId: 'n1', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 800, recebidoCentavos: null, itens: [] }, caixa);
    exec({ tipo: 'fechar', comandaId: 'n1' }, caixa, 'f1');
    porNome('n2', 'jose');
    expect(() => exec({ tipo: 'reabrir', comandaId: 'n1', motivo: 'erro' }, { ...caixa, gerente }, 'r1'))
      .toThrow('Já existe uma comanda aberta com esse nome');
  });
});
