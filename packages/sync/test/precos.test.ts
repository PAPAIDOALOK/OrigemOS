import { beforeEach, describe, expect, it } from 'vitest';
import { FLUXO_PADRAO, type Insumo, type Movimento, type Produto, type RegraLeveN } from '@origem/core';
import { driverNodeSqlite, lerConfigLoja, migrar, repo, salvarConfigLoja, type SqlDriver } from '@origem/db';
import { receberCadastros, sincronizar, type Cadastros, type ConfigLojaSalva, type Remoto } from '../src';
import {
  comMargem, configParaLinha, linhaParaConfig, linhaParaProduto, linhaParaRegra, produtoParaLinha, regraParaLinha,
} from '../src/supabase';

const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'combo1', lojaId: 'L1', nome: 'Combo Balde', categoria: 'Bar', precoCentavos: 5000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] },
  combo: { componentes: [{ produtoId: 'cerveja', quantidade: 5 }], utensilios: [{ insumoId: 'balde', quantidade: 1 }] },
  promocao: { precoCentavos: 4000, inicio: '2026-12-01T18:00:00.000Z', fim: '2026-12-01T22:00:00.000Z' },
  ativo: true, atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const regra = (over: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r1', lojaId: 'L1', nome: 'Leve 3 pague 20', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2000,
  acompanha: { produtoId: 'gelo', quantidade: 1 }, inicio: null, fim: null, ativa: true,
  atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const config = (over: Partial<ConfigLojaSalva> = {}): ConfigLojaSalva => ({
  lojaId: 'L1', descontoMaximoPercentual: 10,
  atacado: { modo: 'horario', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' },
  atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});

/** Nuvem falsa: mesma regra do trigger (mais antigo nunca sobrescreve; recebido_em só muda se a linha mudar). */
class RemotoFalso implements Remoto {
  produtos = new Map<string, Produto>();
  regras = new Map<string, RegraLeveN>();
  configs = new Map<string, ConfigLojaSalva>();
  recebido = new Map<string, string>();
  private n = 0;
  private gravar<T extends { atualizadoEm: string }>(mapa: Map<string, T>, chave: string, item: T): void {
    const atual = mapa.get(chave);
    if (atual && item.atualizadoEm < atual.atualizadoEm) return;
    if (atual && JSON.stringify(atual) === JSON.stringify(item)) return;
    mapa.set(chave, structuredClone(item));
    this.recebido.set(chave, new Date(Date.UTC(2030, 0, 1) + ++this.n * 1000).toISOString());
  }
  semearProduto(p: Produto): void { this.gravar(this.produtos, `p:${p.lojaId}:${p.id}`, p); }
  semearRegra(r: RegraLeveN): void { this.gravar(this.regras, `r:${r.lojaId}:${r.id}`, r); }
  semearConfig(c: ConfigLojaSalva): void { this.gravar(this.configs, `c:${c.lojaId}`, c); }
  async enviarMovimentos(_ms: Movimento[]): Promise<void> {}
  async enviarCadastros(c: Cadastros): Promise<void> {
    c.produtos.forEach((p) => this.semearProduto(p));
    c.regrasLeveN.forEach((r) => this.semearRegra(r));
    c.configsLoja.forEach((x) => this.semearConfig(x));
  }
  async buscarCadastrosDesde(cursor: string) {
    const novos = <T,>(mapa: Map<string, T>) => [...mapa.entries()].filter(([k]) => this.recebido.get(k)! > comMargem(cursor));
    const pro = novos(this.produtos);
    const reg = novos(this.regras);
    const cfg = novos(this.configs);
    const maior = [...pro, ...reg, ...cfg].map(([k]) => this.recebido.get(k)!).reduce((x, y) => (y > x ? y : x), cursor);
    return {
      insumos: [] as Insumo[], produtos: pro.map(([, v]) => structuredClone(v)), regrasLeveN: reg.map(([, v]) => structuredClone(v)),
      configsLoja: cfg.map(([, v]) => structuredClone(v)), clientes: [], fornecedores: [], codigosInsumo: [], cursor: maior,
    };
  }
  async buscarMovimentos(): Promise<Movimento[]> { return []; }
  async enviarEventos(): Promise<void> {}
  async baixarEventos(): Promise<never[]> { return []; }
}

const AGORA = '2026-06-01T00:00:00.000Z';
let db: SqlDriver;
let remoto: RemotoFalso;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  remoto = new RemotoFalso();
});
const novoBanco = (): SqlDriver => {
  const d = driverNodeSqlite(':memory:');
  migrar(d);
  return d;
};

