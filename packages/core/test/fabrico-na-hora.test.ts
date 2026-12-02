import { describe, expect, it } from 'vitest';
import {
  calcularBaixa, calcularConta, custoTeorico, decidir, estadoComanda, lerFichaFabricoNaHora, montarFichaFabricoNaHora,
} from '../src';
import type {
  Autor, Comando, Contexto, EstadoComanda, Evento, FabricoNaHora, Insumo, ItemLancado, Pessoa, Produto, Situacao,
} from '../src';

const ins = (id: string, nome: string, unidade: Insumo['unidade']): Insumo => ({
  id, lojaId: 'L1', nome, unidade, tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
const insumos = new Map([
  ins('suco', 'Suco de laranja', 'ml'), ins('acucar', 'Açúcar', 'g'), ins('copo300', 'Copo 300 ml', 'un'),
  ins('copo500', 'Copo 500 ml', 'un'), ins('leite', 'Leite condensado', 'g'),
].map((i) => [i.id, i]));

// receita de 300 ml: 200 ml de suco + 50 g de açúcar; o copo de cada tamanho vai na opção dele
const fabrico: FabricoNaHora = {
  unidade: 'ml', quantidadeUnidade: 300,
  receita: [{ insumoId: 'suco', quantidade: 200 }, { insumoId: 'acucar', quantidade: 50 }],
  removiveis: ['acucar'],
  tamanhos: [
    { nome: '300 ml', quantidade: 300, embalagem: { insumoId: 'copo300', quantidade: 1 }, precoCentavos: 1000 },
    { nome: '500 ml', quantidade: 500, embalagem: { insumoId: 'copo500', quantidade: 1 }, precoCentavos: 1500 },
  ],
  adicionais: [{ nome: 'Leite condensado', componentes: [{ insumoId: 'leite', quantidade: 30 }], precoCentavos: 300 }],
};

const produtoDe = (f: FabricoNaHora): Produto => {
  const { ficha, precoCentavos } = montarFichaFabricoNaHora(f);
  return {
    id: 'suco', lojaId: 'L1', nome: 'Suco de laranja', categoria: 'Sucos', precoCentavos, codigo: null, faixasPreco: [],
    ficha, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
  };
};
const suco = produtoDe(fabrico);
const grupoTamanho = suco.ficha.grupos.find((g) => g.papel === 'tamanho')!;
const grupoAdicionais = suco.ficha.grupos.find((g) => g.papel === 'adicionais')!;
const opcao500 = grupoTamanho.opcoes[1]!.id;
const opcao300 = grupoTamanho.opcoes[0]!.id;
const leiteId = grupoAdicionais.opcoes[0]!.id;

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: '2026-12-02T20:00:00Z', novoId: () => `m${++n}` });
const total = (r: ReturnType<typeof calcularBaixa>, insumoId: string): number =>
  r.movimentos.filter((m) => m.insumoId === insumoId).reduce((t, m) => t + m.quantidade, 0);

