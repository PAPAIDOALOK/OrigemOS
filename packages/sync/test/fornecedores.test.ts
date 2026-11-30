import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Contexto, Fornecedor, Insumo, Movimento, Pessoa } from '@origem/core';
import {
  acharCodigo, buscarFornecedorPorId, driverNodeSqlite, lancarCompra, migrar, repo, salvarCodigo, salvarFornecedor,
  type CodigoInsumo, type LinhaEvento, type SqlDriver,
} from '@origem/db';
import { sincronizar, type Cadastros, type Remoto } from '../src';
import { codigoParaLinha, comMargem, fornecedorParaLinha, linhaParaCodigo, linhaParaFornecedor } from '../src/supabase';

const AGORA = '2026-06-01T00:00:00.000Z';
const fornecedor = (over: Partial<Fornecedor> = {}): Fornecedor => ({
  id: 'f1', lojaId: 'L1', nome: 'Atacadão', cnpj: '11222333000181', telefone: '1133334444', celular: '11987654321',
  email: 'vendas@atacadao.com', endereco: { cep: '01310100', rua: 'Av. Paulista', numero: '1000', complemento: '', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', referencia: '' },
  observacoes: 'Entrega às terças', arquivado: false, atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});
const codigo = (over: Partial<CodigoInsumo> = {}): CodigoInsumo => ({
  id: 'k1', lojaId: 'L1', tipo: 'ean', codigo: '7894900011517', insumoId: 'coca', embalagem: 'CX12',
  atualizadoEm: '2026-01-01T00:00:00.000Z', ...over,
});

/** Nuvem falsa: mesma regra dos triggers (mais antigo nunca sobrescreve; códigos únicos por loja, tipo e código; id da nuvem fica). */
class RemotoFalso implements Remoto {
  fornecedores = new Map<string, Fornecedor>();
  codigos = new Map<string, CodigoInsumo>();
  eventos = new Map<string, LinhaEvento>();
  recebido = new Map<string, string>();
  private n = 0;
  private gravar<T extends { atualizadoEm: string }>(mapa: Map<string, T>, chave: string, item: T, manter?: Partial<T>): void {
    const atual = mapa.get(chave);
    if (atual && item.atualizadoEm < atual.atualizadoEm) return;
    const novo = { ...item, ...manter };
    if (atual && JSON.stringify(atual) === JSON.stringify(novo)) return;
    mapa.set(chave, structuredClone(novo));
    this.recebido.set(chave, new Date(Date.UTC(2030, 0, 1) + ++this.n * 1000).toISOString());
  }
  semearFornecedor(f: Fornecedor): void { this.gravar(this.fornecedores, `f:${f.lojaId}:${f.id}`, f); }
  semearCodigo(c: CodigoInsumo): void {
    const chave = `k:${c.lojaId}:${c.tipo}:${c.codigo}`;
    this.gravar(this.codigos, chave, c, this.codigos.has(chave) ? { id: this.codigos.get(chave)!.id } : {});
  }
  async enviarMovimentos(_ms: Movimento[]): Promise<void> {}
  async enviarCadastros(c: Cadastros): Promise<void> {
    c.fornecedores.forEach((x) => this.semearFornecedor(x));
    c.codigosInsumo.forEach((x) => this.semearCodigo(x));
  }
  async buscarCadastrosDesde(cursor: string) {
    const novos = <T,>(mapa: Map<string, T>) => [...mapa.entries()].filter(([k]) => this.recebido.get(k)! > comMargem(cursor));
    const forn = novos(this.fornecedores);
    const cod = novos(this.codigos);
    const maior = [...forn, ...cod].map(([k]) => this.recebido.get(k)!).reduce((x, y) => (y > x ? y : x), cursor);
    return {
      insumos: [] as Insumo[], produtos: [], regrasLeveN: [], configsLoja: [], clientes: [],
      fornecedores: forn.map(([, v]) => structuredClone(v)), codigosInsumo: cod.map(([, v]) => structuredClone(v)), cursor: maior,
    };
  }
  async buscarMovimentos(): Promise<Movimento[]> { return []; }
  async enviarEventos(linhas: LinhaEvento[]): Promise<void> {
    for (const l of linhas) if (!this.eventos.has(`${l.loja_id}:${l.id}`)) this.eventos.set(`${l.loja_id}:${l.id}`, l);
  }
  async baixarEventos(): Promise<never[]> { return []; }
}

let db: SqlDriver;
let remoto: RemotoFalso;
const novoBanco = (): SqlDriver => { const d = driverNodeSqlite(':memory:'); migrar(d); return d; };
const sinc = (d: SqlDriver, tabela: 'fornecedores' | 'codigos_insumo', id: string) =>
  d.get<{ s: number }>(`SELECT sincronizado AS s FROM ${tabela} WHERE id = ?`, [id])!.s;
beforeEach(() => {
  db = novoBanco();
  remoto = new RemotoFalso();
});

describe('fornecedores na nuvem', () => {
  it('fornecedor criado no aparelho vai para a nuvem e fica sincronizado', async () => {
    salvarFornecedor(db, fornecedor());
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(remoto.fornecedores.get('f:L1:f1')).toEqual(fornecedor());
    expect(sinc(db, 'fornecedores', 'f1')).toBe(1);
  });

  it('edição mais nova da nuvem vence a local', async () => {
    salvarFornecedor(db, fornecedor({ nome: 'Local' }));
    remoto.semearFornecedor(fornecedor({ nome: 'Nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(1);
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.nome).toBe('Nuvem');
    expect(remoto.fornecedores.get('f:L1:f1')!.nome).toBe('Nuvem');
  });

  it('o mais velho da nuvem não sobrescreve o local, que sobe', async () => {
    salvarFornecedor(db, fornecedor({ nome: 'Local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    remoto.semearFornecedor(fornecedor({ nome: 'Nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.recebidos).toBe(0);
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.nome).toBe('Local');
    expect(remoto.fornecedores.get('f:L1:f1')!.nome).toBe('Local');
  });

  it('fornecedor arquivado chega arquivado e o recebido não volta a subir', async () => {
    remoto.semearFornecedor(fornecedor({ arquivado: true, atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(buscarFornecedorPorId(db, 'L1', 'f1')!.arquivado).toBe(true);
    expect(sinc(db, 'fornecedores', 'f1')).toBe(1);
  });

  it('mapeamento de linha faz ida e volta', () => {
    const f = fornecedor();
    expect(fornecedorParaLinha(f)).toMatchObject({ id: 'f1', loja_id: 'L1', arquivado: false, endereco: f.endereco });
    expect(linhaParaFornecedor(fornecedorParaLinha(f))).toEqual(f);
    const vazio = fornecedor({ cnpj: null, email: null, endereco: null });
    expect(linhaParaFornecedor(fornecedorParaLinha(vazio))).toEqual(vazio);
  });
});

describe('códigos aprendidos na nuvem', () => {
  it('código aprendido no aparelho sobe e fica sincronizado', async () => {
    salvarCodigo(db, codigo());
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(remoto.codigos.get('k:L1:ean:7894900011517')).toEqual(codigo());
    expect(sinc(db, 'codigos_insumo', 'k1')).toBe(1);
  });

  it('código mais novo da nuvem desce; o mais velho não sobrescreve', async () => {
    salvarCodigo(db, codigo({ insumoId: 'local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    remoto.semearCodigo(codigo({ insumoId: 'nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    await sincronizar(db, remoto, AGORA);
    expect(acharCodigo(db, 'L1', 'ean', '7894900011517')!.insumoId).toBe('local');
    expect(remoto.codigos.get('k:L1:ean:7894900011517')!.insumoId).toBe('local');

    const outro = novoBanco();
    salvarCodigo(outro, codigo({ id: 'k9', insumoId: 'velho', atualizadoEm: '2026-01-01T00:00:00.000Z' }));
    const r = await sincronizar(outro, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(acharCodigo(outro, 'L1', 'ean', '7894900011517')).toMatchObject({ id: 'k9', insumoId: 'local' });
  });

  it('mesmo código com ids diferentes (aprendido offline) não trava o envio; a nuvem mantém o id', async () => {
    remoto.semearCodigo(codigo({ id: 'C', insumoId: 'nuvem', atualizadoEm: '2026-03-01T00:00:00.000Z' }));
    salvarCodigo(db, codigo({ id: 'L', insumoId: 'local', atualizadoEm: '2026-05-01T00:00:00.000Z' }));
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    expect(remoto.codigos.size).toBe(1);
    expect(remoto.codigos.get('k:L1:ean:7894900011517')).toMatchObject({ id: 'C', insumoId: 'local' });
    expect(sinc(db, 'codigos_insumo', 'L')).toBe(1);
  });

  it('mapeamento de linha faz ida e volta', () => {
    const c = codigo({ tipo: 'fornecedor', codigo: '11222333000181:2002', insumoId: null, embalagem: null });
    expect(codigoParaLinha(c)).toMatchObject({ id: 'k1', loja_id: 'L1', tipo: 'fornecedor', insumo_id: null });
    expect(linhaParaCodigo(codigoParaLinha(c))).toEqual(c);
  });
});

describe('compras na nuvem', () => {
  it('eventos de compra sobem com os outros eventos', async () => {
    const pessoa: Pessoa = { id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA };
    const autor: Autor = { pessoa, gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
    let n = 0;
    const ctx: Contexto = { lojaId: 'L1', aparelho: 'caixa-1', agora: '2026-11-28T15:00:00Z', novoId: () => `id${++n}` };
    const coca: Insumo = {
      id: 'coca', lojaId: 'L1', nome: 'Coca', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0,
      ativo: true, atualizadoEm: AGORA,
    };
    repo.salvarInsumo(db, coca);
    lancarCompra(db, {
      compraId: 'cp1', fornecedorId: null, numeroPedido: null, nota: null, dataEntrada: '2026-11-28', emitente: null, aprender: [],
      itens: [{ insumoId: 'coca', embalagem: null, quantidade: 10, custoTotalCentavos: 5000, descricao: 'Coca', codigoNota: null, ean: null }],
      pagamento: { tipo: 'a_prazo', parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 5000 }] },
    }, autor, ctx);
    const r = await sincronizar(db, remoto, AGORA);
    expect(r.erro).toBeNull();
    const linha = [...remoto.eventos.values()].find((l) => l.tipo === 'compra_lancada')!;
    expect(linha).toMatchObject({ loja_id: 'L1', comanda_id: null, sessao_id: null });
    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM eventos WHERE sincronizado = 0')!.n).toBe(0);
  });
});
