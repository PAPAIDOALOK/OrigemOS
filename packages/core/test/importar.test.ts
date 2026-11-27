import { test, expect } from 'vitest';
import { importarCardapio, MAPA_SAIPOS } from '../src/importar';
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
  const r2 = importarCardapio([{ ' PRODUTO ': 'Coca', CATEGORIA: 'Bebidas', 'PREÇO': 6 }], [], ctx(), MAPA_SAIPOS);
  expect(r2.novos).toHaveLength(1);
});
