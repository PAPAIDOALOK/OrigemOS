import { describe, expect, it } from 'vitest';
import { chaveNomeComanda, CLIENTE_ONLINE, CLIENTE_QR, decidir, estadoComanda } from '../src';
import type { Autor, Comando, EstadoComanda, Evento, Situacao } from '../src';
import type { Contexto, Produto } from '../src/tipos';

const cliente: Autor = { pessoa: CLIENTE_QR, gerente: null, origem: 'cliente', aparelho: 'cardapio:192.168.0.20' };
const SO_CAIXA = 'Só o caixa pode fazer isso';

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: '2026-12-09T12:00:00Z', novoId: () => `ev${++n}` });

const lata: Produto = {
  id: 'lata', lojaId: 'L1', nome: 'Lata', categoria: 'Bebidas', precoCentavos: 500, codigo: null,
  faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '',
};

const aberta = (id: string): EstadoComanda => estadoComanda([
  { id: `a-${id}`, lojaId: 'L1', comandaId: id, sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc', criadoEm: '2026-12-09T11:00:00Z',
    tipo: 'comanda_aberta', mesaId: 'M1', cartao: null } satisfies Evento,
]);

const situacao = (extra: Partial<Situacao> = {}): Situacao => ({
  comandas: new Map([['c1', aberta('c1')]]), abertasPorCartao: new Map(),
  mesas: new Map([['M1', { id: 'M1', lojaId: 'L1', numero: 1, nome: null, ativo: true, atualizadoEm: '' }]]),
  produtos: new Map([['lata', lata]]), sessaoAberta: 'S1', itensImpressos: new Set(), itensExistentes: new Set(),
  regras: [], descontoMaximoPercentual: 0, ...extra,
});

const erro = (cmd: Comando, s: Situacao = situacao(), autor: Autor = cliente): string => {
  try { decidir(cmd, s, autor, ctx()); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};

describe('CLIENTE_QR', () => {
  it('é a pessoa fixa do sistema: id cliente-qr, sem gerência', () => {
    expect(CLIENTE_QR).toMatchObject({ id: 'cliente-qr', nome: 'Cliente (QR)', gerente: false, ativo: true });
  });
});

describe('origem cliente: abrir', () => {
  it('balcão com nome: grava o nome, o número da comanda, qr balcao e o telefone', () => {
    const [e] = decidir({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null, balcao: true, nome: '  João  ', telefone: ' (11) 99999-8888 ' },
      situacao({ maiorNumeroComanda: 11 }), cliente, ctx());
    expect(e).toMatchObject({ tipo: 'comanda_aberta', balcao: true, nome: 'João', numero: 12, qr: 'balcao', telefone: '(11) 99999-8888', pessoaId: 'cliente-qr' });
    const c = estadoComanda([e!]);
    expect(c).toMatchObject({ balcao: true, nome: 'João', numeroNome: 12, qr: 'balcao', telefone: '(11) 99999-8888' });
  });

  it('balcão: o nome repetido de outra comanda aberta não é recusado', () => {
    const s = situacao({ nomesAbertos: new Map([[chaveNomeComanda('João'), 'c9']]), maiorNumeroComanda: 11 });
    const [e] = decidir({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null, balcao: true, nome: 'João' }, s, cliente, ctx());
    expect(e).toMatchObject({ nome: 'João', numero: 12 });
  });

  it('o garçom continua sem poder repetir o nome', () => {
    const s = situacao({ nomesAbertos: new Map([[chaveNomeComanda('João'), 'c9']]) });
    const garcom: Autor = { ...cliente, pessoa: { ...CLIENTE_QR, id: 'u1' }, origem: 'celular' };
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null, nome: 'João' }, s, garcom)).toBe('Já existe uma comanda aberta com esse nome');
  });

  it('balcão sem nome, ou com nome grande, é recusado', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null, balcao: true })).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null, balcao: true, nome: 'x'.repeat(41) })).toBe('O nome deve ter de 1 a 40 letras');
  });

  it('mesa: abre com qr mesa e sem nome', () => {
    const [e] = decidir({ tipo: 'abrir', comandaId: 'c2', mesaId: 'M1', cartao: null, nome: 'Fulano' }, situacao(), cliente, ctx());
    expect(e).toMatchObject({ tipo: 'comanda_aberta', mesaId: 'M1', qr: 'mesa' });
    expect(e).not.toHaveProperty('nome');
  });

  it('mesa que não existe, cartão, ou mesa com balcão são recusados', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: 'M9', cartao: null })).toBe('Mesa não encontrada');
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: 7, nome: 'João' })).toBe(SO_CAIXA);
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: 'M1', cartao: null, balcao: true, nome: 'João' })).toBe(SO_CAIXA);
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null })).toBe(SO_CAIXA);
  });

  it('telefone que não parece telefone é recusado', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'c2', mesaId: null, cartao: null, balcao: true, nome: 'João', telefone: 'abc' })).toBe('Confira o número do celular');
  });

  it('o caixa e o garçom não gravam qr nem telefone, mesmo que mandem', () => {
    const caixa: Autor = { ...cliente, pessoa: { ...CLIENTE_QR, id: 'u1' }, origem: 'caixa' };
    const [e] = decidir({ tipo: 'abrir', comandaId: 'c2', mesaId: 'M1', cartao: null, telefone: '11999998888' }, situacao(), caixa, ctx());
    expect(e).not.toHaveProperty('qr');
    expect(e).not.toHaveProperty('telefone');
  });
});

