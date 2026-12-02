import { describe, expect, it } from 'vitest';
import { calcularConta } from '../src/comanda';
import type { EstadoComanda, ItemComanda } from '../src/comanda';
import { retratoDe } from '../src/promocao';
import type { Produto, RegraLeveN } from '../src/tipos';

const T = '2026-11-28T21:00:00Z';
const produto = (extra: Partial<Produto> = {}): Produto => ({
  id: 'p', lojaId: 'L1', nome: 'P', categoria: 'Cervejas', precoCentavos: 1000, codigo: null,
  faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null,
  ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const mapa = (...ps: Produto[]) => new Map(ps.map((p) => [p.id, p]));
const regra = (extra: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r1', lojaId: 'L1', nome: 'Cervejas 3 por R$ 25', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2500,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
/** Item com retrato tirado do produto na hora do lançamento. */
const item = (id: string, p: Produto, quantidade: number, extra: Partial<ItemComanda> = {}, produtos = mapa(p)): ItemComanda => {
  const lancadoEm = extra.lancadoEm ?? T;
  return {
    id, produtoId: p.id, quantidade, escolhas: {}, observacao: '', pessoaId: 'u1', lancadoEm,
    escolhasCombo: null, retrato: retratoDe(p, extra.escolhas ?? {}, extra.escolhasCombo ?? null, produtos, lancadoEm),
    cancelado: false, pagas: [], origemIds: [], reducoes: Array.from({ length: quantidade }, () => []), ...extra,
  };
};
const comanda = (itens: ItemComanda[], extra: Partial<EstadoComanda> = {}): EstadoComanda => ({
  id: 'C1', mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1',
  fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [], ...extra,
});
const precos = (conta: ReturnType<typeof calcularConta>, itemId: string) =>
  conta.linhas.find((l) => l.itemId === itemId)!.unidades.map((u) => u.precoCentavos);
const regras = (conta: ReturnType<typeof calcularConta>, itemId: string) =>
  conta.linhas.find((l) => l.itemId === itemId)!.unidades.map((u) => u.regra);

describe('motor de preço: Leve N', () => {
  it('Review Focus 1: as 3 mais caras no grupo, repartição proporcional, a outra avulsa', () => {
    const a = produto({ id: 'a', precoCentavos: 1000 });
    const b = produto({ id: 'b', precoCentavos: 600 });
    const conta = calcularConta(comanda([item('ia', a, 2), item('ib', b, 2)]), mapa(a, b), [regra()]);
    expect(precos(conta, 'ia')).toEqual([961, 961]);
    expect(precos(conta, 'ib')).toEqual([578, 600]);
    expect(regras(conta, 'ia')).toEqual(['Leve N: Cervejas 3 por R$ 25', 'Leve N: Cervejas 3 por R$ 25']);
    expect(regras(conta, 'ib')).toEqual(['Leve N: Cervejas 3 por R$ 25', 'Normal']);
    expect(961 + 961 + 578).toBe(2500);
    expect(conta.totalCentavos).toBe(3100);
    expect(conta.linhas.map((l) => l.totalAbertoCentavos)).toEqual([1922, 1178]);
  });

  it('só fecha se economizar: promoção R$ 5 vence "3 por R$ 25"', () => {
    const cerveja = produto({ id: 'c', precoCentavos: 1000, promocao: { precoCentavos: 500, inicio: '2026-11-28T00:00:00Z', fim: '2026-11-29T00:00:00Z' } });
    const conta = calcularConta(comanda([item('i', cerveja, 3)]), mapa(cerveja), [regra()]);
    expect(conta.totalCentavos).toBe(1500);
    expect(regras(conta, 'i')).toEqual(['Promoção', 'Promoção', 'Promoção']);
  });

  it('grupo igual ao que pagariam não fecha', () => {
    const p = produto({ precoCentavos: 1000 });
    const conta = calcularConta(comanda([item('i', p, 3)]), mapa(p), [regra({ precoGrupoCentavos: 3000 })]);
    expect(regras(conta, 'i')).toEqual(['Normal', 'Normal', 'Normal']);
    expect(conta.totalCentavos).toBe(3000);
  });

  it('atacado depois do grupo: a faixa conta só as que sobraram', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }] });
    const conta = calcularConta(comanda([item('i', lata, 7)]), mapa(lata), [regra({ nome: '3 por R$ 12', precoGrupoCentavos: 1200 })]);
    expect(precos(conta, 'i')).toEqual([400, 400, 400, 400, 400, 400, 500]);
    expect(regras(conta, 'i').slice(5)).toEqual(['Leve N: 3 por R$ 12', 'Normal']);
    expect(conta.totalCentavos).toBe(2900);
  });

  it('atacado nas sobras quando alcança a faixa', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 2, precoUnitarioCentavos: 450 }] });
    // 5 latas: grupo de 3 (a 450 cada pagariam 1350 > 1200), sobram 2 que alcançam a faixa 2+
    const conta = calcularConta(comanda([item('i', lata, 5)]), mapa(lata), [regra({ nome: '3 por R$ 12', precoGrupoCentavos: 1200 })]);
    expect(precos(conta, 'i')).toEqual([400, 400, 400, 450, 450]);
    expect(regras(conta, 'i').slice(3)).toEqual(['Atacado 2+', 'Atacado 2+']);
  });

  it('Leve N vale pela hora do lançamento', () => {
    const p = produto({ precoCentavos: 1000 });
    const r = regra({ fim: '2026-11-28T22:00:00Z' });
    const dentro = calcularConta(comanda([item('i', p, 3, { lancadoEm: '2026-11-28T21:50:00Z' })]), mapa(p), [r]);
    expect(dentro.totalCentavos).toBe(2500);
    const fora = calcularConta(comanda([item('i', p, 3, { lancadoEm: '2026-11-28T22:10:00Z' })]), mapa(p), [r]);
    expect(fora.totalCentavos).toBe(3000);
    const inativa = calcularConta(comanda([item('i', p, 3)]), mapa(p), [regra({ ativa: false })]);
    expect(inativa.totalCentavos).toBe(3000);
  });

  it('categoria fora da regra não entra', () => {
    const p = produto({ categoria: 'Drinks' });
    const conta = calcularConta(comanda([item('i', p, 3)]), mapa(p), [regra()]);
    expect(conta.totalCentavos).toBe(3000);
  });

  it('disputa entre duas regras: vale a de maior economia; empate, a mais antiga', () => {
    const p = produto({ precoCentavos: 1000 });
    const velha = regra({ id: 'velha', nome: 'Velha', precoGrupoCentavos: 2500, atualizadoEm: '2026-01-01T00:00:00Z' });
    const nova = regra({ id: 'nova', nome: 'Nova', precoGrupoCentavos: 2000, atualizadoEm: '2026-06-01T00:00:00Z' });
    const conta = calcularConta(comanda([item('i', p, 3)]), mapa(p), [velha, nova]);
    expect(regras(conta, 'i')).toEqual(['Leve N: Nova', 'Leve N: Nova', 'Leve N: Nova']);
    expect(conta.totalCentavos).toBe(2000);
    const empate = calcularConta(comanda([item('i', p, 3)]), mapa(p), [regra({ id: 'b', nome: 'B', atualizadoEm: '2026-06-01T00:00:00Z' }), regra({ id: 'a', nome: 'A' })]);
    expect(regras(empate, 'i')).toEqual(['Leve N: A', 'Leve N: A', 'Leve N: A']);
  });

  it('grupo com 1 paga a R$ 10: as 2 abertas dividem o resto do grupo', () => {
    const p = produto({ precoCentavos: 1000 });
    const i = item('i', p, 3, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 1000, pagamentoId: 'P1' }] });
    const conta = calcularConta(comanda([i]), mapa(p), [regra()]);
    const linha = conta.linhas[0]!;
    expect(linha.quantidadeAberta).toBe(2);
    expect(linha.unidades.map((u) => u.precoCentavos)).toEqual([750, 750]);
    expect(linha.totalAbertoCentavos).toBe(1500);
    expect(linha.totalPagoPorItemCentavos).toBe(1000);
    expect(conta.totalCentavos).toBe(2500);
  });

  it('pagas acima do preço do grupo deixam as abertas em zero, nunca negativas', () => {
    const p = produto({ precoCentavos: 1000 });
    const i = item('i', p, 3, { pagas: [{ quantidade: 2, precoUnitarioCentavos: 1000, pagamentoId: 'P1' }] });
    const conta = calcularConta(comanda([i]), mapa(p), [regra({ precoGrupoCentavos: 1500 })]);
    expect(precos(conta, 'i')).toEqual([0]);
  });
});

