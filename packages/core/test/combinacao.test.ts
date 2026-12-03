import { describe, expect, it } from 'vitest';
import {
  calcularBaixa, calcularBaixaCombinacao, calcularConta, decidir, estadoComanda, montarFichaFabricoNaHora, MSG_SABORES,
  precoDaCombinacao, precoMinimoDaCombinacao, receitaDoSabor, saboresPossiveis, retratoDe, textoDosSabores, textosDosSabores,
} from '../src';
import type {
  Autor, Combinacao, Comando, Contexto, EstadoComanda, Evento, Insumo, ItemComanda, ItemLancado, ItemLancadoEntrada, Pessoa,
  Produto, Situacao,
} from '../src';

const T = '2026-01-02T00:00:00Z';
const ins = (id: string, unidade: Insumo['unidade'] = 'g'): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade, tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: T,
});
const insumos = new Map([
  ins('batata'), ins('oleo', 'ml'), ins('calabresa'), ins('cebola'), ins('caixinha', 'un'), ins('garfo', 'un'),
  ins('cheddar'), ins('pote', 'un'), ins('mandioca'),
].map((i) => [i.id, i]));

const prod = (id: string, extra: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'L1', nome: id, categoria: 'Porções', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: T, ...extra,
});
const batata = prod('batata', { nome: 'Batata', precoCentavos: 3000,
  ficha: { fixos: [{ insumoId: 'batata', quantidade: 400 }, { insumoId: 'oleo', quantidade: 50 }], grupos: [] } });
const calabresa = prod('calabresa', { nome: 'Calabresa', precoCentavos: 3500,
  ficha: { fixos: [{ insumoId: 'calabresa', quantidade: 300 }, { insumoId: 'cebola', quantidade: 100 }], grupos: [] } });
// sabor do Fabrico na hora com um tamanho só: a embalagem (pote) é o último fixo e não sai na combinação
const mandioca = prod('mandioca', { nome: 'Mandioca', ...(() => {
  const { ficha, precoCentavos } = montarFichaFabricoNaHora({
    unidade: 'g', quantidadeUnidade: 500, receita: [{ insumoId: 'mandioca', quantidade: 500 }], removiveis: [],
    tamanhos: [{ nome: 'Porção', quantidade: 500, embalagem: { insumoId: 'pote', quantidade: 1 }, precoCentavos: 2800 }],
    adicionais: [{ nome: 'Cheddar', componentes: [{ insumoId: 'cheddar', quantidade: 40 }], precoCentavos: 500 }],
  });
  return { ficha, precoCentavos };
})() });
const cerveja = prod('cerveja', { nome: 'Cerveja', categoria: 'Bebidas', precoCentavos: 800 });
const inativo = prod('inativo', { nome: 'Inativo', ativo: false });
const comboPorcao = prod('combo-porcao', { nome: 'Combo', combo: { componentes: [{ produtoId: 'batata', quantidade: 2 }], utensilios: [] } });

const combinacao: Combinacao = { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: ['garfo'] };
const meioAMeio = prod('meio', {
  nome: 'Meio a meio', categoria: 'Combinações', precoCentavos: 0,
  ficha: {
    fixos: [{ insumoId: 'caixinha', quantidade: 1 }, { insumoId: 'garfo', quantidade: 1 }],
    grupos: [{ id: 'op', nome: 'Opcionais', min: 0, max: 1, opcoes: [
      { id: 'cheddar', nome: 'Cheddar', componentes: [{ insumoId: 'cheddar', quantidade: 30 }], acrescimoCentavos: 500 },
    ] }],
    combinacao,
  },
});
const outraCombinacao = prod('outra', { ficha: { fixos: [], grupos: [], combinacao } });
const produtos = new Map([batata, calabresa, mandioca, cerveja, inativo, comboPorcao, meioAMeio, outraCombinacao].map((p) => [p.id, p]));

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: T, novoId: () => `m${++n}` });
const porInsumo = (ms: { insumoId: string; quantidade: number }[]) => {
  const soma: Record<string, number> = {};
  for (const m of ms) soma[m.insumoId] = (soma[m.insumoId] ?? 0) + m.quantidade;
  return soma;
};

