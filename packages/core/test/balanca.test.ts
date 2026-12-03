import { describe, expect, it } from 'vitest';
import {
  aplicarTabelaDaBalanca, calcularBaixa, calcularConta, decidir, digitosDoValor, estadoComanda, exigirCodigoBalancaLivre,
  lerEtiqueta, lerTabelaDaBalanca, validarCombo, validarProdutoPorQuilo, montarEtiqueta, MSG_CODIGO_BALANCA, MSG_NAO_E_POR_PESO, MSG_PESO, MSG_VERIFICADOR,
  pesoPorValor, precoPorPeso, proximoCodigoLivre, retratoDe, tabelaDaBalanca, textoDoItemPorPeso, textoDoPeso, validarBalanca,
} from '../src';
import type {
  Autor, Balanca, Comando, Contexto, EstadoComanda, Evento, Insumo, ItemComanda, ItemLancado, ItemLancadoEntrada, Pessoa,
  Produto, Situacao,
} from '../src';

const T = '2026-12-02T20:00:00Z';
const balanca = (over: Partial<Balanca> = {}): Balanca => ({
  id: 'b1', lojaId: 'L1', nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'peso', prefixo: '2', digitos: 6,
  ativo: true, atualizadoEm: T, ...over,
});
const prod = (id: string, extra: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'L1', nome: id, categoria: 'Açougue', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: T, ...extra,
});
const porQuilo = (id: string, codigoBalanca: number, extra: Partial<Produto> = {}): Produto => prod(id, {
  precoCentavos: 5990, ficha: { fixos: [{ insumoId: `g-${id}`, quantidade: 1000 }], grupos: [], porQuilo: { codigoBalanca, balancaId: null } },
  ...extra,
});
const picanha = porQuilo('picanha', 109, { nome: 'Picanha' });
const alcatra = porQuilo('alcatra', 7, { nome: 'Alcatra', precoCentavos: 4500 });
const cerveja = prod('cerveja', { nome: 'Cerveja', categoria: 'Bebidas', precoCentavos: 800,
  faixasPreco: [{ aPartirDe: 1, precoUnitarioCentavos: 500 }] });

