import { beforeEach, describe, expect, it } from 'vitest';
import type { Insumo, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '@origem/db';
import { criarApi, semearCardapio } from '../src/main/api';
import { ABRIR_GAVETA, type Transporte } from '@origem/impressao';
import { ESTADO_SYNC_DESLIGADO, MSG_RESTAURANDO } from '../src/shared/api';

const insumo = (): Insumo => ({
  id: 'cerveja', lojaId: 'origem', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [{ nome: 'fardo', fator: 12 }], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
const produto = (id = 'p1'): Produto => ({
  id, lojaId: 'origem', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z',
});

let db: SqlDriver;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
});

describe('criarApi', () => {
  it('registra uma entrada e devolve o saldo', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo(insumo());
    await api.registrarEntrada({ insumoId: 'cerveja', embalagem: 'fardo', quantidade: 2, custoTotalCentavos: 6000 });
    const saldos = await api.saldos();
    expect(saldos.find((x) => x.insumoId === 'cerveja')?.principal).toBe(24);
    const ms = await api.listarMovimentos({ tipo: 'entrada' });
    expect(ms[0]).toMatchObject({ aparelho: 'caixa-1', lojaId: 'origem' });
    expect(ms[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('erros dos serviços chegam como rejeição com a mensagem', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await expect(api.registrarEntrada({ insumoId: 'x', embalagem: null, quantidade: 1, custoTotalCentavos: 0 }))
      .rejects.toThrow('Insumo não encontrado');
  });

  it('venda baixa o estoque; estadoSync padrão é desligado', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo(insumo());
    await api.salvarProduto(produto());
    await api.registrarEntrada({ insumoId: 'cerveja', embalagem: null, quantidade: 5, custoTotalCentavos: 500 });
    await api.registrarVenda({ id: 'v1', produtoId: 'p1', quantidade: 1, escolhas: {} });
    expect((await api.saldos(['cerveja']))[0]?.principal).toBe(4);
    expect(await api.estadoSync()).toEqual({ ativo: false, ultimo: null, erro: null, restaurando: false });
  });
});

describe('ponte', () => {
  it('resultados são JSON puro (saldos e simularVenda)', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo(insumo());
    await api.salvarProduto(produto());
    await api.registrarEntrada({ insumoId: 'cerveja', embalagem: null, quantidade: 5, custoTotalCentavos: 500 });
    const saldos = await api.saldos();
    expect(saldos.length).toBe(1);
    expect(JSON.parse(JSON.stringify(saldos))).toEqual(saldos);
    const sim = await api.simularVenda({ produtoId: 'p1', quantidade: 1, escolhas: {} });
    expect(JSON.parse(JSON.stringify(sim))).toEqual(sim);
  });

  it('salvar força a lojaId da API, ignorando o que o renderer manda', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo({ ...insumo(), lojaId: 'outra' });
    await api.salvarProduto({ ...produto(), lojaId: 'outra' });
    expect((await api.listarInsumos()).map((i) => i.lojaId)).toEqual(['origem']);
    expect((await api.listarProdutos()).map((p) => p.lojaId)).toEqual(['origem']);
    expect(repo.listarProdutos(db, 'outra')).toHaveLength(0);
  });

  it('listarMovimentos força a lojaId da API mesmo se o filtro trouxer outra', async () => {
    repo.inserirMovimentos(db, [{
      id: 'x1', lojaId: 'outra', insumoId: 'cerveja', parte: 'principal', quantidade: 1, tipo: 'entrada',
      custoUnitarioCentavos: 1, custoTotalCentavos: 1, referencia: null, aparelho: 'a', criadoEm: '2026-01-01T00:00:00Z',
    }]);
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    expect(await api.listarMovimentos({ lojaId: 'outra' } as never)).toEqual([]);
  });
});

