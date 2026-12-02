import { beforeEach, describe, expect, it } from 'vitest';
import type { Insumo, Movimento, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '@origem/db';
import { PAGINA_MOVIMENTOS, restaurarMovimentos, sincronizar, type Cadastros, type Remoto } from '../src';
import {
  comMargem, insumoParaLinha, linhaParaInsumo, linhaParaMovimento, linhaParaProduto, movimentoParaLinha, produtoParaLinha,
} from '../src/supabase';

const insumo = (over: Partial<Insumo> = {}): Insumo => ({
  id: 'vodka', lojaId: 'L1', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000,
  embalagens: [{ nome: 'caixa', fator: 12 }], estoqueMinimo: 2, ativo: true, atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'drink', lojaId: 'L1', nome: 'Drink', categoria: 'Bar', precoCentavos: 2500, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'vodka', quantidade: 50 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const mov = (id: string, over: Partial<Movimento> = {}): Movimento => ({
  id, lojaId: 'L1', insumoId: 'vodka', parte: 'principal', quantidade: 1, tipo: 'entrada',
  custoUnitarioCentavos: 100, custoTotalCentavos: 100, referencia: null, aparelho: 'A1', criadoEm: '2026-01-01T00:00:00.000Z', ...over,
});

class RemotoFalso implements Remoto {
  movimentos = new Map<string, Movimento>();
  insumos = new Map<string, Insumo>();
  produtos = new Map<string, Produto>();
  recebido = new Map<string, string>(); // recebido_em atribuído pelo "servidor", crescente
  lotes: number[] = [];
  falhar: Error | null = null;
  falharNoLote: number | null = null;
  chamadasCadastros = 0;
  private n = 0;
  private proximo(): string {
    return new Date(Date.UTC(2030, 0, 1) + ++this.n * 1000).toISOString();
  }
  // mesma regra do trigger: mais antigo nunca sobrescreve o mais novo; recebido_em só muda se a linha mudar
  private gravar<T extends { atualizadoEm: string }>(mapa: Map<string, T>, chave: string, item: T): void {
    const atual = mapa.get(chave);
    if (atual && item.atualizadoEm < atual.atualizadoEm) return;
    if (atual && JSON.stringify(atual) === JSON.stringify(item)) return;
    mapa.set(chave, item);
    this.recebido.set(chave, this.proximo());
  }
  semearInsumo(i: Insumo): void { this.gravar(this.insumos, `i:${i.lojaId}:${i.id}`, i); }
  semearProduto(p: Produto): void { this.gravar(this.produtos, `p:${p.lojaId}:${p.id}`, p); }
  async enviarMovimentos(ms: Movimento[]): Promise<void> {
    if (this.falhar) throw this.falhar;
    if (this.falharNoLote !== null && this.lotes.length + 1 === this.falharNoLote) throw new Error('rede caiu');
    this.lotes.push(ms.length);
    for (const m of ms) this.movimentos.set(`${m.lojaId}:${m.id}`, m);
  }
  async enviarCadastros(c: Cadastros): Promise<void> {
    if (this.falhar) throw this.falhar;
    this.chamadasCadastros++;
    c.insumos.forEach((i) => this.semearInsumo(i));
    c.produtos.forEach((p) => this.semearProduto(p));
  }
  paginasPedidas: number[] = [];
  async buscarMovimentos(desde: string | null, pagina: number): Promise<Movimento[]> {
    if (this.falhar) throw this.falhar;
    this.paginasPedidas.push(pagina);
    const todos = [...this.movimentos.values()]
      .filter((m) => desde === null || m.criadoEm > desde)
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm) || a.id.localeCompare(b.id));
    return todos.slice(pagina * PAGINA_MOVIMENTOS, (pagina + 1) * PAGINA_MOVIMENTOS);
  }
  async enviarEventos(): Promise<void> {}
  async baixarEventos(): Promise<never[]> { return []; }
  async buscarCadastrosDesde(cursor: string) {
    if (this.falhar) throw this.falhar;
    const novos = <T,>(mapa: Map<string, T>) => [...mapa.entries()].filter(([k]) => this.recebido.get(k)! > comMargem(cursor));
    const ins = novos(this.insumos);
    const pro = novos(this.produtos);
    const maior = [...ins, ...pro].map(([k]) => this.recebido.get(k)!).reduce((x, y) => (y > x ? y : x), cursor);
    return { insumos: ins.map(([, v]) => v), produtos: pro.map(([, v]) => v), regrasLeveN: [], configsLoja: [], clientes: [], fornecedores: [], codigosInsumo: [], cursor: maior };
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
    expect(remoto.insumos.has('i:L1:vodka')).toBe(true);
    expect(remoto.produtos.has('p:L1:drink')).toBe(true);
    expect(estado('ultimo_envio_cadastros')).toBe(AGORA);
    expect(remoto.chamadasCadastros).toBe(1);
    await sincronizar(db, remoto, '2026-06-02T00:00:00.000Z');
    expect(remoto.chamadasCadastros).toBe(1); // nada alterado: não chama
  });

  it('última edição vence: remoto mais novo sobrescreve o local', async () => {
    repo.salvarInsumo(db, insumo({ nome: 'Local', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    remoto.semearInsumo(insumo({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(1);
    const local = repo.listarInsumos(db, 'L1')[0]!;
    expect(local.nome).toBe('Remoto');
    expect(local.atualizadoEm).toBe('2026-03-01T00:00:00.000Z');
    expect(estado('ultimo_recebimento_cadastros')).toBe([...remoto.recebido.values()][0]);
  });

  it('local mais antigo e não enviado não sobrescreve remoto mais novo', async () => {
    repo.salvarInsumo(db, insumo({ nome: 'Local', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    repo.salvarProduto(db, produto({ nome: 'Local', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    remoto.semearInsumo(insumo({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.semearProduto(produto({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(repo.listarInsumos(db, 'L1')[0]!.nome).toBe('Remoto');
    expect(repo.buscarProduto(db, 'L1', 'drink')!.nome).toBe('Remoto');
    expect(remoto.insumos.get('i:L1:vodka')!.nome).toBe('Remoto');
    expect(remoto.produtos.get('p:L1:drink')!.nome).toBe('Remoto');
  });

  it('registro com atualizadoEm antigo enviado depois do cursor ainda é recebido', async () => {
    remoto.semearInsumo(insumo({ id: 'gin', nome: 'Gin', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(repo.listarInsumos(db, 'L1')).toHaveLength(1);
    // outro aparelho sobe depois uma edição feita offline há muito tempo
    remoto.semearInsumo(insumo({ id: 'rum', nome: 'Rum', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, '2026-06-02T00:00:00.000Z');
    expect(r.recebidos).toBe(1);
    expect(repo.listarInsumos(db, 'L1').map((i) => i.id).sort()).toEqual(['gin', 'rum']);
  });

  it('registro com recebido_em um pouco antes do cursor (dentro da margem) ainda é recebido; releitura não conta', async () => {
    remoto.semearInsumo(insumo({ id: 'gin', nome: 'Gin' }));
    await sincronizar(db, remoto, AGORA);
    const cursor = estado('ultimo_recebimento_cadastros')!;
    remoto.semearInsumo(insumo({ id: 'rum', nome: 'Rum' }));
    remoto.recebido.set('i:L1:rum', new Date(new Date(cursor).getTime() - 1000).toISOString()); // commit tardio
    const r = await sincronizar(db, remoto, '2026-06-02T00:00:00.000Z');
    expect(r.recebidos).toBe(1); // só o rum; o gin foi relido mas já estava igual
    expect(repo.listarInsumos(db, 'L1').map((i) => i.id).sort()).toEqual(['gin', 'rum']);
    expect(estado('ultimo_recebimento_cadastros')).toBe(cursor); // nunca anda para trás
  });

  it('última edição vence: local mais novo prevalece e vai ao remoto', async () => {
    repo.salvarInsumo(db, insumo({ nome: 'Local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    remoto.semearInsumo(insumo({ nome: 'Remoto', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(0);
    expect(repo.listarInsumos(db, 'L1')[0]!.nome).toBe('Local');
    expect(remoto.insumos.get('i:L1:vodka')!.nome).toBe('Local');
  });

  it('recebe cadastro novo (produto) que não existe localmente', async () => {
    remoto.semearProduto(produto({ atualizadoEm: '2026-02-01T00:00:00.000Z' }));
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

describe('restaurarMovimentos (reinstalação)', () => {
  const semearRemoto = (n: number) => {
    for (let i = 0; i < n; i++) {
      const m = mov(`r${String(i).padStart(4, '0')}`, { criadoEm: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString() });
      remoto.movimentos.set(`${m.lojaId}:${m.id}`, m);
    }
  };

  it('banco local vazio: puxa todos os movimentos (várias páginas), grava como sincronizados e não reenvia', async () => {
    semearRemoto(PAGINA_MOVIMENTOS + 5);
    const r = await restaurarMovimentos(db, remoto, 'L1');
    expect(r).toEqual({ restaurados: PAGINA_MOVIMENTOS + 5, pulou: false });
    expect(remoto.paginasPedidas).toEqual([0, 1]);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })).toHaveLength(PAGINA_MOVIMENTOS + 5);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' })[0]).toEqual([...remoto.movimentos.values()][0]);
    expect(sincronizados()).toBe(PAGINA_MOVIMENTOS + 5);
    expect(repo.saldos(db, 'L1').get('vodka')?.principal).toBe(PAGINA_MOVIMENTOS + 5);
    expect(estado('restaurado')).toBe('sim');
    const s = await sincronizar(db, remoto, AGORA);
    expect(s.enviados).toBe(0);
    expect(remoto.lotes).toEqual([]); // nada subiu de volta
  });

  it('com movimentos locais não faz nada', async () => {
    semearRemoto(3);
    repo.inserirMovimentos(db, [mov('local')]);
    const r = await restaurarMovimentos(db, remoto, 'L1');
    expect(r).toEqual({ restaurados: 0, pulou: true });
    expect(remoto.paginasPedidas).toEqual([]);
    expect(repo.listarMovimentos(db, { lojaId: 'L1' }).map((m) => m.id)).toEqual(['local']);
    expect(estado('restaurado')).toBe('sim'); // o movimento local já marcou o banco como em uso
  });

  it('falha no meio não grava nada (a próxima tentativa recomeça)', async () => {
    semearRemoto(PAGINA_MOVIMENTOS + 1);
    const original = remoto.buscarMovimentos.bind(remoto);
    remoto.buscarMovimentos = (d, p) => (p === 1 ? Promise.reject(new Error('caiu')) : original(d, p));
    await expect(restaurarMovimentos(db, remoto, 'L1')).rejects.toThrow('caiu');
    expect(repo.temMovimentos(db)).toBe(false);
    expect(estado('restaurado')).toBeUndefined();
  });

  it('nuvem vazia: marca restaurado e segue', async () => {
    expect(await restaurarMovimentos(db, remoto, 'L1')).toEqual({ restaurados: 0, pulou: false });
    expect(estado('restaurado')).toBe('sim');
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
    const m = mov('m1', { referencia: 'v1', quantidade: 5000, custoUnitarioCentavos: 0.4, custoTotalCentavos: 2000 });
    const l = movimentoParaLinha(m);
    expect(l).toEqual({
      id: 'm1', loja_id: 'L1', insumo_id: 'vodka', parte: 'principal', quantidade: 5000, tipo: 'entrada',
      custo_unitario_centavos: 0.4, custo_total_centavos: 2000, referencia: 'v1', aparelho: 'A1', criado_em: '2026-01-01T00:00:00.000Z',
    });
    expect(linhaParaMovimento(l)).toEqual(m);
  });
});

describe('insumo fabricado (receita e tarjas) na nuvem', () => {
  const fabricado = insumo({
    id: 'molho', nome: 'Molho da casa', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [],
    receita: { componentes: [{ insumoId: 'tomate', quantidade: 1000 }, { insumoId: 'cebola', quantidade: 200 }], rendimento: 1500 },
    tarjas: ['zero_gluten'],
  });

  it('linha leva receita e tarjas; insumo comum sobe com receita null e tarjas vazias', () => {
    const l = insumoParaLinha(fabricado);
    expect(l.receita).toEqual(fabricado.receita);
    expect(l.tarjas).toEqual(['zero_gluten']);
    expect(linhaParaInsumo(l)).toEqual(fabricado);
    const comum = insumoParaLinha(insumo());
    expect(comum).toMatchObject({ receita: null, tarjas: [] });
    expect(linhaParaInsumo(comum)).toEqual(insumo());
    expect(linhaParaInsumo(comum)).not.toHaveProperty('receita');
  });

  it('linha antiga sem as colunas vira insumo sem receita', () => {
    const { receita: _r, tarjas: _t, ...antiga } = insumoParaLinha(insumo());
    expect(linhaParaInsumo(antiga as ReturnType<typeof insumoParaLinha>)).toEqual(insumo());
  });

  it('sobe de um aparelho e desce em outro com receita e tarjas', async () => {
    repo.salvarInsumo(db, fabricado);
    expect((await sincronizar(db, remoto, AGORA)).erro).toBeNull();
    expect(remoto.insumos.get('i:L1:molho')).toEqual(fabricado);
    const outro = driverNodeSqlite(':memory:');
    migrar(outro);
    expect((await sincronizar(outro, remoto, AGORA)).erro).toBeNull();
    expect(repo.listarInsumos(outro, 'L1')).toEqual([fabricado]);
  });
});