describe('motor de preço: promoção nunca encarece', () => {
  it('grupo que tira as sobras da faixa e encarece a conta não fecha (contraexemplo da revisão)', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 350 }] });
    const conta = calcularConta(comanda([item('i', lata, 7)]), mapa(lata), [regra({ nome: '3 por R$ 10,40', precoGrupoCentavos: 1040 })]);
    expect(conta.totalCentavos).toBe(2450);
    expect(regras(conta, 'i')).toEqual(Array(7).fill('Atacado 6+'));
  });

  it('dois produtos da mesma categoria com faixa: fica a quantidade de grupos de menor total', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 350 }] });
    const long = produto({ id: 'long', precoCentavos: 600 });
    // sequência: (long, long, lata), (lata ×3), (lata ×3). Totais: 0 grupos 4000; 1 grupo 1000 + 7 × 350 = 3450;
    // 2 grupos 2000 + 4 × 500 = 4000; 3 grupos 3000 + 500 = 3500 → fica 1 grupo
    const conta = calcularConta(comanda([item('il', long, 2), item('ia', lata, 8)]), mapa(lata, long), [regra({ nome: '3 por R$ 10', precoGrupoCentavos: 1000 })]);
    expect(precos(conta, 'il')).toEqual([352, 352]);
    expect(precos(conta, 'ia')).toEqual([296, 350, 350, 350, 350, 350, 350, 350]);
    expect(regras(conta, 'ia').slice(0, 2)).toEqual(['Leve N: 3 por R$ 10', 'Atacado 6+']);
    expect(conta.totalCentavos).toBe(3450);
  });

  it('dois produtos da mesma categoria: todos os grupos quando é o menor total', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }] });
    const long = produto({ id: 'long', precoCentavos: 600 });
    // 0 grupos 4350; 1 grupo 3900; 2 grupos 3900; 3 grupos (sem sobras) 3600
    const conta = calcularConta(comanda([item('il', long, 2), item('ia', lata, 7)]), mapa(lata, long), [regra({ nome: '3 por R$ 12', precoGrupoCentavos: 1200 })]);
    expect(precos(conta, 'ia')).toEqual([354, 400, 400, 400, 400, 400, 400]);
    expect(conta.totalCentavos).toBe(3600);
  });

  it('grupo a grupo entre duas regras (difere de regra por regra)', () => {
    const cerveja = produto({ id: 'x', categoria: 'Cervejas', precoCentavos: 1000 });
    const drink = produto({ id: 'd', categoria: 'Drinks', precoCentavos: 700 });
    const a = regra({ id: 'a', nome: 'A', categorias: ['Cervejas', 'Drinks'], n: 2, precoGrupoCentavos: 1200 });
    const b = regra({ id: 'b', nome: 'B', categorias: ['Drinks'], n: 2, precoGrupoCentavos: 700 });
    // regra por regra: A fecha (x, x) e depois (d, d) = 2400; grupo a grupo: A (x, x), depois B (d, d) = 1900
    const conta = calcularConta(comanda([item('ix', cerveja, 2), item('id', drink, 2)]), mapa(cerveja, drink), [a, b]);
    expect(regras(conta, 'ix')).toEqual(['Leve N: A', 'Leve N: A']);
    expect(regras(conta, 'id')).toEqual(['Leve N: B', 'Leve N: B']);
    expect(conta.totalCentavos).toBe(1900);
  });

  it('faixa só vale se for mais barata que a promoção', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }],
      promocao: { precoCentavos: 300, inicio: '2026-11-28T00:00:00Z', fim: '2026-11-29T00:00:00Z' } });
    const conta = calcularConta(comanda([item('i', lata, 6)]), mapa(lata), []);
    expect(conta.totalCentavos).toBe(1800);
    expect(regras(conta, 'i')).toEqual(Array(6).fill('Promoção'));
  });

  it('faixa mais cara que o preço base não vale', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 2, precoUnitarioCentavos: 500 }] });
    const conta = calcularConta(comanda([item('i', lata, 2)]), mapa(lata), []);
    expect(regras(conta, 'i')).toEqual(['Normal', 'Normal']);
  });

  it('regras inválidas são ignoradas', () => {
    const p = produto({ precoCentavos: 1000 });
    const invalidas = [regra({ id: 'n1', n: 1, precoGrupoCentavos: 500 }), regra({ id: 'nf', n: 2.5 }),
      regra({ id: 'neg', precoGrupoCentavos: -1 }), regra({ id: 'frac', precoGrupoCentavos: 10.5 })];
    const conta = calcularConta(comanda([item('i', p, 3)]), mapa(p), invalidas);
    expect(conta.totalCentavos).toBe(3000);
  });
});

