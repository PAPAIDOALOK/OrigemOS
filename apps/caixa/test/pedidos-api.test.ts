import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comando, Produto } from '@origem/core';
import { definirCategoriasCozinha, driverNodeSqlite, lerConfigLoja, migrar, repo, salvarMesa, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { MSG_GERENTE } from '../src/main/acesso';
import { semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-12-03T20:00:00Z';
const produto = (id: string, categoria: string): Produto => ({
  id, lojaId: 'origem', nome: id, categoria, precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
});

let db: SqlDriver;
let api: ApiCaixa;
let aoMudar: ReturnType<typeof vi.fn<(ids: string[]) => void>>;
const exec = (cmd: Comando) => api.executarComando(cmd);
const lancar = (comandaId: string, loteId: string, produtoId = 'Batata') => exec({
  tipo: 'lancar', comandaId, loteId,
  itens: [{ id: `${loteId}-i`, produtoId, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null }],
});

beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  repo.salvarProduto(db, produto('Batata', 'Porções'));
  repo.salvarProduto(db, produto('Chopp', 'Bar'));
  definirCategoriasCozinha(db, 'origem', ['Porções']);
  salvarMesa(db, { id: 'm4', lojaId: 'origem', numero: 4, nome: null, ativo: true, atualizadoEm: AGORA });
  aoMudar = vi.fn<(ids: string[]) => void>();
  api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { aoMudar });
  await api.entrarOperador('9999');
  await exec({ tipo: 'abrir', comandaId: 'c1', mesaId: 'm4', cartao: null });
  await lancar('c1', 'lote1');
});

const inicioDeHoje = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString(); };

describe('pedidos pela ponte', () => {
  it('listarPedidos traz os pedidos da cozinha (só lançamentos com item da cozinha)', async () => {
    await lancar('c1', 'lote2', 'Chopp');
    const ps = await api.listarPedidos({ desde: inicioDeHoje() });
    expect(ps.map((p) => [p.numero, p.label, p.status])).toEqual([[1, 'Mesa 4', 'novo']]);
    expect(ps[0]!.itens.map((i) => i.produto)).toEqual(['Batata']);
  });

  it('Finalizados só do dia: com `desde` depois do fim, o pedido finalizado some; sem `desde`, vale o início de hoje', async () => {
    for (const id of ['a1', 'a2', 'a3']) await api.avancarPedido({ numero: 1, comandoId: id });
    expect((await api.listarPedidos({})).map((p) => p.status)).toEqual(['finalizado']);
    expect(await api.listarPedidos({ desde: new Date(Date.now() + 60_000).toISOString() })).toEqual([]);
  });

  it('mudarStatusPedido grava o status de destino (pode voltar) e avisa as comandas', async () => {
    aoMudar.mockClear();
    await api.mudarStatusPedido({ comandaId: 'c1', loteId: 'lote1', status: 'em_entrega', comandoId: 'm1' });
    expect((await api.listarPedidos({}))[0]!.status).toBe('em_entrega');
    expect(aoMudar).toHaveBeenCalledWith(['c1']);
    await api.mudarStatusPedido({ comandaId: 'c1', loteId: 'lote1', status: 'novo', comandoId: 'm2' });
    expect((await api.listarPedidos({}))[0]!.status).toBe('novo');
  });

  it('mudarStatusPedido recusa um status fora do caminho do tipo', async () => {
    await api.salvarFluxoPedidos({ mesa: { preparo: true, entrega: false }, comanda: { preparo: true, entrega: true }, balcao: { preparo: true, entrega: false } });
    await expect(api.mudarStatusPedido({ comandaId: 'c1', loteId: 'lote1', status: 'em_entrega', comandoId: 'x' }))
      .rejects.toThrow('Este pedido não passa por Em entrega');
  });

  it('avancarPedido pelo número (também o texto do código) ou pelo loteId; repetir o comandoId não grava de novo', async () => {
    const a = await api.avancarPedido({ numero: '000001', comandoId: 'a1' });
    expect([a.de, a.para, a.pedido.numero]).toEqual(['novo', 'em_preparo', 1]);
    const b = await api.avancarPedido({ loteId: 'lote1', comandoId: 'a2' });
    expect(b.para).toBe('em_entrega');
    const de = await api.avancarPedido({ loteId: 'lote1', comandoId: 'a2' });
    expect(de).toMatchObject({ jaExecutado: true, para: 'em_entrega' });
    await expect(api.avancarPedido({ numero: 99, comandoId: 'z' })).rejects.toThrow('Pedido 99 não encontrado');
    await expect(api.avancarPedido({ numero: 'abc', comandoId: 'z' })).rejects.toThrow('Pedido abc não encontrado');
  });

  it('mudar ou avançar exige o operador', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
    await expect(sem.avancarPedido({ numero: 1, comandoId: 'q' })).rejects.toThrow('Entre com seu PIN');
    await expect(sem.mudarStatusPedido({ comandaId: 'c1', loteId: 'lote1', status: 'finalizado', comandoId: 'q' })).rejects.toThrow('Entre com seu PIN');
  });

  it('reimprimirPedido põe o papel do pedido de volta na fila', async () => {
    db.run("UPDATE fila_impressao SET estado = 'impresso', visto = 1, ja_impresso = 1 WHERE id = 'lote1'");
    await api.reimprimirPedido('lote1');
    expect(db.get<{ estado: string; visto: number }>("SELECT estado, visto FROM fila_impressao WHERE id = 'lote1'"))
      .toEqual({ estado: 'pendente', visto: 0 });
    await expect(api.reimprimirPedido('nada')).rejects.toThrow('Papel do pedido não encontrado');
  });

  it('salvarFluxoPedidos: só o gerente; inválido é recusado', async () => {
    const fluxo = { mesa: { preparo: false, entrega: false }, comanda: { preparo: true, entrega: true }, balcao: { preparo: true, entrega: true } };
    await api.salvarFluxoPedidos(fluxo);
    expect(lerConfigLoja(db, 'origem').fluxoPedidos).toEqual(fluxo);
    await expect(api.salvarFluxoPedidos({ mesa: { preparo: 1 } } as never)).rejects.toThrow('Caminho dos pedidos inválido');
    await api.entrarOperador('1234'); // Ana, garçom
    await expect(api.salvarFluxoPedidos(fluxo)).rejects.toThrow(MSG_GERENTE);
  });
});
