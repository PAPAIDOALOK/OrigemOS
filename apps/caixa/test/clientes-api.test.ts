import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cliente, Comando, Produto } from '@origem/core';
import { driverNodeSqlite, migrar, repo, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa, type OpcoesApi } from '../src/main/api';
import { MSG_GERENTE } from '../src/main/acesso';
import { semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-11-29T20:00:00Z';
const cliente = (over: Partial<Cliente> = {}): Cliente => ({
  id: 'k1', lojaId: 'origem', nome: 'João da Silva', telefone: '(11) 98888-1111', email: null,
  aniversarioDia: null, aniversarioMes: null, tipoDocumento: null, documento: null, razaoSocial: null,
  inscricaoEstadual: null, endereco: null, observacoes: '', atacadoLiberado: false, arquivado: false, anonimizado: false,
  atualizadoEm: AGORA, ...over,
});
const cerveja: Produto = {
  id: 'p1', lojaId: 'origem', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
};

let db: SqlDriver;
let abertos: string[];
let consultas: string[];
let avisosImpressao: number;
let api: ApiCaixa;

const falsoFetch = (async (url: string) => {
  consultas.push(url);
  return { ok: true, json: async () => ({ logradouro: 'Rua A', bairro: 'B', localidade: 'C', uf: 'SP' }) } as Response;
}) as unknown as typeof fetch;

const montar = (extra: OpcoesApi = {}): ApiCaixa => criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, {
  aoImprimir: () => { avisosImpressao++; },
  abrirExterno: async (url) => { abertos.push(url); },
  fetch: falsoFetch,
  ...extra,
});

/** Vende `qtd` cervejas na comanda, tudo a prazo para k1. */
async function venderFiado(a: ApiCaixa, comandaId: string, qtd: number): Promise<void> {
  await a.executarComando({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true });
  await a.executarComando({ tipo: 'lancar', comandaId, loteId: `l-${comandaId}`, itens: [
    { id: `i-${comandaId}`, produtoId: 'p1', quantidade: qtd, escolhas: {}, observacao: '', escolhasCombo: null },
  ] });
  await a.executarComando({
    tipo: 'pagar', comandaId, pagamentoId: `pg-${comandaId}`, forma: 'fiado', valorCentavos: qtd * 1000, recebidoCentavos: null,
    itens: [], devedor: { tipo: 'cliente', id: 'k1' },
  });
  await a.executarComando({ tipo: 'fechar', comandaId });
}

const receber = (a: ApiCaixa, valorCentavos: number) => a.executarComandoCaixa({
  tipo: 'receber_fiado', recebimentoId: 'r1', devedor: { tipo: 'cliente', id: 'k1' }, valorCentavos, forma: 'pix', observacao: '',
});

beforeEach(async () => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  repo.salvarProduto(db, cerveja);
  abertos = [];
  consultas = [];
  avisosImpressao = 0;
  api = montar();
  await api.entrarOperador('1234'); // ana, garçom
  await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 });
});

describe('sem operador', () => {
  it('toda a ponte de clientes pede o PIN (buscarCep fica aberto)', async () => {
    await api.salvarCliente(cliente());
    const sem = montar();
    const chamadas: Promise<unknown>[] = [
      sem.listarClientes(), sem.salvarCliente(cliente({ id: 'k2', telefone: '11977776666' })), sem.arquivarCliente('k1'),
      sem.reativarCliente('k1'), sem.exportarCliente('k1'), sem.perfilCliente('k1'), sem.devedores(), sem.abrirWhatsApp('k1'),
      sem.imprimirComprovanteFiado('k1'),
    ];
    for (const c of chamadas) await expect(c).rejects.toThrow('Entre com seu PIN');
    await expect(sem.anonimizarCliente('k1')).rejects.toThrow();
    await expect(sem.buscarCep('01310100')).resolves.toMatchObject({ rua: 'Rua A' });
    expect(abertos).toEqual([]);
    expect(avisosImpressao).toBe(0);
    expect((await api.listarClientes()).map((c) => c.id)).toEqual(['k1']);
  });
});

