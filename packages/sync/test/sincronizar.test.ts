import { beforeEach, describe, expect, it } from 'vitest';
import type { Insumo, Movimento, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '@origem/db';
import { sincronizar, type Remoto } from '../src';
import { insumoParaLinha, linhaParaInsumo, linhaParaProduto, movimentoParaLinha, produtoParaLinha } from '../src/supabase';

const insumo = (over: Partial<Insumo> = {}): Insumo => ({
  id: 'vodka', lojaId: 'L1', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000,
  embalagens: [{ nome: 'caixa', fator: 12 }], estoqueMinimo: 2, ativo: true, atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'drink', lojaId: 'L1', nome: 'Drink', categoria: 'Bar', precoCentavos: 2500, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'vodka', quantidade: 50 }], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const mov = (id: string, over: Partial<Movimento> = {}): Movimento => ({
  id, lojaId: 'L1', insumoId: 'vodka', parte: 'principal', quantidade: 1, tipo: 'entrada',
  custoUnitarioCentavos: 100, referencia: null, aparelho: 'A1', criadoEm: '2026-01-01T00:00:00.000Z', ...over,
});

class RemotoFalso implements Remoto {
  movimentos = new Map<string, Movimento>();
  insumos = new Map<string, Insumo>();
  produtos = new Map<string, Produto>();
  lotes: number[] = [];
  falhar: Error | null = null;
  falharNoLote: number | null = null;
  chamadasCadastros = 0;
  async enviarMovimentos(ms: Movimento[]): Promise<void> {
    if (this.falhar) throw this.falhar;
    if (this.falharNoLote !== null && this.lotes.length + 1 === this.falharNoLote) throw new Error('rede caiu');
    this.lotes.push(ms.length);
    for (const m of ms) this.movimentos.set(m.id, m);
  }
  async enviarCadastros(c: { insumos: Insumo[]; produtos: Produto[] }): Promise<void> {
    if (this.falhar) throw this.falhar;
    this.chamadasCadastros++;
    // mesma regra do trigger: escrita mais antiga nunca sobrescreve a mais nova
    for (const i of c.insumos) if (!(this.insumos.get(i.id) && i.atualizadoEm < this.insumos.get(i.id)!.atualizadoEm)) this.insumos.set(i.id, i);
    for (const p of c.produtos) if (!(this.produtos.get(p.id) && p.atualizadoEm < this.produtos.get(p.id)!.atualizadoEm)) this.produtos.set(p.id, p);
  }
  async buscarCadastrosDesde(iso: string) {
    if (this.falhar) throw this.falhar;
    return {
      insumos: [...this.insumos.values()].filter((i) => i.atualizadoEm > iso),
      produtos: [...this.produtos.values()].filter((p) => p.atualizadoEm > iso),
    };
  }
}

const AGORA = '2026-06-01T00:00:00.000Z';
let db: SqlDriver;
let remoto: RemotoFalso;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  remoto = new RemotoFalso();
});
const sincronizados = () => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM movimentos WHERE sincronizado = 1')!.n;
const estado = (k: string) => db.get<{ valor: string }>('SELECT valor FROM sync_estado WHERE chave = ?', [k])?.valor;

