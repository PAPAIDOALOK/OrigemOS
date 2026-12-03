import { beforeEach, describe, expect, it } from 'vitest';
import {
  ATACADO_PADRAO, calcularConta,
  type Autor, type Comando, type Contexto, type Evento, type Insumo, type ItemLancadoEntrada, type Pessoa, type Produto, type RegraLeveN,
  FLUXO_PADRAO,
} from '@origem/core';
import { driverNodeSqlite, migrar, MIGRACOES, registrarEntrada, repo, VERSAO_SCHEMA, type SqlDriver } from '../src';
import { contaComanda, executarComando, executarComandoCaixa, lerComanda } from '../src/comandas';
import { definirCategoriasCozinha, lerConfigLoja, salvarConfigLoja } from '../src/pessoas';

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
const regra = (over: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r3', lojaId: 'L1', nome: 'Cervejas 3 por R$ 20', categorias: ['Bar'], produtos: [], n: 3, precoGrupoCentavos: 2000,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: AGORA, ...over,
});

const garcom: Autor = { pessoa: pessoa(), gerente: null, origem: 'celular', aparelho: 'cel-1' };
const caixa: Autor = { pessoa: pessoa({ id: 'bia', nome: 'Bia' }), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };

let db: SqlDriver;
let n = 0;
let agora = AGORA;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const exec = (cmd: Comando, autor: Autor = garcom) => executarComando(db, cmd, autor, ctx());
const saldo = (id: string) => repo.saldos(db, 'L1').get(id)?.principal ?? 0;
const produtos = () => new Map(repo.listarProdutos(db, 'L1').map((p) => [p.id, p]));
const conta = (comandaId: string) => calcularConta(lerComanda(db, 'L1', comandaId)!, produtos(), repo.listarRegrasLeveN(db, 'L1'));
const fila = () => db.all<{ id: string; conteudo: Uint8Array; itens: string }>("SELECT id, conteudo, itens FROM fila_impressao WHERE papel = 'cozinha' ORDER BY rowid");
const conteudo = (c: Uint8Array) => JSON.parse(new TextDecoder().decode(c));

const abrir = (comandaId: string, cartao: number) => exec({ tipo: 'abrir', comandaId, mesaId: null, cartao });
const item = (over: Partial<ItemLancadoEntrada> & { id: string }): ItemLancadoEntrada => ({
  produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...over,
});
const lancar = (comandaId: string, loteId: string, itens: ItemLancadoEntrada[]) => exec({ tipo: 'lancar', comandaId, loteId, itens });
const abrirCaixa = () => executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
const pagar = (comandaId: string, pagamentoId: string, valorCentavos: number, itens: { itemId: string; quantidade: number }[] = []) =>
  exec({ tipo: 'pagar', comandaId, pagamentoId, forma: 'pix', valorCentavos, recebidoCentavos: null, itens }, caixa);
const acompanha = (comandaId: string, regraId: string) =>
  repo.listarMovimentos(db, { lojaId: 'L1', referencia: `acompanha:${comandaId}:${regraId}` });