describe('motor de preço: promoção e combo', () => {
  it('promoção vale pela hora do lançamento, mesmo depois do fim', () => {
    const p = produto({ precoCentavos: 1000, promocao: { precoCentavos: 700, inicio: '2026-11-28T20:00:00Z', fim: '2026-11-28T22:00:00Z' } });
    const lancado = item('i', p, 1, { lancadoEm: '2026-11-28T21:50:00Z' });
    // a conta é lida às 23:00: o motor não usa a hora da leitura
    const conta = calcularConta(comanda([lancado]), mapa(p), []);
    expect(conta.linhas[0]!.unidades).toEqual([{ precoCentavos: 700, reducaoCentavos: 0, regra: 'Promoção' }]);
    const depois = calcularConta(comanda([item('i', p, 1, { lancadoEm: '2026-11-28T22:00:00Z' })]), mapa(p), []);
    expect(depois.linhas[0]!.unidades[0]).toMatchObject({ precoCentavos: 1000, regra: 'Normal' });
  });

  it('retrato vale, não o produto editado depois', () => {
    const p = produto({ precoCentavos: 1000 });
    const i = item('i', p, 1);
    const conta = calcularConta(comanda([i]), mapa(produto({ precoCentavos: 9999 })), []);
    expect(conta.totalCentavos).toBe(1000);
  });

  it('combo R$ 45 com copão + Red Bull lata (+300) = 4800, fora da regra de categoria', () => {
    const copao = produto({ id: 'copao', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2000,
      ficha: { fixos: [], grupos: [{ id: 'base', nome: 'Base', min: 1, max: 1, opcoes: [
        { id: 'redbull', nome: 'Red Bull lata', componentes: [], acrescimoCentavos: 300 }] }] } });
    const batata = produto({ id: 'batata', categoria: 'Porções', precoCentavos: 1500 });
    const combo = produto({ id: 'combo', nome: 'Combo', categoria: 'Cervejas', precoCentavos: 4500,
      combo: { componentes: [{ produtoId: 'copao', quantidade: 1 }, { produtoId: 'batata', quantidade: 1 }], utensilios: [] } });
    const produtos = mapa(copao, batata, combo);
    const umCombo: { produtoId: string; escolhas: Record<string, string[]> }[] = [{ produtoId: 'copao', escolhas: { base: ['redbull'] } }, { produtoId: 'batata', escolhas: {} }];
    const i = item('i', combo, 2, { escolhasCombo: [...umCombo, ...umCombo] }, produtos);
    const conta = calcularConta(comanda([i]), produtos, [regra({ n: 2, precoGrupoCentavos: 100 })]);
    expect(conta.linhas[0]!.unidades).toEqual([
      { precoCentavos: 4800, reducaoCentavos: 0, regra: 'Combo' }, { precoCentavos: 4800, reducaoCentavos: 0, regra: 'Combo' }]);
    expect(conta.totalCentavos).toBe(9600);
  });

  it('Ruling 19: o acréscimo de escolha é por unidade de combo (2 × R$ 35, um com +500 = 7500); retrato antigo como antes', () => {
    const copao = produto({ id: 'copao', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2000,
      ficha: { fixos: [], grupos: [{ id: 'base', nome: 'Base', min: 1, max: 1, opcoes: [
        { id: 'comum', nome: 'Comum', componentes: [], acrescimoCentavos: 0 },
        { id: 'premium', nome: 'Premium', componentes: [], acrescimoCentavos: 500 }] }] } });
    const combo = produto({ id: 'combo', nome: 'Combo 2 copões', categoria: 'Combos', precoCentavos: 3500,
      combo: { componentes: [{ produtoId: 'copao', quantidade: 2 }], utensilios: [] } });
    const produtos = mapa(copao, combo);
    const e = (o: string) => ({ produtoId: 'copao', escolhas: { base: [o] } });
    const i = item('i', combo, 2, { escolhasCombo: [e('comum'), e('premium'), e('comum'), e('comum')] }, produtos);
    const conta = calcularConta(comanda([i]), produtos, []);
    expect(conta.linhas[0]!.unidades.map((u) => u.precoCentavos)).toEqual([4000, 3500]);
    expect(conta.totalCentavos).toBe(7500);
    // retrato gravado antes do campo novo: o acréscimo inteiro em acrescimoCentavos, por unidade
    const { acrescimosPorUnidadeCentavos: _, ...antigo } = i.retrato;
    expect(calcularConta(comanda([{ ...i, retrato: { ...antigo, acrescimoCentavos: 500 } }]), produtos, []).totalCentavos).toBe(8000);
  });

  it('combo com promoção do retrato', () => {
    const combo = produto({ id: 'combo', precoCentavos: 4500, promocao: { precoCentavos: 4000, inicio: '2026-11-28T00:00:00Z', fim: '2026-11-29T00:00:00Z' },
      combo: { componentes: [{ produtoId: 'x', quantidade: 2 }], utensilios: [] } });
    const conta = calcularConta(comanda([item('i', combo, 1)]), mapa(combo), []);
    expect(conta.linhas[0]!.unidades[0]).toMatchObject({ precoCentavos: 4000, regra: 'Combo' });
  });
});