describe('Review Focus 1: etiqueta EAN-13', () => {
  it('prefixo 2, 6 dígitos, tipo peso: 2000109006796 → produto 109, 679 g', () => {
    expect(lerEtiqueta('2000109006796', [balanca()])).toEqual({ ok: true, balancaId: 'b1', codigo: 109, tipo: 'peso', valor: 679 });
  });
  it('verificador errado', () => {
    expect(lerEtiqueta('2000109006795', [balanca()])).toEqual({ ok: false, motivo: MSG_VERIFICADOR });
    expect(MSG_VERIFICADOR).toBe('Etiqueta com dígito verificador errado');
  });
  it('sobram 12 − prefixo − dígitos para o valor', () => {
    expect(digitosDoValor({ prefixo: '20', digitos: 5 })).toBe(5);
    expect(digitosDoValor({ prefixo: '2', digitos: 6 })).toBe(5);
    expect(digitosDoValor({ prefixo: '27', digitos: 4 })).toBe(6);
  });
  it('tipo preço: o valor vira centavos', () => {
    const b = balanca({ tipo: 'preco', prefixo: '20', digitos: 5 });
    const codigo = montarEtiqueta(b, 109, 4067);
    expect(codigo).toHaveLength(13);
    expect(codigo.startsWith('2000109')).toBe(true);
    expect(lerEtiqueta(codigo, [b])).toEqual({ ok: true, balancaId: 'b1', codigo: 109, tipo: 'preco', valor: 4067 });
  });
  it('montar a etiqueta do print (com o verificador)', () => {
    expect(montarEtiqueta(balanca(), 109, 679)).toBe('2000109006796');
    expect(() => montarEtiqueta(balanca({ digitos: 4 }), 12345, 1)).toThrow();
  });
  it('não é etiqueta de balança → null', () => {
    expect(lerEtiqueta('7894900011517', [balanca()])).toBeNull(); // EAN de fábrica (789...)
    expect(lerEtiqueta('200010900679', [balanca()])).toBeNull(); // 12 dígitos
    expect(lerEtiqueta('abc', [balanca()])).toBeNull();
    expect(lerEtiqueta('2000109006796', [])).toBeNull();
    expect(lerEtiqueta('2000109006796', [balanca({ ativo: false })])).toBeNull();
    expect(lerEtiqueta('2000109006796', [balanca({ tipo: 'visor' })])).toBeNull();
    expect(lerEtiqueta('2100109006793', [balanca({ prefixo: '20' })])).toBeNull();
  });
  it('aceita espaços em volta', () => {
    expect(lerEtiqueta(' 2000109006796\n', [balanca()])).toMatchObject({ ok: true, codigo: 109 });
  });
  it('duas balanças casam: vale o prefixo mais longo', () => {
    const geral = balanca({ id: 'geral', prefixo: '2', digitos: 6 });
    const vinte = balanca({ id: 'vinte', prefixo: '20', digitos: 4, tipo: 'preco' });
    const codigo = montarEtiqueta(vinte, 109, 4067);
    expect(lerEtiqueta(codigo, [geral, vinte])).toMatchObject({ ok: true, balancaId: 'vinte', codigo: 109, valor: 4067 });
  });
  it('com os produtos: casa o produto pelo código; código desconhecido dá o motivo', () => {
    expect(lerEtiqueta('2000109006796', [balanca()], [picanha, alcatra])).toEqual(
      { ok: true, balancaId: 'b1', codigo: 109, tipo: 'peso', valor: 679, produtoId: 'picanha' });
    const outro = montarEtiqueta(balanca(), 55, 100);
    expect(lerEtiqueta(outro, [balanca()], [picanha])).toEqual({ ok: false, motivo: 'Nenhum produto da balança com o código 55' });
    // inativo não conta
    expect(lerEtiqueta('2000109006796', [balanca()], [{ ...picanha, ativo: false }]))
      .toEqual({ ok: false, motivo: 'Nenhum produto da balança com o código 109' });
  });
  it('etiqueta zerada não serve', () => {
    expect(lerEtiqueta(montarEtiqueta(balanca(), 109, 0), [balanca()])).toEqual({ ok: false, motivo: 'Etiqueta sem peso' });
    expect(lerEtiqueta(montarEtiqueta(balanca({ tipo: 'preco' }), 109, 0), [balanca({ tipo: 'preco' })]))
      .toEqual({ ok: false, motivo: 'Etiqueta sem preço' });
  });
});

describe('Review Focus 2: preço por peso', () => {
  it('R$ 59,90/kg × 679 g = R$ 40,67; meio centavo arredonda para cima', () => {
    expect(precoPorPeso(5990, 679)).toBe(4067);
    expect(precoPorPeso(1, 500)).toBe(1);
    expect(precoPorPeso(1, 499)).toBe(0);
    expect(precoPorPeso(5990, 1000)).toBe(5990);
  });
  it('peso derivado da etiqueta de preço', () => {
    expect(pesoPorValor(4067, 5990)).toBe(679);
  });
  it('texto da linha', () => {
    expect(textoDoPeso(679, 5990)).toBe('0,679 kg × R$ 59,90/kg');
    expect(textoDoPeso(1500, 123456)).toBe('1,500 kg × R$ 1.234,56/kg');
  });
});

describe('código da balança', () => {
  it('próximo livre: o menor inteiro positivo sem produto por quilo ativo', () => {
    expect(proximoCodigoLivre([])).toBe(1);
    expect(proximoCodigoLivre([porQuilo('a', 1), porQuilo('b', 2), porQuilo('c', 4)])).toBe(3);
    expect(proximoCodigoLivre([porQuilo('a', 1, { ativo: false }), porQuilo('b', 2), cerveja])).toBe(1);
  });
  it('único entre os produtos por quilo ativos da loja', () => {
    expect(MSG_CODIGO_BALANCA).toBe('Este código já é de outro produto da balança');
    const outra = porQuilo('outra', 109);
    expect(() => exigirCodigoBalancaLivre(outra, [picanha, alcatra])).toThrow(MSG_CODIGO_BALANCA);
    expect(() => exigirCodigoBalancaLivre(picanha, [picanha, alcatra])).not.toThrow(); // ele mesmo
    expect(() => exigirCodigoBalancaLivre(outra, [{ ...picanha, ativo: false }])).not.toThrow();
    expect(() => exigirCodigoBalancaLivre({ ...outra, ativo: false }, [picanha])).not.toThrow();
    expect(() => exigirCodigoBalancaLivre(outra, [{ ...picanha, lojaId: 'L2' }])).not.toThrow();
    expect(() => exigirCodigoBalancaLivre(cerveja, [picanha])).not.toThrow();
    expect(() => exigirCodigoBalancaLivre(porQuilo('x', 0), [])).toThrow('Informe o código do produto na balança');
    expect(() => exigirCodigoBalancaLivre(porQuilo('x', 1.5), [])).toThrow('Informe o código do produto na balança');
  });
});