describe('textoDosSabores', () => {
  it('½, ⅓ e ¼ antes de cada nome, juntados por +', () => {
    expect(textoDosSabores(2, ['Batata', 'Calabresa'])).toBe('½ Batata + ½ Calabresa');
    expect(textoDosSabores(3, ['A', 'B', 'C'])).toBe('⅓ A + ⅓ B + ⅓ C');
    expect(textoDosSabores(4, ['A', 'B', 'C', 'D'])).toBe('¼ A + ¼ B + ¼ C + ¼ D');
  });
  it('um texto por unidade, pelos nomes dos produtos', () => {
    expect(textosDosSabores(['batata', 'calabresa', 'calabresa', 'mandioca'], 2, produtos))
      .toEqual(['½ Batata + ½ Calabresa', '½ Calabresa + ½ Mandioca']);
    expect(textosDosSabores(undefined, 2, produtos)).toEqual([]);
  });
});

describe('receitaDoSabor', () => {
  it('são os fixos do sabor', () => {
    expect(receitaDoSabor(batata)).toEqual(batata.ficha.fixos);
  });
  it('Fabrico na hora com um tamanho e embalagem: a embalagem (último fixo) fica de fora; grupos também', () => {
    expect(receitaDoSabor(mandioca)).toEqual([{ insumoId: 'mandioca', quantidade: 500 }]);
  });
  it('Fabrico na hora com vários tamanhos: a embalagem está no grupo, os fixos inteiros são a receita', () => {
    const { ficha } = montarFichaFabricoNaHora({
      unidade: 'g', quantidadeUnidade: 500, receita: [{ insumoId: 'mandioca', quantidade: 500 }], removiveis: [],
      tamanhos: [
        { nome: 'P', quantidade: 500, embalagem: { insumoId: 'pote', quantidade: 1 }, precoCentavos: 2800 },
        { nome: 'G', quantidade: 800, embalagem: { insumoId: 'pote', quantidade: 1 }, precoCentavos: 3800 },
      ],
      adicionais: [],
    });
    expect(receitaDoSabor(prod('x', { ficha }))).toEqual([{ insumoId: 'mandioca', quantidade: 500 }]);
  });
});

describe('Review Focus 1: baixa da combinação', () => {
  it('2 partes: metade de cada receita, a embalagem e o utensílio da combinação', () => {
    const r = calcularBaixaCombinacao(
      { produto: meioAMeio, quantidade: 1, escolhas: {}, sabores: ['batata', 'calabresa'] },
      produtos, insumos, new Map(), 'i1', ctx(),
    );
    expect(porInsumo(r.movimentos)).toEqual({ caixinha: -1, garfo: -1, batata: -200, oleo: -25, calabresa: -150, cebola: -50 });
    expect(r.movimentos.every((m) => m.tipo === 'venda' && m.referencia === 'i1')).toBe(true);
  });
  it('sabor do Fabrico na hora: a embalagem dele não sai; o opcional da combinação sai por unidade', () => {
    const r = calcularBaixaCombinacao(
      { produto: meioAMeio, quantidade: 2, escolhas: { op: ['cheddar'] }, sabores: ['batata', 'mandioca', 'calabresa', 'mandioca'] },
      produtos, insumos, new Map(), 'i1', ctx(),
    );
    expect(porInsumo(r.movimentos)).toEqual({
      caixinha: -2, garfo: -2, cheddar: -60, batata: -200, oleo: -25, mandioca: -500, calabresa: -150, cebola: -50,
    });
  });
  it('3 partes: um terço de cada', () => {
    const tres = { ...meioAMeio, ficha: { ...meioAMeio.ficha, combinacao: { ...combinacao, partes: 3 as const } } };
    const r = calcularBaixaCombinacao(
      { produto: tres, quantidade: 1, escolhas: {}, sabores: ['batata', 'calabresa', 'mandioca'] },
      produtos, insumos, new Map(), 'i1', ctx(),
    );
    expect(porInsumo(r.movimentos)).toMatchObject({ calabresa: -100, mandioca: -500 / 3 });
  });
  it('estoque negativo só avisa', () => {
    const r = calcularBaixaCombinacao(
      { produto: meioAMeio, quantidade: 1, escolhas: {}, sabores: ['batata', 'calabresa'] },
      produtos, insumos, new Map(), 'i1', ctx(),
    );
    expect(r.avisos).toContainEqual({ tipo: 'estoque_negativo', insumoId: 'batata' });
  });
});

