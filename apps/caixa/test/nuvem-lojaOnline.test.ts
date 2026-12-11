import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Autor, Insumo, Pessoa, Produto } from '@origem/core';
import {
  configurarMinhaLoja, definirCategoriasCozinha, driverNodeSqlite, executarComando, executarComandoCaixa, migrar, pedidosOnlineDaLoja, repo, type SqlDriver,
} from '@origem/db';
import { iniciarLojaOnline, type LojaOnline } from '../src/main/nuvem/lojaOnline';
import type { RemotoLoja } from '../src/main/nuvem/remoto';

const AGORA = '2026-12-09T20:00:00.000Z'; // quarta 17:00 em São Paulo
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'batata', lojaId: 'L1', nome: 'Batata', unidade: 'g', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-batata', lojaId: 'L1', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa: Pessoa = { id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: true, ativo: true, atualizadoEm: AGORA };
const caixa: Autor = { pessoa, gerente: pessoa, origem: 'caixa', aparelho: 'caixa-1' };
let n = 0;
const ctx = () => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: new Date().toISOString(), novoId: () => `id${++n}` });

/** A linha de `pedidos_online` como o Supabase devolve (snake_case). */
let seq = 0;
const linha = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: `nuvem-${++seq}`, numero: 10 + seq, criado_em: AGORA, tipo: 'entrega', nome: 'Ana', telefone: '11987654321',
  endereco: { cep: '01001000', rua: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', referencia: '', lat: -23.5, lng: -46.6 },
  pagamento: { forma: 'pix', trocoParaCentavos: null }, taxa_centavos: 500, de: 'whatsapp',
  itens: [{ produtoId: 'p-batata', quantidade: 1, precoVistoCentavos: 3000 }], total_visto_centavos: 3000, ...over,
});

interface Falso extends RemotoLoja { fila: Record<string, unknown>[]; quebrado: boolean }
function remotoFalso(): Falso {
  const r = {
    fila: [] as Record<string, unknown>[],
    quebrado: false,
  } as Falso;
  const talvez = <A extends unknown[], R>(f: (...a: A) => R) => vi.fn(async (...a: A) => {
    if (r.quebrado) throw new TypeError('fetch failed');
    return f(...a);
  });
  r.publicar = talvez(() => {});
  r.enviarFoto = talvez((id: string) => `https://cdn/${id}.jpg`);
  r.batimento = talvez(() => {});
  r.pedidosNovos = talvez(() => {
    const novos = [...r.fila];
    return novos;
  });
  r.marcar = talvez((id: string) => {
    r.fila = r.fila.filter((l) => l['id'] !== id);
  });
  r.limparPessoais = talvez(() => 0);
  r.visitas = talvez(() => ({ total: 0, porOrigem: [] }));
  r.conferir = talvez(() => 'ok' as const);
  return r;
}

let db: SqlDriver;
let remoto: Falso;
let loja: LojaOnline;
const avisarPedido = vi.fn();
const imprimirVia = vi.fn();
const aoMudar = vi.fn();
const iniciar = (o: { semRemoto?: boolean } = {}) => {
  loja = iniciarLojaOnline({ db, lojaId: 'L1', remoto: () => (o.semRemoto ? null : remoto), avisarPedido, imprimirVia, aoMudar });
  return loja;
};
/** deixa as promessas pendentes andarem (sem passar o relógio) */
const andar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(AGORA));
  n = 0; seq = 0;
  avisarPedido.mockClear(); imprimirVia.mockClear(); aoMudar.mockClear();
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.inserirMovimentos(db, [{
    id: 'm1', lojaId: 'L1', insumoId: 'batata', parte: 'principal', quantidade: 3000, tipo: 'entrada',
    custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA,
  }]);
  repo.salvarProduto(db, produto({}));
  definirCategoriasCozinha(db, 'L1', ['Porções']);
  configurarMinhaLoja(db, { configId: 'c1', parcial: { lojaOnlineLigada: true } }, caixa, ctx());
  executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
  remoto = remotoFalso();
});
afterEach(() => {
  loja?.parar();
  vi.useRealTimers();
});

