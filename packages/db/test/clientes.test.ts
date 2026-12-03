import { beforeEach, describe, expect, it } from 'vitest';
import {
  ATACADO_PADRAO, calcularConta, type Autor, type Cliente, type Comando, type ComandoCaixa, type Contexto, type Pessoa, type Produto,
  FLUXO_PADRAO,
} from '@origem/core';
import {
  anonimizarCliente, arquivarCliente, buscarClientePorId, clienteAtualizadoEm, clientesAlteradosDesde, comprasDoCliente,
  contaComanda, devedores, driverNodeSqlite, executarComando, executarComandoCaixa, exportarCliente, lerComanda, lerConfigLoja,
  listarClientes, marcarClientesSincronizados, migrar, MIGRACOES, reativarCliente, receberCliente, receberConfigLoja, repo,
  saldoFiadoDe, salvarCliente, salvarConfigLoja, salvarMesa, VERSAO_SCHEMA, type SqlDriver,
} from '../src';

const AGORA = '2026-11-29T20:00:00Z';
const pessoa = (over: Partial<Pessoa> = {}): Pessoa => ({
  id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: false, ativo: true, atualizadoEm: AGORA, ...over,
});
const caixa: Autor = { pessoa: pessoa(), gerente: null, origem: 'caixa', aparelho: 'caixa-1' };
const comGerente: Autor = { ...caixa, gerente: pessoa({ id: 'gil', nome: 'Gil', gerente: true }) };

const cliente = (over: Partial<Cliente> = {}): Cliente => ({
  id: 'k1', lojaId: 'L1', nome: 'João da Silva', telefone: '(11) 98888-1111', email: null,
  aniversarioDia: null, aniversarioMes: null, tipoDocumento: null, documento: null, razaoSocial: null,
  inscricaoEstadual: null, endereco: null, observacoes: '', atacadoLiberado: false, arquivado: false, anonimizado: false,
  atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
let n = 0;
let agora = AGORA;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'caixa-1', agora, novoId: () => `id${++n}` });
const exec = (cmd: Comando, autor: Autor = caixa) => executarComando(db, cmd, autor, ctx());
const caixaCmd = (cmd: ComandoCaixa, autor: Autor = caixa, comandoId?: string) => executarComandoCaixa(db, cmd, autor, ctx(), comandoId);
const K1 = { tipo: 'cliente', id: 'k1' } as const;

/** Abre a comanda, lança `quantidade` cervejas e (se `fiado`) paga tudo a prazo para o cliente k1. */
function venda(comandaId: string, quantidade: number, opcoes: { vincular?: string; fiado?: boolean; fechar?: boolean } = {}) {
  exec({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true });
  exec({ tipo: 'lancar', comandaId, loteId: `lote-${comandaId}`, itens: [{
    id: `i-${comandaId}`, produtoId: 'p-cerveja', quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  }] });
  if (opcoes.vincular) exec({ tipo: 'vincular_cliente', comandaId, clienteId: opcoes.vincular });
  const total = quantidade * 1000;
  exec({
    tipo: 'pagar', comandaId, pagamentoId: `pg-${comandaId}`, forma: opcoes.fiado ? 'fiado' : 'pix', valorCentavos: total,
    recebidoCentavos: null, itens: [], ...(opcoes.fiado ? { devedor: K1 } : {}),
  });
  if (opcoes.fechar !== false) exec({ tipo: 'fechar', comandaId });
}

beforeEach(() => {
  n = 0;
  agora = AGORA;
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarProduto(db, produto());
  caixaCmd({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 });
});

