import { test, expect } from 'vitest';
import { importarCardapio, importarExportSaipos, MAPA_SIMPLES } from '../src/importar';
import type { Contexto, Produto } from '../src/tipos';

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'a', agora: '2026-11-27T10:00:00Z', novoId: () => `id${++n}` });
const batata = { Produto: 'Batata Frita (500g)', Categoria: 'PORÇÕES', Preço: 'R$ 29,90', Código: ' 12 ' };

test('linha nova vira produto com ficha vazia', () => {
  const r = importarCardapio([batata], [], ctx());
  expect(r.novos).toHaveLength(1);
  expect(r.novos[0]).toMatchObject({
    lojaId: 'L1', nome: 'Batata Frita (500g)', categoria: 'PORÇÕES', precoCentavos: 2990,
    codigo: '12', faixasPreco: [], ficha: { fixos: [], grupos: [] }, ativo: true, atualizadoEm: '2026-11-27T10:00:00Z',
  });
  expect(r.novos[0]!.id).toMatch(/^id/);
});

test('importar duas vezes não gera novos nem atualizados', () => {
  const a = importarCardapio([batata], [], ctx());
  const b = importarCardapio([batata], a.novos, ctx());
  expect(b.novos).toEqual([]);
  expect(b.atualizados).toEqual([]);
});

test('preço mudou: atualizado com mesmo id e ficha, sem mutar', () => {
  const a = importarCardapio([batata], [], ctx());
  const orig = a.novos[0]!;
  const copia = structuredClone(orig);
  const c2 = { ...ctx(), agora: '2026-12-01T00:00:00Z' };
  const b = importarCardapio([{ ...batata, Preço: '31,00' }], [orig], c2);
  expect(b.novos).toEqual([]);
  expect(b.atualizados).toEqual([{ ...orig, precoCentavos: 3100, atualizadoEm: '2026-12-01T00:00:00Z' }]);
  expect(orig).toEqual(copia);
});

test('só casa existentes da mesma loja', () => {
  const a = importarCardapio([batata], [], ctx());
  const outra = { ...a.novos[0]!, lojaId: 'L2' } as Produto;
  const b = importarCardapio([batata], [outra], ctx());
  expect(b.novos).toHaveLength(1);
});

test('linhas inválidas são ignoradas com número da linha', () => {
  const r = importarCardapio([
    { Produto: 'A', Categoria: 'X', Preço: 'abc' },
    { Produto: '  ', Categoria: 'X', Preço: '1,00' },
    { Produto: 'B', Categoria: 'X', Preço: '-1,00' },
    { Produto: 'C', Categoria: 'X' },
    { Produto: 'D', Categoria: '', Preço: '1,00' },
    { Produto: 'E', Categoria: 'X', Preço: '2,00' },
    { Produto: 'e', Categoria: 'x', Preço: '3,00' },
  ], [], ctx());
  expect(r.ignoradas).toEqual([
    { linha: 2, motivo: 'Preço inválido' },
    { linha: 3, motivo: 'Sem nome' },
    { linha: 4, motivo: 'Preço inválido' },
    { linha: 5, motivo: 'Preço inválido' },
    { linha: 6, motivo: 'Sem categoria' },
    { linha: 8, motivo: 'Duplicada na planilha' },
  ]);
  expect(r.novos.map((p) => p.nome)).toEqual(['E']);
  expect(r.novos[0]!.codigo).toBeNull();
});

test('cabeçalhos em minúsculas sem acento funcionam', () => {
  const r = importarCardapio([{ produto: 'Coca', categoria: 'Bebidas', preco: '6,00' }], [], ctx());
  expect(r.novos[0]!.precoCentavos).toBe(600);
  const r2 = importarCardapio([{ ' PRODUTO ': 'Coca', CATEGORIA: 'Bebidas', 'PREÇO': 6 }], [], ctx(), MAPA_SIMPLES);
  expect(r2.novos).toHaveLength(1);
});

const prato = (o: Record<string, string>) => ({
  Tipo: 'PRATO', Categoria: 'BEBIDAS', Tamanho: 'Único', 'Descrição': 'X', Complemento: ' - ', 'Preço': 'R$1,00',
  'Pesável': 'Não', 'Código Saipos': '1', Inativo: 'Ativo', ...o,
});
const compl = (o: Record<string, string>) => prato({ Tipo: 'COMPLEMENTO', ...o });

test('saipos: prato simples', () => {
  const r = importarExportSaipos([prato({ 'Descrição': 'Aguá 500ml', 'Preço': 'R$3,00', 'Código Saipos': '41677786' })], [], ctx());
  expect(r.novos).toHaveLength(1);
  expect(r.novos[0]).toMatchObject({ nome: 'Aguá 500ml', categoria: 'BEBIDAS', precoCentavos: 300, codigo: '41677786', ativo: true });
  expect(r.resumo).toEqual({ produtos: 1, categorias: 1, grupos: 0, opcoes: 0 });
});