describe('publicar', () => {
  it('publica ao iniciar, junta mudanças em 5 s e publica de novo a cada 5 min', async () => {
    iniciar();
    await andar();
    expect(remoto.publicar).toHaveBeenCalledTimes(1);
    const [lojaId, versao, dados] = vi.mocked(remoto.publicar).mock.calls[0]!;
    expect(lojaId).toBe('L1');
    expect(versao).toMatch(/^[0-9a-f]{16}$/);
    expect(dados).toMatchObject({ precos: { 'p-batata': 3000 }, retirada: true });
    expect(loja.estado()).toMatchObject({ conectado: true, publicadoEm: AGORA, erro: null });

    const preco = (centavos: number) => repo.salvarProduto(db, produto({ precoCentavos: centavos }));
    preco(3100);
    loja.publicarJa();
    await andar(2000);
    preco(3200);
    loja.publicarJa();
    await andar(2999);
    expect(remoto.publicar).toHaveBeenCalledTimes(1);
    await andar(1);
    expect(remoto.publicar).toHaveBeenCalledTimes(2);
    expect(vi.mocked(remoto.publicar).mock.calls[1]![2]).toMatchObject({ precos: { 'p-batata': 3200 } });
    preco(3300);
    await andar(5 * 60_000);
    expect(remoto.publicar).toHaveBeenCalledTimes(3);
  });

  it('nada mudou: a rodada de 5 min não grava o mesmo cardápio de novo (o batimento segue)', async () => {
    iniciar();
    await andar();
    vi.mocked(remoto.batimento).mockClear();
    loja.publicarJa();
    await andar(5 * 60_000);
    expect(remoto.publicar).toHaveBeenCalledTimes(1);
    expect(remoto.batimento).toHaveBeenCalledTimes(5);
    expect(loja.estado().publicadoEm).toBe(new Date().toISOString());
  });

  it('mudança durante uma publicação em andamento: publica de novo, com o dado novo, quando a primeira acaba', async () => {
    let soltar!: () => void;
    vi.mocked(remoto.publicar).mockImplementationOnce(() => new Promise<void>((ok) => { soltar = ok; }));
    iniciar();
    await andar();
    expect(remoto.publicar).toHaveBeenCalledTimes(1);
    // a primeira já leu o banco; a mudança chega com ela presa na rede
    repo.salvarProduto(db, produto({ precoCentavos: 3900 }));
    loja.publicarJa();
    await andar(5000);
    loja.publicarJa();
    await andar(5000);
    expect(remoto.publicar).toHaveBeenCalledTimes(1);
    soltar();
    await andar();
    expect(remoto.publicar).toHaveBeenCalledTimes(2);
    expect(vi.mocked(remoto.publicar).mock.calls[1]![2]).toMatchObject({ precos: { 'p-batata': 3900 } });
    await andar(60_000);
    expect(remoto.publicar).toHaveBeenCalledTimes(2);
  });

  it('sem a nuvem conectada não faz nada e diz desconectado', async () => {
    iniciar({ semRemoto: true });
    await andar(10 * 60_000);
    expect(remoto.publicar).not.toHaveBeenCalled();
    expect(loja.estado()).toEqual({ conectado: false, publicadoEm: null, ultimoPedidoEm: null, erro: null });
  });
});