describe('cadastro de clientes pela ponte', () => {
  it('salva, lista, arquiva e reativa (a loja vem do caixa)', async () => {
    await api.salvarCliente(cliente({ lojaId: 'outra' }));
    expect(await api.listarClientes()).toMatchObject([{ id: 'k1', lojaId: 'origem', telefone: '11988881111' }]);
    await api.arquivarCliente('k1');
    expect(await api.listarClientes()).toEqual([]);
    expect((await api.listarClientes({ arquivados: true })).map((c) => c.id)).toEqual(['k1']);
    await api.reativarCliente('k1');
    expect((await api.listarClientes()).map((c) => c.id)).toEqual(['k1']);
  });

  it('erros do cadastro chegam com a mensagem', async () => {
    await expect(api.salvarCliente(cliente({ nome: ' ' }))).rejects.toThrow('Nome é obrigatório');
    await expect(api.arquivarCliente('nao-existe')).rejects.toThrow('Cliente não encontrado');
  });

  it('quem deve não é arquivado', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 3);
    await expect(api.arquivarCliente('k1')).rejects.toThrow('Este cliente ainda deve R$ 30,00. Receba antes de arquivar.');
  });

  it('anonimizar exige o operador gerente', async () => {
    await api.salvarCliente(cliente());
    await expect(api.anonimizarCliente('k1')).rejects.toThrow(MSG_GERENTE);
    expect((await api.listarClientes())[0]?.nome).toBe('João da Silva');
    await api.entrarOperador('9999', { exigirGerente: true });
    await api.anonimizarCliente('k1');
    expect((await api.listarClientes())[0]).toMatchObject({ nome: 'Cliente anonimizado', telefone: '', anonimizado: true });
  });

  it('anonimizar também recusa quem deve', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 1);
    await api.entrarOperador('9999', { exigirGerente: true });
    await expect(api.anonimizarCliente('k1')).rejects.toThrow('Este cliente ainda deve R$ 10,00. Receba antes de anonimizar.');
  });

  it('exportarCliente devolve o JSON em texto', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 2);
    const texto = await api.exportarCliente('k1');
    expect(typeof texto).toBe('string');
    const o = JSON.parse(texto) as { cliente: { nome: string }; fiado: { devidoCentavos: number }; compras: unknown[] };
    expect(o.cliente.nome).toBe('João da Silva');
    expect(o.fiado.devidoCentavos).toBe(2000);
    expect(o.compras).toHaveLength(1);
  });
});

describe('perfil, devedores e fiado', () => {
  it('perfilCliente traz números, compras e fiado; devedores lista quem deve', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 3);
    await receber(api, 1000);
    const p = await api.perfilCliente('k1');
    expect(p.cliente.id).toBe('k1');
    expect(p.compras).toMatchObject([{ comandaId: 'c1', totalCentavos: 3000, aPrazo: true }]);
    expect(p.numeros).toMatchObject({ totalGastoCentavos: 3000, ticketMedioCentavos: 3000, itemFavorito: 'Cerveja' });
    expect(p.fiado).toMatchObject({ devidoCentavos: 2000, recebidoCentavos: 1000 });
    expect(p.fiado.comprasAPrazo).toMatchObject([{ comandaId: 'c1', valorCentavos: 3000, quitadoCentavos: 1000 }]);
    expect(await api.devedores()).toEqual([{ clienteId: 'k1', devidoCentavos: 2000 }]);
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });

  it('estornar recebimento com o PIN do gerente: o saldo volta a subir e o perfil mostra Estornado', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 3);
    await receber(api, 1000);
    expect((await api.perfilCliente('k1')).fiado.recebimentos).toMatchObject([
      { recebimentoId: 'r1', valorCentavos: 1000, forma: 'pix', observacao: '', estornado: false },
    ]);
    await api.executarComandoCaixa({ tipo: 'estornar_recebimento_fiado', recebimentoId: 'r1', motivo: 'lançado errado' }, undefined, '9999');
    const p = await api.perfilCliente('k1');
    expect(p.fiado).toMatchObject({ devidoCentavos: 3000, recebidoCentavos: 0 });
    expect(p.fiado.recebimentos).toMatchObject([{ recebimentoId: 'r1', valorCentavos: 1000, estornado: true }]);
  });

  it('estornar recebimento sem PIN, ou com PIN de garçom, pede o gerente e não estorna', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 3);
    await receber(api, 1000);
    const estornar = { tipo: 'estornar_recebimento_fiado', recebimentoId: 'r1', motivo: 'errado' } as const;
    await expect(api.executarComandoCaixa(estornar)).rejects.toThrow('Precisa do PIN de um gerente');
    await expect(api.executarComandoCaixa(estornar, undefined, '1234')).rejects.toThrow('Precisa do PIN de um gerente');
    expect((await api.perfilCliente('k1')).fiado.devidoCentavos).toBe(2000);
  });

  it('perfil de cliente inexistente', async () => {
    await expect(api.perfilCliente('x')).rejects.toThrow('Cliente não encontrado');
  });
});