beforeEach(() => {
  n = 0;
  agora = AGORA;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarInsumo(db, insumo({ id: 'batata', nome: 'Batata', unidade: 'g' }));
  repo.salvarInsumo(db, insumo({ id: 'vodka', nome: 'Vodka', unidade: 'ml' }));
  repo.salvarInsumo(db, insumo({ id: 'copo', nome: 'Copo descartável' }));
  repo.salvarInsumo(db, insumo({ id: 'saco', nome: 'Saco' }));
  repo.salvarProduto(db, produto({}));
  repo.salvarProduto(db, produto({
    id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
  }));
  repo.salvarProduto(db, produto({
    id: 'p-copao', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2000,
    ficha: { fixos: [], grupos: [{ id: 'g-dest', nome: 'Destilado', min: 1, max: 1, opcoes: [
      { id: 'o-vodka', nome: 'Vodka', componentes: [{ insumoId: 'vodka', quantidade: 100 }], acrescimoCentavos: 0 },
      { id: 'o-vodka-premium', nome: 'Vodka premium', componentes: [{ insumoId: 'vodka', quantidade: 150 }], acrescimoCentavos: 500 },
    ] }] },
  }));
  repo.salvarProduto(db, produto({
    id: 'p-embalagem', nome: 'Embalagem', categoria: 'Interno', precoCentavos: 0,
    ficha: { fixos: [{ insumoId: 'saco', quantidade: 1 }], grupos: [] },
  }));
  registrarEntrada(db, { insumoId: 'cerveja', embalagem: null, quantidade: 24, custoTotalCentavos: 6000 }, ctx());
  registrarEntrada(db, { insumoId: 'batata', embalagem: null, quantidade: 5000, custoTotalCentavos: 5000 }, ctx());
  registrarEntrada(db, { insumoId: 'vodka', embalagem: null, quantidade: 3000, custoTotalCentavos: 9000 }, ctx());
  registrarEntrada(db, { insumoId: 'copo', embalagem: null, quantidade: 100, custoTotalCentavos: 1000 }, ctx());
  registrarEntrada(db, { insumoId: 'saco', embalagem: null, quantidade: 50, custoTotalCentavos: 500 }, ctx());
  definirCategoriasCozinha(db, 'L1', ['Porções']);
});

describe('migração v4', () => {
  it('banco real na v3 com produto e comanda aberta migra para a v4 sem perder nada', () => {
    const v3 = driverNodeSqlite(':memory:');
    for (const m of MIGRACOES.slice(0, 3)) v3.exec(m);
    v3.exec('PRAGMA user_version = 3');
    v3.run(
      `INSERT INTO produtos (id, loja_id, nome, categoria, preco_centavos, codigo, faixas_preco, ficha, ativo, atualizado_em)
       VALUES ('p1', 'L1', 'Cerveja', 'Bar', 800, NULL, '[]', '{"fixos":[],"grupos":[]}', 1, ?)`,
      [AGORA],
    );
    const evento = (id: string, seq: number, tipo: string, dados: unknown) => v3.run(
      `INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em)
       VALUES (?, ?, 'L1', 'c1', NULL, ?, ?, 'ana', 'cel-1', ?)`,
      [id, seq, tipo, JSON.stringify(dados), AGORA],
    );
    evento('e1', 1, 'comanda_aberta', { mesaId: null, cartao: 7 });
    // evento antigo: item sem retrato nem escolhasCombo
    evento('e2', 2, 'itens_lancados', { loteId: 'l1', itens: [{ id: 'i1', produtoId: 'p1', quantidade: 2, escolhas: {}, observacao: '' }] });

    migrar(v3);
    expect(v3.get<{ user_version: number }>('PRAGMA user_version')!.user_version).toBe(VERSAO_SCHEMA);
    expect(VERSAO_SCHEMA).toBeGreaterThanOrEqual(4);
    expect(repo.listarProdutos(v3, 'L1')).toEqual([expect.objectContaining({ id: 'p1', precoCentavos: 800, combo: null, promocao: null })]);
    const c = lerComanda(v3, 'L1', 'c1')!;
    expect(c.situacao).toBe('aberta');
    expect(c.itens.map((i) => [i.id, i.quantidade])).toEqual([['i1', 2]]);
    expect(calcularConta(c, new Map(repo.listarProdutos(v3, 'L1').map((p) => [p.id, p])), []).totalCentavos).toBe(1600);
    expect(repo.listarRegrasLeveN(v3, 'L1')).toEqual([]);
    expect(lerConfigLoja(v3, 'L1')).toEqual({ lojaId: 'L1', descontoMaximoPercentual: 0, atacado: ATACADO_PADRAO, atacadoParaTodos: true, fluxoPedidos: FLUXO_PADRAO, atualizadoEm: null });
  });

  it('produto com combo e promoção vai e volta igual', () => {
    const p = produto({
      id: 'p-combo', nome: 'Combo', categoria: 'Combos', precoCentavos: 3500, ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p-copao', quantidade: 2 }], utensilios: [{ insumoId: 'copo', quantidade: 2 }] },
      promocao: { precoCentavos: 3000, inicio: '2026-11-01T00:00:00Z', fim: '2026-12-01T00:00:00Z' },
    });
    repo.salvarProduto(db, p);
    expect(repo.buscarProduto(db, 'L1', 'p-combo')).toEqual(p);
    repo.salvarProduto(db, { ...p, combo: null, promocao: null });
    expect(repo.buscarProduto(db, 'L1', 'p-combo')).toMatchObject({ combo: null, promocao: null });
  });
});