describe('motor de preço: descontos, final e eventos antigos', () => {
  it('reduções saem das unidades abertas (as últimas), nunca abaixo de zero', () => {
    const p = produto({ precoCentavos: 500 });
    const i = item('i', p, 3, {
      pagas: [{ quantidade: 1, precoUnitarioCentavos: 450, pagamentoId: 'P1' }],
      reducoes: [[{ descontoId: 'd0', centavos: 50 }], [{ descontoId: 'd1', centavos: 100 }, { descontoId: 'd2', centavos: 20 }], [{ descontoId: 'd1', centavos: 9999 }]],
    });
    const conta = calcularConta(comanda([i]), mapa(p), []);
    expect(conta.linhas[0]!.unidades).toEqual([
      { precoCentavos: 500, reducaoCentavos: 120, regra: 'Normal' }, { precoCentavos: 500, reducaoCentavos: 500, regra: 'Normal' }]);
    expect(conta.linhas[0]!.totalAbertoCentavos).toBe(380);
    expect(conta.descontoCentavos).toBe(670); // a paga conta os 50 que já levou, como na conta fechada
    expect(conta.totalCentavos).toBe(830);
    expect(conta.linhas[0]!.precoUnitarioCentavos).toBe(380);
  });

  it('c.final presente devolve os valores gravados, sem recalcular', () => {
    const p = produto({ precoCentavos: 1000 });
    const i = item('i', p, 3, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 900, pagamentoId: 'P1' }] });
    const final = { totalCentavos: 2600, linhas: [{ itemId: 'i', unidades: [
      { precoCentavos: 900, regra: 'pago' }, { precoCentavos: 900, regra: 'Leve N: X' },
      { precoCentavos: 1000, reducaoCentavos: 200, regra: 'Normal' }] }] };
    const c = comanda([i], { situacao: 'fechada', final, pagamentos: [{ id: 'P1', forma: 'pix', valorCentavos: 2600, recebidoCentavos: null, estornado: false, sessaoId: 'S1' }] });
    const conta = calcularConta(c, mapa(produto({ precoCentavos: 1 })), [regra({ precoGrupoCentavos: 3 })]);
    expect(conta.linhas).toEqual([{ itemId: 'i', quantidadeAberta: 2, precoUnitarioCentavos: 900,
      unidades: [{ precoCentavos: 900, reducaoCentavos: 0, regra: 'Leve N: X' }, { precoCentavos: 1000, reducaoCentavos: 200, regra: 'Normal' }],
      totalAbertoCentavos: 1700, totalPagoPorItemCentavos: 900 }]);
    expect(conta).toMatchObject({ totalCentavos: 2600, pagoCentavos: 2600, restanteCentavos: 0, creditoCentavos: 0, descontoCentavos: 200 });
  });

  it('comanda fechada sem valores gravados (evento antigo) é recalculada', () => {
    const p = produto({ precoCentavos: 1000 });
    const conta = calcularConta(comanda([item('i', p, 3)], { situacao: 'fechada', final: null }), mapa(p), [regra()]);
    expect(conta.totalCentavos).toBe(2500);
  });

  it('item sem retrato (evento antigo) usa o produto atual', () => {
    const p = produto({ precoCentavos: 800, ficha: { fixos: [], grupos: [{ id: 'g', nome: 'G', min: 1, max: 1, opcoes: [
      { id: 'o', nome: 'O', componentes: [], acrescimoCentavos: 150 }] }] } });
    const i = item('i', p, 2, { escolhas: { g: ['o'] } });
    delete (i as Partial<ItemComanda>).retrato;
    const conta = calcularConta(comanda([i]), mapa(p), []);
    expect(conta.linhas[0]!.unidades.map((u) => u.precoCentavos)).toEqual([950, 950]);
  });

  it('sem regras, igual à parte 2', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }] });
    const conta = calcularConta(comanda([item('a', lata, 2), item('b', lata, 4)]), mapa(lata), []);
    expect(conta.totalCentavos).toBe(2700);
    expect(regras(conta, 'a')).toEqual(['Atacado 6+', 'Atacado 6+']);
    expect(conta.descontoCentavos).toBe(0);
  });

  it('determinístico: mesma entrada, mesmo resultado', () => {
    const a = produto({ id: 'a', precoCentavos: 1000 });
    const b = produto({ id: 'b', precoCentavos: 1000 });
    const c = comanda([item('ib', b, 2), item('ia', a, 2)]);
    const r1 = calcularConta(c, mapa(a, b), [regra()]);
    const r2 = calcularConta(structuredClone(c), mapa(b, a), [regra()]);
    expect(r2).toEqual(r1);
    // empate no preço e na hora: ordem pelo id do item
    expect(regras(r1, 'ia')).toEqual(['Leve N: Cervejas 3 por R$ 25', 'Leve N: Cervejas 3 por R$ 25']);
    expect(regras(r1, 'ib')).toEqual(['Leve N: Cervejas 3 por R$ 25', 'Normal']);
  });
});