describe('montarFichaFabricoNaHora', () => {
  it('fixos = receita da unidade; o tamanho leva o que falta além dela mais a sua embalagem', () => {
    expect(suco.precoCentavos).toBe(1000);
    expect(suco.ficha.fixos).toEqual(fabrico.receita);
    expect(suco.ficha.removiveis).toEqual(['acucar']);
    expect(grupoTamanho).toMatchObject({ nome: 'Tamanho', min: 1, max: 1 });
    const [o300, o500] = grupoTamanho.opcoes;
    expect(o300).toMatchObject({ nome: '300 ml', acrescimoCentavos: 0, componentes: [{ insumoId: 'copo300', quantidade: 1 }] });
    expect(o500).toMatchObject({ nome: '500 ml', acrescimoCentavos: 500 });
    const c = new Map(o500!.componentes.map((x) => [x.insumoId, x.quantidade]));
    expect(c.get('suco')).toBeCloseTo(133.33, 2);
    expect(c.get('acucar')).toBeCloseTo(33.33, 2);
    expect(c.get('copo500')).toBe(1);
    expect(c.has('copo300')).toBe(false);
    // a embalagem nunca fica nos fixos quando há tamanhos
    expect(suco.ficha.fixos.some((x) => x.insumoId.startsWith('copo'))).toBe(false);
  });

  it('adicionais: grupo opcional, max = número de opções, com preço', () => {
    expect(grupoAdicionais).toMatchObject({ nome: 'Adicionais', min: 0, max: 1 });
    expect(grupoAdicionais.opcoes[0]).toMatchObject({
      nome: 'Leite condensado', acrescimoCentavos: 300, componentes: [{ insumoId: 'leite', quantidade: 30 }],
    });
  });

  it('sem tamanhos extras não tem o grupo de tamanho; a embalagem vai junto da receita', () => {
    const p = produtoDe({ ...fabrico, tamanhos: [fabrico.tamanhos[0]!], adicionais: [] });
    expect(p.ficha.grupos).toEqual([]);
    expect(p.ficha.fixos).toEqual([...fabrico.receita, { insumoId: 'copo300', quantidade: 1 }]);
  });

  it('ids estáveis: montar de novo dá os mesmos ids', () => {
    const outra = produtoDe(fabrico);
    expect(outra.ficha.grupos.map((g) => [g.id, g.opcoes.map((o) => o.id)]))
      .toEqual(suco.ficha.grupos.map((g) => [g.id, g.opcoes.map((o) => o.id)]));
  });

  it('primeiro tamanho diferente da unidade: fixos = receita × tamanho₀/unidade, opções = o que falta além dele', () => {
    // receita de 100 ml; tamanhos 300 e 500 ml
    const f: FabricoNaHora = {
      ...fabrico, quantidadeUnidade: 100,
      receita: [{ insumoId: 'suco', quantidade: 200 / 3 }, { insumoId: 'acucar', quantidade: 50 / 3 }],
    };
    const p = produtoDe(f);
    const g = p.ficha.grupos.find((x) => x.papel === 'tamanho')!;
    const baixa = (opcao: string) => calcularBaixa({ produto: p, quantidade: 1, escolhas: { [g.id]: [opcao] } }, insumos, new Map(), 'v', ctx());
    const r300 = baixa(g.opcoes[0]!.id);
    expect(total(r300, 'suco')).toBeCloseTo(-200, 6);
    expect(total(r300, 'acucar')).toBeCloseTo(-50, 6);
    expect(total(r300, 'copo300')).toBe(-1);
    const r500 = baixa(g.opcoes[1]!.id);
    expect(total(r500, 'suco')).toBeCloseTo(-333.33, 2);
    expect(total(r500, 'acucar')).toBeCloseTo(-83.33, 2);
    expect(total(r500, 'copo500')).toBe(-1);
    for (const o of g.opcoes) for (const c of o.componentes) expect(c.quantidade).toBeGreaterThan(0);
    // round-trip
    const lido = lerFichaFabricoNaHora(p)!;
    expect(lido.receita.map((c) => c.quantidade)).toEqual([expect.closeTo(200 / 3, 9), expect.closeTo(50 / 3, 9)]);
    expect({ ...lido, receita: f.receita }).toEqual(f);
    const redondo: FabricoNaHora = { ...fabrico, quantidadeUnidade: 150, receita: [{ insumoId: 'suco', quantidade: 100 }, { insumoId: 'acucar', quantidade: 25 }] };
    expect(lerFichaFabricoNaHora(produtoDe(redondo))).toEqual(redondo);
  });

  it('tamanhos fora de ordem ou repetidos e adicional sem nome são recusados', () => {
    const [t300, t500] = fabrico.tamanhos as [FabricoNaHora['tamanhos'][number], FabricoNaHora['tamanhos'][number]];
    expect(() => montarFichaFabricoNaHora({ ...fabrico, tamanhos: [t500, t300] })).toThrow('Os tamanhos devem crescer do menor para o maior');
    expect(() => montarFichaFabricoNaHora({ ...fabrico, tamanhos: [t300, { ...t500, quantidade: 300 }] }))
      .toThrow('Os tamanhos devem crescer do menor para o maior');
    expect(() => montarFichaFabricoNaHora({ ...fabrico, adicionais: [{ ...fabrico.adicionais[0]!, nome: '  ' }] }))
      .toThrow('Dê um nome ao adicional');
  });

  it('removíveis só da receita', () => {
    expect(produtoDe({ ...fabrico, removiveis: ['acucar', 'copo300', 'acucar'] }).ficha.removiveis).toEqual(['acucar']);
  });
});