describe('regras Leve N e config da loja', () => {
  it('salvar normaliza e valida; editar troca a regra', () => {
    const antiga = { ...regra(), produtos: undefined, acompanha: { insumoId: 'saco', quantidade: 1 } } as unknown as RegraLeveN;
    repo.salvarRegraLeveN(db, antiga);
    expect(repo.listarRegrasLeveN(db, 'L1')).toEqual([regra()]);
    repo.salvarRegraLeveN(db, regra({ precoGrupoCentavos: 2100, atualizadoEm: '2026-11-29T00:00:00Z' }));
    expect(repo.listarRegrasLeveN(db, 'L1').map((r) => r.precoGrupoCentavos)).toEqual([2100]);
    expect(() => repo.salvarRegraLeveN(db, regra({ id: 'r-ruim', n: 1 }))).toThrow('N deve ser 2 ou mais');
    expect(repo.listarRegrasLeveN(db, 'L2')).toEqual([]);
  });

  it('config da loja: padrão sem linha; salvar e ler; valores inválidos recusados', () => {
    expect(lerConfigLoja(db, 'L1')).toEqual({ lojaId: 'L1', descontoMaximoPercentual: 0, atacado: ATACADO_PADRAO, atacadoParaTodos: true, fluxoPedidos: FLUXO_PADRAO, atualizadoEm: null });
    const atacado = { modo: 'horario' as const, inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' };
    salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 10, atacado, atualizadoEm: AGORA });
    expect(lerConfigLoja(db, 'L1')).toEqual({ lojaId: 'L1', descontoMaximoPercentual: 10, atacado, atacadoParaTodos: true, fluxoPedidos: FLUXO_PADRAO, atualizadoEm: AGORA });
    expect(() => salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 101, atacado, atualizadoEm: AGORA })).toThrow('Limite de desconto inválido');
    expect(() => salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 2.5, atacado, atualizadoEm: AGORA })).toThrow('Limite de desconto inválido');
    expect(() => salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 5, atacado: { ...atacado, modo: 'x' as 'sempre' }, atualizadoEm: AGORA }))
      .toThrow('Horário de atacado inválido');
    for (const ruim of [{ inicio: '8:00' }, { fim: '24:00' }, { inicio: '08:60' }, { fim: 'xx' }, { fuso: 'Lua/Base' }, { fuso: '' }]) {
      expect(() => salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 5, atacado: { ...atacado, ...ruim }, atualizadoEm: AGORA }))
        .toThrow('Horário de atacado inválido');
    }
    expect(lerConfigLoja(db, 'L1').descontoMaximoPercentual).toBe(10);
  });

  it('o limite de desconto da loja chega ao comando', () => {
    abrirCaixa();
    abrir('c1', 1);
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 5 })]);
    const desconto = (descontoId: string): Comando => ({
      tipo: 'aplicar_desconto', comandaId: 'c1', descontoId, alvo: 'conta', itemId: null, modo: 'percentual', valor: 5, motivo: 'cliente fiel',
    });
    expect(() => exec(desconto('d1'), caixa)).toThrow('Precisa do PIN de um gerente');
    salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 10, atacado: ATACADO_PADRAO, atualizadoEm: AGORA });
    expect(exec(desconto('d2'), caixa).eventos[0]).toMatchObject({ tipo: 'desconto_aplicado', gerenteId: null });
  });

  it('o atacado no horário da loja chega ao comando (lançado fora da janela paga varejo)', () => {
    repo.salvarProduto(db, produto({ faixasPreco: [{ aPartirDe: 3, precoUnitarioCentavos: 600 }] }));
    salvarConfigLoja(db, {
      lojaId: 'L1', descontoMaximoPercentual: 0, atualizadoEm: AGORA,
      atacado: { modo: 'horario', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' },
    });
    abrirCaixa();
    abrir('c1', 1);
    // 20:00Z = 17:00 em São Paulo: fora da janela
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 3 })]);
    expect(contaComanda(db, 'L1', lerComanda(db, 'L1', 'c1')!).totalCentavos).toBe(2400);
    pagar('c1', 'pg1', 1800);
    expect(() => exec({ tipo: 'fechar', comandaId: 'c1' }, caixa)).toThrow('Ainda falta');
    pagar('c1', 'pg2', 600);
    expect(exec({ tipo: 'fechar', comandaId: 'c1' }, caixa).eventos[0]).toMatchObject({ tipo: 'comanda_fechada', totalCentavos: 2400 });
  });
});