describe('motor de preço: Leve N v2 (família, produto, atacado no horário)', () => {
  it('família "3 por R$ 25" + "6 por R$ 45" com 7 latas de R$ 10: 1 grupo de 6 (4500) + 1 avulsa (1000)', () => {
    const lata = produto({ id: 'lata', precoCentavos: 1000 });
    const tres = regra({ id: 'tres', nome: '3 por R$ 25', precoGrupoCentavos: 2500 });
    const seis = regra({ id: 'seis', nome: '6 por R$ 45', n: 6, precoGrupoCentavos: 4500 });
    const conta = calcularConta(comanda([item('i', lata, 7)]), mapa(lata), [tres, seis]);
    expect(conta.totalCentavos).toBe(5500);
    expect(precos(conta, 'i')).toEqual([750, 750, 750, 750, 750, 750, 1000]);
    expect(regras(conta, 'i')).toEqual([...Array(6).fill('Leve N: 6 por R$ 45'), 'Normal']);
  });

  it('família: a combinação de maior economia vence o maior grupo sozinho (6 latas, "3 por R$ 25" e "4 por R$ 32")', () => {
    const lata = produto({ id: 'lata', precoCentavos: 1000 });
    const tres = regra({ id: 'tres', nome: '3 por R$ 25', precoGrupoCentavos: 2500 });
    const quatro = regra({ id: 'quatro', nome: '4 por R$ 32', n: 4, precoGrupoCentavos: 3200 });
    // um grupo por vez: 4 por 32 (economia 800) e sobram 2 avulsas = 5200; família: 3 + 3 = 5000
    const conta = calcularConta(comanda([item('i', lata, 6)]), mapa(lata), [quatro, tres]);
    expect(conta.totalCentavos).toBe(5000);
    expect(regras(conta, 'i')).toEqual(Array(6).fill('Leve N: 3 por R$ 25'));
  });

  it('família: empate na economia fica com menos grupos', () => {
    const p = produto({ precoCentavos: 1500 });
    const dois = regra({ id: 'dois', nome: '2 por R$ 20', n: 2, precoGrupoCentavos: 2000 });
    const quatro = regra({ id: 'quatro', nome: '4 por R$ 40', n: 4, precoGrupoCentavos: 4000 });
    const conta = calcularConta(comanda([item('i', p, 4)]), mapa(p), [dois, quatro]);
    expect(conta.totalCentavos).toBe(4000);
    expect(regras(conta, 'i')).toEqual(Array(4).fill('Leve N: 4 por R$ 40'));
  });

  it('família: 9 latas com "3 por R$ 25" e "6 por R$ 45" = 6 + 3 (7000)', () => {
    const lata = produto({ id: 'lata', precoCentavos: 1000 });
    const tres = regra({ id: 'tres', nome: '3 por R$ 25', precoGrupoCentavos: 2500 });
    const seis = regra({ id: 'seis', nome: '6 por R$ 45', n: 6, precoGrupoCentavos: 4500 });
    const conta = calcularConta(comanda([item('i', lata, 9)]), mapa(lata), [tres, seis]);
    expect(conta.totalCentavos).toBe(7000);
  });

  it('regra por produto pega o produto fora da categoria', () => {
    const gin = produto({ id: 'gin', categoria: 'Drinks', precoCentavos: 1000 });
    const r = regra({ nome: '2 gin por R$ 15', categorias: ['Cervejas'], produtos: ['gin'], n: 2, precoGrupoCentavos: 1500 });
    const conta = calcularConta(comanda([item('i', gin, 2)]), mapa(gin), [r]);
    expect(conta.totalCentavos).toBe(1500);
    expect(regras(conta, 'i')).toEqual(['Leve N: 2 gin por R$ 15', 'Leve N: 2 gin por R$ 15']);
    const outro = produto({ id: 'vodka', categoria: 'Drinks', precoCentavos: 1000 });
    expect(calcularConta(comanda([item('i', outro, 2)]), mapa(outro), [r]).totalCentavos).toBe(2000);
  });

  it('regra antiga (sem produtos, acompanha com insumoId) vale pela categoria', () => {
    const p = produto({ precoCentavos: 1000 });
    const antiga = { ...regra(), acompanha: { insumoId: 'gelo', quantidade: 1 } } as unknown as RegraLeveN;
    delete (antiga as Partial<RegraLeveN>).produtos;
    const conta = calcularConta(comanda([item('i', p, 3)]), mapa(p), [antiga]);
    expect(conta.totalCentavos).toBe(2500);
  });

  it('atacado na janela 08:00–17:00: lançado às 18:00 sem faixa, às 09:00 com faixa', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 2, precoUnitarioCentavos: 450 }] });
    const atacado = { modo: 'horario' as const, inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' };
    const noite = calcularConta(comanda([item('i', lata, 2, { lancadoEm: '2026-11-28T21:00:00Z' })]), mapa(lata), [], { atacado });
    expect(noite.totalCentavos).toBe(1000);
    expect(regras(noite, 'i')).toEqual(['Normal', 'Normal']);
    const manha = calcularConta(comanda([item('i', lata, 2, { lancadoEm: '2026-11-28T12:00:00Z' })]), mapa(lata), [], { atacado });
    expect(manha.totalCentavos).toBe(900);
    expect(regras(manha, 'i')).toEqual(['Atacado 2+', 'Atacado 2+']);
    // sem opções o atacado vale sempre
    expect(calcularConta(comanda([item('i', lata, 2, { lancadoEm: '2026-11-28T21:00:00Z' })]), mapa(lata), []).totalCentavos).toBe(900);
  });

  it('atacadoPermitido: false ignora a faixa alcançada (padrão true)', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 2, precoUnitarioCentavos: 450 }] });
    const c = comanda([item('i', lata, 2)]);
    expect(calcularConta(c, mapa(lata), [], { atacadoPermitido: false }).totalCentavos).toBe(1000);
    expect(regras(calcularConta(c, mapa(lata), [], { atacadoPermitido: false }), 'i')).toEqual(['Normal', 'Normal']);
    expect(calcularConta(c, mapa(lata), [], { atacadoPermitido: true }).totalCentavos).toBe(900);
    expect(calcularConta(c, mapa(lata), []).totalCentavos).toBe(900);
  });

  it('atacado fora da janela: unidades lançadas fora não contam para a faixa', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 3, precoUnitarioCentavos: 450 }] });
    const atacado = { modo: 'horario' as const, inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' };
    const c = comanda([item('dia', lata, 2, { lancadoEm: '2026-11-28T12:00:00Z' }), item('noite', lata, 2, { lancadoEm: '2026-11-28T21:00:00Z' })]);
    const conta = calcularConta(c, mapa(lata), [], { atacado });
    expect(regras(conta, 'dia')).toEqual(['Normal', 'Normal']);
    expect(conta.totalCentavos).toBe(2000);
  });
});

