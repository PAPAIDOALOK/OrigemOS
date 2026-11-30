import { describe, test, expect } from 'vitest';
import { validarFornecedor, buscarFornecedores, formatarCnpj, type Fornecedor } from '../src/fornecedor';

const base = (o: Partial<Fornecedor> = {}): Fornecedor => ({
  id: 'f1',
  lojaId: 'l1',
  nome: 'Distribuidora Central',
  cnpj: null,
  telefone: '',
  celular: '',
  email: null,
  endereco: null,
  observacoes: '',
  arquivado: false,
  atualizadoEm: '2026-11-30T10:00:00.000Z',
  ...o,
});

describe('validarFornecedor', () => {
  test('só o nome já passa', () => {
    expect(() => validarFornecedor(base())).not.toThrow();
  });
  test('nome é obrigatório', () => {
    expect(() => validarFornecedor(base({ nome: '  ' }))).toThrow('Nome é obrigatório');
  });
  test('CNPJ válido pontuado ou só dígitos', () => {
    expect(() => validarFornecedor(base({ cnpj: '11.222.333/0001-81' }))).not.toThrow();
    expect(() => validarFornecedor(base({ cnpj: '11222333000181' }))).not.toThrow();
  });
  test('CNPJ com dígito errado ou tamanho errado', () => {
    expect(() => validarFornecedor(base({ cnpj: '11.222.333/0001-82' }))).toThrow('CNPJ inválido');
    expect(() => validarFornecedor(base({ cnpj: '123' }))).toThrow('CNPJ inválido');
  });
  test('telefone e celular', () => {
    expect(() => validarFornecedor(base({ telefone: '(11) 3333-4444', celular: '11 98888-7777' }))).not.toThrow();
    expect(() => validarFornecedor(base({ telefone: '1234' }))).toThrow('Telefone inválido');
    expect(() => validarFornecedor(base({ celular: '1234' }))).toThrow('Celular inválido');
  });
  test('e-mail', () => {
    expect(() => validarFornecedor(base({ email: 'contato@ambev.com.br' }))).not.toThrow();
    expect(() => validarFornecedor(base({ email: 'contato@' }))).toThrow('E-mail inválido');
  });
});

describe('buscarFornecedores', () => {
  const lista = [
    base({ id: 'a', nome: 'Zé Bebidas' }),
    base({ id: 'b', nome: 'AMBEV S.A.', cnpj: '11.222.333/0001-81', email: 'contato@ambev.com.br' }),
    base({ id: 'c', nome: 'Água Mineral Ltda', cnpj: '11222333000181' }),
    base({ id: 'd', nome: 'Ambev Antiga', arquivado: true }),
  ];
  test('nome sem acento nem maiúscula', () => {
    expect(buscarFornecedores(lista, 'ambev').map((f) => f.id)).toEqual(['b']);
    expect(buscarFornecedores(lista, 'agua min').map((f) => f.id)).toEqual(['c']);
  });
  test('CNPJ por dígitos, com ou sem pontuação gravada', () => {
    expect(buscarFornecedores(lista, '11222333').map((f) => f.id)).toEqual(['c', 'b']);
  });
  test('e-mail', () => {
    expect(buscarFornecedores(lista, 'contato@').map((f) => f.id)).toEqual(['b']);
  });
  test('texto vazio devolve ativos em ordem pt-BR', () => {
    expect(buscarFornecedores(lista, '').map((f) => f.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('formatarCnpj', () => {
  test('formata 14 dígitos', () => {
    expect(formatarCnpj('11222333000181')).toBe('11.222.333/0001-81');
  });
  test('outro tamanho volta igual', () => {
    expect(formatarCnpj('123')).toBe('123');
  });
});