describe('I1: produto por quilo não mistura com combo nem combinação', () => {
  it('combo não pode ter componente por quilo nem ser por quilo', () => {
    const combo = prod('kit', { combo: { componentes: [{ produtoId: 'picanha', quantidade: 1 }, { produtoId: 'cerveja', quantidade: 1 }], utensilios: [] } });
    const ps = new Map([picanha, cerveja, combo].map((p) => [p.id, p]));
    expect(() => validarCombo(combo, ps)).toThrow('Combo não pode conter um produto por quilo');
    const comboPorQuilo = { ...combo, combo: { componentes: [{ produtoId: 'cerveja', quantidade: 2 }], utensilios: [] },
      ficha: { ...combo.ficha, porQuilo: { codigoBalanca: 5, balancaId: null } } };
    expect(() => validarCombo(comboPorQuilo, ps)).toThrow('Um produto por quilo não pode ser combo nem combinação');
  });
  it('validarProdutoPorQuilo recusa por quilo com combo ou combinação', () => {
    expect(() => validarProdutoPorQuilo(picanha)).not.toThrow();
    expect(() => validarProdutoPorQuilo(cerveja)).not.toThrow();
    expect(() => validarProdutoPorQuilo({ ...picanha, ficha: { ...picanha.ficha,
      combinacao: { categorias: ['x'], partes: 2, preco: 'media', utensilios: [] } } })).toThrow('Um produto por quilo não pode ser combo nem combinação');
    expect(() => validarProdutoPorQuilo({ ...picanha, combo: { componentes: [], utensilios: [] } }))
      .toThrow('Um produto por quilo não pode ser combo nem combinação');
  });
});

describe('validarBalanca', () => {
  it('aceita o cadastro do print e recusa o que não serve', () => {
    expect(() => validarBalanca(balanca())).not.toThrow();
    expect(() => validarBalanca(balanca({ prefixo: '29', digitos: 4 }))).not.toThrow();
    expect(() => validarBalanca(balanca({ tipo: 'visor' }))).not.toThrow();
    expect(() => validarBalanca(balanca({ nome: '  ' }))).toThrow('Informe o nome da balança');
    expect(() => validarBalanca(balanca({ prefixo: '3' }))).toThrow();
    expect(() => validarBalanca(balanca({ prefixo: '30' }))).toThrow();
    expect(() => validarBalanca(balanca({ digitos: 7 as 6 }))).toThrow();
    expect(() => validarBalanca(balanca({ tipo: 'outro' as 'peso' }))).toThrow();
  });
});