describe('motor de preço: atacado só no primeiro tamanho (fabrico na hora)', () => {
  const tamanhos = {
    id: 'fabrico:tamanho', nome: 'Tamanho', min: 1, max: 1, papel: 'tamanho' as const,
    opcoes: [
      { id: 'tamanho:300 ml', nome: '300 ml', componentes: [], acrescimoCentavos: 0 },
      { id: 'tamanho:500 ml', nome: '500 ml', componentes: [], acrescimoCentavos: 500 },
    ],
  };
  const suco = produto({
    id: 'suco', categoria: 'Sucos', precoCentavos: 1000, faixasPreco: [{ aPartirDe: 10, precoUnitarioCentavos: 800 }],
    ficha: { fixos: [], grupos: [tamanhos] },
  });
  const de = (t: '300 ml' | '500 ml') => ({ escolhas: { 'fabrico:tamanho': [`tamanho:${t}`] } });

  it('5 de 300 ml e 5 de 500 ml não alcançam a faixa de 10', () => {
    const conta = calcularConta(comanda([item('a', suco, 5, de('300 ml')), item('b', suco, 5, de('500 ml'))]), mapa(suco), []);
    expect(precos(conta, 'a')).toEqual([1000, 1000, 1000, 1000, 1000]);
    expect(precos(conta, 'b')).toEqual([1500, 1500, 1500, 1500, 1500]);
  });

  it('10 do primeiro tamanho pegam o atacado', () => {
    const conta = calcularConta(comanda([item('a', suco, 10, de('300 ml'))]), mapa(suco), []);
    expect(new Set(precos(conta, 'a'))).toEqual(new Set([800]));
    expect(regras(conta, 'a')[0]).toBe('Atacado 10+');
  });

  it('10 do tamanho maior pagam o balcão mais o acréscimo', () => {
    const conta = calcularConta(comanda([item('b', suco, 10, de('500 ml'))]), mapa(suco), []);
    expect(new Set(precos(conta, 'b'))).toEqual(new Set([1500]));
    expect(new Set(regras(conta, 'b'))).toEqual(new Set(['Normal']));
  });

  it('o atacado de um produto sem tamanhos continua igual', () => {
    const lata = produto({ id: 'lata', precoCentavos: 500, faixasPreco: [{ aPartirDe: 10, precoUnitarioCentavos: 450 }] });
    const conta = calcularConta(comanda([item('l', lata, 10)]), mapa(lata), []);
    expect(new Set(precos(conta, 'l'))).toEqual(new Set([450]));
  });
});
