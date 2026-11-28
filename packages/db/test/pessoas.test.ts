import { beforeEach, describe, expect, it } from 'vitest';
import type { Pessoa } from '@origem/core';
import { driverNodeSqlite, migrar, type SqlDriver } from '../src';
import {
  categoriasCozinha, conferirPin, definirCategoriasCozinha, listarImpressoras, listarMesas, listarPessoas,
  removerImpressora, salvarImpressora, salvarMesa, salvarPessoa,
} from '../src/pessoas';

const AGORA = '2026-11-28T20:00:00Z';
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'ana', lojaId: 'L1', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
beforeEach(() => {
  db = driverNodeSqlite(':memory:'); migrar(db);
});

describe('pessoas e PIN', () => {
  it('PIN certo devolve a pessoa; errado devolve null', () => {
    salvarPessoa(db, pessoa(), '1234');
    salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: true }), '987654');
    expect(conferirPin(db, 'L1', '1234')).toEqual(pessoa());
    expect(conferirPin(db, 'L1', '987654')?.id).toBe('gil');
    expect(conferirPin(db, 'L1', '1235')).toBeNull();
    expect(conferirPin(db, 'L1', 'abcd')).toBeNull();
    expect(conferirPin(db, 'L2', '1234')).toBeNull();
  });

  it('pessoa inativa não entra', () => {
    salvarPessoa(db, pessoa(), '1234');
    salvarPessoa(db, pessoa({ ativo: false }), null);
    expect(conferirPin(db, 'L1', '1234')).toBeNull();
  });

  it('pin null mantém o atual', () => {
    salvarPessoa(db, pessoa(), '1234');
    salvarPessoa(db, pessoa({ nome: 'Ana Paula' }), null);
    expect(conferirPin(db, 'L1', '1234')?.nome).toBe('Ana Paula');
  });

  it('PIN com 3 ou 7 dígitos ou letras → erro', () => {
    for (const pin of ['123', '1234567', '12a4', '', ' 1234']) {
      expect(() => salvarPessoa(db, pessoa(), pin)).toThrow('PIN deve ter de 4 a 6 números');
    }
    expect(listarPessoas(db, 'L1')).toEqual([]);
  });

  it('dois ativos com o mesmo PIN → erro; a própria pessoa pode repetir o seu', () => {
    salvarPessoa(db, pessoa(), '1234');
    expect(() => salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil' }), '1234')).toThrow('PIN já usado por outra pessoa');
    expect(() => salvarPessoa(db, pessoa(), '1234')).not.toThrow();
    salvarPessoa(db, pessoa({ ativo: false }), null);
    expect(() => salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil' }), '1234')).not.toThrow();
  });

  it('reativar sem PIN novo apaga o antigo (ele pode ter ido para outra pessoa)', () => {
    salvarPessoa(db, pessoa(), '1234');
    salvarPessoa(db, pessoa({ ativo: false }), null);
    salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil' }), '1234');
    salvarPessoa(db, pessoa(), null);
    expect(conferirPin(db, 'L1', '1234')?.id).toBe('gil');
    const ana = db.get<{ pin_hash: string | null; pin_sal: string | null }>('SELECT pin_hash, pin_sal FROM pessoas WHERE id = ?', ['ana']);
    expect(ana).toEqual({ pin_hash: null, pin_sal: null });
    expect(() => salvarPessoa(db, pessoa(), '1234')).toThrow('PIN já usado por outra pessoa');
    salvarPessoa(db, pessoa(), '5678');
    expect(conferirPin(db, 'L1', '5678')?.id).toBe('ana');
  });

  it('mudar de loja sem PIN novo apaga o antigo', () => {
    salvarPessoa(db, pessoa(), '1234');
    salvarPessoa(db, pessoa({ lojaId: 'L2' }), null);
    expect(conferirPin(db, 'L2', '1234')).toBeNull();
  });

  it('o banco não guarda o PIN em texto', () => {
    salvarPessoa(db, pessoa(), '482913');
    const l = db.get<Record<string, unknown>>('SELECT * FROM pessoas WHERE id = ?', ['ana'])!;
    for (const v of Object.values(l)) expect(String(v)).not.toContain('482913');
    expect(String(l.pin_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(String(l.pin_sal)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('não deixa rebaixar nem desativar o último gerente ativo', () => {
    const msg = 'Precisa ficar pelo menos um gerente ativo';
    salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: true }), '9876');
    expect(() => salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: false }), null)).toThrow(msg);
    expect(() => salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: true, ativo: false }), null)).toThrow(msg);
    expect(listarPessoas(db, 'L1')[0]).toMatchObject({ gerente: true, ativo: true });
    // com outro gerente ativo, pode
    salvarPessoa(db, pessoa({ id: 'bia', nome: 'Bia', gerente: true }), '5432');
    expect(() => salvarPessoa(db, pessoa({ id: 'gil', nome: 'Gil', gerente: false }), null)).not.toThrow();
    // agora Bia é a última
    expect(() => salvarPessoa(db, pessoa({ id: 'bia', nome: 'Bia', gerente: true, ativo: false }), null)).toThrow(msg);
    // renomear o último gerente continua valendo
    expect(() => salvarPessoa(db, pessoa({ id: 'bia', nome: 'Bia Souza', gerente: true }), null)).not.toThrow();
  });

  it('listarPessoas da loja, sem o PIN', () => {
    salvarPessoa(db, pessoa(), '1234');
    salvarPessoa(db, pessoa({ id: 'x', lojaId: 'L2' }), '1234');
    expect(listarPessoas(db, 'L1')).toEqual([pessoa()]);
  });
});