describe('tabela da balança (CSV)', () => {
  it('baixar: codigo;descricao;preco_kg com zeros até os dígitos e vírgula no preço', () => {
    expect(tabelaDaBalanca([picanha, cerveja, alcatra, porQuilo('velho', 3, { ativo: false })], 6)).toBe(
      'codigo;descricao;preco_kg\n000007;Alcatra;45,00\n000109;Picanha;59,90\n');
  });
  it('ida e volta: subir a tabela baixada não muda nada', () => {
    const csv = tabelaDaBalanca([picanha, alcatra], 5);
    expect(lerTabelaDaBalanca(csv, [picanha, alcatra])).toEqual({ mudancas: [], naoEncontrados: [], conflitos: [] });
  });
  it('subir: casa pelo código e, se não achar, pelo nome; o resto vai para os não encontrados', () => {
    const csv = 'codigo;descricao;preco_kg\r\n000109;Picanha Maturada;69,90\r\n000042;alcatra;45,00\r\n000500;Fraldinha;39,90\r\n\r\n';
    expect(lerTabelaDaBalanca(csv, [picanha, alcatra, cerveja])).toEqual({
      mudancas: [
        { produtoId: 'picanha', nome: 'Picanha', codigoBalanca: null, precoKgCentavos: { de: 5990, para: 6990 } },
        { produtoId: 'alcatra', nome: 'Alcatra', codigoBalanca: { de: 7, para: 42 }, precoKgCentavos: null },
      ],
      naoEncontrados: [{ linha: 4, codigo: '000500', descricao: 'Fraldinha' }],
      conflitos: [],
    });
  });
  it('m1: nunca dois produtos com o mesmo código — a troca que repete vai para os conflitos', () => {
    const fraldinha = porQuilo('fraldinha', 8, { nome: 'Fraldinha', precoCentavos: 3990 });
    // duas linhas levam produtos diferentes (pelo nome) para o mesmo código novo 50
    const dupla = lerTabelaDaBalanca('000050;Alcatra;45,00\n000050;Fraldinha;39,90\n', [picanha, alcatra, fraldinha]);
    expect(dupla.mudancas).toEqual([]);
    expect(dupla.conflitos).toEqual([
      { produtoId: 'alcatra', nome: 'Alcatra', codigo: 50, motivo: MSG_CODIGO_BALANCA },
      { produtoId: 'fraldinha', nome: 'Fraldinha', codigo: 50, motivo: MSG_CODIGO_BALANCA },
    ]);
    // o código de um produto inativo está livre
    const vaga = lerTabelaDaBalanca('000109;Alcatra;45,00\n', [alcatra, porQuilo('x', 109, { nome: 'Velha', ativo: false })]);
    expect(vaga).toEqual({ mudancas: [{ produtoId: 'alcatra', nome: 'Alcatra', codigoBalanca: { de: 7, para: 109 }, precoKgCentavos: null }],
      naoEncontrados: [], conflitos: [] });
  });
  it('m1: o código vai para os conflitos e o preço da linha continua', () => {
    const dupla = lerTabelaDaBalanca('000050;Alcatra;46,00\n000050;Picanha;59,90\n', [picanha, alcatra]);
    expect(dupla.mudancas).toEqual([{ produtoId: 'alcatra', nome: 'Alcatra', codigoBalanca: null, precoKgCentavos: { de: 4500, para: 4600 } }]);
    expect(dupla.conflitos.map((c) => c.produtoId)).toEqual(['alcatra', 'picanha']);
  });
  it('m1: aplicar recusa mudanças que repetem código', () => {
    const ruim = [{ produtoId: 'alcatra', nome: 'Alcatra', codigoBalanca: { de: 7, para: 109 }, precoKgCentavos: null }];
    expect(() => aplicarTabelaDaBalanca([picanha, alcatra], ruim, T)).toThrow(MSG_CODIGO_BALANCA);
  });
  it('aplicar grava o código e o preço nos produtos casados', () => {
    const { mudancas } = lerTabelaDaBalanca('000109;Picanha;69,90\n000042;Alcatra;45,00\n', [picanha, alcatra]);
    const novos = aplicarTabelaDaBalanca([picanha, alcatra, cerveja], mudancas, '2026-12-03T00:00:00Z');
    expect(novos.map((p) => [p.id, p.precoCentavos, p.ficha.porQuilo?.codigoBalanca, p.atualizadoEm])).toEqual([
      ['picanha', 6990, 109, '2026-12-03T00:00:00Z'],
      ['alcatra', 4500, 42, '2026-12-03T00:00:00Z'],
    ]);
    expect(novos[1]!.ficha.porQuilo?.balancaId).toBeNull();
  });
});