describe('Review Focus 2: preço', () => {
  it('a parte mais cara e a média (meio centavo arredonda para cima)', () => {
    expect(precoDaCombinacao(combinacao, [batata, calabresa])).toBe(3500);
    expect(precoDaCombinacao({ ...combinacao, preco: 'media' }, [batata, calabresa])).toBe(3250);
    const p = (c: number) => prod(`p${c}`, { precoCentavos: c });
    expect(precoDaCombinacao({ ...combinacao, partes: 3, preco: 'media' }, [p(1000), p(1000), p(1001)])).toBe(1000);
    expect(precoDaCombinacao({ ...combinacao, preco: 'media' }, [p(1000), p(1001)])).toBe(1001);
  });
  it('a promoção do sabor não entra (preço de balcão)', () => {
    const emPromocao = { ...calabresa, promocao: { precoCentavos: 100, inicio: '2026-01-01T00:00:00Z', fim: '2027-01-01T00:00:00Z' } };
    expect(precoDaCombinacao(combinacao, [batata, emPromocao])).toBe(3500);
  });
  it('o retrato guarda o preço base de cada unidade; a promoção da combinação não entra', () => {
    const comPromo = { ...meioAMeio, promocao: { precoCentavos: 1, inicio: '2026-01-01T00:00:00Z', fim: '2027-01-01T00:00:00Z' } };
    const r = retratoDe(comPromo, { op: ['cheddar'] }, null, produtos, T, ['batata', 'mandioca', 'calabresa', 'batata']);
    expect(r).toMatchObject({ precosBasePorUnidadeCentavos: [3000, 3500], acrescimoCentavos: 500, promocao: null });
  });
});

const pessoa: Pessoa = { id: 'u1', lojaId: 'L1', nome: 'u1', gerente: false, ativo: true, atualizadoEm: '' };
const caixa: Autor = { pessoa, gerente: null, origem: 'caixa', aparelho: 'pc' };
const comanda = (id: string, itens: ItemComanda[] = []): EstadoComanda => ({
  id, mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1', fechadaNaSessao: null,
  nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [],
});
const situacao = (comandas: EstadoComanda[] = [comanda('C1')]): Situacao => ({
  comandas: new Map(comandas.map((c) => [c.id, c])), abertasPorCartao: new Map(), mesas: new Map(), produtos,
  sessaoAberta: 'S1', itensImpressos: new Set(), itensExistentes: new Set(), regras: [], descontoMaximoPercentual: 0,
});
const entrada = (extra: Partial<ItemLancadoEntrada> = {}): ItemLancadoEntrada => ({
  id: 'i1', produtoId: 'meio', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...extra,
});
const lancar = (itens: ItemLancadoEntrada[], s = situacao()) =>
  decidir({ tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens } as Comando, s, caixa, ctx());
const lancados = (itens: ItemLancadoEntrada[]): ItemLancado[] => {
  const [e] = lancar(itens) as [Evento];
  if (e.tipo !== 'itens_lancados') throw new Error(e.tipo);
  return e.itens;
};
const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};
const abertura = (id: string): Evento => ({
  id: `a${id}`, lojaId: 'L1', comandaId: id, sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc', criadoEm: T,
  tipo: 'comanda_aberta', mesaId: null, cartao: 1,
});

