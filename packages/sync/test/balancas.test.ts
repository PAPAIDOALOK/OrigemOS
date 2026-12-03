import { beforeEach, describe, expect, it } from 'vitest';
import type { Balanca, Insumo, Movimento } from '@origem/core';
import { buscarBalanca, driverNodeSqlite, migrar, salvarBalanca, type LinhaEvento, type SqlDriver } from '@origem/db';
import { sincronizar, type Cadastros, type Remoto } from '../src';
import { balancaParaLinha, comMargem, linhaParaBalanca } from '../src/supabase';

const AGORA = '2026-12-02T21:00:00.000Z';
const balanca = (over: Partial<Balanca> = {}): Balanca => ({
  id: 'b1', lojaId: 'L1', nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'peso', prefixo: '2', digitos: 6,
  ativo: true, atualizadoEm: '2026-12-02T20:00:00.000Z', ...over,
});

/** Nuvem falsa: mais antigo nunca sobrescreve (como o trigger). */
class RemotoFalso implements Remoto {
  balancas = new Map<string, Balanca>();
  recebido = new Map<string, string>();
  private n = 0;
  semear(b: Balanca): void {
    const chave = `${b.lojaId}:${b.id}`;
    const atual = this.balancas.get(chave);
    if (atual && b.atualizadoEm < atual.atualizadoEm) return;
    this.balancas.set(chave, structuredClone(b));
    this.recebido.set(chave, new Date(Date.UTC(2030, 0, 1) + ++this.n * 1000).toISOString());
  }
  async enviarMovimentos(_ms: Movimento[]): Promise<void> {}
  async enviarCadastros(c: Cadastros): Promise<void> { (c.balancas ?? []).forEach((b) => this.semear(b)); }
  async buscarCadastrosDesde(cursor: string) {
    const novos = [...this.balancas.entries()].filter(([k]) => this.recebido.get(k)! > comMargem(cursor));
    const maior = novos.map(([k]) => this.recebido.get(k)!).reduce((x, y) => (y > x ? y : x), cursor);
    return {
      insumos: [] as Insumo[], produtos: [], regrasLeveN: [], configsLoja: [], clientes: [], fornecedores: [], codigosInsumo: [],
      balancas: novos.map(([, v]) => structuredClone(v)), cursor: maior,
    };
  }
  async buscarMovimentos(): Promise<Movimento[]> { return []; }
  async enviarEventos(_l: LinhaEvento[]): Promise<void> {}
  async baixarEventos(): Promise<never[]> { return []; }
}

let db: SqlDriver;
let remoto: RemotoFalso;
const novoBanco = (): SqlDriver => { const d = driverNodeSqlite(':memory:'); migrar(d); return d; };
const sinc = (d: SqlDriver, id: string) => d.get<{ s: number }>('SELECT sincronizado AS s FROM balancas WHERE id = ?', [id])!.s;
beforeEach(() => {
  db = novoBanco();
  remoto = new RemotoFalso();
});

describe('Review Focus 5: balanças na nuvem', () => {
  it('a linha da nuvem vai e volta igual', () => {
    expect(balancaParaLinha(balanca())).toEqual({
      id: 'b1', loja_id: 'L1', nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'peso', prefixo: '2', digitos: 6,
      ativo: true, atualizado_em: '2026-12-02T20:00:00.000Z',
    });
    expect(linhaParaBalanca(balancaParaLinha(balanca()))).toEqual(balanca());
  });
  it('balança criada no aparelho sobe e fica sincronizada; outro aparelho recebe', async () => {
    salvarBalanca(db, balanca());
    expect((await sincronizar(db, remoto, AGORA)).erro).toBeNull();
    expect(remoto.balancas.get('L1:b1')).toEqual(balanca());
    expect(sinc(db, 'b1')).toBe(1);
    const outro = novoBanco();
    await sincronizar(outro, remoto, AGORA);
    expect(buscarBalanca(outro, 'L1', 'b1')).toEqual(balanca());
    expect(sinc(outro, 'b1')).toBe(1);
  });
  it('última edição vence: a nuvem mais nova substitui; a mais velha não', async () => {
    salvarBalanca(db, balanca({ nome: 'Local', atualizadoEm: '2026-12-02T20:30:00.000Z' }));
    remoto.semear(balanca({ nome: 'Velha', atualizadoEm: '2026-12-02T20:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(buscarBalanca(db, 'L1', 'b1')?.nome).toBe('Local');
    remoto.semear(balanca({ nome: 'Nova', atualizadoEm: '2026-12-02T22:00:00.000Z' }));
    await sincronizar(db, remoto, '2026-12-02T23:00:00.000Z');
    expect(buscarBalanca(db, 'L1', 'b1')?.nome).toBe('Nova');
  });
});