describe('cadastros', () => {
  it('mesas por número', () => {
    salvarMesa(db, { id: 'm2', lojaId: 'L1', numero: 2, nome: null, ativo: true, atualizadoEm: AGORA });
    salvarMesa(db, { id: 'm1', lojaId: 'L1', numero: 1, nome: 'Varanda', ativo: true, atualizadoEm: AGORA });
    salvarMesa(db, { id: 'm1', lojaId: 'L1', numero: 1, nome: 'Varanda 1', ativo: false, atualizadoEm: AGORA });
    expect(listarMesas(db, 'L1').map((m) => [m.id, m.nome, m.ativo])).toEqual([['m1', 'Varanda 1', false], ['m2', null, true]]);
  });

  it('impressoras', () => {
    const imp = { id: 'i1', lojaId: 'L1', nome: 'Cozinha', tipo: 'rede' as const, endereco: '192.168.0.50:9100', largura: 80 as const, papel: 'cozinha' as const, gaveta: false };
    salvarImpressora(db, imp);
    salvarImpressora(db, { ...imp, largura: 58 });
    expect(listarImpressoras(db, 'L1')).toEqual([{ ...imp, largura: 58 }]);
    expect(() => salvarImpressora(db, { ...imp, largura: 70 as 80 })).toThrow();
  });

  it('remover impressora a desativa (some da lista; a linha fica); salvar de novo a reativa', () => {
    const imp = { id: 'i1', lojaId: 'L1', nome: 'Cozinha', tipo: 'rede' as const, endereco: '10.0.0.5', largura: 80 as const, papel: 'cozinha' as const, gaveta: false };
    salvarImpressora(db, imp);
    salvarImpressora(db, { ...imp, id: 'i2', nome: 'Caixa', papel: 'caixa' });
    removerImpressora(db, 'L2', 'i1'); // outra loja: nada muda
    expect(listarImpressoras(db, 'L1').map((i) => i.id)).toEqual(['i1', 'i2']);
    removerImpressora(db, 'L1', 'i1');
    expect(listarImpressoras(db, 'L1').map((i) => i.id)).toEqual(['i2']);
    expect(db.get('SELECT ativo FROM impressoras WHERE id = ?', ['i1'])).toEqual({ ativo: 0 });
    salvarImpressora(db, imp);
    expect(listarImpressoras(db, 'L1').map((i) => i.id)).toEqual(['i1', 'i2']);
  });

  it('categorias da cozinha substituem as anteriores', () => {
    definirCategoriasCozinha(db, 'L1', ['Porções', 'Lanches']);
    definirCategoriasCozinha(db, 'L1', ['Lanches', 'Pratos']);
    definirCategoriasCozinha(db, 'L2', ['Bar']);
    expect(categoriasCozinha(db, 'L1')).toEqual(['Lanches', 'Pratos']);
  });
});