describe('Review Focus 3: validação no lançar', () => {
  it('lança com os sabores e o preço por unidade no retrato', () => {
    const [i] = lancados([entrada({ quantidade: 2, escolhas: { op: ['cheddar'] }, sabores: ['batata', 'calabresa', 'mandioca', 'batata'] })]);
    expect(i!.sabores).toEqual(['batata', 'calabresa', 'mandioca', 'batata']);
    expect(i!.retrato.precosBasePorUnidadeCentavos).toEqual([3500, 3000]);
  });
  it.each([
    ['sabor repetido na unidade', ['batata', 'batata']],
    ['sabor fora das categorias', ['batata', 'cerveja']],
    ['sabor combo', ['batata', 'combo-porcao']],
    ['sabor combinação', ['batata', 'outra']],
    ['a própria combinação', ['batata', 'meio']],
    ['sabor inativo', ['batata', 'inativo']],
    ['sabor que não existe', ['batata', 'xyz']],
    ['lista curta', ['batata']],
    ['lista longa', ['batata', 'calabresa', 'mandioca']],
    ['sem sabores (celular antigo)', undefined],
    ['sabor que não é texto', ['batata', 7]],
  ])('%s → recusado', (_, sabores) => {
    expect(erro(() => lancar([entrada({ ...(sabores ? { sabores: sabores as string[] } : {}) })])))
      .toBe(MSG_SABORES);
  });
  it('repetir o sabor em unidades diferentes pode', () => {
    expect(lancados([entrada({ quantidade: 2, sabores: ['batata', 'calabresa', 'batata', 'calabresa'] })])[0]!.sabores).toHaveLength(4);
  });
  it('produto comum com sabores é recusado; lista vazia é ignorada', () => {
    expect(erro(() => lancar([entrada({ produtoId: 'batata', sabores: ['calabresa'] })]))).toBe(MSG_SABORES);
    expect(lancados([entrada({ produtoId: 'batata', sabores: [] })])[0]).not.toHaveProperty('sabores');
  });
});

describe('Review Focus 4: item comum e evento antigo', () => {
  it('produto comum: sem sabores no item e sem preço por unidade no retrato', () => {
    const [i] = lancados([entrada({ produtoId: 'batata', quantidade: 2 })]);
    expect(i).not.toHaveProperty('sabores');
    expect(i!.retrato).not.toHaveProperty('precosBasePorUnidadeCentavos');
    expect(retratoDe(batata, {}, null, produtos, T)).toEqual(
      { precoBaseCentavos: 3000, promocao: null, combo: null, acrescimoCentavos: 0, acrescimosPorUnidadeCentavos: null });
  });
  it('baixa e conta do item comum como hoje', () => {
    const r = calcularBaixa({ produto: batata, quantidade: 2, escolhas: {} }, insumos, new Map(), 'i1', ctx());
    expect(porInsumo(r.movimentos)).toEqual({ batata: -800, oleo: -100 });
    const evs: Evento[] = [abertura('C1'), { ...abertura('C1'), id: 'l', tipo: 'itens_lancados', loteId: 'L', itens: lancados([entrada({ produtoId: 'batata', quantidade: 2 })]) } as Evento];
    expect(calcularConta(estadoComanda(evs), produtos, []).totalCentavos).toBe(6000);
  });
});