describe('CEP', () => {
  it('buscarCep usa o fetch injetado e consulta só o CEP', async () => {
    const e = await api.buscarCep('01310-100');
    expect(consultas).toEqual(['https://viacep.com.br/ws/01310100/json/']);
    expect(e).toMatchObject({ cep: '01310100', rua: 'Rua A', cidade: 'C', uf: 'SP' });
  });
});

describe('WhatsApp', () => {
  it('abre só o link wa.me com a cobrança, pelo abridor injetado', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 2);
    await api.abrirWhatsApp('k1');
    const mensagem = 'Olá, João! Aqui é da Origem. Consta em aberto na sua ficha R$ 20,00. '
      + 'Quando puder, passe aqui ou me chame para combinarmos. Obrigado!';
    expect(abertos).toEqual([`https://wa.me/5511988881111?text=${encodeURIComponent(mensagem)}`]);
  });

  it('sem dívida, sem telefone ou sem cliente não abre nada', async () => {
    await api.salvarCliente(cliente());
    await expect(api.abrirWhatsApp('k1')).rejects.toThrow('Este cliente não tem nada em aberto');
    await expect(api.abrirWhatsApp('x')).rejects.toThrow('Cliente não encontrado');
    await venderFiado(api, 'c2', 1);
    db.run("UPDATE clientes SET telefone = '' WHERE id = 'k1'");
    await expect(api.abrirWhatsApp('k1')).rejects.toThrow('Este cliente não tem telefone');
    expect(abertos).toEqual([]);
  });
});