describe('sincronizar', () => {
  it('envia pendentes e marca como sincronizados', async () => {
    repo.inserirMovimentos(db, [mov('m1'), mov('m2')]);
    const r = await sincronizar(db, remoto, AGORA);
    expect(r).toEqual({ enviados: 2, recebidos: 0, erro: null });
    expect(remoto.movimentos.size).toBe(2);
    expect(sincronizados()).toBe(2);
    expect(repo.pendentesSync(db, 10)).toEqual([]);
  });

  it('remoto falha: nada marcado e erro preenchido', async () => {
    repo.inserirMovimentos(db, [mov('m1'), mov('m2')]);
    remoto.falhar = new Error('sem rede');
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBe('sem rede');
    expect(r.enviados).toBe(0);
    expect(sincronizados()).toBe(0);
    expect(repo.pendentesSync(db, 10)).toHaveLength(2);
  });

  it('reenviar não duplica no remoto', async () => {
    repo.inserirMovimentos(db, [mov('m1')]);
    await sincronizar(db, remoto, AGORA);
    db.run('UPDATE movimentos SET sincronizado = 0');
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.enviados).toBe(1);
    expect(remoto.movimentos.size).toBe(1);
  });

  it('1.200 pendentes saem em 3 lotes', async () => {
    repo.inserirMovimentos(db, Array.from({ length: 1200 }, (_, i) => mov(`m${i}`)));
    const r = await sincronizar(db, remoto, AGORA);
    expect(remoto.lotes).toEqual([500, 500, 200]);
    expect(r.enviados).toBe(1200);
    expect(sincronizados()).toBe(1200);
  });

  it('falha no 2o lote mantém o 1o marcado e o resto pendente', async () => {
    repo.inserirMovimentos(db, Array.from({ length: 1200 }, (_, i) => mov(`m${i}`)));
    remoto.falharNoLote = 2;
    const r = await sincronizar(db, remoto, AGORA);
    expect(r).toEqual({ enviados: 500, recebidos: 0, erro: 'rede caiu' });
    expect(sincronizados()).toBe(500);
    expect(repo.pendentesSync(db, 2000)).toHaveLength(700);
  });

  it('erro rejeitado com valor não-Error também vira mensagem, sem lançar', async () => {
    repo.inserirMovimentos(db, [mov('m1')]);
    remoto.enviarMovimentos = () => Promise.reject('texto');
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBe('texto');
  });

  it('envia cadastros alterados e grava o marco de envio', async () => {
    repo.salvarInsumo(db, insumo());
    repo.salvarProduto(db, produto());
    await sincronizar(db, remoto, AGORA);
    expect(remoto.insumos.has('vodka')).toBe(true);
    expect(remoto.produtos.has('drink')).toBe(true);
    expect(estado('ultimo_envio_cadastros')).toBe(AGORA);
    expect(remoto.chamadasCadastros).toBe(1);
    await sincronizar(db, remoto, '2026-06-02T00:00:00.000Z');
    expect(remoto.chamadasCadastros).toBe(1); // nada alterado: não chama
  });

  it('última edição vence: remoto mais novo sobrescreve o local', async () => {
    repo.salvarInsumo(db, insumo({ nome: 'Local', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    remoto.insumos.set('vodka', insumo({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(1);
    const local = repo.listarInsumos(db, 'L1')[0]!;
    expect(local.nome).toBe('Remoto');
    expect(local.atualizadoEm).toBe('2026-03-01T00:00:00.000Z');
    expect(estado('ultimo_recebimento_cadastros')).toBe('2026-03-01T00:00:00.000Z');
  });

  it('local mais antigo e não enviado não sobrescreve remoto mais novo', async () => {
    repo.salvarInsumo(db, insumo({ nome: 'Local', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    repo.salvarProduto(db, produto({ nome: 'Local', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    remoto.insumos.set('vodka', insumo({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.produtos.set('drink', produto({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(repo.listarInsumos(db, 'L1')[0]!.nome).toBe('Remoto');
    expect(repo.buscarProduto(db, 'L1', 'drink')!.nome).toBe('Remoto');
    expect(remoto.insumos.get('vodka')!.nome).toBe('Remoto');
    expect(remoto.produtos.get('drink')!.nome).toBe('Remoto');
  });

  it('última edição vence: local mais novo prevalece e vai ao remoto', async () => {
    repo.salvarInsumo(db, insumo({ nome: 'Local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    remoto.insumos.set('vodka', insumo({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(0);
    expect(repo.listarInsumos(db, 'L1')[0]!.nome).toBe('Local');
    expect(remoto.insumos.get('vodka')!.nome).toBe('Local');
  });

  it('recebe cadastro novo (produto) que não existe localmente', async () => {
    remoto.produtos.set('drink', produto({ atualizadoEm: '2026-02-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(1);
    expect(repo.buscarProduto(db, 'L1', 'drink')?.atualizadoEm).toBe('2026-02-01T00:00:00.000Z');
  });

  it('falha no recebimento retorna o que já foi enviado', async () => {
    repo.inserirMovimentos(db, [mov('m1')]);
    remoto.buscarCadastrosDesde = () => Promise.reject(new Error('timeout'));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r).toEqual({ enviados: 1, recebidos: 0, erro: 'timeout' });
    expect(sincronizados()).toBe(1);
  });
});

describe('mapeamento de linhas do Supabase', () => {
  it('insumo e produto fazem ida e volta', () => {
    const i = insumo();
    const l = insumoParaLinha(i);
    expect(l).toMatchObject({ loja_id: 'L1', volume_ml: 1000, estoque_minimo: 2, atualizado_em: i.atualizadoEm, ativo: true });
    expect(l.embalagens).toEqual(i.embalagens);
    expect(linhaParaInsumo(l)).toEqual(i);
    const p = produto({ codigo: 'X1' });
    expect(linhaParaProduto(produtoParaLinha(p))).toEqual(p);
  });
  it('movimento usa snake_case', () => {
    const l = movimentoParaLinha(mov('m1', { referencia: 'v1' }));
    expect(l).toEqual({
      id: 'm1', loja_id: 'L1', insumo_id: 'vodka', parte: 'principal', quantidade: 1, tipo: 'entrada',
      custo_unitario_centavos: 100, referencia: 'v1', aparelho: 'A1', criado_em: '2026-01-01T00:00:00.000Z',
    });
  });
});