describe('lerFichaFabricoNaHora', () => {
  it('round-trip: ler o que montou devolve o mesmo', () => {
    expect(lerFichaFabricoNaHora(suco)).toEqual(fabrico);
    const simples = { ...fabrico, tamanhos: [fabrico.tamanhos[0]!], adicionais: [] };
    expect(lerFichaFabricoNaHora(produtoDe(simples))).toEqual(simples);
    const semEmbalagem = { ...simples, tamanhos: [{ ...fabrico.tamanhos[0]!, embalagem: null }], removiveis: [] };
    expect(lerFichaFabricoNaHora(produtoDe(semEmbalagem))).toEqual(semEmbalagem);
  });

  it('ficha que não veio do assistente: null', () => {
    expect(lerFichaFabricoNaHora({ ...suco, ficha: { fixos: fabrico.receita, grupos: [] } })).toBeNull();
  });

  it('leitura estrita: um fixo posto fora do assistente num tamanho único com embalagem devolve null, e a baixa fica a mesma', () => {
    const simples = produtoDe({ ...fabrico, tamanhos: [fabrico.tamanhos[0]!], adicionais: [] });
    // o que o FichaEditor faz ao acrescentar um fixo: vai para o fim, depois da embalagem
    const editado: Produto = { ...simples, ficha: { ...simples.ficha, fixos: [...simples.ficha.fixos, { insumoId: 'leite', quantidade: 10 }] } };
    expect(lerFichaFabricoNaHora(editado)).toBeNull();
    const r = calcularBaixa({ produto: editado, quantidade: 1, escolhas: {} }, insumos, new Map(), 'v', ctx());
    expect([total(r, 'suco'), total(r, 'acucar'), total(r, 'copo300'), total(r, 'leite')]).toEqual([-200, -50, -1, -10]);
  });

  it('leitura estrita: uma opção de tamanho editada à mão, ou um adicional fora do formato, devolve null', () => {
    const maoNoTamanho: Produto = {
      ...suco,
      ficha: {
        ...suco.ficha,
        grupos: suco.ficha.grupos.map((g) => (g.papel !== 'tamanho' ? g : {
          ...g, opcoes: g.opcoes.map((o, k) => (k === 1 ? { ...o, componentes: [...o.componentes, { insumoId: 'leite', quantidade: 5 }] } : o)),
        })),
      },
    };
    expect(lerFichaFabricoNaHora(maoNoTamanho)).toBeNull();
    const adicionalObrigatorio: Produto = {
      ...suco, ficha: { ...suco.ficha, grupos: suco.ficha.grupos.map((g) => (g.papel === 'adicionais' ? { ...g, min: 1 } : g)) },
    };
    expect(lerFichaFabricoNaHora(adicionalObrigatorio)).toBeNull();
    // a ficha intacta continua lendo
    expect(lerFichaFabricoNaHora(suco)).toEqual(fabrico);
  });
});

