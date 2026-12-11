import { beforeEach, describe, expect, it } from 'vitest';
import { horarioPadrao, type Autor, type Comando, type Contexto, type Insumo, type Pessoa, type Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '../src';
import { executarComando, executarComandoCaixa } from '../src/comandas';
import {
  apagarCategoria, cardapioPublico, categoriasDaLoja, configDaMinhaLoja, configurarMinhaLoja, definirVisibilidade, desempenhoBalcao,
  mesaDoToken, organizarCategorias, pedidosBalcaoAbertos, registrarFotoTrocada, renomearCategoria, tokensDasMesas, trocarTokensMesas,
} from '../src/minhaLoja';
import { receberPedidoCliente, MSG_BALCAO_FECHADO, noCardapioDaMesa, noCardapioDoBalcao, type PedidoCliente } from '../src/pedidoCliente';
import { categoriasCozinha, definirCategoriasCozinha, salvarMesa } from '../src/pessoas';

const AGORA = '2026-12-09T20:00:00Z'; // quarta 17:00 em São Paulo
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: '7891', faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({ id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA, ...over });
const gerentePessoa = pessoa({ id: 'gus', nome: 'Gus', gerente: true });
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const caixaGerente: Autor = { ...caixa, gerente: gerentePessoa };
const garcom: Autor = { pessoa: pessoa(), gerente: null, origem: 'celular', aparelho: 'cel-1' };

let db: SqlDriver;
let n = 0;
const ctx = (agora = AGORA): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const exec = (cmd: Comando) => executarComando(db, cmd, caixa, ctx());
const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};
let seq = 0;
const pedido = (over: Partial<PedidoCliente> = {}): PedidoCliente => ({
  pedidoId: `pedido-${String(++seq).padStart(6, '0')}`, itens: [{ produtoId: 'p-batata', quantidade: 1 }], totalVistoCentavos: 3000, nome: 'João', ...over,
});
const receber = (p: PedidoCliente, alvo: Parameters<typeof receberPedidoCliente>[1] = { tipo: 'balcao' }, agora = AGORA) =>
  receberPedidoCliente(db, alvo, p, 'cardapio:192.168.0.20', ctx(agora));