describe('retrato do preço no lançamento', () => {
  it('o retrato mandado pelo aparelho é ignorado: vale o do produto na hora', () => {
    abrir('c1', 1);
    const falso = { ...item({ id: 'i1' }), retrato: { precoBaseCentavos: 1, promocao: null, combo: null, acrescimoCentavos: 0 } };
    const r = lancar('c1', 'l1', [falso]);
    const lancado = r.eventos[0] as Extract<Evento, { tipo: 'itens_lancados' }>;
    expect(lancado.itens[0]!.retrato).toEqual({ precoBaseCentavos: 800, promocao: null, combo: null, acrescimoCentavos: 0, acrescimosPorUnidadeCentavos: null });
    expect(conta('c1').totalCentavos).toBe(800);
  });

  it('Review Focus 3: editar produto e promoção depois do lançamento não muda o preço do item', () => {
    const promocao = { precoCentavos: 600, inicio: '2026-11-28T00:00:00Z', fim: '2026-11-29T00:00:00Z' };
    repo.salvarProduto(db, produto({ promocao }));
    abrirCaixa();
    abrir('c1', 1);
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 2 })]);
    expect(conta('c1').totalCentavos).toBe(1200);
    // o dono sobe o preço e encerra a promoção
    repo.salvarProduto(db, produto({ precoCentavos: 1000, promocao: { ...promocao, precoCentavos: 900 } }));
    expect(conta('c1').totalCentavos).toBe(1200);
    // o item novo já sai pelo preço novo
    lancar('c1', 'l2', [item({ id: 'i2' })]);
    expect(conta('c1').totalCentavos).toBe(2100);
    // e o comando no banco usa o mesmo retrato (pagar por item confere o valor)
    expect(pagar('c1', 'pg1', 600, [{ itemId: 'i1', quantidade: 1 }]).eventos[0]).toMatchObject({ valorCentavos: 600 });
  });

  it('Review Focus 3: regra Leve N criada depois só vale para itens lançados na vigência', () => {
    abrirCaixa();
    abrir('c1', 1);
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 3 })]);
    repo.salvarRegraLeveN(db, regra({ inicio: '2026-11-28T21:00:00Z' }));
    expect(conta('c1').totalCentavos).toBe(2400);
    agora = '2026-11-28T21:30:00Z';
    lancar('c1', 'l2', [item({ id: 'i2', quantidade: 3 })]);
    expect(conta('c1').totalCentavos).toBe(4400);
    expect(contaComanda(db, 'L1', lerComanda(db, 'L1', 'c1')!).totalCentavos).toBe(4400);
    // o banco passa as regras ao comando: pagar 4400 fecha a comanda
    pagar('c1', 'pg1', 4400);
    expect(exec({ tipo: 'fechar', comandaId: 'c1' }, caixa).eventos[0]).toMatchObject({ tipo: 'comanda_fechada', totalCentavos: 4400 });
  });
});

