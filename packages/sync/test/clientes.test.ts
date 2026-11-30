import { beforeEach, describe, expect, it } from 'vitest';
import type { Cliente, Insumo, Movimento } from '@origem/core';
import {
  anonimizarCliente, buscarClientePorId, driverNodeSqlite, lerConfigLoja, listarClientes, migrar, salvarCliente, salvarConfigLoja,
  type SqlDriver,
} from '@origem/db';
import { receberCadastros, sincronizar, type Cadastros, type ConfigLojaSalva, type Remoto } from '../src';
import { clienteParaLinha, comMargem, configParaLinha, linhaParaCliente, linhaParaConfig } from '../src/supabase';

const cliente = (over: Partial<Cliente> = {}): Cliente => ({
  id: 'c1', lojaId: 'L1', nome: 'Maria Souza', telefone: '11987654321', email: 'maria@exemplo.com', aniversarioDia: 5,
  aniversarioMes: 9, tipoDocumento: 'cpf', documento: '52998224725', razaoSocial: null, inscricaoEstadual: null,
  endereco: { cep: '01310100', rua: 'Av. Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', referencia: '' },
  observacoes: 'Paga na sexta', atacadoLiberado: true, arquivado: false, anonimizado: false,
  atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const config = (over: Partial<ConfigLojaSalva> = {}): ConfigLojaSalva => ({
  lojaId: 'L1', descontoMaximoPercentual: 10,
  atacado: { modo: 'horario', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' },
  atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});

/** Nuvem falsa: mesma regra do trigger (mais antigo nunca sobrescreve; recebido_em só muda se a linha mudar). */
class RemotoFalso implements Remoto {
  clientes = new Map<string, Cliente>();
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
  semearCliente(c: Cliente): void { this.gravar(this.clientes, `c:${c.lojaId}:${c.id}`, c); }
  semearConfig(c: ConfigLojaSalva): void { this.gravar(this.configs, `f:${c.lojaId}`, c); }
  async enviarMovimentos(_ms: Movimento[]): Promise<void> {}
  async enviarCadastros(c: Cadastros): Promise<void> {
    c.clientes.forEach((x) => this.semearCliente(x));
    c.configsLoja.forEach((x) => this.semearConfig(x));
  }
  async buscarCadastrosDesde(cursor: string) {
    const novos = <T,>(mapa: Map<string, T>) => [...mapa.entries()].filter(([k]) => this.recebido.get(k)! > comMargem(cursor));
    const cli = novos(this.clientes);
    const cfg = novos(this.configs);
    const maior = [...cli, ...cfg].map(([k]) => this.recebido.get(k)!).reduce((x, y) => (y > x ? y : x), cursor);
    return {
      insumos: [] as Insumo[], produtos: [], regrasLeveN: [], configsLoja: cfg.map(([, v]) => structuredClone(v)),
      clientes: cli.map(([, v]) => structuredClone(v)), fornecedores: [], codigosInsumo: [], cursor: maior,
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

describe('clientes na nuvem', () => {
  it('cliente criado no aparelho vai para a nuvem e fica sincronizado', async () => {
    salvarCliente(db, cliente());
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(remoto.clientes.get('c:L1:c1')).toEqual(cliente());
    expect(db.get<{ s: number }>('SELECT sincronizado AS s FROM clientes WHERE id = ?', ['c1'])!.s).toBe(1);
  });

  it('reenviar não duplica', async () => {
    salvarCliente(db, cliente());
    await sincronizar(db, remoto, AGORA);
    await sincronizar(db, remoto, '2026-06-02T00:00:00.000Z');
    expect(remoto.clientes.size).toBe(1);
  });

  it('edição mais nova da nuvem vence a local', async () => {
    salvarCliente(db, cliente({ nome: 'Local' }));
    remoto.semearCliente(cliente({ nome: 'Nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(1);
    expect(buscarClientePorId(db, 'L1', 'c1')!.nome).toBe('Nuvem');
    expect(remoto.clientes.get('c:L1:c1')!.nome).toBe('Nuvem');
  });

  it('edição local mais nova vence a da nuvem e sobe', async () => {
    salvarCliente(db, cliente({ nome: 'Local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    remoto.semearCliente(cliente({ nome: 'Nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(0);
    expect(buscarClientePorId(db, 'L1', 'c1')!.nome).toBe('Local');
    expect(remoto.clientes.get('c:L1:c1')!.nome).toBe('Local');
  });

  it('cliente recebido não volta a subir como alteração local', async () => {
    remoto.semearCliente(cliente({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(db.get<{ s: number }>('SELECT sincronizado AS s FROM clientes WHERE id = ?', ['c1'])!.s).toBe(1);
  });

  it('cliente anonimizado chega anonimizado no outro aparelho', async () => {
    salvarCliente(db, cliente());
    anonimizarCliente(db, 'L1', 'c1', '2026-04-01T00:00:00.000Z');
    await sincronizar(db, remoto, AGORA);
    const outro = novoBanco();
    await sincronizar(outro, remoto, AGORA);
    const c = buscarClientePorId(outro, 'L1', 'c1')!;
    expect(c).toEqual(buscarClientePorId(db, 'L1', 'c1'));
    expect(c.anonimizado).toBe(true);
    expect(c.telefone).toBe('');
    expect(c.documento).toBeNull();
    expect(JSON.stringify(remoto.clientes.get('c:L1:c1'))).not.toContain('Maria');
  });

  it('cliente arquivado chega arquivado', async () => {
    remoto.semearCliente(cliente({ arquivado: true, atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(buscarClientePorId(db, 'L1', 'c1')!.arquivado).toBe(true);
    expect(listarClientes(db, 'L1')).toEqual([]);
  });

  it('dado estranho da nuvem não derruba a sincronização', async () => {
    remoto.semearCliente(cliente({ id: 'ruim', nome: null as unknown as string, endereco: 7 as unknown as null, atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.semearCliente(cliente({ id: 'boa', telefone: '11911112222', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(buscarClientePorId(db, 'L1', 'boa')).toBeDefined();
    expect(buscarClientePorId(db, 'L1', 'ruim')).toMatchObject({ nome: '', endereco: null });
  });

  it('restaurar (banco novo) traz os clientes', async () => {
    remoto.semearCliente(cliente({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    remoto.semearCliente(cliente({ id: 'c2', nome: 'João', telefone: '11911112222', atualizadoEm: '2026-03-02T00:00:00.000Z' }));
    const n = await receberCadastros(db, remoto);
    expect(n).toBe(2);
    expect(listarClientes(db, 'L1').map((c) => c.id).sort()).toEqual(['c1', 'c2']);
    expect(buscarClientePorId(db, 'L1', 'c1')).toEqual(cliente({ atualizadoEm: '2026-03-01T00:00:00.000Z' }));
  });

  it('mapeamento de linha faz ida e volta', () => {
    const c = cliente();
    expect(clienteParaLinha(c)).toMatchObject({ id: 'c1', loja_id: 'L1', aniversario_dia: 5, atacado_liberado: true, endereco: c.endereco });
    expect(linhaParaCliente(clienteParaLinha(c))).toEqual(c);
    const vazio = cliente({ endereco: null, email: null, aniversarioDia: null, aniversarioMes: null, tipoDocumento: null, documento: null });
    expect(linhaParaCliente(clienteParaLinha(vazio))).toEqual(vazio);
  });
});

describe('atacado para todos na nuvem', () => {
  it('desligado no aparelho sobe e chega desligado no outro', async () => {
    salvarConfigLoja(db, config({ atacadoParaTodos: false }));
    await sincronizar(db, remoto, AGORA);
    expect(remoto.configs.get('f:L1')!.atacadoParaTodos).toBe(false);
    const outro = novoBanco();
    await sincronizar(outro, remoto, AGORA);
    expect(lerConfigLoja(outro, 'L1').atacadoParaTodos).toBe(false);
  });

  it('mapeamento leva a flag nos dois sentidos; sem ela nada muda', () => {
    expect(configParaLinha(config({ atacadoParaTodos: false }))).toMatchObject({ atacado_para_todos: false });
    expect(configParaLinha(config())).not.toHaveProperty('atacado_para_todos');
    const l = configParaLinha(config({ atacadoParaTodos: false }));
    expect(linhaParaConfig(l).atacadoParaTodos).toBe(false);
    const { atacado_para_todos: _omitida, ...semColuna } = l;
    expect(linhaParaConfig(semColuna)).not.toHaveProperty('atacadoParaTodos');
  });
});