describe('baixa com tamanho e removido (Review Focus 1 e 2)', () => {
  const baixa = (escolhas: Record<string, string[]>, removidos?: string[], quantidade = 1) =>
    calcularBaixa({ produto: suco, quantidade, escolhas, removidos }, insumos, new Map(), 'v1', ctx());

  it('500 ml tira 333,33 ml de suco, 83,33 g de açúcar e o copo de 500', () => {
    const r = baixa({ [grupoTamanho.id]: [opcao500] });
    expect(total(r, 'suco')).toBeCloseTo(-333.33, 2);
    expect(total(r, 'acucar')).toBeCloseTo(-83.33, 2);
    expect(total(r, 'copo500')).toBe(-1);
    expect(total(r, 'copo300')).toBe(0);
  });

  it('500 ml "sem açúcar" tira 333,33 ml de suco e nada de açúcar', () => {
    const r = baixa({ [grupoTamanho.id]: [opcao500] }, ['acucar'], 2);
    expect(total(r, 'suco')).toBeCloseTo(-666.67, 2);
    expect(r.movimentos.some((m) => m.insumoId === 'acucar')).toBe(false);
    expect(total(r, 'copo500')).toBe(-2);
  });

  it('o removido não tira o adicional', () => {
    const p: Produto = { ...suco, ficha: { ...suco.ficha, grupos: suco.ficha.grupos.map((g) => (g.papel !== 'adicionais' ? g
      : { ...g, opcoes: [{ ...g.opcoes[0]!, componentes: [{ insumoId: 'acucar', quantidade: 10 }] }] })) } };
    const r = calcularBaixa({ produto: p, quantidade: 1, escolhas: { [grupoTamanho.id]: [opcao300], [grupoAdicionais.id]: [leiteId] },
      removidos: ['acucar'] }, insumos, new Map(), 'v1', ctx());
    expect(total(r, 'acucar')).toBe(-10);
    expect(total(r, 'suco')).toBe(-200);
  });

  it('item antigo sem removidos baixa como hoje', () => {
    const r = baixa({ [grupoTamanho.id]: [opcao300] });
    expect(r.movimentos.map((m) => `${m.insumoId}:${m.quantidade}`)).toEqual(['suco:-200', 'acucar:-50', 'copo300:-1']);
  });

  it('custo teórico por tamanho usa a mesma conta (e respeita os removidos)', () => {
    const custo = new Map([['suco', 1], ['acucar', 2], ['copo300', 30], ['copo500', 50], ['leite', 0]]);
    expect(custoTeorico(suco, { [grupoTamanho.id]: [opcao300] }, insumos, custo)).toBe(200 + 100 + 30);
    expect(custoTeorico(suco, { [grupoTamanho.id]: [opcao500] }, insumos, custo)).toBe(Math.round(333.333 + 166.667 + 50));
    expect(custoTeorico(suco, { [grupoTamanho.id]: [opcao500] }, insumos, custo, ['acucar'])).toBe(Math.round(333.333 + 50));
  });
});

// ---------- comanda: lançar com removidos (Review Focus 3 e 4) ----------

const pessoa = (id: string): Pessoa => ({ id, lojaId: 'L1', nome: id, gerente: false, ativo: true, atualizadoEm: '' });
const celular: Autor = { pessoa: pessoa('u1'), gerente: null, origem: 'celular', aparelho: 'cel' };
const comanda = (id: string): EstadoComanda => ({
  id, mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1', fechadaNaSessao: null,
  nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens: [], pagamentos: [], final: null, descontos: [],
});
const situacao = (comandas: EstadoComanda[]): Situacao => ({
  comandas: new Map(comandas.map((c) => [c.id, c])), abertasPorCartao: new Map(), mesas: new Map(),
  produtos: new Map([['suco', suco]]), sessaoAberta: 'S1', itensImpressos: new Set(), itensExistentes: new Set(),
  regras: [], descontoMaximoPercentual: 0,
});
const lancar = (removidos: unknown, tamanho = opcao500): Comando => ({
  tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens: [{
    id: 'i1', produtoId: 'suco', quantidade: 1, escolhas: { [grupoTamanho.id]: [tamanho] }, observacao: '', escolhasCombo: null,
    ...(removidos === undefined ? {} : { removidos: removidos as string[] }),
  }],
});
const itemDo = (e: Evento): ItemLancado => (e as Extract<Evento, { tipo: 'itens_lancados' }>).itens[0]!;