describe('combos', () => {
  const combo2Copoes = () => repo.salvarProduto(db, produto({
    id: 'p-combo', nome: 'Combo 2 copões', categoria: 'Combos', precoCentavos: 3500, ficha: { fixos: [], grupos: [] },
    combo: { componentes: [{ produtoId: 'p-copao', quantidade: 2 }], utensilios: [{ insumoId: 'copo', quantidade: 2 }] },
  }));
  const escolhasCopao = (opcoes: string[]) => opcoes.map((o) => ({ produtoId: 'p-copao', escolhas: { 'g-dest': [o] } }));

  it('Review Focus 5: combo de 2 copões baixa pela composição e cancelar devolve o saldo exato', () => {
    combo2Copoes();
    const antes = repo.saldos(db, 'L1');
    abrir('c1', 1);
    const r = lancar('c1', 'l1', [item({
      id: 'i1', produtoId: 'p-combo', quantidade: 2, escolhasCombo: escolhasCopao(['o-vodka', 'o-vodka-premium', 'o-vodka', 'o-vodka']),
    })]);
    expect(r.avisos).toEqual([]);
    expect(saldo('vodka')).toBe(3000 - 450);
    expect(saldo('copo')).toBe(100 - 4);
    // Ruling 19: o acréscimo da escolha cobra por cima, só na unidade de combo que a escolheu (2 × 3500 + 500)
    expect(conta('c1').linhas[0]!.unidades.map((u) => u.precoCentavos)).toEqual([4000, 3500]);
    expect(conta('c1').totalCentavos).toBe(7500);
    // a composição mudou depois: o cancelamento devolve o que foi baixado
    repo.salvarProduto(db, produto({
      id: 'p-combo', nome: 'Combo 2 copões', categoria: 'Combos', precoCentavos: 3500, ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p-copao', quantidade: 3 }], utensilios: [] },
    }));
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(repo.saldos(db, 'L1')).toEqual(antes);
  });

  it('Ruling 20: transferir 1 de 2 combos leva só as escolhas dele; cancelar devolve exatamente o que ele baixou', () => {
    combo2Copoes();
    abrir('c1', 1); abrir('c2', 2);
    lancar('c1', 'l1', [item({
      id: 'i1', produtoId: 'p-combo', quantidade: 2, escolhasCombo: escolhasCopao(['o-vodka', 'o-vodka', 'o-vodka-premium', 'o-vodka-premium']),
    })]);
    expect(saldo('vodka')).toBe(3000 - 500);
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] });
    const destino = lerComanda(db, 'L1', 'c2')!.itens[0]!;
    expect(destino.escolhasCombo).toEqual(escolhasCopao(['o-vodka-premium', 'o-vodka-premium']));
    expect(destino.retrato.acrescimosPorUnidadeCentavos).toEqual([1000]);
    expect(lerComanda(db, 'L1', 'c1')!.itens[0]!.escolhasCombo).toEqual(escolhasCopao(['o-vodka', 'o-vodka']));
    expect(conta('c1').totalCentavos).toBe(3500);
    expect(conta('c2').totalCentavos).toBe(4500);
    exec({ tipo: 'cancelar_item', comandaId: 'c2', itemId: 'i1b', motivo: 'errado' });
    expect(saldo('vodka')).toBe(3000 - 200);
    expect(saldo('copo')).toBe(100 - 2);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'errado' });
    expect(saldo('vodka')).toBe(3000);
    expect(saldo('copo')).toBe(100);
  });

  it('a cozinha recebe os componentes do combo que são da cozinha, com as escolhas', () => {
    repo.salvarProduto(db, produto({
      id: 'p-petisco', nome: 'Combo petisco', categoria: 'Combos', precoCentavos: 4500, ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p-batata', quantidade: 1 }, { produtoId: 'p-copao', quantidade: 1 }], utensilios: [] },
    }));
    repo.salvarProduto(db, produto({
      id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
      ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [{ id: 'g-molho', nome: 'Molho', min: 0, max: 1, opcoes: [
        { id: 'o-cheddar', nome: 'Cheddar', componentes: [], acrescimoCentavos: 0 },
      ] }] },
    }));
    abrir('c1', 1);
    lancar('c1', 'l1', [
      item({ id: 'i1' }),
      item({ id: 'i2', produtoId: 'p-petisco', observacao: 'sem sal', escolhasCombo: [
        { produtoId: 'p-batata', escolhas: { 'g-molho': ['o-cheddar'] } }, { produtoId: 'p-copao', escolhas: { 'g-dest': ['o-vodka'] } },
      ] }),
    ]);
    expect(saldo('batata')).toBe(4700);
    const f = fila();
    expect(f).toHaveLength(1);
    expect(JSON.parse(f[0]!.itens)).toEqual(['i2']);
    expect(conteudo(f[0]!.conteudo).itens).toEqual([{
      produto: 'Combo petisco', quantidade: 1, escolhas: [], observacao: 'sem sal',
      componentes: [{ produto: 'Batata frita', escolhas: ['Cheddar'] }],
    }]);
  });
});