describe('custosBase', () => {
  it('devolve custo por unidade base (garrafa por ml) com custo médio das entradas', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo(insumo());
    await api.salvarInsumo({ ...insumo(), id: 'vodka', nome: 'Vodka', tipo: 'garrafa', volumeMl: 1000, embalagens: [] });
    await api.salvarInsumo({ ...insumo(), id: 'gelo', nome: 'Gelo' });
    await api.registrarEntrada({ insumoId: 'cerveja', embalagem: null, quantidade: 5, custoTotalCentavos: 500 });
    await api.registrarEntrada({ insumoId: 'vodka', embalagem: null, quantidade: 2, custoTotalCentavos: 6000 });
    expect(await api.custosBase()).toEqual({ cerveja: 100, vodka: 3, gelo: 0 });
  });
});

describe('semearCardapio', () => {
  it('semeia uma vez e a segunda chamada não faz nada', () => {
    expect(semearCardapio(db, [produto('a'), produto('b')])).toBe(2);
    expect(repo.listarProdutos(db, 'origem')).toHaveLength(2);
    expect(semearCardapio(db, [produto('c')])).toBe(0);
    expect(repo.listarProdutos(db, 'origem')).toHaveLength(2);
  });
});

describe('imprimirTeste e idempotência do caixa', () => {
  const imp = (papel: 'cozinha' | 'caixa') => ({
    id: `i-${papel}`, lojaId: 'origem', nome: papel, tipo: 'rede' as const, endereco: '192.168.0.50', largura: 80 as const, papel, gaveta: false,
  });

  it('enfileira uma página de teste para o papel da impressora e avisa a impressão', async () => {
    let avisos = 0;
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoImprimir: () => { avisos++; } });
    await api.salvarImpressora(imp('caixa'));
    await api.imprimirTeste('i-caixa');
    const fila = await api.filaImpressao();
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ papel: 'caixa', estado: 'pendente', conteudo: { tipo: 'pedido', comanda: 'TESTE' } });
    expect(avisos).toBe(1);
    expect(fila[0]!.impressoraId).toBe('i-caixa');
    await expect(api.imprimirTeste('nao-existe')).rejects.toThrow('Impressora não encontrada');
  });

  it('remover impressora: some da lista e não aceita mais página de teste', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarImpressora(imp('cozinha'));
    await api.salvarImpressora(imp('caixa'));
    await api.removerImpressora('i-cozinha');
    expect((await api.listarImpressoras()).map((i) => i.id)).toEqual(['i-caixa']);
    await expect(api.imprimirTeste('i-cozinha')).rejects.toThrow('Impressora não encontrada');
  });

  it('metricasEstoque exige operador entrado', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarPessoa({ id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: 'x' }, '1234');
    await expect(api.metricasEstoque('2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')).rejects.toThrow('Entre com seu PIN');
    await api.entrarOperador('1234');
    expect((await api.metricasEstoque('2026-11-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')).produtos).toEqual([]);
  });

  it('abrir gaveta: exige operador e manda ESC p 0 25 250 para a impressora do caixa com gaveta', async () => {
    const enviados: { id: string; bytes: Uint8Array }[] = [];
    const transportes = (id: string): Transporte => ({ async enviar(bytes) { enviados.push({ id, bytes }); } });
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { transportes });
    await api.salvarImpressora(imp('cozinha'));
    await api.salvarImpressora({ ...imp('caixa'), id: 'sem-gaveta' });
    await api.salvarPessoa({ id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: 'x' }, '1234');
    await expect(api.abrirGaveta()).rejects.toThrow('Entre com seu PIN');
    await api.entrarOperador('1234');
    await expect(api.abrirGaveta()).rejects.toThrow('Nenhuma impressora do caixa com gaveta');
    await api.salvarImpressora({ ...imp('caixa'), gaveta: true });
    await api.abrirGaveta();
    expect(enviados).toEqual([{ id: 'i-caixa', bytes: Uint8Array.from([0x1b, 0x70, 0x00, 0x19, 0xfa]) }]);
    expect([...ABRIR_GAVETA]).toEqual([0x1b, 0x70, 0x00, 0x19, 0xfa]);
    // impressora com gaveta removida: não abre mais
    await api.removerImpressora('i-caixa');
    await expect(api.abrirGaveta()).rejects.toThrow('Nenhuma impressora do caixa com gaveta');
  });

  it('abrir gaveta: erro da impressora chega como rejeição', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, {
      transportes: () => ({ async enviar() { throw new Error('Impressora desligada'); } }),
    });
    await api.salvarPessoa({ id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: 'x' }, '1234');
    await api.entrarOperador('1234');
    await api.salvarImpressora({ ...imp('caixa'), gaveta: true });
    await expect(api.abrirGaveta()).rejects.toThrow('Impressora desligada');
  });

  it('entrarOperador com exigirGerente não troca o operador por quem não é gerente', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    const p = (id: string, nome: string, gerente: boolean) => ({ id, lojaId: 'origem', nome, gerente, ativo: true, atualizadoEm: 'x' });
    await api.salvarPessoa(p('a', 'Ana', false), '1111');
    await api.salvarPessoa(p('b', 'Bia', false), '2222');
    await api.salvarPessoa(p('g', 'Gil', true), '3333');
    await api.entrarOperador('1111');
    await expect(api.entrarOperador('2222', { exigirGerente: true })).rejects.toThrow('Este PIN não é de gerente');
    expect((await api.operadorAtual())?.id).toBe('a');
    expect((await api.entrarOperador('3333', { exigirGerente: true })).id).toBe('g');
    expect((await api.operadorAtual())?.id).toBe('g');
    // sem a opção, qualquer pessoa entra
    await api.entrarOperador('2222');
    expect((await api.operadorAtual())?.id).toBe('b');
  });

  it('sangria repetida com o mesmo comandoId vale uma vez só', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarPessoa({ id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: 'x' }, '1234');
    await api.entrarOperador('1234');
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 5000 });
    await api.executarComandoCaixa({ tipo: 'sangria', valorCentavos: 1000, motivo: 'banco' }, 'c1');
    const r = await api.executarComandoCaixa({ tipo: 'sangria', valorCentavos: 1000, motivo: 'banco' }, 'c1');
    expect(r.jaExecutado).toBe(true);
    expect(r.resumo.sangriasCentavos).toBe(1000);
  });
});