describe('comprovante de fiado', () => {
  it('entra na fila do papel caixa com compras, recebimentos e o que deve', async () => {
    await api.salvarCliente(cliente());
    await venderFiado(api, 'c1', 3);
    await receber(api, 1000);
    await api.imprimirComprovanteFiado('k1');
    expect(avisosImpressao).toBe(1);
    const fila = (await api.filaImpressao()).filter((i) => i.conteudo?.tipo === 'comprovante_fiado');
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ papel: 'caixa', estado: 'pendente' });
    expect(fila[0]?.conteudo).toEqual({
      tipo: 'comprovante_fiado', cliente: 'João da Silva', devidoCentavos: 2000,
      compras: [{ comandaId: 'c1', em: expect.any(String), valorCentavos: 3000, quitadoCentavos: 1000 }],
      recebimentos: [{ em: expect.any(String), valorCentavos: 1000, forma: 'pix' }],
    });
  });

  it('só as compras a prazo em aberto e os recebimentos desde a mais antiga delas', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await api.salvarCliente(cliente());
      vi.setSystemTime(new Date('2026-11-01T15:00:00Z'));
      await venderFiado(api, 'c1', 3);
      vi.setSystemTime(new Date('2026-11-05T15:00:00Z'));
      await api.executarComandoCaixa({
        tipo: 'receber_fiado', recebimentoId: 'r1', devedor: { tipo: 'cliente', id: 'k1' }, valorCentavos: 3000, forma: 'dinheiro', observacao: '',
      });
      vi.setSystemTime(new Date('2026-11-10T15:00:00Z'));
      await venderFiado(api, 'c2', 2);
      vi.setSystemTime(new Date('2026-11-12T15:00:00Z'));
      await api.executarComandoCaixa({
        tipo: 'receber_fiado', recebimentoId: 'r2', devedor: { tipo: 'cliente', id: 'k1' }, valorCentavos: 500, forma: 'pix', observacao: '',
      });
      await api.imprimirComprovanteFiado('k1');
    } finally {
      vi.useRealTimers();
    }
    const fila = (await api.filaImpressao()).filter((i) => i.conteudo?.tipo === 'comprovante_fiado');
    expect(fila[0]?.conteudo).toEqual({
      tipo: 'comprovante_fiado', cliente: 'João da Silva', devidoCentavos: 1500,
      compras: [{ comandaId: 'c2', em: '2026-11-10T15:00:00.000Z', valorCentavos: 2000, quitadoCentavos: 500 }],
      recebimentos: [{ em: '2026-11-12T15:00:00.000Z', valorCentavos: 500, forma: 'pix' }],
    });
  });

  it('cliente inexistente não entra na fila', async () => {
    await expect(api.imprimirComprovanteFiado('x')).rejects.toThrow('Cliente não encontrado');
    expect(avisosImpressao).toBe(0);
  });
});

describe('Atacado para todos e fiado pela ponte', () => {
  it('lerConfigLoja começa ligado; só o operador gerente desliga, e o resto da config fica', async () => {
    expect(await api.lerConfigLoja()).toMatchObject({ lojaId: 'origem', atacadoParaTodos: true, descontoMaximoPercentual: 0 });
    await expect(api.salvarConfigLoja({ atacadoParaTodos: false })).rejects.toThrow(MSG_GERENTE);
    await api.entrarOperador('9999', { exigirGerente: true });
    const DESCONTO_MAXIMO = 15;
    const ATACADO = { modo: 'horario', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' } as const;
    await api.salvarConfigLoja({ descontoMaximoPercentual: DESCONTO_MAXIMO, atacado: ATACADO });
    expect(await api.lerConfigLoja()).toMatchObject({ descontoMaximoPercentual: DESCONTO_MAXIMO, atacado: ATACADO, atacadoParaTodos: true });
    await api.salvarConfigLoja({ atacadoParaTodos: false });
    const c = await api.lerConfigLoja();
    expect(c).toMatchObject({ lojaId: 'origem', atacadoParaTodos: false, descontoMaximoPercentual: DESCONTO_MAXIMO, atacado: ATACADO });
    expect(c.atualizadoEm).not.toBeNull();
  });

  it('consumo da loja pelo caixa: sem PIN de gerente recusa; com PIN grava', async () => {
    await api.executarComando({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, balcao: true });
    await api.executarComando({ tipo: 'lancar', comandaId: 'c1', loteId: 'l1', itens: [
      { id: 'i1', produtoId: 'p1', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null },
    ] });
    const pagar: Comando = { tipo: 'pagar', comandaId: 'c1', pagamentoId: 'pg1', forma: 'fiado', valorCentavos: 1000, recebidoCentavos: null,
      itens: [], devedor: { tipo: 'loja', id: null } };
    await expect(api.executarComando(pagar)).rejects.toThrow('Precisa do PIN de um gerente');
    await api.executarComando(pagar, '9999');
    expect((await api.contaDe('c1')).restanteCentavos).toBe(0);
    expect(await api.devedores()).toEqual([]);
  });
});