describe('migração v5', () => {
  it('banco na v4 com produto, config e comanda migra para a v5 sem perder nada', () => {
    const v4 = driverNodeSqlite(':memory:');
    for (const m of MIGRACOES.slice(0, 4)) v4.exec(m);
    v4.exec('PRAGMA user_version = 4');
    v4.run(
      `INSERT INTO produtos (id, loja_id, nome, categoria, preco_centavos, codigo, faixas_preco, ficha, ativo, atualizado_em)
       VALUES ('p1', 'L1', 'Cerveja', 'Bar', 800, NULL, '[]', '{"fixos":[],"grupos":[]}', 1, ?)`, [AGORA],
    );
    v4.run(
      `INSERT INTO config_loja (loja_id, desconto_maximo_percentual, atacado, atualizado_em) VALUES ('L1', 15, ?, ?)`,
      [JSON.stringify({ modo: 'horario', inicio: '10:00', fim: '12:00', fuso: 'America/Sao_Paulo' }), AGORA],
    );
    v4.run(
      `INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em)
       VALUES ('e1', 1, 'L1', 'c1', NULL, 'comanda_aberta', '{"mesaId":null,"cartao":7}', 'ana', 'cel-1', ?)`, [AGORA],
    );

    migrar(v4);
    expect(v4.get<{ user_version: number }>('PRAGMA user_version')!.user_version).toBe(VERSAO_SCHEMA);
    expect(repo.listarProdutos(v4, 'L1').map((p) => [p.id, p.precoCentavos])).toEqual([['p1', 800]]);
    expect(lerConfigLoja(v4, 'L1')).toEqual({
      lojaId: 'L1', descontoMaximoPercentual: 15, atacado: { modo: 'horario', inicio: '10:00', fim: '12:00', fuso: 'America/Sao_Paulo' },
      atacadoParaTodos: true, fluxoPedidos: FLUXO_PADRAO, atualizadoEm: AGORA,
    });
    expect(lerComanda(v4, 'L1', 'c1')?.cartao).toBe(7);
    expect(listarClientes(v4, 'L1')).toEqual([]);
    const idx = v4.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'clientes'");
    expect(idx.map((i) => i.name)).toContain('idx_clientes_loja_telefone');
  });

  it('config nunca salva: atacado para todos ligado por padrão', () => {
    expect(lerConfigLoja(db, 'L1')).toEqual({
      lojaId: 'L1', descontoMaximoPercentual: 0, atacado: ATACADO_PADRAO, atacadoParaTodos: true, fluxoPedidos: FLUXO_PADRAO, atualizadoEm: null,
    });
  });
});