// ---------- comanda ----------
const g = (id: string): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: T,
});
const insumos = new Map([g('g-picanha'), g('g-alcatra')].map((i) => [i.id, i]));
const promoPicanha = { ...picanha, promocao: { precoCentavos: 4990, inicio: '2026-12-01T00:00:00Z', fim: '2026-12-31T00:00:00Z' } };
const produtos = new Map([picanha, alcatra, cerveja].map((p) => [p.id, p]));
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: T, novoId: () => `m${++n}` });
const pessoa: Pessoa = { id: 'u1', lojaId: 'L1', nome: 'u1', gerente: false, ativo: true, atualizadoEm: '' };
const caixa: Autor = { pessoa, gerente: null, origem: 'caixa', aparelho: 'pc' };
const comanda = (id: string, itens: ItemComanda[] = []): EstadoComanda => ({
  id, mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1', fechadaNaSessao: null,
  nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [],
});
const situacao = (comandas: EstadoComanda[] = [comanda('C1')], ps = produtos): Situacao => ({
  comandas: new Map(comandas.map((c) => [c.id, c])), abertasPorCartao: new Map(), mesas: new Map(), produtos: ps,
  sessaoAberta: 'S1', itensImpressos: new Set(), itensExistentes: new Set(), regras: [], descontoMaximoPercentual: 0,
});
const entrada = (extra: Partial<ItemLancadoEntrada> = {}): ItemLancadoEntrada => ({
  id: 'i1', produtoId: 'picanha', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, ...extra,
});
const lancar = (itens: ItemLancadoEntrada[], s = situacao()) =>
  decidir({ tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens } as Comando, s, caixa, ctx());