const contar = (tabela: string, onde = '1 = 1'): number => db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tabela} WHERE ${onde}`)!.n;

beforeEach(() => {
  n = 0;
  seq = 0;
  db = driverNodeSqlite(':memory:'); migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarInsumo(db, insumo({ id: 'batata', nome: 'Batata', unidade: 'g' }));
  repo.salvarProduto(db, produto({}));
  repo.salvarProduto(db, produto({
    id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000, codigo: null,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
  }));
  repo.inserirMovimentos(db, [
    { id: 'm1', lojaId: 'L1', insumoId: 'cerveja', parte: 'principal', quantidade: 4242, tipo: 'entrada', custoUnitarioCentavos: 7777, custoTotalCentavos: 7777 * 4242, referencia: 't', aparelho: 'c', criadoEm: AGORA },
    { id: 'm2', lojaId: 'L1', insumoId: 'batata', parte: 'principal', quantidade: 3000, tipo: 'entrada', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA },
  ]);
  salvarMesa(db, { id: 'm4', lojaId: 'L1', numero: 4, nome: null, ativo: true, atualizadoEm: AGORA });
  salvarMesa(db, { id: 'm5', lojaId: 'L1', numero: 5, nome: null, ativo: true, atualizadoEm: AGORA });
  executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 10000 }, caixa, ctx());
});

describe('configurarMinhaLoja', () => {
  it('junta duas definições parciais e repetir o configId não grava de novo', () => {
    configurarMinhaLoja(db, { configId: 'c1', parcial: { balcao: { cartaz: { titulo: 'Peça aqui' } } } }, caixa, ctx());
    const r = configurarMinhaLoja(db, { configId: 'c2', parcial: { balcao: { cartaz: { subtitulo: 'Sem fila' } }, online: { pedidoMinimoCentavos: 2000 } } }, caixa, ctx());
    expect(r.config.balcao.cartaz).toEqual({ titulo: 'Peça aqui', subtitulo: 'Sem fila' });
    expect(r.config.online.pedidoMinimoCentavos).toBe(2000);
    const igual = configurarMinhaLoja(db, { configId: 'c2', parcial: { balcao: { cartaz: { subtitulo: 'Outro' } } } }, caixa, ctx());
    expect(igual.jaExecutado).toBe(true);
    expect(configDaMinhaLoja(db, 'L1').balcao.cartaz.subtitulo).toBe('Sem fila');
    expect(contar('eventos', "tipo = 'minha_loja_configurada'")).toBe(2);
  });

  it('Wi-Fi, horário, aceitar pedidos e entrega pedem o gerente; o resto, o operador', () => {
    const recusado = 'Precisa do PIN de um gerente';
    expect(erro(() => configurarMinhaLoja(db, { configId: 'w1', parcial: { balcao: { wifi: { rede: 'Loja', senha: 'x' } } } }, caixa, ctx()))).toBe(recusado);
    expect(erro(() => configurarMinhaLoja(db, { configId: 'h1', parcial: { balcao: { horario: { 1: { modo: 'fechado' } } } } }, caixa, ctx()))).toBe(recusado);
    expect(erro(() => configurarMinhaLoja(db, { configId: 'a1', parcial: { mesas: { aceitarPedidos: false } } }, caixa, ctx()))).toBe(recusado);
    expect(erro(() => configurarMinhaLoja(db, { configId: 'e1', parcial: { online: { entrega: { raioKm: 3 } } } }, caixa, ctx()))).toBe(recusado);
    expect(contar('eventos', "tipo = 'minha_loja_configurada'")).toBe(0);
    expect(configDaMinhaLoja(db, 'L1').balcao.wifi).toBeNull();

    configurarMinhaLoja(db, { configId: 'w2', parcial: { balcao: { wifi: { rede: 'Loja', senha: 'x' } } } }, caixaGerente, ctx());
    expect(configDaMinhaLoja(db, 'L1').balcao.wifi).toEqual({ rede: 'Loja', senha: 'x' });
    const ev = db.get<{ dados: string }>("SELECT dados FROM eventos WHERE tipo = 'minha_loja_configurada'")!;
    expect(JSON.parse(ev.dados).gerenteId).toBe('gus');
    configurarMinhaLoja(db, { configId: 'o1', parcial: { online: { mostrarEsgotados: false }, lojaOnlineLigada: true } }, caixa, ctx());
    expect(configDaMinhaLoja(db, 'L1')).toMatchObject({ lojaOnlineLigada: true, online: { mostrarEsgotados: false } });
  });

  it('só o caixa configura (o garçom e o cliente não)', () => {
    expect(erro(() => configurarMinhaLoja(db, { configId: 'g1', parcial: { enderecoImpresso: 'Rua A' } }, garcom, ctx()))).toBe('Só o caixa pode fazer isso');
  });
});

describe('horário do balcão no pedido do cliente', () => {
  const fecharQuartas = () => configurarMinhaLoja(db, { configId: 'h', parcial: { balcao: { horario: { 3: { modo: 'fechado' } } } } }, caixaGerente, ctx());

  it('fora do horário recusa o balcão com "Balcão fechado agora" e nada é gravado', () => {
    fecharQuartas();
    expect(erro(() => receber(pedido()))).toBe(MSG_BALCAO_FECHADO);
    expect(MSG_BALCAO_FECHADO).toBe('Balcão fechado agora');
    expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);
    expect(contar('comandos_executados', "id LIKE 'cliente:%'")).toBe(0);
  });

  it('a mesa segue o caixa aberto: o horário do balcão não vale para ela', () => {
    fecharQuartas();
    expect(receber(pedido({ nome: undefined }), { tipo: 'mesa', mesaId: 'm4' }).jaExecutado).toBe(false);
  });

  it('horário que vira a noite: 22h às 02h de sexta vale à 01:00 de sábado, no fuso da loja', () => {
    configurarMinhaLoja(db, {
      configId: 'h', parcial: { balcao: { horario: { 5: { modo: 'horario', inicio: '22:00', fim: '02:00' }, 6: { modo: 'fechado' } } } },
    }, caixaGerente, ctx());
    expect(receber(pedido(), { tipo: 'balcao' }, '2026-12-12T04:00:00Z').jaExecutado).toBe(false); // sáb 01:00 SP
    expect(erro(() => receber(pedido(), { tipo: 'balcao' }, '2026-12-12T05:30:00Z'))).toBe('Balcão fechado agora'); // sáb 02:30 SP
  });

  it('o padrão (dia todo) deixa pedir', () => {
    expect(configDaMinhaLoja(db, 'L1').balcao.horario).toEqual(horarioPadrao());
    expect(receber(pedido()).jaExecutado).toBe(false);
  });
});

describe('QRs das mesas', () => {
  it('trocar pede o gerente, dá 16 bytes base64url a cada mesa ativa e o token antigo deixa de valer', () => {
    const antes = tokensDasMesas(db, 'L1', ctx());
    expect([...antes.keys()]).toEqual(['m4', 'm5']);
    const velho = antes.get('m4')!;
    expect(mesaDoToken(db, 'L1', velho, ctx())).toBe('m4');

    expect(erro(() => trocarTokensMesas(db, { trocaId: 't1' }, caixa, ctx()))).toBe('Precisa do PIN de um gerente');
    expect(tokensDasMesas(db, 'L1', ctx()).get('m4')).toBe(velho);

    trocarTokensMesas(db, { trocaId: 't1' }, caixaGerente, ctx());
    const depois = tokensDasMesas(db, 'L1', ctx());
    for (const t of depois.values()) {
      expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(Buffer.from(t, 'base64url')).toHaveLength(16);
    }
    expect(depois.get('m4')).not.toBe(velho);
    expect(mesaDoToken(db, 'L1', velho, ctx())).toBeNull();
    expect(mesaDoToken(db, 'L1', depois.get('m5')!, ctx())).toBe('m5');

    // repetir a troca não gira de novo
    expect(trocarTokensMesas(db, { trocaId: 't1' }, caixaGerente, ctx()).jaExecutado).toBe(true);
    expect(tokensDasMesas(db, 'L1', ctx()).get('m4')).toBe(depois.get('m4'));
  });

  it('trocar gira também as mesas desativadas: reativada depois, o QR impresso antigo não volta a valer', () => {
    const antigo = tokensDasMesas(db, 'L1', ctx()).get('m5')!;
    salvarMesa(db, { id: 'm5', lojaId: 'L1', numero: 5, nome: null, ativo: false, atualizadoEm: AGORA });
    trocarTokensMesas(db, { trocaId: 't2' }, caixaGerente, ctx());
    salvarMesa(db, { id: 'm5', lojaId: 'L1', numero: 5, nome: null, ativo: true, atualizadoEm: AGORA });
    const novo = tokensDasMesas(db, 'L1', ctx()).get('m5')!;
    expect(novo).not.toBe(antigo);
    expect(mesaDoToken(db, 'L1', antigo, ctx())).toBeNull();
    expect(mesaDoToken(db, 'L1', novo, ctx())).toBe('m5');
  });

  it('o evento de mesa nova usa o relógio e o aparelho do contexto', () => {
    tokensDasMesas(db, 'L1', ctx('2026-12-09T22:00:00Z'));
    const e = db.get<{ criado_em: string; aparelho: string }>("SELECT criado_em, aparelho FROM eventos WHERE tipo = 'tokens_mesas_definidos'")!;
    expect(e).toEqual({ criado_em: '2026-12-09T22:00:00Z', aparelho: 'caixa-1' });
  });

  it('mesa nova ganha um token na leitura (sem trocar os outros); mesa desativada sai; lixo não vale', () => {
    const antes = tokensDasMesas(db, 'L1', ctx());
    salvarMesa(db, { id: 'm6', lojaId: 'L1', numero: 6, nome: null, ativo: true, atualizadoEm: AGORA });
    const depois = tokensDasMesas(db, 'L1', ctx());
    expect(depois.get('m4')).toBe(antes.get('m4'));
    expect(depois.get('m6')).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(tokensDasMesas(db, 'L1', ctx()).get('m6')).toBe(depois.get('m6'));
    salvarMesa(db, { id: 'm5', lojaId: 'L1', numero: 5, nome: null, ativo: false, atualizadoEm: AGORA });
    expect(mesaDoToken(db, 'L1', antes.get('m5')!, ctx())).toBeNull();
    for (const ruim of ['', 'x', 'a'.repeat(200), undefined as unknown as string]) expect(mesaDoToken(db, 'L1', ruim, ctx())).toBeNull();
  });
});

describe('visibilidade no cardápio', () => {
  const nomes = () => cardapioPublico(db, 'L1', 'balcao', AGORA).departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos.map((p) => p.id)));

  it('o produto desligado no balcão sai do cardápio e não pode ser pedido (balcão nem mesa); religar traz de volta; vale a última', () => {
    expect(nomes().sort()).toEqual(['p-batata', 'p-cerveja']);
    definirVisibilidade(db, { visId: 'v1', produtoId: 'p-batata', balcao: false }, caixa, ctx());
    expect(nomes()).toEqual(['p-cerveja']);
    const p = repo.buscarProduto(db, 'L1', 'p-batata')!;
    expect(noCardapioDoBalcao(db, 'L1', p)).toBe(false);
    expect(noCardapioDaMesa(db, 'L1', p)).toBe(false);
    expect(erro(() => receber(pedido()))).toBe('Batata frita não está no cardápio');
    expect(erro(() => receber(pedido({ nome: undefined }), { tipo: 'mesa', mesaId: 'm4' }))).toBe('Batata frita não está no cardápio');
    expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);

    definirVisibilidade(db, { visId: 'v2', produtoId: 'p-batata', balcao: true }, caixa, ctx());
    expect(nomes().sort()).toEqual(['p-batata', 'p-cerveja']);
    expect(receber(pedido()).jaExecutado).toBe(false);
  });

  it('"online" é separado do balcão, repetir o visId não grava de novo e produto inexistente é recusado', () => {
    definirVisibilidade(db, { visId: 'v1', produtoId: 'p-batata', online: false }, caixa, ctx());
    expect(nomes()).toContain('p-batata');
    expect(definirVisibilidade(db, { visId: 'v1', produtoId: 'p-batata', online: true }, caixa, ctx()).jaExecutado).toBe(true);
    expect(erro(() => definirVisibilidade(db, { visId: 'v9', produtoId: 'nao-tem', balcao: false }, caixa, ctx()))).toBe('Produto não encontrado');
    expect(erro(() => definirVisibilidade(db, { visId: 'v8', produtoId: 'p-batata' }, caixa, ctx()))).toBe('Confira o cardápio');
    expect(erro(() => definirVisibilidade(db, { visId: 'v7', produtoId: 'p-batata', balcao: false }, garcom, ctx()))).toBe('Só o caixa pode fazer isso');
  });
});

describe('cardapioPublico', () => {
  const todos = () => cardapioPublico(db, 'L1', 'balcao', AGORA);
  const lista = () => todos().departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos));

  it('produto por peso nunca aparece; inativo também não', () => {
    repo.salvarProduto(db, produto({ id: 'p-peso', nome: 'Churrasco', categoria: 'Peso', ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 7, balancaId: null } } }));
    repo.salvarProduto(db, produto({ id: 'p-off', nome: 'Antigo', ativo: false }));
    expect(lista().map((p) => p.id).sort()).toEqual(['p-batata', 'p-cerveja']);
  });

  it('sem custo, sem saldo, sem receita: nenhuma chave suspeita e nenhum número do estoque no JSON', () => {
    repo.salvarProduto(db, produto({
      id: 'p-pizza', nome: 'Pizza', categoria: 'Pizzas', precoCentavos: 4000,
      ficha: {
        fixos: [{ insumoId: 'batata', quantidade: 123 }], removiveis: ['batata'],
        grupos: [{ id: 'tam', nome: 'Tamanho', min: 1, max: 1, opcoes: [{ id: 'g', nome: 'Grande', componentes: [{ insumoId: 'cerveja', quantidade: 987 }], acrescimoCentavos: 500 }] }],
      },
    }));
    const json = JSON.stringify(todos());
    const chaves = [...json.matchAll(/"([^"]+)":/g)].map((m) => m[1]!);
    expect(chaves.filter((k) => /custo|saldo|estoque|margem|receita|fixos|insumos|quantidadeBase|atualizadoEm|codigo|faixas|lojaId/i.test(k))).toEqual([]);
    expect(json).not.toMatch(/7777|4242|987|123\b/);
    const pizza = lista().find((p) => p.id === 'p-pizza')!;
    expect(pizza.escolhas?.grupos[0]?.opcoes[0]).toEqual({ id: 'g', nome: 'Grande', acrescimoCentavos: 500 });
    expect(pizza.escolhas?.removiveis).toEqual([{ insumoId: 'batata', nome: 'Batata' }]);
  });

  it('promoção só se vale agora, Leve N com o rótulo, foto pelo evento e a ordem da lista de Categorias', () => {
    repo.salvarProduto(db, produto({ id: 'p-cerveja', promocao: { precoCentavos: 600, inicio: '2026-12-09T00:00:00Z', fim: '2026-12-10T00:00:00Z' } }));
    repo.salvarProduto(db, produto({ id: 'p-fora', nome: 'Fora', categoria: 'Bar', promocao: { precoCentavos: 1, inicio: '2026-12-20T00:00:00Z', fim: '2026-12-21T00:00:00Z' } }));
    repo.salvarRegraLeveN(db, {
      id: 'r1', lojaId: 'L1', nome: 'Cerveja 3', categorias: ['Bar'], produtos: [], n: 3, precoGrupoCentavos: 2000, acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: AGORA,
    });
    registrarFotoTrocada(db, { fotoId: 'f1', produtoId: 'p-cerveja', removida: false }, caixa, ctx());
    const p = (id: string) => lista().find((x) => x.id === id)!;
    expect(p('p-cerveja')).toMatchObject({ promocao: { precoCentavos: 600 }, leveN: 'Leve 3 por R$ 20', temFoto: true, esgotado: false });
    expect(p('p-fora').promocao).toBeNull();
    expect(p('p-batata')).toMatchObject({ leveN: null, temFoto: false });
    registrarFotoTrocada(db, { fotoId: 'f2', produtoId: 'p-cerveja', removida: true }, caixa, ctx());
    expect(p('p-cerveja').temFoto).toBe(false);

    organizarCategorias(db, { orgId: 'o1', departamentos: [{ nome: 'Comida', categorias: ['Porções'] }, { nome: 'Bebida', categorias: ['Bar'] }], vazias: [] }, caixa, ctx());
    expect(todos().departamentos.map((d) => [d.nome, d.categorias.map((c) => c.nome)])).toEqual([['Comida', ['Porções']], ['Bebida', ['Bar']]]);
  });

  it('esgotado pela regra do PDV (insumo controlado); "Mostrar esgotados" desligado tira o esgotado', () => {
    repo.inserirMovimentos(db, [{ id: 'zera', lojaId: 'L1', insumoId: 'cerveja', parte: 'principal', quantidade: -4242, tipo: 'perda', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA }]);
    expect(lista().find((p) => p.id === 'p-cerveja')?.esgotado).toBe(true);
    expect(lista().find((p) => p.id === 'p-batata')?.esgotado).toBe(false);
    configurarMinhaLoja(db, { configId: 'e', parcial: { balcao: { mostrarEsgotados: false } } }, caixa, ctx());
    expect(lista().map((p) => p.id)).toEqual(['p-batata']);
  });

  it('o cardápio do celular segue o "Mostrar esgotados" do balcão, não o do online', () => {
    repo.inserirMovimentos(db, [{ id: 'zera2', lojaId: 'L1', insumoId: 'cerveja', parte: 'principal', quantidade: -4242, tipo: 'perda', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA }]);
    configurarMinhaLoja(db, { configId: 'b', parcial: { balcao: { mostrarEsgotados: false }, online: { mostrarEsgotados: true } } }, caixa, ctx());
    expect(lista().map((p) => p.id)).toEqual(['p-batata']);
    configurarMinhaLoja(db, { configId: 'c', parcial: { balcao: { mostrarEsgotados: true }, online: { mostrarEsgotados: false } } }, caixa, ctx());
    expect(lista().find((p) => p.id === 'p-cerveja')?.esgotado).toBe(true);
  });

  it('canal online: segue a visibilidade e o "Mostrar esgotados" do online, não os do balcão', () => {
    const online = () => cardapioPublico(db, 'L1', 'online', AGORA).departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos));
    definirVisibilidade(db, { visId: 'o1', produtoId: 'p-batata', online: false }, caixa, ctx());
    definirVisibilidade(db, { visId: 'o2', produtoId: 'p-cerveja', balcao: false }, caixa, ctx());
    expect(online().map((p) => p.id)).toEqual(['p-cerveja']);
    expect(lista().map((p) => p.id)).toEqual(['p-batata']);
    repo.inserirMovimentos(db, [{ id: 'zera3', lojaId: 'L1', insumoId: 'cerveja', parte: 'principal', quantidade: -4242, tipo: 'perda', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA }]);
    configurarMinhaLoja(db, { configId: 'oe', parcial: { balcao: { mostrarEsgotados: true }, online: { mostrarEsgotados: false } } }, caixa, ctx());
    expect(online()).toEqual([]);
    configurarMinhaLoja(db, { configId: 'oe2', parcial: { online: { mostrarEsgotados: true } } }, caixa, ctx());
    expect(online().map((p) => [p.id, p.esgotado])).toEqual([['p-cerveja', true]]);
  });

  it('combo: os produtos de dentro vêm em `componentes` quando o cardápio não os lista', () => {
    definirVisibilidade(db, { visId: 'v', produtoId: 'p-cerveja', balcao: false }, caixa, ctx());
    repo.salvarProduto(db, produto({
      id: 'p-combo', nome: 'Combo', categoria: 'Combos', precoCentavos: 3500, ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 'p-batata', quantidade: 1 }, { produtoId: 'p-cerveja', quantidade: 2 }], utensilios: [] },
    }));
    const c = todos();
    expect(c.componentes.map((x) => x.id)).toEqual(['p-cerveja']);
    expect(lista().find((p) => p.id === 'p-combo')?.escolhas?.combo?.componentes).toEqual([{ produtoId: 'p-batata', quantidade: 1 }, { produtoId: 'p-cerveja', quantidade: 2 }]);
  });
});

describe('combinação e combo no cardápio', () => {
  const lista = () => cardapioPublico(db, 'L1', 'balcao', AGORA);
  const ids = () => lista().departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos.map((p) => p.id)));
  const sabor = (id: string, preco: number, over: Partial<Produto> = {}) => {
    repo.salvarInsumo(db, insumo({ id: `i-${id}`, nome: id }));
    repo.inserirMovimentos(db, [{ id: `e-${id}`, lojaId: 'L1', insumoId: `i-${id}`, parte: 'principal', quantidade: 5, tipo: 'entrada', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA }]);
    repo.salvarProduto(db, produto({ id, nome: id, categoria: 'Sabores', precoCentavos: preco, codigo: null, ficha: { fixos: [{ insumoId: `i-${id}`, quantidade: 1 }], grupos: [] }, ...over }));
  };
  const zerar = (id: string) => repo.inserirMovimentos(db, [{ id: `z-${id}`, lojaId: 'L1', insumoId: `i-${id}`, parte: 'principal', quantidade: -5, tipo: 'perda', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA }]);
  const meio = (partes: 2 | 3 = 2) => repo.salvarProduto(db, produto({
    id: 'p-meio', nome: 'Meio a meio', categoria: 'Pizzas', precoCentavos: 0, codigo: null,
    ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Sabores'], partes, preco: 'mais_cara', utensilios: [] } },
  }));
  const meioNoCardapio = () => lista().departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos)).find((p) => p.id === 'p-meio')!;
  const pedirMeio = (sabores: string[]) => receber(pedido({ itens: [{ produtoId: 'p-meio', quantidade: 1, sabores }], totalVistoCentavos: 9000 }));

  beforeEach(() => { sabor('s1', 2000); sabor('s2', 2500); sabor('s3', 3000); meio(); });

  it('o sabor desligado no balcão ou inativo sai do cardápio e dos componentes', () => {
    expect(ids()).toEqual(expect.arrayContaining(['s1', 's2', 's3']));
    definirVisibilidade(db, { visId: 'v', produtoId: 's3', balcao: false }, caixa, ctx());
    repo.salvarProduto(db, produto({ id: 's2', nome: 's2', categoria: 'Sabores', ativo: false, ficha: { fixos: [], grupos: [] } }));
    const c = lista();
    expect(ids()).not.toContain('s3');
    expect(ids()).not.toContain('s2');
    expect(c.componentes.map((x) => x.id)).not.toContain('s3');
    expect(c.componentes.map((x) => x.id)).not.toContain('s2');
    // sobrou um só sabor para duas partes: o meio a meio esgota
    expect(meioNoCardapio().esgotado).toBe(true);
  });

  it('sabor esgotado: marcado quando "Mostrar esgotados" está ligado, fora quando desligado; faltando sabores o produto esgota', () => {
    zerar('s3');
    expect(lista().departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos)).find((p) => p.id === 's3')?.esgotado).toBe(true);
    expect(meioNoCardapio().esgotado).toBe(false); // s1 e s2 bastam para duas partes
    zerar('s2');
    expect(meioNoCardapio().esgotado).toBe(true); // só o s1 sobrou
    configurarMinhaLoja(db, { configId: 'e', parcial: { balcao: { mostrarEsgotados: false } } }, caixa, ctx());
    expect(ids()).toContain('s1');
    expect(ids()).not.toContain('s2');
    expect(ids()).not.toContain('s3');
    expect(ids()).not.toContain('p-meio');
  });

  it('o combo leva as partes fixas mesmo desligadas ou inativas, sem listá-las à venda; sem estoque de uma parte o combo esgota', () => {
    definirVisibilidade(db, { visId: 'v', produtoId: 's1', balcao: false }, caixa, ctx());
    repo.salvarProduto(db, produto({ id: 's2', nome: 's2', categoria: 'Sabores', ativo: false, ficha: { fixos: [{ insumoId: 'i-s2', quantidade: 1 }], grupos: [] } }));
    repo.salvarProduto(db, produto({
      id: 'p-combo', nome: 'Combo', categoria: 'Combos', precoCentavos: 4000, codigo: null, ficha: { fixos: [], grupos: [] },
      combo: { componentes: [{ produtoId: 's1', quantidade: 1 }, { produtoId: 's2', quantidade: 1 }], utensilios: [] },
    }));
    const c = lista();
    expect(ids()).toContain('p-combo');
    expect(ids()).not.toContain('s1');
    expect(c.componentes.map((x) => x.id).sort()).toEqual(['s1', 's2']);
    expect(c.departamentos.flatMap((d) => d.categorias.flatMap((x) => x.produtos)).find((p) => p.id === 'p-combo')?.esgotado).toBe(false);
    zerar('s1');
    expect(lista().departamentos.flatMap((d) => d.categorias.flatMap((x) => x.produtos)).find((p) => p.id === 'p-combo')?.esgotado).toBe(true);
  });

  it('pedir meio a meio com sabor desligado ou inativo é recusado, e nada é gravado', () => {
    definirVisibilidade(db, { visId: 'v', produtoId: 's3', balcao: false }, caixa, ctx());
    expect(erro(() => pedirMeio(['s1', 's3']))).toBe('s3 não está no cardápio');
    repo.salvarProduto(db, produto({ id: 's2', nome: 's2', categoria: 'Sabores', ativo: false, ficha: { fixos: [], grupos: [] } }));
    expect(erro(() => pedirMeio(['s1', 's2']))).toBe('s2 não está no cardápio');
    expect(erro(() => pedirMeio(['s1', 'nao-existe']))).toBe('Este produto não está no cardápio');
    expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);
  });

  it('pedir meio a meio com sabor esgotado é recusado ("X acabou"), e o mesmo vale para a mesa', () => {
    zerar('s3');
    expect(erro(() => pedirMeio(['s1', 's3']))).toBe('s3 acabou: tire da sacola');
    expect(erro(() => receber(pedido({ nome: undefined, itens: [{ produtoId: 'p-meio', quantidade: 1, sabores: ['s3', 's1'] }], totalVistoCentavos: 9000 }), { tipo: 'mesa', mesaId: 'm4' }))).toBe('s3 acabou: tire da sacola');
    expect(contar('eventos', "tipo IN ('comanda_aberta', 'itens_lancados')")).toBe(0);
    expect(pedirMeio(['s1', 's2']).jaExecutado).toBe(false);
  });
});

describe('categorias', () => {
  it('as dos produtos entram sozinhas em "Outros departamentos"; organizar manda na ordem; vazias contam', () => {
    expect(categoriasDaLoja(db, 'L1')).toEqual({
      departamentos: [{ nome: 'Outros departamentos', categorias: [{ nome: 'Bar', produtos: 1 }, { nome: 'Porções', produtos: 1 }] }], vazias: 0,
    });
    organizarCategorias(db, { orgId: 'o1', departamentos: [{ nome: 'Comida', categorias: ['Porções'] }], vazias: ['Sobremesas'] }, caixa, ctx());
    const r = categoriasDaLoja(db, 'L1');
    expect(r.departamentos).toEqual([
      { nome: 'Comida', categorias: [{ nome: 'Porções', produtos: 1 }] },
      { nome: 'Outros departamentos', categorias: [{ nome: 'Bar', produtos: 1 }, { nome: 'Sobremesas', produtos: 0 }] },
    ]);
    expect(r.vazias).toBe(1);
    expect(organizarCategorias(db, { orgId: 'o1', departamentos: [], vazias: [] }, caixa, ctx()).jaExecutado).toBe(true);
    expect(erro(() => organizarCategorias(db, { orgId: 'o2', departamentos: [{ nome: '', categorias: [] }], vazias: [] }, caixa, ctx()))).toBe('Confira os departamentos e as categorias');
  });

  it('renomear muda a categoria de todos os produtos (e onde o nome é guardado) e repetir o comandoId não faz nada', () => {
    repo.salvarProduto(db, produto({ id: 'p-heineken', nome: 'Heineken', categoria: 'Bar' }));
    repo.salvarProduto(db, produto({
      id: 'p-meio', nome: 'Meio a meio', categoria: 'Pizzas', ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Bar'], partes: 2, preco: 'mais_cara', utensilios: [] } },
    }));
    repo.salvarRegraLeveN(db, { id: 'r1', lojaId: 'L1', nome: 'Bar 3', categorias: ['Bar'], produtos: [], n: 3, precoGrupoCentavos: 2000, acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: AGORA });
    definirCategoriasCozinha(db, 'L1', ['Bar', 'Porções']);
    organizarCategorias(db, { orgId: 'o1', departamentos: [{ nome: 'Bebidas', categorias: ['Bar'] }], vazias: [] }, caixa, ctx());

    const r = renomearCategoria(db, { de: 'Bar', para: ' Bebidas  geladas ', comandoId: 'rn1' }, caixa, ctx('2026-12-09T21:00:00Z'));
    expect(r).toEqual({ produtos: 2, jaExecutado: false });
    const cat = (id: string) => repo.buscarProduto(db, 'L1', id)!.categoria;
    expect([cat('p-cerveja'), cat('p-heineken'), cat('p-batata')]).toEqual(['Bebidas geladas', 'Bebidas geladas', 'Porções']);
    expect(repo.buscarProduto(db, 'L1', 'p-cerveja')!.atualizadoEm).toBe('2026-12-09T21:00:00Z');
    expect(repo.buscarProduto(db, 'L1', 'p-meio')!.ficha.combinacao!.categorias).toEqual(['Bebidas geladas']);
    expect(repo.listarRegrasLeveN(db, 'L1')[0]!.categorias).toEqual(['Bebidas geladas']);
    expect(categoriasCozinha(db, 'L1')).toEqual(['Bebidas geladas', 'Porções']);
    expect(categoriasDaLoja(db, 'L1').departamentos[0]).toEqual({ nome: 'Bebidas', categorias: [{ nome: 'Bebidas geladas', produtos: 2 }] });

    expect(renomearCategoria(db, { de: 'Bar', para: 'Outra', comandoId: 'rn1' }, caixa, ctx()).jaExecutado).toBe(true);
    expect(cat('p-cerveja')).toBe('Bebidas geladas');
    expect(erro(() => renomearCategoria(db, { de: 'Bar', para: 'X', comandoId: 'rn2' }, caixa, ctx()))).toBe('Categoria não encontrada');
    expect(erro(() => renomearCategoria(db, { de: 'Porções', para: '  ', comandoId: 'rn3' }, caixa, ctx()))).toBe('Dê um nome de 1 a 40 letras');
  });

  it('renomear para uma categoria que já existe junta as duas', () => {
    renomearCategoria(db, { de: 'Bar', para: 'Porções', comandoId: 'rn1' }, caixa, ctx());
    expect(categoriasDaLoja(db, 'L1').departamentos[0]!.categorias).toEqual([{ nome: 'Porções', produtos: 2 }]);
  });

  it('apagar categoria com produto recusa; vazia, só o gerente', () => {
    expect(erro(() => apagarCategoria(db, { categoria: 'Bar', comandoId: 'a1' }, caixaGerente, ctx()))).toBe('Só dá para apagar a categoria vazia');
    organizarCategorias(db, { orgId: 'o1', departamentos: [{ nome: 'Doces', categorias: ['Sobremesas'] }], vazias: ['Sobremesas', 'Lanches'] }, caixa, ctx());
    expect(categoriasDaLoja(db, 'L1').vazias).toBe(2);
    expect(erro(() => apagarCategoria(db, { categoria: 'Sobremesas', comandoId: 'a2' }, caixa, ctx()))).toBe('Precisa do PIN de um gerente');
    apagarCategoria(db, { categoria: 'Sobremesas', comandoId: 'a3' }, caixaGerente, ctx());
    const r = categoriasDaLoja(db, 'L1');
    expect(r.vazias).toBe(1);
    expect(JSON.stringify(r)).not.toContain('Sobremesas');
    expect(apagarCategoria(db, { categoria: 'Sobremesas', comandoId: 'a3' }, caixaGerente, ctx()).jaExecutado).toBe(true);
  });
});

describe('desempenhoBalcao', () => {
  const de = '2026-12-09T03:00:00.000Z';
  const ate = '2026-12-10T03:00:00.000Z';
  const retirar = (comandaId: string, valor: number, pg: string) => {
    exec({ tipo: 'pagar', comandaId, pagamentoId: pg, forma: 'pix', valorCentavos: valor, recebidoCentavos: null, itens: [] });
    exec({ tipo: 'fechar', comandaId });
  };

  it('um pedido do QR do balcão retirado, um aberto e um da mesa; comanda do caixa não conta', () => {
    const a = receber(pedido({ nome: 'Ana' })); // 3000, retirado
    receber(pedido({ nome: 'Beto', itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 })); // aberto
    const m = receber(pedido({ nome: undefined, itens: [{ produtoId: 'p-batata', quantidade: 2 }], totalVistoCentavos: 6000 }), { tipo: 'mesa', mesaId: 'm4' });
    exec({ tipo: 'abrir', comandaId: 'c-caixa', mesaId: null, cartao: 7 });
    exec({ tipo: 'lancar', comandaId: 'c-caixa', loteId: 'lote-caixa', itens: [{ id: 'i-caixa', produtoId: 'p-batata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    retirar(a.comandaId, 3000, 'pg1');
    retirar(m.comandaId, 6000, 'pg2');
    retirar('c-caixa', 3000, 'pg3');

    expect(pedidosBalcaoAbertos(db, 'L1')).toBe(1);
    const d = desempenhoBalcao(db, 'L1', de, ate);
    expect(d).toMatchObject({ pedidos: 2, retirados: 1, faturamentoCentavos: 3000, ticketCentavos: 3000, mesas: { pedidos: 1, centavos: 6000 } });
    expect(d.porDia).toEqual([{ dia: '2026-12-09', pedidos: 2, centavos: 3000 }]);
    // outro período: nada
    expect(desempenhoBalcao(db, 'L1', '2026-12-01T03:00:00.000Z', '2026-12-02T03:00:00.000Z')).toMatchObject({ pedidos: 0, retirados: 0, ticketCentavos: null, mesas: { pedidos: 0, centavos: 0 } });
  });

  it('mesas contam o lote do QR, mesmo na comanda que o garçom abriu; lote do garçom na comanda do QR não conta', () => {
    // m5: o garçom abre e lança 1 cerveja; o cliente pede 1 batata pelo QR (3000)
    exec({ tipo: 'abrir', comandaId: 'c-m5', mesaId: 'm5', cartao: null });
    exec({ tipo: 'lancar', comandaId: 'c-m5', loteId: 'lote-gar', itens: [{ id: 'i-gar', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    const qr5 = receber(pedido({ nome: undefined, itens: [{ produtoId: 'p-batata', quantidade: 1 }], totalVistoCentavos: 3000 }), { tipo: 'mesa', mesaId: 'm5' });
    expect(qr5.comandaId).toBe('c-m5');
    retirar('c-m5', 3800, 'pg5');
    // m4: o QR abre com 1 cerveja (800); o garçom lança 1 batata (3000) que não conta
    const qr4 = receber(pedido({ nome: undefined, itens: [{ produtoId: 'p-cerveja', quantidade: 1 }], totalVistoCentavos: 800 }), { tipo: 'mesa', mesaId: 'm4' });
    exec({ tipo: 'lancar', comandaId: qr4.comandaId, loteId: 'lote-gar4', itens: [{ id: 'i-gar4', produtoId: 'p-batata', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    retirar(qr4.comandaId, 3800, 'pg4');
    expect(desempenhoBalcao(db, 'L1', de, ate).mesas).toEqual({ pedidos: 2, centavos: 3000 + 800 });
  });
});