describe('batimento', () => {
  it('a cada 60 s manda aceita_ate com o caixa aberto e null com o caixa fechado', async () => {
    iniciar();
    await andar();
    expect(remoto.batimento).toHaveBeenLastCalledWith('L1', '2026-12-09T20:03:00.000Z');
    executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 }, caixa, ctx());
    await andar(60_000);
    expect(remoto.batimento).toHaveBeenCalledTimes(2);
    expect(remoto.batimento).toHaveBeenLastCalledWith('L1', null);
  });

  it('batimentoJa manda na hora, sem esperar os 60 s (desligar a loja tira do ar já)', async () => {
    iniciar();
    await andar();
    vi.mocked(remoto.batimento).mockClear();
    configurarMinhaLoja(db, { configId: 'c2', parcial: { lojaOnlineLigada: false } }, caixa, ctx());
    await loja.batimentoJa();
    expect(remoto.batimento).toHaveBeenCalledTimes(1);
    expect(remoto.batimento).toHaveBeenLastCalledWith('L1', null);
  });

  it('loja desligada com pedido na nuvem: recusado com "A loja online foi desligada"', async () => {
    configurarMinhaLoja(db, { configId: 'c2', parcial: { lojaOnlineLigada: false } }, caixa, ctx());
    iniciar();
    remoto.fila.push(linha());
    await andar();
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recusado', 'A loja online foi desligada');
    expect(avisarPedido).not.toHaveBeenCalled();
  });

  it('pedido que esperou mais de 30 min na nuvem: recusado com "O pedido demorou demais para chegar à loja"', async () => {
    iniciar();
    remoto.fila.push(linha({ criado_em: '2026-12-09T19:29:00.000Z' }));
    await andar();
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recusado', 'O pedido demorou demais para chegar à loja');
    expect(pedidosOnlineDaLoja(db, 'L1', '2026-12-01T00:00:00Z')).toEqual([]);
  });

  it('loja online desligada: null', async () => {
    configurarMinhaLoja(db, { configId: 'c2', parcial: { lojaOnlineLigada: false } }, caixa, ctx());
    iniciar();
    await andar();
    expect(remoto.batimento).toHaveBeenLastCalledWith('L1', null);
  });

  it('fechar o caixa: tira do ar primeiro, puxa uma vez e só então fecha', async () => {
    iniciar();
    await andar();
    vi.mocked(remoto.pedidosNovos).mockClear();
    vi.mocked(remoto.batimento).mockClear();
    remoto.fila.push(linha());
    const ordem: string[] = [];
    vi.mocked(remoto.batimento).mockImplementation(async (_l, a) => { ordem.push(`batimento ${a}`); });
    vi.mocked(remoto.pedidosNovos).mockImplementation(async () => { ordem.push('puxar'); return [...remoto.fila]; });
    const fechou = loja.fecharCaixa(() => {
      ordem.push('fechar');
      return executarComandoCaixa(db, { tipo: 'fechar_caixa', contadoDinheiroCentavos: 0 }, caixa, ctx());
    });
    await andar();
    await fechou;
    expect(ordem).toEqual(['batimento null', 'puxar', 'fechar', 'batimento null']);
    expect(remoto.pedidosNovos).toHaveBeenCalledTimes(1);
    // o pedido que estava na nuvem virou comanda antes de fechar
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recebido');
  });

  it('fechar o caixa sem internet não trava o fechamento', async () => {
    iniciar();
    await andar();
    remoto.quebrado = true;
    const r = loja.fecharCaixa(() => 'fechado');
    await andar();
    await expect(r).resolves.toBe('fechado');
  });
});

