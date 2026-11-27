import { test, expect } from 'vitest';
import { parseReais, formatarReais } from '../src/dinheiro';

test('parseReais aceita formatos brasileiros', () => {
  expect(parseReais('12,90')).toBe(1290);
  expect(parseReais('R$ 9,99')).toBe(999);
  expect(parseReais('1.234,56')).toBe(123456);
  expect(parseReais('12.9')).toBe(1290);
  expect(parseReais(12.9)).toBe(1290);
  expect(parseReais('abc')).toBeNull();
});

test('parseReais trata ponto seguido de 3 dígitos como separador de milhar', () => {
  expect(parseReais('1.234')).toBe(123400);
});

test('formatarReais', () => {
  expect(formatarReais(123456)).toBe('R$ 1.234,56');
});
