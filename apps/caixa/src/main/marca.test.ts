import { mkdirSync, mkdtempSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  arquivoDoLogo, historicoDeLogos, lerCupom, MSG_LOGO_GRANDE, MSG_LOGO_INVALIDO, salvarCupom, salvarLogo,
} from './marca';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

let pasta: string;
beforeEach(() => { pasta = join(mkdtempSync(join(tmpdir(), 'marca-')), 'marca'); });
afterEach(() => { rmSync(join(pasta, '..'), { recursive: true, force: true }); });

describe('logos', () => {
  it('um PNG válido é salvo e listado', () => {
    const id = salvarLogo(pasta, PNG);
    expect(historicoDeLogos(pasta)).toEqual([id]);
    expect(arquivoDoLogo(pasta, id)).toMatch(/\.png$/);
  });

  it('um JPG válido vira .jpg', () => {
    expect(arquivoDoLogo(pasta, salvarLogo(pasta, JPG))).toMatch(/\.jpg$/);
  });

  it('um texto qualquer dá a mensagem de logo inválido e não grava', () => {
    expect(() => salvarLogo(pasta, Buffer.from('oi, eu sou um texto'))).toThrow(MSG_LOGO_INVALIDO);
    expect(historicoDeLogos(pasta)).toEqual([]);
  });

  it('2 MB + 1 byte dá a mensagem de logo grande; 2 MB certos passam', () => {
    const grande = (n: number): Buffer => Buffer.concat([PNG, Buffer.alloc(n - PNG.length)]);
    expect(() => salvarLogo(pasta, grande(2 * 1024 * 1024 + 1))).toThrow(MSG_LOGO_GRANDE);
    expect(() => salvarLogo(pasta, grande(2 * 1024 * 1024))).not.toThrow();
  });

  it('o 13º logo apaga o mais antigo; o mais novo vem primeiro', () => {
    const ids = Array.from({ length: 13 }, () => salvarLogo(pasta, PNG));
    const lista = historicoDeLogos(pasta);
    expect(lista).toHaveLength(12);
    expect(lista[0]).toBe(ids[12]);
    expect(lista).not.toContain(ids[0]);
    expect(arquivoDoLogo(pasta, ids[0]!)).toBeNull();
    expect(readdirSync(join(pasta, 'historico'))).toHaveLength(12);
  });

  it('o logo em uso não é apagado, mesmo sendo o mais antigo; envios não salvos entram na conta', () => {
    const emUso = salvarLogo(pasta, PNG);
    for (let i = 0; i < 13; i++) salvarLogo(pasta, PNG, new Set([emUso]));
    expect(arquivoDoLogo(pasta, emUso)).not.toBeNull();
    expect(readdirSync(join(pasta, 'historico'))).toHaveLength(12);
  });

  it('id com ../ ou vazio ou nulo dá null; arquivo apagado também', () => {
    const id = salvarLogo(pasta, PNG);
    writeFileSync(join(pasta, 'fora.png'), PNG);
    expect(arquivoDoLogo(pasta, '../fora')).toBeNull();
    expect(arquivoDoLogo(pasta, '..\\fora')).toBeNull();
    expect(arquivoDoLogo(pasta, '')).toBeNull();
    expect(arquivoDoLogo(pasta, null)).toBeNull();
    rmSync(arquivoDoLogo(pasta, id)!);
    expect(arquivoDoLogo(pasta, id)).toBeNull();
  });
});

describe('logo do cupom', () => {
  const img = { largura: 10, altura: 2, bits: new Uint8Array([0xff, 0xc0, 0x00, 0x40]) };

  it('grava e lê de volta a mesma imagem', () => {
    const id = salvarCupom(pasta, img);
    expect(lerCupom(pasta, id)).toEqual(img);
  });

  it('um cupom.bin truncado dá null', () => {
    const id = salvarCupom(pasta, img);
    truncateSync(join(pasta, 'cupom', `${id}.bin`), 10);
    expect(lerCupom(pasta, id)).toBeNull();
  });

  it('id ruim, nulo ou ausente dá null', () => {
    expect(lerCupom(pasta, null)).toBeNull();
    expect(lerCupom(pasta, '../x')).toBeNull();
    expect(lerCupom(pasta, 'naoexiste')).toBeNull();
  });

  it('guarda só os 5 mais novos, menos o protegido', () => {
    const velho = salvarCupom(pasta, img);
    for (let i = 0; i < 6; i++) salvarCupom(pasta, img, new Set([velho]));
    expect(readdirSync(join(pasta, 'cupom'))).toHaveLength(5);
    expect(lerCupom(pasta, velho)).toEqual(img);
  });

  it('recusa largura acima de 576', () => {
    expect(() => salvarCupom(pasta, { largura: 577, altura: 1, bits: new Uint8Array(73) })).toThrow();
    expect(() => salvarCupom(pasta, { largura: 576, altura: 1, bits: new Uint8Array(72) })).not.toThrow();
  });

  it('recusa largura ou altura 0, altura acima de 4000 e bits do tamanho errado', () => {
    expect(() => salvarCupom(pasta, { largura: 0, altura: 2, bits: new Uint8Array(0) })).toThrow();
    expect(() => salvarCupom(pasta, { largura: 8, altura: 0, bits: new Uint8Array(0) })).toThrow();
    expect(() => salvarCupom(pasta, { largura: 8, altura: 4001, bits: new Uint8Array(4001) })).toThrow();
    expect(() => salvarCupom(pasta, { largura: 10, altura: 2, bits: new Uint8Array(3) })).toThrow();
  });

  it('lê como null um arquivo com cabeçalho de altura 0, 4001 ou tamanho que não bate', () => {
    mkdirSync(join(pasta, 'cupom'), { recursive: true });
    const escrever = (nome: string, l: number, a: number, dados: number): void => {
      const c = Buffer.alloc(8 + dados);
      c.writeUInt32LE(l, 0); c.writeUInt32LE(a, 4);
      writeFileSync(join(pasta, 'cupom', `${nome}.bin`), c);
    };
    escrever('zero', 8, 0, 0);
    escrever('largo0', 0, 2, 0);
    escrever('alto', 8, 4001, 4001);
    escrever('torto', 8, 2, 3);
    for (const n of ['zero', 'largo0', 'alto', 'torto']) expect(lerCupom(pasta, n)).toBeNull();
  });
});