describe('puxar', () => {
  it('a cada 10 s: o pedido válido vira comanda, avisa, imprime a via da entrega e marca recebido', async () => {
    iniciar();
    await andar();
    remoto.fila.push(linha());
    await andar(10_000);
    const [p] = pedidosOnlineDaLoja(db, 'L1', '2026-12-01T00:00:00Z');
    expect(p).toMatchObject({ pedidoNuvemId: 'nuvem-1', numero: 11, tipo: 'entrega', nome: 'Ana' });
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recebido');
    expect(avisarPedido).toHaveBeenCalledWith({ numero: 11, tipo: 'entrega', bairro: 'Centro' });
    expect(imprimirVia).toHaveBeenCalledWith(p!.comandaId);
    expect(aoMudar).toHaveBeenCalledWith([p!.comandaId]);
    expect(loja.estado().ultimoPedidoEm).toBe(new Date().toISOString());
  });

  it('a retirada avisa sem bairro e não imprime a via', async () => {
    iniciar();
    remoto.fila.push(linha({ tipo: 'retirada', endereco: null, taxa_centavos: 0 }));
    await andar();
    expect(avisarPedido).toHaveBeenCalledWith({ numero: 11, tipo: 'retirada', bairro: null });
    expect(imprimirVia).not.toHaveBeenCalled();
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recebido');
  });

  it('o pedido recusado pelo caixa vira recusado com o motivo', async () => {
    repo.salvarProduto(db, produto({ precoCentavos: 3500 }));
    iniciar();
    remoto.fila.push(linha());
    await andar();
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recusado', expect.stringMatching(/preço/i));
    expect(pedidosOnlineDaLoja(db, 'L1', '2026-12-01T00:00:00Z')).toEqual([]);
    expect(avisarPedido).not.toHaveBeenCalled();
  });

  it('o pedido com formato inválido vira recusado com "Pedido inválido"', async () => {
    iniciar();
    remoto.fila.push(linha({ telefone: '123', itens: 'lixo' }));
    await andar();
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'recusado', 'Pedido inválido');
  });

  it('o mesmo pedido puxado de novo (rede caiu antes do recebido) não abre outra comanda nem avisa de novo', async () => {
    iniciar();
    const l = linha();
    vi.mocked(remoto.marcar).mockRejectedValueOnce(new TypeError('fetch failed'));
    remoto.fila.push(l);
    await andar();
    expect(loja.estado().erro).toBe('sem_internet');
    await andar(10_000);
    expect(pedidosOnlineDaLoja(db, 'L1', '2026-12-01T00:00:00Z')).toHaveLength(1);
    expect(avisarPedido).toHaveBeenCalledTimes(1);
    expect(remoto.marcar).toHaveBeenLastCalledWith('nuvem-1', 'recebido');
    expect(loja.estado().erro).toBeNull();
  });

  it('o status muda no quadro e o próximo ciclo manda em_preparo uma vez só', async () => {
    iniciar();
    remoto.fila.push(linha());
    await andar();
    const [p] = pedidosOnlineDaLoja(db, 'L1', '2026-12-01T00:00:00Z');
    vi.mocked(remoto.marcar).mockClear();
    await andar(10_000);
    expect(remoto.marcar).not.toHaveBeenCalled();
    executarComando(db, { tipo: 'mudar_status_pedido', comandaId: p!.comandaId, loteId: 'nuvem-1', status: 'em_preparo' }, caixa, ctx());
    await andar(10_000);
    expect(remoto.marcar).toHaveBeenCalledTimes(1);
    expect(remoto.marcar).toHaveBeenCalledWith('nuvem-1', 'em_preparo');
    await andar(30_000);
    expect(remoto.marcar).toHaveBeenCalledTimes(1);
  });
});

describe('sem internet', () => {
  it('os laços não lançam, o estado diz sem_internet e voltam sozinhos', async () => {
    remoto.quebrado = true;
    iniciar();
    await andar(60_000);
    expect(loja.estado()).toMatchObject({ conectado: true, erro: 'sem_internet', publicadoEm: null });
    await expect(loja.puxarJa()).resolves.toBeUndefined();
    remoto.quebrado = false;
    await andar(10_000);
    expect(loja.estado().erro).toBeNull();
    await andar(5 * 60_000);
    expect(loja.estado().publicadoEm).not.toBeNull();
  });

  it('erro local (não da rede) vai para o log e não vira sem_internet', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    iniciar();
    await andar();
    vi.mocked(remoto.pedidosNovos).mockRejectedValueOnce(new Error('SQLITE_BUSY: database is locked'));
    await andar(10_000);
    expect(loja.estado().erro).toBeNull();
    expect(log).toHaveBeenCalledWith('loja online:', 'SQLITE_BUSY: database is locked');
    log.mockRestore();
  });

  it('o erro de tabela que falta aparece como sem_tabelas', async () => {
    iniciar();
    await andar();
    vi.mocked(remoto.pedidosNovos).mockRejectedValueOnce(Object.assign(new Error('relation "pedidos_online" does not exist'), { tipo: 'sem_tabelas' }));
    await andar(10_000);
    expect(loja.estado().erro).toBe('sem_tabelas');
  });
});

describe('limpeza dos dados pessoais', () => {
  it('ao iniciar e a cada 24 h, apagando o que acabou há mais de 30 dias', async () => {
    iniciar();
    await andar();
    expect(remoto.limparPessoais).toHaveBeenCalledTimes(1);
    expect(remoto.limparPessoais).toHaveBeenLastCalledWith('L1', '2026-11-09T20:00:00.000Z');
    await andar(24 * 3600_000);
    expect(remoto.limparPessoais).toHaveBeenCalledTimes(2);
    expect(remoto.limparPessoais).toHaveBeenLastCalledWith('L1', '2026-11-10T20:00:00.000Z');
  });
});