test('saipos: inativo vira ativo=false e categoria é aparada', () => {
  const r = importarExportSaipos([prato({ Categoria: 'PORÇÕES ', Inativo: 'Inativo' })], [], ctx());
  expect(r.novos[0]).toMatchObject({ ativo: false, categoria: 'PORÇÕES' });
});

test('saipos: tamanhos viram um produto com grupo Tamanho', () => {
  const c = (tamanho: string, preco: string, cod: string) =>
    prato({ Categoria: 'CAFE COADO ', Tamanho: tamanho, 'Descrição': 'CAFE COADO', 'Preço': preco, 'Código Saipos': cod });
  const r = importarExportSaipos([c('CAFE C/ LEITE', 'R$6,00', '4'), c('50ML', 'R$2,00', '1'), c('70ML', 'R$3,00', '2'), c('100ML', 'R$5,00', '3')], [], ctx());
  expect(r.novos).toHaveLength(1);
  const p = r.novos[0]!;
  expect(p.precoCentavos).toBe(200);
  expect(p.codigo).toBe('1');
  expect(p.ficha.grupos).toHaveLength(1);
  expect(p.ficha.grupos[0]).toMatchObject({ nome: 'Tamanho', min: 1, max: 1 });
  expect(p.ficha.grupos[0]!.opcoes.map((o) => o.acrescimoCentavos)).toEqual([400, 0, 100, 300]);
});

test('saipos: complementos viram grupo com opções', () => {
  const r = importarExportSaipos([
    prato({ 'Descrição': 'Batida de pinga/vodka', 'Código Saipos': '41677846', 'Preço': 'R$12,00' }),
    compl({ Complemento: 'Escolha sua pinga/vodka - 51', 'Preço': 'R$0,00', 'Código Saipos': '41677846.26918996' }),
    compl({ Complemento: 'Escolha sua pinga/vodka - PITU', 'Preço': 'R$8,00', 'Código Saipos': '41677846.26919003' }),
  ], [], ctx());
  const g = r.novos[0]!.ficha.grupos;
  expect(g).toHaveLength(1);
  expect(g[0]).toMatchObject({ nome: 'Escolha sua pinga/vodka', min: 0, max: 1 });
  expect(g[0]!.opcoes.map((o) => [o.nome, o.acrescimoCentavos])).toEqual([['51', 0], ['PITU', 800]]);
  expect(r.resumo).toEqual({ produtos: 1, categorias: 1, grupos: 1, opcoes: 2 });
});

test('saipos: grupo "+ADD" permite todas as opções', () => {
  const r = importarExportSaipos([
    prato({ 'Descrição': 'Lanche', 'Código Saipos': '10', Categoria: 'LANCHES' }),
    compl({ Complemento: '+ADD TUBINADA PRO MAX (LANCHE) - HAMBURGER ', 'Código Saipos': '10.1' }),
    compl({ Complemento: '+ADD TUBINADA PRO MAX (LANCHE) - BACON', 'Código Saipos': '10.2' }),
  ], [], ctx());
  expect(r.novos[0]!.ficha.grupos[0]).toMatchObject({ nome: '+ADD TUBINADA PRO MAX (LANCHE)', max: 2 });
  expect(r.novos[0]!.ficha.grupos[0]!.opcoes[0]!.nome).toBe('HAMBURGER');
});

test('saipos: complemento sem produto é ignorado', () => {
  const r = importarExportSaipos([compl({ Complemento: 'G - O', 'Código Saipos': '99.1' })], [], ctx());
  expect(r.ignoradas).toEqual([{ linha: 2, motivo: 'Complemento sem produto' }]);
});

test('saipos: duplicada Único é ignorada, primeira vence', () => {
  const t = (preco: string, cod: string) => prato({ Categoria: 'MERCENARIA', 'Descrição': 'Tang uva 18g', 'Preço': preco, 'Código Saipos': cod });
  const r = importarExportSaipos([t('R$1,00', '1'), t('R$2,00', '2')], [], ctx());
  expect(r.novos).toHaveLength(1);
  expect(r.novos[0]!.precoCentavos).toBe(100);
  expect(r.ignoradas).toEqual([{ linha: 3, motivo: 'Duplicada na planilha' }]);
});

test('saipos: grupo que começa com + (sem ADD) permite todas as opções', () => {
  const r = importarExportSaipos([
    prato({ 'Descrição': 'X-BURGUER', 'Código Saipos': '20', Categoria: 'LANCHES' }),
    compl({ Complemento: '+ PORCAO DE BATATA ORIGEM (200g) - BATATA', 'Código Saipos': '20.1' }),
    compl({ Complemento: '+ PORCAO DE BATATA ORIGEM (200g) - BATATA C/ CHEDDAR', 'Código Saipos': '20.2' }),
  ], [], ctx());
  expect(r.novos[0]!.ficha.grupos[0]).toMatchObject({ nome: '+ PORCAO DE BATATA ORIGEM (200g)', max: 2 });
});