describe('cadastro de clientes', () => {
  it('salva com telefone só em dígitos e lê igual', () => {
    salvarCliente(db, cliente({ endereco: {
      cep: '01001000', rua: 'Praça da Sé', numero: '1', complemento: '', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP', referencia: '',
    } }));
    const lido = buscarClientePorId(db, 'L1', 'k1');
    expect(lido).toEqual(cliente({ telefone: '11988881111', endereco: expect.objectContaining({ cidade: 'São Paulo' }) }));
    expect(buscarClientePorId(db, 'L2', 'k1')).toBeUndefined();
  });

  it('valida o cadastro', () => {
    expect(() => salvarCliente(db, cliente({ nome: ' ' }))).toThrow('Nome é obrigatório');
    expect(() => salvarCliente(db, cliente({ telefone: '123' }))).toThrow('Telefone inválido');
  });

  it('Review Focus 1: o mesmo telefone digitado de outro jeito acusa com o nome', () => {
    salvarCliente(db, cliente());
    expect(() => salvarCliente(db, cliente({ id: 'k2', nome: 'Outro', telefone: '+55 11 98888-1111' })))
      .toThrow('Já existe um cliente com esse telefone: João da Silva');
    expect(() => salvarCliente(db, cliente({ id: 'k2', nome: 'Outro', telefone: '11988881111' })))
      .toThrow('Já existe um cliente com esse telefone: João da Silva');
    // editar o próprio cadastro não acusa; outra loja pode ter o mesmo telefone
    expect(() => salvarCliente(db, cliente({ nome: 'João Silva' }))).not.toThrow();
    expect(() => salvarCliente(db, cliente({ id: 'k3', lojaId: 'L2' }))).not.toThrow();
  });

  it('arquivado some da lista padrão, libera o telefone e volta ao reativar (se o telefone estiver livre)', () => {
    salvarCliente(db, cliente());
    salvarCliente(db, cliente({ id: 'k2', nome: 'Ana', telefone: '11977776666' }));
    arquivarCliente(db, 'L1', 'k1', '2026-11-30T10:00:00Z');
    expect(listarClientes(db, 'L1').map((c) => c.id)).toEqual(['k2']);
    expect(listarClientes(db, 'L1', { arquivados: true }).map((c) => [c.id, c.arquivado, c.atualizadoEm]))
      .toEqual([['k1', true, '2026-11-30T10:00:00Z']]);
    salvarCliente(db, cliente({ id: 'k3', nome: 'Novo dono do número' }));
    expect(() => reativarCliente(db, 'L1', 'k1', '2026-11-30T11:00:00Z'))
      .toThrow('Já existe um cliente com esse telefone: Novo dono do número');
    arquivarCliente(db, 'L1', 'k3', '2026-11-30T11:00:00Z');
    reativarCliente(db, 'L1', 'k1', '2026-11-30T12:00:00Z');
    expect(listarClientes(db, 'L1').map((c) => c.id)).toEqual(['k2', 'k1']);
    expect(() => arquivarCliente(db, 'L1', 'nao-existe', AGORA)).toThrow('Cliente não encontrado');
  });

  it('lista por nome em português: acento e maiúscula não mudam a ordem', () => {
    const nomes = ['Édson', 'bruno', 'álvaro', 'Zeca', 'Ana', 'Caio'];
    nomes.forEach((nome, i) => salvarCliente(db, cliente({ id: `k${i}`, nome, telefone: `1197777000${i}` })));
    expect(listarClientes(db, 'L1').map((c) => c.nome)).toEqual(['álvaro', 'Ana', 'bruno', 'Caio', 'Édson', 'Zeca']);
  });

  it('não arquiva nem anonimiza quem deve', () => {
    salvarCliente(db, cliente());
    venda('c1', 3, { fiado: true });
    expect(() => arquivarCliente(db, 'L1', 'k1', AGORA)).toThrow('Este cliente ainda deve R$ 30,00. Receba antes de arquivar.');
    expect(() => anonimizarCliente(db, 'L1', 'k1', AGORA)).toThrow('Este cliente ainda deve R$ 30,00. Receba antes de anonimizar.');
    expect(buscarClientePorId(db, 'L1', 'k1')?.arquivado).toBe(false);
  });

  it('salvar não arquiva nem anonimiza: ficam os valores gravados (cliente novo: não)', () => {
    salvarCliente(db, cliente({ arquivado: true, anonimizado: true }));
    expect(buscarClientePorId(db, 'L1', 'k1')).toMatchObject({ arquivado: false, anonimizado: false });
    venda('c1', 3, { fiado: true });
    salvarCliente(db, cliente({ nome: 'João S.', arquivado: true }));
    expect(buscarClientePorId(db, 'L1', 'k1')).toMatchObject({ nome: 'João S.', arquivado: false });
    caixaCmd({ tipo: 'receber_fiado', recebimentoId: 'r1', devedor: K1, valorCentavos: 3000, forma: 'pix', observacao: '' });
    arquivarCliente(db, 'L1', 'k1', AGORA);
    salvarCliente(db, cliente({ nome: 'João Arquivado', arquivado: false }));
    expect(buscarClientePorId(db, 'L1', 'k1')).toMatchObject({ nome: 'João Arquivado', arquivado: true });
  });

  it('cliente anonimizado não pode ser editado (os dados não voltam)', () => {
    const antes = cliente({ email: 'joao@x.com' });
    salvarCliente(db, antes);
    anonimizarCliente(db, 'L1', 'k1', '2026-12-01T00:00:00Z');
    expect(() => salvarCliente(db, antes)).toThrow('Cliente anonimizado não pode ser editado');
    expect(buscarClientePorId(db, 'L1', 'k1')).toMatchObject({ nome: 'Cliente anonimizado', email: null, anonimizado: true });
  });

  it('anonimizar troca os dados pessoais e mantém compras e valores', () => {
    salvarCliente(db, cliente({ email: 'joao@x.com', documento: '52998224725', tipoDocumento: 'cpf' }));
    venda('c1', 2, { vincular: 'k1' });
    anonimizarCliente(db, 'L1', 'k1', '2026-12-01T00:00:00Z');
    expect(buscarClientePorId(db, 'L1', 'k1')).toMatchObject({
      nome: 'Cliente anonimizado', telefone: '', email: null, documento: null, anonimizado: true, atualizadoEm: '2026-12-01T00:00:00Z',
    });
    expect(comprasDoCliente(db, 'L1', 'k1').map((c) => c.totalCentavos)).toEqual([2000]);
  });

  it('sync: alterados desde, marcar sincronizados e receber sem nunca lançar', () => {
    salvarCliente(db, cliente());
    expect(clientesAlteradosDesde(db, '2026-01-01T00:00:00Z').map((c) => c.id)).toEqual(['k1']);
    expect(clientesAlteradosDesde(db, AGORA)).toEqual([]);
    const sinc = () => db.get<{ s: number }>("SELECT sincronizado AS s FROM clientes WHERE id = 'k1'")!.s;
    expect(sinc()).toBe(0);
    marcarClientesSincronizados(db, [{ id: 'k1', atualizadoEm: AGORA }]);
    expect(sinc()).toBe(1);
    expect(clienteAtualizadoEm(db, 'L1', 'k1')).toBe(AGORA);

    // da nuvem: inválido (sem nome, telefone repetido e com 55) entra como veio, normalizado e já sincronizado
    expect(() => receberCliente(db, cliente({ id: 'k9', nome: '', telefone: '+55 (11) 98888-1111', atualizadoEm: '2026-12-02T00:00:00Z' })))
      .not.toThrow();
    expect(buscarClientePorId(db, 'L1', 'k9')).toMatchObject({ nome: '', telefone: '11988881111' });
    expect(db.get<{ s: number }>("SELECT sincronizado AS s FROM clientes WHERE id = 'k9'")!.s).toBe(1);
    // lixo não lança
    expect(() => receberCliente(db, { id: 'k10' } as unknown as Cliente)).not.toThrow();
    expect(() => receberCliente(db, null as unknown as Cliente)).not.toThrow();
  });
});

