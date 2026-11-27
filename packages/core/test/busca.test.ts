import { test, expect } from 'vitest';
import { normalize, createMenuSearch, highlight } from '../src/busca';

const menu = [
  { id: 'c1', name: 'Pizzas', items: [
    { id: 1, code: '101', name: 'Pizza Calabresa', description: 'Molho, muçarela, calabresa e cebola' },
    { id: 2, code: '102', name: 'Frango com Catupiry', description: 'Frango desfiado e catupiry' },
    { id: 3, code: '103', name: 'Portuguesa', description: 'Presunto, ovo, cebola e azeitona' },
  ] },
  { id: 'c2', name: 'Lanches', items: [
    { id: 4, code: '201', name: 'X-Tudo', description: 'Pão, hambúrguer, bacon, ovo' },
    { id: 5, code: '202', name: 'Macarrão na Chapa', description: 'Com calabresa' },
  ] },
  { id: 'c3', name: 'Bebidas', items: [
    { id: 6, code: '1010', name: 'Água sem gás', description: '500ml' },
  ] },
];
const ids = (r: { items: Array<{ item: any }> }) => r.items.map((x) => x.item.id);

test('normalize remove acentos, maiúsculas e pontuação', () => {
  expect(normalize('  MACARRÃO  na Chápa! ')).toBe('macarrao na chapa');
  expect(normalize('X-Tudo')).toBe('x tudo');
  expect(normalize(null)).toBe('');
});

test('busca vazia devolve o cardápio inteiro', () => {
  const r = createMenuSearch(menu).search('   ');
  expect(r.total).toBe(6);
  expect(r.categories.length).toBe(3);
});

test('ignora acentos e maiúsculas (igual às 3 plataformas)', () => {
  const s = createMenuSearch(menu);
  expect(ids(s.search('macarrao'))).toEqual([5]);
  expect(ids(s.search('MACARRÃO'))).toEqual([5]);
  expect(ids(s.search('agua'))).toEqual([6]);
});

test('várias palavras em qualquer ordem (melhor que Anota AI/InstaDelivery)', () => {
  const s = createMenuSearch(menu);
  expect(ids(s.search('frango catupiry'))).toEqual([2]);
  expect(ids(s.search('catupiry frango'))).toEqual([2]);
});

test('palavras podem estar espalhadas entre nome, descrição e categoria (melhor que Saipos)', () => {
  const s = createMenuSearch(menu);
  expect(ids(s.search('pizza cebola'))).toEqual([1, 3]);
});

test('nome pesa mais que descrição na ordenação', () => {
  const r = createMenuSearch(menu).search('calabresa');
  expect(ids(r)).toEqual([1, 5]); // nome antes de "Com calabresa" na descrição
});

test('categorias sem resultado somem', () => {
  const r = createMenuSearch(menu).search('calabresa');
  expect(r.categories.map((c) => c.id)).toEqual(['c1', 'c2']);
});

test('caracteres especiais não quebram a busca (bug do Anota AI)', () => {
  const s = createMenuSearch(menu);
  expect(s.search('pizza (').total).toBe(s.search('pizza').total);
  expect(() => s.search('[*+?')).not.toThrow();
});

test('"xtudo" e "x tudo" encontram "X-Tudo"', () => {
  const s = createMenuSearch(menu);
  expect(ids(s.search('xtudo'))).toEqual([4]);
  expect(ids(s.search('x tudo'))).toEqual([4]);
});

test('modo PDV: código exato vem primeiro (como o modo caixa do InstaDelivery)', () => {
  const s = createMenuSearch(menu, { mode: 'pdv' });
  const r = s.search('101');
  expect(r.items[0]!.item.id).toBe(1);
  expect(ids(r).includes(6)).toBe(true); // 1010 começa com 101
});

test('modo cardápio não procura pelo código interno', () => {
  expect(createMenuSearch(menu).search('202').total).toBe(0);
});

test('sugestão quando digita errado', () => {
  const r = createMenuSearch(menu).search('calabreza');
  expect(r.total).toBe(0);
  expect(r.suggestion).toBe('calabresa');
  expect(createMenuSearch(menu).search('portugesa frango').suggestion).toBe('portuguesa frango');
});

test('highlight marca o trecho mesmo com acento e escapa HTML', () => {
  expect(highlight('Macarrão na Chapa', 'macarrao')).toBe('<mark>Macarrão</mark> na Chapa');
  expect(highlight('<b>Pão</b>', 'pao')).toBe('&lt;b&gt;<mark>Pão</mark>&lt;/b&gt;');
});