describe('origem cliente: lançar', () => {
  it('lança numa comanda aberta, com o Cliente (QR) como autor', () => {
    const [e] = decidir({ tipo: 'lancar', comandaId: 'c1', loteId: 'L-1', itens: [
      { id: 'i1', produtoId: 'lata', quantidade: 2, escolhas: {}, observacao: '', escolhasCombo: null },
    ] }, situacao(), cliente, ctx());
    expect(e).toMatchObject({ tipo: 'itens_lancados', loteId: 'L-1', pessoaId: 'cliente-qr', aparelho: 'cardapio:192.168.0.20' });
  });
});

describe('origem cliente: o resto é do caixa', () => {
  const comandos: Comando[] = [
    { tipo: 'renomear', comandaId: 'c1', nome: 'Outro' },
    { tipo: 'cancelar_item', comandaId: 'c1', itemId: 'i1', motivo: 'x' },
    { tipo: 'transferir', comandaId: 'c1', paraComandaId: 'c2', itens: [] },
    { tipo: 'juntar', comandaId: 'c1', paraComandaId: 'c2', novosIds: {} },
    { tipo: 'trocar_mesa', comandaId: 'c1', mesaId: 'M1' },
    { tipo: 'pagar', comandaId: 'c1', pagamentoId: 'p1', forma: 'pix', valorCentavos: 100, recebidoCentavos: null, itens: [] },
    { tipo: 'vincular_cliente', comandaId: 'c1', clienteId: null },
    { tipo: 'estornar', comandaId: 'c1', pagamentoId: 'p1', motivo: 'x' },
    { tipo: 'fechar', comandaId: 'c1' },
    { tipo: 'reabrir', comandaId: 'c1', motivo: 'x' },
    { tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'x' },
    { tipo: 'aplicar_desconto', comandaId: 'c1', descontoId: 'd1', alvo: 'conta', itemId: null, modo: 'reais', valor: 100, motivo: 'x' },
    { tipo: 'remover_desconto', comandaId: 'c1', descontoId: 'd1', motivo: 'x' },
    { tipo: 'mudar_status_pedido', comandaId: 'c1', loteId: 'L-1', status: 'finalizado' },
  ];
  it.each(comandos.map((c) => [c.tipo, c] as const))('%s recusa com a mensagem do caixa', (_tipo, cmd) => {
    // mesmo com um gerente junto: a origem é que não pode
    const comGerente: Autor = { ...cliente, gerente: { ...CLIENTE_QR, id: 'g1', gerente: true } };
    expect(erro(cmd, situacao(), cliente)).toBe(SO_CAIXA);
    expect(erro(cmd, situacao(), comGerente)).toBe(SO_CAIXA);
  });
});

describe('CLIENTE_ONLINE', () => {
  it('é uma pessoa fixa do código, sem gerente, com o nome do quadro', () => {
    expect(CLIENTE_ONLINE).toMatchObject({ id: 'cliente-online', nome: 'Cliente (online)', gerente: false, ativo: true });
  });
});