describe('produzir', () => {
  const tomate = (): Insumo => ({ ...insumo(), id: 'tomate', nome: 'Tomate', unidade: 'g', embalagens: [] });
  const molho = (): Insumo => ({
    ...insumo(), id: 'molho', nome: 'Molho', unidade: 'g', embalagens: [],
    receita: { componentes: [{ insumoId: 'tomate', quantidade: 1000 }], rendimento: 1500 }, tarjas: [],
  });
  const lote = { producaoId: 'p1', insumoId: 'molho', quantidade: 1500, modo: 'agora' as const, fabricadoEm: '2026-12-01' };

  it('exige operador, baixa os ingredientes, dá entrada no fabricado e não repete o mesmo producaoId', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await api.salvarInsumo(tomate());
    await api.salvarInsumo(molho());
    await api.registrarEntrada({ insumoId: 'tomate', embalagem: null, quantidade: 2000, custoTotalCentavos: 1000 });
    await api.salvarPessoa({ id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: 'x' }, '1234');
    await expect(api.produzir(lote)).rejects.toThrow('Entre com seu PIN');
    await api.entrarOperador('1234');
    const r = await api.produzir(lote);
    expect(r).toMatchObject({ avisos: [], semCusto: [], jaExecutado: false });
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
    const saldos = new Map((await api.saldos()).map((s) => [s.insumoId, s.principal]));
    expect(saldos.get('tomate')).toBe(1000);
    expect(saldos.get('molho')).toBe(1500);
    expect((await api.produzir(lote)).jaExecutado).toBe(true);
    expect(new Map((await api.saldos()).map((s) => [s.insumoId, s.principal])).get('molho')).toBe(1500);
  });

  it('restaurando da nuvem: recusa produzir', async () => {
    const api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, () => ({ ...ESTADO_SYNC_DESLIGADO, restaurando: true }));
    await api.salvarInsumo(tomate());
    await api.salvarInsumo(molho());
    await expect(api.produzir(lote)).rejects.toThrow(MSG_RESTAURANDO);
    expect(await api.listarMovimentos()).toEqual([]);
  });
});