test('saipos: sem coluna Inativo o produto fica ativo', () => {
  const { Inativo: _i, ...sem } = prato({});
  expect(importarExportSaipos([sem], [], ctx()).novos[0]!.ativo).toBe(true);
});

// cardápio com prato simples com complementos e prato com tamanhos (o complemento usa o código de um tamanho)
const linhasReimport = () => [
  prato({ 'Descrição': 'Batida', 'Código Saipos': '500', 'Preço': 'R$12,00' }),
  compl({ Complemento: 'Escolha sua pinga - 51', 'Preço': 'R$0,00', 'Código Saipos': '500.1' }),
  compl({ Complemento: 'Escolha sua pinga - PITU', 'Preço': 'R$8,00', 'Código Saipos': '500.2' }),
  prato({ Categoria: 'COPÕES', 'Descrição': 'Copão', Tamanho: '500ML', 'Preço': 'R$20,00', 'Código Saipos': '600' }),
  prato({ Categoria: 'COPÕES', 'Descrição': 'Copão', Tamanho: '700ML', 'Preço': 'R$25,00', 'Código Saipos': '601' }),
  compl({ Complemento: 'Gelo - Coco', 'Preço': 'R$0,00', 'Código Saipos': '601.9' }),
  compl({ Complemento: '+ADD - Morango', 'Preço': 'R$2,00', 'Código Saipos': '600.7' }),
];

test('saipos: reimportar as mesmas linhas sobre os produtos já gravados não muda nada', () => {
  const semeados = importarExportSaipos(linhasReimport(), [], ctx()).novos;
  // o usuário já preencheu a ficha de uma opção: reimportar não pode mexer
  semeados[0]!.ficha.grupos[0]!.opcoes[0]!.componentes = [{ insumoId: 'pinga', quantidade: 50 }];
  const r = importarExportSaipos(linhasReimport(), semeados, ctx());
  expect(r.ignoradas).toEqual([]);
  expect(r.novos).toEqual([]);
  expect(r.atualizados).toEqual([]);
});

test('saipos: complemento novo num produto existente acrescenta só a opção', () => {
  const semeados = importarExportSaipos(linhasReimport(), [], ctx()).novos;
  semeados[0]!.ficha.grupos[0]!.opcoes[0]!.componentes = [{ insumoId: 'pinga', quantidade: 50 }];
  const antes = structuredClone(semeados);
  const r = importarExportSaipos([
    ...linhasReimport(),
    compl({ Complemento: 'Escolha sua pinga - YPIOCA', 'Preço': 'R$5,00', 'Código Saipos': '500.3' }),
    compl({ Complemento: 'Gelo - Melancia', 'Preço': 'R$0,00', 'Código Saipos': '600.8' }), // tamanho: código não guardado
  ], semeados, ctx());
  expect(r.ignoradas).toEqual([]);
  expect(r.novos).toEqual([]);
  expect(semeados).toEqual(antes); // não muta os existentes
  expect(r.atualizados.map((p) => p.id)).toEqual([semeados[0]!.id, semeados[1]!.id]);
  const batida = r.atualizados[0]!;
  expect(batida.atualizadoEm).toBe('2026-11-27T10:00:00Z');
  expect(batida.ficha.grupos).toHaveLength(1);
  expect(batida.ficha.grupos[0]!.id).toBe(antes[0]!.ficha.grupos[0]!.id);
  expect(batida.ficha.grupos[0]!.opcoes.map((o) => [o.nome, o.acrescimoCentavos])).toEqual([['51', 0], ['PITU', 800], ['YPIOCA', 500]]);
  expect(batida.ficha.grupos[0]!.opcoes[0]!.componentes).toEqual([{ insumoId: 'pinga', quantidade: 50 }]);
  const copao = r.atualizados[1]!;
  expect(copao.ficha.grupos.find((g) => g.nome === 'Gelo')!.opcoes.map((o) => o.nome)).toEqual(['Coco', 'Melancia']);
});

test('saipos: complemento de prato fora da planilha cai no produto existente pelo código guardado ou pelo grupo/opção', () => {
  const semeados = importarExportSaipos(linhasReimport(), [], ctx()).novos;
  const r = importarExportSaipos([
    compl({ Complemento: 'Escolha sua pinga - CACHACA', 'Preço': 'R$3,00', 'Código Saipos': '500.4' }), // código guardado
    compl({ Complemento: 'Gelo - Coco', 'Preço': 'R$0,00', 'Código Saipos': '601.9' }), // tamanho: acha pelo grupo/opção
    compl({ Complemento: 'Gelo - Limão', 'Preço': 'R$0,00', 'Código Saipos': '601.10' }), // nada bate: sem produto
  ], semeados, ctx());
  expect(r.ignoradas).toEqual([{ linha: 4, motivo: 'Complemento sem produto' }]);
  expect(r.atualizados).toHaveLength(1);
  expect(r.atualizados[0]!.ficha.grupos[0]!.opcoes.map((o) => o.nome)).toEqual(['51', 'PITU', 'CACHACA']);
});