describe('lançar com removidos', () => {
  it('o item lançado leva os removidos', () => {
    const [e] = decidir(lancar(['acucar']), situacao([comanda('C1')]), celular, ctx());
    expect(itemDo(e!).removidos).toEqual(['acucar']);
  });

  it('celular antigo sem removidos continua lançando, sem o campo no evento', () => {
    const [e] = decidir(lancar(undefined), situacao([comanda('C1')]), celular, ctx());
    expect(itemDo(e!)).not.toHaveProperty('removidos');
  });

  it('removido fora de removiveis é recusado', () => {
    for (const r of [['suco'], ['xyz'], 'acucar', [1]]) {
      expect(() => decidir(lancar(r), situacao([comanda('C1')]), celular, ctx())).toThrow('Não dá para tirar esse ingrediente');
    }
    // ficha antiga, sem removiveis
    const s = situacao([comanda('C1')]);
    s.produtos.set('suco', { ...suco, ficha: { fixos: suco.ficha.fixos, grupos: suco.ficha.grupos } });
    expect(() => decidir(lancar(['acucar']), s, celular, ctx())).toThrow('Não dá para tirar esse ingrediente');
  });

  it('os removidos não mudam o preço; o tamanho cobra a diferença', () => {
    const preco = (removidos: string[] | undefined, tamanho: string): number => {
      const eventos: Evento[] = [
        { id: 'a', lojaId: 'L1', comandaId: 'C1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'cel', criadoEm: '', tipo: 'comanda_aberta', mesaId: null, cartao: 1 },
        ...decidir(lancar(removidos, tamanho), situacao([comanda('C1')]), celular, ctx()),
      ];
      return calcularConta(estadoComanda(eventos), new Map([['suco', suco]]), []).totalCentavos;
    };
    expect(preco(undefined, opcao300)).toBe(1000);
    expect(preco(['acucar'], opcao300)).toBe(1000);
    expect(preco(undefined, opcao500)).toBe(1500);
    expect(preco(['acucar'], opcao500)).toBe(1500);
  });

  it('transferir leva os removidos (parte e destino)', () => {
    const aberta: Evento = { id: 'a', lojaId: 'L1', comandaId: 'C1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'cel', criadoEm: '', tipo: 'comanda_aberta', mesaId: null, cartao: 1 };
    const lancados = decidir({ ...lancar(['acucar']), itens: [{ ...(lancar(['acucar']) as Extract<Comando, { tipo: 'lancar' }>).itens[0]!, quantidade: 3 }] } as Comando,
      situacao([comanda('C1')]), celular, ctx());
    const origem = estadoComanda([aberta, ...lancados]);
    const destinoAberta: Evento = { ...aberta, id: 'b', comandaId: 'C2', cartao: 2 };
    const s = situacao([origem, estadoComanda([destinoAberta])]);
    const evs = decidir({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'n1' }] },
      s, { ...celular, origem: 'caixa' }, ctx());
    const destino = estadoComanda([destinoAberta, ...evs.filter((e) => e.comandaId === 'C2')]);
    expect(destino.itens[0]!.removidos).toEqual(['acucar']);
    expect(estadoComanda([aberta, ...lancados, ...evs.filter((e) => e.comandaId === 'C1')]).itens[0]!.removidos).toEqual(['acucar']);
  });
});

describe('nome padrão do tamanho', () => {
  it('em branco vira a quantidade com vírgula e a unidade', () => {
    const f: FabricoNaHora = { ...fabrico, unidade: 'un', quantidadeUnidade: 0.5, tamanhos: [{ ...fabrico.tamanhos[0]!, nome: '', quantidade: 0.5 }], adicionais: [] };
    expect(montarFichaFabricoNaHora(f).ficha.fabrico!.tamanhos[0]!.nome).toBe('0,5 un');
  });
});