const lancados = (itens: ItemLancadoEntrada[], s = situacao()): ItemLancado[] => {
  const [e] = lancar(itens, s) as [Evento];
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
const evLancados = (itens: ItemLancado[]): Evento => ({ ...abertura('C1'), id: 'l', tipo: 'itens_lancados', loteId: 'L', itens } as Evento);
const contaDe = (itens: ItemLancado[], ps = produtos, regras: Parameters<typeof calcularConta>[2] = []) =>
  calcularConta(estadoComanda([abertura('C1'), evLancados(itens)]), ps, regras);

describe('Review Focus 4: validação no lançar', () => {
  it('lança com o peso e o preço do peso no retrato', () => {
    const [i] = lancados([entrada({ pesoGramas: 679 })]);
    expect(i).toMatchObject({ pesoGramas: 679, quantidade: 1 });
    expect(i).not.toHaveProperty('valorEtiquetaCentavos');
    expect(i!.retrato).toMatchObject({ precoBaseCentavos: 5990, promocao: null, precosBasePorUnidadeCentavos: [4067] });
  });
  it.each([
    ['sem peso', {}],
    ['peso zero', { pesoGramas: 0 }],
    ['peso negativo', { pesoGramas: -5 }],
    ['peso não inteiro', { pesoGramas: 67.9 }],
    ['peso em texto', { pesoGramas: '679' as unknown as number }],
    ['quantidade 2', { pesoGramas: 679, quantidade: 2 }],
    ['etiqueta de preço zerada', { valorEtiquetaCentavos: 0 }],
    ['etiqueta de preço não inteira', { valorEtiquetaCentavos: 40.5 }],
  ])('produto por quilo %s → Informe quanto pesou', (_, extra) => {
    expect(erro(() => lancar([entrada(extra as Partial<ItemLancadoEntrada>)]))).toBe(MSG_PESO);
    expect(MSG_PESO).toBe('Informe quanto pesou');
  });
  it('produto comum com peso ou etiqueta é recusado', () => {
    expect(erro(() => lancar([entrada({ produtoId: 'cerveja', pesoGramas: 500 })]))).toBe(MSG_NAO_E_POR_PESO);
    expect(erro(() => lancar([entrada({ produtoId: 'cerveja', valorEtiquetaCentavos: 500 })]))).toBe(MSG_NAO_E_POR_PESO);
  });
  it('etiqueta de preço: cobra exatamente o valor e o peso é derivado', () => {
    const [i] = lancados([entrada({ valorEtiquetaCentavos: 4067, pesoGramas: 1 })]);
    expect(i).toMatchObject({ pesoGramas: 679, valorEtiquetaCentavos: 4067 });
    expect(i!.retrato.precosBasePorUnidadeCentavos).toEqual([4067]);
    expect(contaDe([i!]).totalCentavos).toBe(4067);
  });
});

describe('Review Focus 2: conta do item por quilo', () => {
  it('cobra o preço do peso; editar o produto depois não muda o item', () => {
    const itens = lancados([entrada({ pesoGramas: 679 })]);
    expect(contaDe(itens).linhas[0]!.unidades).toEqual([{ precoCentavos: 4067, reducaoCentavos: 0, regra: 'Normal' }]);
    const caro = new Map(produtos).set('picanha', { ...picanha, precoCentavos: 9990 });
    expect(contaDe(itens, caro).totalCentavos).toBe(4067);
  });
  it('promoção vigente: o preço do quilo é o da promoção', () => {
    const ps = new Map(produtos).set('picanha', promoPicanha);
    const [i] = lancados([entrada({ pesoGramas: 679 })], situacao(undefined, ps));
    expect(i!.retrato.precosBasePorUnidadeCentavos).toEqual([precoPorPeso(4990, 679)]);
    expect(contaDe([i!], ps).linhas[0]!.unidades[0]).toMatchObject({ precoCentavos: 3388, regra: 'Promoção' });
    expect(textoDoItemPorPeso(i!, ps)).toBe('0,679 kg × R$ 49,90/kg');
  });
  it('etiqueta de preço com promoção: manda a etiqueta, peso pelo preço de balcão', () => {
    const ps = new Map(produtos).set('picanha', promoPicanha);
    const [i] = lancados([entrada({ valorEtiquetaCentavos: 4067 })], situacao(undefined, ps));
    expect(i).toMatchObject({ pesoGramas: 679, valorEtiquetaCentavos: 4067 });
    expect(i!.retrato.promocao).toBeNull();
    expect(contaDe([i!], ps).totalCentavos).toBe(4067);
  });
  it('sem atacado nem Leve N para item por quilo', () => {
    const ps = new Map(produtos).set('picanha', { ...picanha, faixasPreco: [{ aPartirDe: 1, precoUnitarioCentavos: 100 }] });
    const itens = lancados([entrada({ pesoGramas: 679 }), entrada({ id: 'i2', pesoGramas: 1000 })], situacao(undefined, ps));
    const regra = { id: 'r', lojaId: 'L1', nome: '2 por 10', categorias: ['Açougue'], produtos: ['picanha'], n: 2,
      precoGrupoCentavos: 1000, acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: T };
    const conta = contaDe(itens, ps, [regra]);
    expect(conta.linhas.map((l) => l.unidades[0]!.precoCentavos)).toEqual([4067, 5990]);
    expect(conta.linhas.map((l) => l.unidades[0]!.regra)).toEqual(['Normal', 'Normal']);
    expect(conta.grupos).toEqual([]);
  });
  it('texto do item: pelo retrato; item comum não tem', () => {
    const [i] = lancados([entrada({ pesoGramas: 679 })]);
    expect(textoDoItemPorPeso(i!, produtos)).toBe('0,679 kg × R$ 59,90/kg');
    expect(textoDoItemPorPeso({ pesoGramas: undefined }, produtos)).toBeNull();
  });
  it('retrato de evento antigo (sem retrato) também pelo peso', () => {
    expect(retratoDe(picanha, {}, null, produtos, T, null, { pesoGramas: 679 }).precosBasePorUnidadeCentavos).toEqual([4067]);
  });
});

describe('Review Focus 3: baixa pelo peso', () => {
  const porInsumo = (ms: { insumoId: string; quantidade: number }[]) => {
    const soma: Record<string, number> = {};
    for (const m of ms) soma[m.insumoId] = (soma[m.insumoId] ?? 0) + m.quantidade;
    return soma;
  };
  it('ficha de 1 kg × 679 g → −679 g do insumo', () => {
    const r = calcularBaixa({ produto: picanha, quantidade: 1, escolhas: {}, pesoGramas: 679 }, insumos, new Map(), 'i1', ctx());
    expect(porInsumo(r.movimentos)).toEqual({ 'g-picanha': -679 });
  });
  it('m2: a baixa por peso fica em gramas inteiros (cada componente arredondado)', () => {
    const tempero = { ...picanha, ficha: { ...picanha.ficha, fixos: [{ insumoId: 'g-picanha', quantidade: 1000 }, { insumoId: 'g-alcatra', quantidade: 15 }] } };
    const r = calcularBaixa({ produto: tempero, quantidade: 1, escolhas: {}, pesoGramas: 679 }, insumos, new Map(), 'i1', ctx());
    expect(porInsumo(r.movimentos)).toEqual({ 'g-picanha': -679, 'g-alcatra': -10 }); // 15 × 0,679 = 10,185 → 10
  });
  it('item comum baixa como hoje', () => {
    const r = calcularBaixa({ produto: picanha, quantidade: 2, escolhas: {} }, insumos, new Map(), 'i1', ctx());
    expect(porInsumo(r.movimentos)).toEqual({ 'g-picanha': -2000 });
  });
});

describe('m4: pagar em parte e dar desconto num item por quilo', () => {
  const comEventos = (evs: Evento[]) => estadoComanda([abertura('C1'), ...evs]);
  it('pagamento parcial em valor e por item, depois desconto no item: a conta fecha certa', () => {
    const itens = lancados([entrada({ pesoGramas: 679 }), entrada({ id: 'i2', produtoId: 'cerveja' })]);
    const evs: Evento[] = [evLancados(itens)];
    const s = (): Situacao => ({ ...situacao([comEventos(evs)]), descontoMaximoPercentual: 100 });
    // R$ 40,67 + R$ 5,00 (atacado da cerveja a partir de 1)
    expect(calcularConta(comEventos(evs), produtos, []).totalCentavos).toBe(4567);
    // paga a cerveja por item, R$ 10,00 por valor, e dá R$ 5,67 de desconto na picanha
    evs.push(...decidir({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P0', forma: 'pix', valorCentavos: 500, recebidoCentavos: null,
      itens: [{ itemId: 'i2', quantidade: 1 }] }, s(), caixa, ctx()));
    evs.push(...decidir({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 1000, recebidoCentavos: null, itens: [] },
      s(), caixa, ctx()));
    evs.push(...decidir({ tipo: 'aplicar_desconto', comandaId: 'C1', descontoId: 'D1', alvo: 'item', itemId: 'i1', modo: 'reais', valor: 567, motivo: 'cliente' },
      s(), caixa, ctx()));
    let conta = calcularConta(comEventos(evs), produtos, []);
    expect(conta.linhas[0]!.unidades).toEqual([{ precoCentavos: 4067, reducaoCentavos: 567, regra: 'Normal' }]);
    expect([conta.totalCentavos, conta.pagoCentavos, conta.restanteCentavos, conta.descontoCentavos]).toEqual([4000, 1500, 2500, 567]);
    evs.push(...decidir({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P2', forma: 'pix', valorCentavos: 2500, recebidoCentavos: null, itens: [] },
      s(), caixa, ctx()));
    conta = calcularConta(comEventos(evs), produtos, []);
    expect(conta.restanteCentavos).toBe(0);
  });
});

describe('Review Focus 5: transferir leva o item inteiro com o peso', () => {
  it('o destino recebe o peso, a etiqueta e o preço; a origem fica sem o item', () => {
    const itens = lancados([entrada({ valorEtiquetaCentavos: 4067 })]);
    const origem = estadoComanda([abertura('C1'), evLancados(itens)]);
    const evs = decidir({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b' }] },
      situacao([origem, comanda('C2')]), caixa, ctx());
    const t = evs[0]!;
    if (t.tipo !== 'itens_transferidos') throw new Error(t.tipo);
    expect(t.itens[0]!.item).toMatchObject({ pesoGramas: 679, valorEtiquetaCentavos: 4067 });
    const destino = estadoComanda([{ ...abertura('C2'), comandaId: 'C2' }, evs[1]!]);
    expect(destino.itens[0]).toMatchObject({ id: 'i1b', pesoGramas: 679, valorEtiquetaCentavos: 4067 });
    expect(calcularConta(destino, produtos, []).totalCentavos).toBe(4067);
    expect(estadoComanda([abertura('C1'), evLancados(itens), evs[0]!]).itens).toEqual([]);
  });
});