describe('anonimização é permanente (LGPD)', () => {
  it('versão da nuvem não anonimizada, mesmo mais nova, não devolve os dados pessoais', () => {
    salvarCliente(db, cliente());
    anonimizarCliente(db, 'L1', 'k1', '2026-12-01T00:00:00Z');
    const ok = receberCliente(db, cliente({ nome: 'João da Silva', atualizadoEm: '2026-12-05T00:00:00Z' }));
    expect(ok).toBe(false);
    expect(buscarClientePorId(db, 'L1', 'k1')).toMatchObject({
      nome: 'Cliente anonimizado', telefone: '', anonimizado: true, atualizadoEm: '2026-12-01T00:00:00Z',
    });
    // a própria versão anonimizada vinda da nuvem continua entrando
    expect(receberCliente(db, cliente({ nome: 'Cliente anonimizado', telefone: '', anonimizado: true, atualizadoEm: '2026-12-06T00:00:00Z' })))
      .toBe(true);
  });
});

describe('fiado e histórico de compras', () => {
  beforeEach(() => salvarCliente(db, cliente()));

  it('comanda com cliente vinculado e a pagamento a prazo entram no histórico; o saldo conta só o fiado', () => {
    agora = '2026-11-29T20:00:00Z';
    venda('c1', 2, { vincular: 'k1' }); // pix, vinculada
    agora = '2026-11-30T20:00:00Z';
    venda('c2', 3, { fiado: true }); // a prazo, sem vincular
    agora = '2026-12-01T20:00:00Z';
    venda('c3', 1); // nem vinculada nem a prazo
    venda('c4', 1, { vincular: 'k1', fechar: false }); // ainda aberta

    const compras = comprasDoCliente(db, 'L1', 'k1');
    expect(compras).toEqual([
      { comandaId: 'c2', em: '2026-11-30T20:00:00Z', totalCentavos: 3000, aPrazo: true, onde: 'Balcão', formas: ['fiado'],
        itens: [{ produtoId: 'p-cerveja', nome: 'Cerveja', quantidade: 3 }] },
      { comandaId: 'c1', em: '2026-11-29T20:00:00Z', totalCentavos: 2000, aPrazo: false, onde: 'Balcão', formas: ['pix'],
        itens: [{ produtoId: 'p-cerveja', nome: 'Cerveja', quantidade: 2 }] },
    ]);
    expect(saldoFiadoDe(db, 'L1', K1)).toEqual({ lancadoCentavos: 3000, recebidoCentavos: 0, devidoCentavos: 3000 });
    expect(devedores(db, 'L1')).toEqual([{ clienteId: 'k1', devidoCentavos: 3000 }]);
  });

  it('histórico diz onde foi (mesa, cartão) e as formas dos pagamentos que valem', () => {
    salvarMesa(db, { id: 'm3', lojaId: 'L1', numero: 3, nome: null, ativo: true, atualizadoEm: AGORA });
    exec({ tipo: 'abrir', comandaId: 'c9', mesaId: 'm3', cartao: 12 });
    exec({ tipo: 'lancar', comandaId: 'c9', loteId: 'lote-c9', itens: [{
      id: 'i-c9', produtoId: 'p-cerveja', quantidade: 3, escolhas: {}, observacao: '', escolhasCombo: null,
    }] });
    exec({ tipo: 'vincular_cliente', comandaId: 'c9', clienteId: 'k1' });
    const pagar = (pagamentoId: string, forma: 'pix' | 'credito' | 'dinheiro', valorCentavos: number) => exec({
      tipo: 'pagar', comandaId: 'c9', pagamentoId, forma, valorCentavos, recebidoCentavos: forma === 'dinheiro' ? valorCentavos : null, itens: [],
    });
    pagar('pg-a', 'credito', 1000);
    exec({ tipo: 'estornar', comandaId: 'c9', pagamentoId: 'pg-a', motivo: 'errado' });
    pagar('pg-b', 'pix', 1000);
    pagar('pg-c', 'dinheiro', 1000);
    pagar('pg-d', 'pix', 1000);
    exec({ tipo: 'fechar', comandaId: 'c9' });
    expect(comprasDoCliente(db, 'L1', 'k1')).toEqual([
      expect.objectContaining({ comandaId: 'c9', onde: 'Mesa 3 · Cartão 12', formas: ['pix', 'dinheiro'], totalCentavos: 3000 }),
    ]);
  });

  it('o mesmo produto lançado em vários itens aparece uma vez na compra, com as quantidades somadas', () => {
    repo.salvarProduto(db, produto({ id: 'p-agua', nome: 'Água', precoCentavos: 500 }));
    exec({ tipo: 'abrir', comandaId: 'c8', mesaId: null, cartao: null, balcao: true });
    const lote = (loteId: string, id: string, produtoId: string, quantidade: number) => exec({ tipo: 'lancar', comandaId: 'c8', loteId, itens: [{
      id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
    }] });
    lote('l1', 'i-a', 'p-cerveja', 4);
    lote('l2', 'i-b', 'p-agua', 1);
    lote('l3', 'i-c', 'p-cerveja', 2);
    exec({ tipo: 'vincular_cliente', comandaId: 'c8', clienteId: 'k1' });
    exec({ tipo: 'pagar', comandaId: 'c8', pagamentoId: 'pg-c8', forma: 'pix', valorCentavos: 6500, recebidoCentavos: null, itens: [] });
    exec({ tipo: 'fechar', comandaId: 'c8' });
    expect(comprasDoCliente(db, 'L1', 'k1')[0]!.itens).toEqual([
      { produtoId: 'p-cerveja', nome: 'Cerveja', quantidade: 6 },
      { produtoId: 'p-agua', nome: 'Água', quantidade: 1 },
    ]);
  });

  it('receber fiado no caixa: mesmo recebimento repetido não duplica', () => {
    venda('c1', 3, { fiado: true });
    const receber: ComandoCaixa = { tipo: 'receber_fiado', recebimentoId: 'r1', devedor: K1, valorCentavos: 2000, forma: 'dinheiro', observacao: '' };
    const r1 = caixaCmd(receber, caixa, 'cmd-1');
    expect(r1.jaExecutado).toBe(false);
    expect(r1.resumo.recebimentosFiadoPorForma.dinheiro).toBe(2000);
    const r2 = caixaCmd(receber, caixa, 'cmd-1');
    expect(r2.jaExecutado).toBe(true);
    expect(r2.resumo.recebimentosFiadoPorForma.dinheiro).toBe(2000);
    expect(caixaCmd(receber).jaExecutado).toBe(true); // sem comandoId: a chave é o recebimento
    expect(saldoFiadoDe(db, 'L1', K1)).toEqual({ lancadoCentavos: 3000, recebidoCentavos: 2000, devidoCentavos: 1000 });
    expect(() => caixaCmd({ ...receber, recebimentoId: 'r2' })).toThrow('Valor maior que o devido');

    // estorno do recebimento (gerente), também idempotente
    const estorno: ComandoCaixa = { tipo: 'estornar_recebimento_fiado', recebimentoId: 'r1', motivo: 'errado' };
    expect(caixaCmd(estorno, comGerente).jaExecutado).toBe(false);
    expect(caixaCmd(estorno, comGerente).jaExecutado).toBe(true);
    expect(saldoFiadoDe(db, 'L1', K1).devidoCentavos).toBe(3000);
    expect(devedores(db, 'L1')).toEqual([{ clienteId: 'k1', devidoCentavos: 3000 }]);
  });

  it('Review Focus 3: estornar o pagamento a prazo tira a dívida; já recebido, o banco recusa', () => {
    venda('c1', 3, { fiado: true, fechar: false });
    exec({ tipo: 'estornar', comandaId: 'c1', pagamentoId: 'pg-c1', motivo: 'lançado errado' });
    expect(saldoFiadoDe(db, 'L1', K1).devidoCentavos).toBe(0);
    expect(devedores(db, 'L1')).toEqual([]);

    exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg2', forma: 'fiado', valorCentavos: 3000, recebidoCentavos: null, itens: [], devedor: K1 });
    caixaCmd({ tipo: 'receber_fiado', recebimentoId: 'r1', devedor: K1, valorCentavos: 3000, forma: 'pix', observacao: '' });
    expect(() => exec({ tipo: 'estornar', comandaId: 'c1', pagamentoId: 'pg2', motivo: 'lançado errado' }))
      .toThrow('Este fiado já foi recebido. Estorne o recebimento antes.');
    expect(lerComanda(db, 'L1', 'c1')?.pagamentos.find((p) => p.id === 'pg2')?.estornado).toBe(false);
    caixaCmd({ tipo: 'estornar_recebimento_fiado', recebimentoId: 'r1', motivo: 'devolvido' }, comGerente);
    exec({ tipo: 'estornar', comandaId: 'c1', pagamentoId: 'pg2', motivo: 'lançado errado' });
    expect(saldoFiadoDe(db, 'L1', K1).devidoCentavos).toBe(0);
  });

  it('consumo da loja grava o gerente e não vira dívida de ninguém', () => {
    exec({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, balcao: true });
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [{ id: 'i1', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    const r = exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'fiado', valorCentavos: 1000, recebidoCentavos: null, itens: [],
      devedor: { tipo: 'loja', id: null } }, comGerente);
    expect(r.eventos[0]).toMatchObject({ tipo: 'pagamento', gerenteId: 'gil' });
    expect(devedores(db, 'L1')).toEqual([]);
  });

  it('vincular ou pendurar para cliente que não existe na loja é recusado', () => {
    exec({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, balcao: true });
    expect(() => exec({ tipo: 'vincular_cliente', comandaId: 'c1', clienteId: 'fantasma' })).toThrow('Cliente não encontrado');
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [{ id: 'i1', produtoId: 'p-cerveja', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }] });
    expect(() => exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'fiado', valorCentavos: 1000, recebidoCentavos: null, itens: [],
      devedor: { tipo: 'cliente', id: 'fantasma' } })).toThrow('Cliente não encontrado');
  });

  it('exportar traz cadastro, compras e fiado', () => {
    venda('c1', 3, { fiado: true });
    caixaCmd({ tipo: 'receber_fiado', recebimentoId: 'r1', devedor: K1, valorCentavos: 1000, forma: 'pix', observacao: 'parte' });
    const x = exportarCliente(db, 'L1', 'k1');
    expect(x.cliente).toEqual(buscarClientePorId(db, 'L1', 'k1'));
    expect(x.compras.map((c) => [c.comandaId, c.totalCentavos, c.aPrazo])).toEqual([['c1', 3000, true]]);
    expect(x.fiado).toEqual({
      lancadoCentavos: 3000, recebidoCentavos: 1000, devidoCentavos: 2000,
      comprasAPrazo: [{ comandaId: 'c1', em: AGORA, valorCentavos: 3000, quitadoCentavos: 1000 }],
      recebimentos: [{ recebimentoId: 'r1', em: AGORA, valorCentavos: 1000, forma: 'pix', observacao: 'parte' }],
    });
    expect(JSON.parse(JSON.stringify(x))).toEqual(x);
    expect(() => exportarCliente(db, 'L1', 'nao-existe')).toThrow('Cliente não encontrado');
  });
});