describe('regras Leve N na nuvem', () => {
  it('regra criada no aparelho vai para a nuvem', async () => {
    repo.salvarRegraLeveN(db, regra());
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(remoto.regras.get('r:L1:r1')).toEqual(regra());
    expect(db.get<{ s: number }>('SELECT sincronizado AS s FROM regras_leve_n WHERE id = ?', ['r1'])!.s).toBe(1);
  });

  it('edição mais nova da nuvem vence a local', async () => {
    repo.salvarRegraLeveN(db, regra({ nome: 'Local' }));
    remoto.semearRegra(regra({ nome: 'Nuvem', n: 4, atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(1);
    expect(repo.listarRegrasLeveN(db, 'L1')).toEqual([regra({ nome: 'Nuvem', n: 4, atualizadoEm: '2026-03-01T00:00:00.000Z' })]);
    expect(remoto.regras.get('r:L1:r1')!.nome).toBe('Nuvem'); // a local, mais antiga, não sobrescreveu
  });

  it('edição local mais nova vence a da nuvem e sobe', async () => {
    repo.salvarRegraLeveN(db, regra({ nome: 'Local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    remoto.semearRegra(regra({ nome: 'Nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(0);
    expect(repo.listarRegrasLeveN(db, 'L1')[0]!.nome).toBe('Local');
    expect(remoto.regras.get('r:L1:r1')!.nome).toBe('Local');
  });

  it('regra recebida não volta a subir como alteração local', async () => {
    remoto.semearRegra(regra({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(db.get<{ s: number }>('SELECT sincronizado AS s FROM regras_leve_n WHERE id = ?', ['r1'])!.s).toBe(1);
  });

  it('regra inválida da nuvem é gravada inativa e não derruba a sincronização', async () => {
    remoto.semearRegra(regra({ id: 'ruim', n: 1, categorias: [], atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.semearRegra(regra({ id: 'boa', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.semearProduto(produto({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    const regras = repo.listarRegrasLeveN(db, 'L1');
    expect(regras.find((x) => x.id === 'ruim')).toMatchObject({ n: 1, categorias: [], ativa: false });
    expect(regras.find((x) => x.id === 'boa')!.ativa).toBe(true);
    expect(repo.buscarProduto(db, 'L1', 'combo1')).toBeDefined();
  });

  it('regra da nuvem no formato antigo é normalizada (acompanha vira objeto ou null; produtos vira lista)', async () => {
    const antiga = { ...regra({ atualizadoEm: '2026-03-01T00:00:00.000Z' }), acompanha: 'gelo', produtos: undefined } as unknown as RegraLeveN;
    remoto.semearRegra(antiga);
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(repo.listarRegrasLeveN(db, 'L1')[0]).toMatchObject({ acompanha: null, produtos: [], ativa: true });
  });

  it('reinstalação: receber os cadastros traz as regras e a config da loja', async () => {
    remoto.semearRegra(regra({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.semearConfig(config({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const n = await receberCadastros(db, remoto);
    expect(n).toBe(2);
    expect(repo.listarRegrasLeveN(db, 'L1')).toEqual([regra({ atualizadoEm: '2026-03-01T00:00:00.000Z' })]);
    expect(lerConfigLoja(db, 'L1')).toEqual({ ...config({ atualizadoEm: '2026-03-01T00:00:00.000Z' }), atacadoParaTodos: true, fluxoPedidos: FLUXO_PADRAO });
  });
});

describe('produto com combo e promoção na nuvem', () => {
  it('ida e volta igual por outro aparelho', async () => {
    repo.salvarProduto(db, produto());
    await sincronizar(db, remoto, AGORA);
    const outro = novoBanco();
    await sincronizar(outro, remoto, AGORA);
    expect(repo.buscarProduto(outro, 'L1', 'combo1')).toEqual(produto());
  });

  it('mapeamento de linha leva combo e promoção (e null quando não tem)', () => {
    const p = produto();
    expect(produtoParaLinha(p)).toMatchObject({ combo: p.combo, promocao: p.promocao });
    expect(linhaParaProduto(produtoParaLinha(p))).toEqual(p);
    const simples = produto({ combo: null, promocao: null });
    expect(linhaParaProduto(produtoParaLinha(simples))).toEqual(simples);
  });
});

describe('config da loja na nuvem', () => {
  it('Review Focus 4: o fluxo dos pedidos salvo no aparelho sobe e o da nuvem desce', async () => {
    const fluxo = { ...FLUXO_PADRAO, mesa: { preparo: true, entrega: false } };
    salvarConfigLoja(db, config({ fluxoPedidos: fluxo }));
    await sincronizar(db, remoto, AGORA);
    expect(remoto.configs.get('c:L1')!.fluxoPedidos).toEqual(fluxo);
    const novo = { ...FLUXO_PADRAO, comanda: { preparo: false, entrega: false } };
    remoto.semearConfig(config({ fluxoPedidos: novo, atualizadoEm: '2026-07-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, '2026-07-02T00:00:00.000Z');
    expect(lerConfigLoja(db, 'L1').fluxoPedidos).toEqual(novo);
  });

  it('config salva no aparelho sobe; mais nova da nuvem vence; mais antiga não sobrescreve', async () => {
    salvarConfigLoja(db, config());
    await sincronizar(db, remoto, AGORA);
    expect(remoto.configs.get('c:L1')).toEqual({ ...config(), atacadoParaTodos: true });

    remoto.semearConfig(config({ descontoMaximoPercentual: 25, atualizadoEm: '2026-07-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, '2026-07-02T00:00:00.000Z');
    expect(r.recebidos).toBe(1);
    expect(lerConfigLoja(db, 'L1').descontoMaximoPercentual).toBe(25);

    salvarConfigLoja(db, config({ descontoMaximoPercentual: 5, atualizadoEm: '2026-04-01T00:00:00.000Z' })); // relógio atrasado
    await sincronizar(db, remoto, '2026-07-03T00:00:00.000Z');
    expect(remoto.configs.get('c:L1')!.descontoMaximoPercentual).toBe(25);
  });

  it('config inválida da nuvem é gravada sem lançar erro', async () => {
    remoto.semearConfig(config({ descontoMaximoPercentual: 300, atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(lerConfigLoja(db, 'L1').descontoMaximoPercentual).toBe(300);
  });
});

describe('mapeamento de regras e config do Supabase', () => {
  it('regra e config fazem ida e volta', () => {
    const r = regra();
    const l = regraParaLinha(r);
    expect(l).toMatchObject({ id: 'r1', loja_id: 'L1', atualizado_em: r.atualizadoEm });
    expect(linhaParaRegra(l)).toEqual(r);
    const c = config();
    expect(configParaLinha(c)).toEqual({
      loja_id: 'L1', desconto_maximo_percentual: 10, atacado: c.atacado, atualizado_em: c.atualizadoEm,
    });
    expect(linhaParaConfig(configParaLinha(c))).toEqual(c);
  });

  it('Review Focus 4: fluxo_pedidos vai e volta; ausente não é enviado nem lido; null da nuvem é ignorado', () => {
    const fluxo = { ...FLUXO_PADRAO, balcao: { preparo: true, entrega: true } };
    const l = configParaLinha(config({ fluxoPedidos: fluxo }));
    expect(l.fluxo_pedidos).toEqual(fluxo);
    expect(linhaParaConfig(l).fluxoPedidos).toEqual(fluxo);
    expect(configParaLinha(config())).not.toHaveProperty('fluxo_pedidos');
    expect(linhaParaConfig({ ...configParaLinha(config()), fluxo_pedidos: null })).not.toHaveProperty('fluxoPedidos');
    // incompleto da nuvem: completa com o padrão
    expect(linhaParaConfig({ ...configParaLinha(config()), fluxo_pedidos: { mesa: { preparo: false } } as never }).fluxoPedidos)
      .toEqual({ ...FLUXO_PADRAO, mesa: { preparo: false, entrega: true } });
  });

  it('linha de regra com dados estranhos não quebra: colunas mandam em id, loja e data', () => {
    const r = linhaParaRegra({ id: 'x', loja_id: 'L1', dados: 7 as unknown as RegraLeveN, atualizado_em: '2026-01-01T00:00:00.000Z' });
    expect(r).toMatchObject({ id: 'x', lojaId: 'L1', atualizadoEm: '2026-01-01T00:00:00.000Z' });
  });
});