describe('acompanha do Leve N', () => {
  beforeEach(() => {
    repo.salvarRegraLeveN(db, regra({ acompanha: { produtoId: 'p-embalagem', quantidade: 1 } }));
  });

  it('3 latas fecham 1 grupo → baixa a ficha da Embalagem × 1; cancelar 1 lata → devolve', () => {
    abrir('c1', 1);
    lancar('c1', 'l1', [item({ id: 'i1' }), item({ id: 'i2' })]);
    expect(acompanha('c1', 'r3')).toEqual([]);
    lancar('c1', 'l2', [item({ id: 'i3' })]);
    expect(acompanha('c1', 'r3').map((m) => [m.insumoId, m.quantidade, m.tipo])).toEqual([['saco', -1, 'venda']]);
    expect(saldo('saco')).toBe(49);
    exec({ tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i2', motivo: 'errado' });
    expect(acompanha('c1', 'r3').map((m) => m.quantidade)).toEqual([-1, 1]);
    expect(saldo('saco')).toBe(50);
  });

  it('quantidade do acompanha multiplica; 6 latas = 2 grupos; pagar e fechar não devolvem', () => {
    repo.salvarRegraLeveN(db, regra({ acompanha: { produtoId: 'p-embalagem', quantidade: 2 } }));
    abrirCaixa();
    abrir('c1', 1);
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 6 })]);
    expect(saldo('saco')).toBe(46);
    const tres = conta('c1').linhas[0]!.unidades.slice(0, 3).reduce((t, u) => t + u.precoCentavos, 0);
    pagar('c1', 'pg1', tres, [{ itemId: 'i1', quantidade: 3 }]);
    expect(saldo('saco')).toBe(46);
    pagar('c1', 'pg2', 4000 - tres);
    exec({ tipo: 'fechar', comandaId: 'c1' }, caixa);
    expect(saldo('saco')).toBe(46);
    expect(acompanha('c1', 'r3').map((m) => m.quantidade)).toEqual([-4]);
  });

  it('cancelar a comanda devolve o acompanha; transferir leva o grupo para a outra comanda', () => {
    const gerente = pessoa({ id: 'gil', nome: 'Gil', gerente: true });
    abrir('c1', 1); abrir('c2', 2);
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 3 })]);
    expect(saldo('saco')).toBe(49);
    exec({ tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [{ itemId: 'i1', quantidade: 3, novoItemId: 'i1b' }] });
    expect(acompanha('c1', 'r3').map((m) => m.quantidade)).toEqual([-1, 1]);
    expect(acompanha('c2', 'r3').map((m) => m.quantidade)).toEqual([-1]);
    expect(saldo('saco')).toBe(49);
    exec({ tipo: 'cancelar_comanda', comandaId: 'c2', motivo: 'desistiu' }, { ...caixa, gerente });
    expect(saldo('saco')).toBe(50);
  });

  it('regra sem acompanha não mexe no estoque', () => {
    repo.salvarRegraLeveN(db, regra());
    abrir('c1', 1);
    lancar('c1', 'l1', [item({ id: 'i1', quantidade: 3 })]);
    expect(acompanha('c1', 'r3')).toEqual([]);
    expect(saldo('saco')).toBe(50);
  });
});