describe('atacado por cliente', () => {
  beforeEach(() => {
    repo.salvarProduto(db, produto({ faixasPreco: [{ aPartirDe: 3, precoUnitarioCentavos: 800 }] }));
    salvarCliente(db, cliente());
    salvarCliente(db, cliente({ id: 'k2', nome: 'Atacadista', telefone: '11977776666', atacadoLiberado: true }));
  });
  const lancar3 = (vincular: string | null) => {
    exec({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, balcao: true });
    if (vincular) exec({ tipo: 'vincular_cliente', comandaId: 'c1', clienteId: vincular });
    exec({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [{ id: 'i1', produtoId: 'p-cerveja', quantidade: 3, escolhas: {}, observacao: '', escolhasCombo: null }] });
  };
  const desligarParaTodos = () => salvarConfigLoja(db, {
    lojaId: 'L1', descontoMaximoPercentual: 0, atacado: ATACADO_PADRAO, atacadoParaTodos: false, atualizadoEm: AGORA,
  });
  const pagarTudo = (valorCentavos: number) =>
    exec({ tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'pix', valorCentavos, recebidoCentavos: null, itens: [] });

  it('"para todos" ligado (padrão): faixa vale sem cliente', () => {
    lancar3(null);
    expect(contaComanda(db, 'L1', lerComanda(db, 'L1', 'c1')!).totalCentavos).toBe(2400);
  });

  it('"para todos" desligado e cliente não liberado: sem faixa (também no comando)', () => {
    desligarParaTodos();
    expect(lerConfigLoja(db, 'L1').atacadoParaTodos).toBe(false);
    lancar3('k1');
    expect(contaComanda(db, 'L1', lerComanda(db, 'L1', 'c1')!).totalCentavos).toBe(3000);
    expect(() => pagarTudo(2400)).not.toThrow(); // paga 2400 de 3000: sobra 600
    expect(contaComanda(db, 'L1', lerComanda(db, 'L1', 'c1')!).restanteCentavos).toBe(600);
  });

  it('"para todos" desligado e cliente liberado vinculado: faixa vale', () => {
    desligarParaTodos();
    lancar3('k2');
    const c = lerComanda(db, 'L1', 'c1')!;
    expect(contaComanda(db, 'L1', c).totalCentavos).toBe(2400);
    pagarTudo(2400);
    exec({ tipo: 'fechar', comandaId: 'c1' });
    expect(lerComanda(db, 'L1', 'c1')?.final?.totalCentavos).toBe(2400);
    // sem o cliente a mesma comanda não teria a faixa
    expect(calcularConta(c, new Map([[produto().id, repo.buscarProduto(db, 'L1', 'p-cerveja')!]]), [], { atacadoPermitido: false }).totalCentavos)
      .toBe(3000);
  });

  it('salvar config sem a chave mantém a atual; da nuvem sem a chave também', () => {
    desligarParaTodos();
    salvarConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 5, atacado: ATACADO_PADRAO, atualizadoEm: '2026-12-01T00:00:00Z' });
    expect(lerConfigLoja(db, 'L1')).toMatchObject({ descontoMaximoPercentual: 5, atacadoParaTodos: false });
    receberConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 7, atacado: ATACADO_PADRAO, atualizadoEm: '2026-12-02T00:00:00Z' });
    expect(lerConfigLoja(db, 'L1')).toMatchObject({ descontoMaximoPercentual: 7, atacadoParaTodos: false });
    receberConfigLoja(db, { lojaId: 'L1', descontoMaximoPercentual: 7, atacado: ATACADO_PADRAO, atacadoParaTodos: true, atualizadoEm: '2026-12-03T00:00:00Z' });
    expect(lerConfigLoja(db, 'L1').atacadoParaTodos).toBe(true);
  });
});