describe('Review Focus 2 + 5: conta, dividir e transferir', () => {
  const evLancados = (itens: ItemLancado[]): Evento => ({ ...abertura('C1'), id: 'l', tipo: 'itens_lancados', loteId: 'L', itens } as Evento);

  it('conta: preço de cada unidade pelos seus sabores + o opcional uma vez por unidade', () => {
    const itens = lancados([entrada({ quantidade: 2, escolhas: { op: ['cheddar'] }, sabores: ['batata', 'calabresa', 'mandioca', 'batata'] })]);
    const conta = calcularConta(estadoComanda([abertura('C1'), evLancados(itens)]), produtos, []);
    expect(conta.linhas[0]!.unidades.map((u) => [u.precoCentavos, u.regra])).toEqual([[4000, 'Normal'], [3500, 'Normal']]);
    expect(conta.totalCentavos).toBe(7500);
    // editar o sabor depois não muda o item lançado
    const caro = new Map(produtos).set('calabresa', { ...calabresa, precoCentavos: 9900 });
    expect(calcularConta(estadoComanda([abertura('C1'), evLancados(itens)]), caro, []).totalCentavos).toBe(7500);
  });

  it('Leve N: a combinação conta pela categoria dela, com o preço de cada unidade', () => {
    const itens = lancados([entrada({ quantidade: 2, sabores: ['batata', 'calabresa', 'mandioca', 'batata'] })]);
    const regra = { id: 'r', lojaId: 'L1', nome: '2 por 60', categorias: ['Combinações'], produtos: [], n: 2,
      precoGrupoCentavos: 6000, acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: T };
    const conta = calcularConta(estadoComanda([abertura('C1'), evLancados(itens)]), produtos, [regra]);
    expect(conta.totalCentavos).toBe(6000);
    expect(conta.linhas[0]!.unidades.map((u) => u.regra)).toEqual(['Leve N: 2 por 60', 'Leve N: 2 por 60']);
  });

  it('transferir 1 de 2 unidades leva os sabores e o preço dela; a origem fica com os da outra', () => {
    const itens = lancados([entrada({ quantidade: 2, sabores: ['batata', 'calabresa', 'mandioca', 'batata'] })]);
    const origem = estadoComanda([abertura('C1'), evLancados(itens)]);
    const s = situacao([origem, comanda('C2')]);
    const evs = decidir({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] },
      s, caixa, ctx());
    const t = evs[0]!;
    if (t.tipo !== 'itens_transferidos') throw new Error(t.tipo);
    expect(t.itens[0]!.item.sabores).toEqual(['mandioca', 'batata']);
    expect(t.itens[0]!.item.retrato.precosBasePorUnidadeCentavos).toEqual([3000]);

    const depoisOrigem = estadoComanda([abertura('C1'), evLancados(itens), evs[0]!]);
    expect(depoisOrigem.itens[0]).toMatchObject({ quantidade: 1, sabores: ['batata', 'calabresa'] });
    expect(depoisOrigem.itens[0]!.retrato.precosBasePorUnidadeCentavos).toEqual([3500]);
    const destino = estadoComanda([abertura('C2'), evs[1]!]);
    expect(destino.itens[0]).toMatchObject({ id: 'i1b', quantidade: 1, sabores: ['mandioca', 'batata'] });
    expect(calcularConta(depoisOrigem, produtos, []).totalCentavos).toBe(3500);
    expect(calcularConta(destino, produtos, []).totalCentavos).toBe(3000);

    // a baixa das duas partes soma a baixa do item lançado
    const baixa = (i: { quantidade: number; sabores?: string[] }) => porInsumo(calcularBaixaCombinacao(
      { produto: meioAMeio, quantidade: i.quantidade, escolhas: {}, sabores: i.sabores! }, produtos, insumos, new Map(), 'x', ctx(),
    ).movimentos);
    const a = baixa(depoisOrigem.itens[0]!);
    const b = baixa(destino.itens[0]!);
    const soma = Object.fromEntries(Object.keys(baixa(itens[0]!)).map((k) => [k, (a[k] ?? 0) + (b[k] ?? 0)]));
    expect(soma).toEqual(baixa(itens[0]!));
    expect(b).toEqual({ caixinha: -1, garfo: -1, mandioca: -250, batata: -200, oleo: -25 });
  });
});

describe('sabores possíveis e preço "a partir de"', () => {
  it('saboresPossiveis: ativos das categorias marcadas, sem combo nem combinação (a própria inclusive)', () => {
    expect(saboresPossiveis(combinacao, produtos.values()).map((p) => p.id)).toEqual(['batata', 'calabresa', 'mandioca']);
  });

  it('precoMinimoDaCombinacao: os sabores mais baratos (mais cara e média); sem sabores bastantes, null', () => {
    expect(precoMinimoDaCombinacao(combinacao, produtos.values())).toBe(3000); // batata 3000 + mandioca 2800: a mais cara
    expect(precoMinimoDaCombinacao({ ...combinacao, preco: 'media' }, produtos.values())).toBe(2900);
    expect(precoMinimoDaCombinacao({ ...combinacao, partes: 3, preco: 'media' }, produtos.values())).toBe(3100);
    expect(precoMinimoDaCombinacao({ ...combinacao, partes: 4 }, produtos.values())).toBeNull();
    expect(precoMinimoDaCombinacao({ ...combinacao, categorias: ['Nada'] }, produtos.values())).toBeNull();
  });
});
