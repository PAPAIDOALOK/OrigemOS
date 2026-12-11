import { describe, expect, it } from 'vitest';
import { gruposLeveN, calcularConta, decidir, ErroComando, estadoComanda, formatarReais, ErroEscolha, descontosDaComanda } from '../src';
import type { Autor, Comando, EstadoComanda, Evento, ItemComanda, Pessoa, Situacao } from '../src';
import type { Contexto, Produto, RegraLeveN } from '../src/tipos';

const pessoa = (id: string, extra: Partial<Pessoa> = {}): Pessoa =>
  ({ id, lojaId: 'L1', nome: id, gerente: false, ativo: true, atualizadoEm: '', ...extra });
const caixa: Autor = { pessoa: pessoa('u1'), gerente: null, origem: 'caixa', aparelho: 'pc' };
const celular: Autor = { ...caixa, origem: 'celular', aparelho: 'cel' };
const comGerente: Autor = { ...caixa, gerente: pessoa('g1', { gerente: true }) };

let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: '2026-01-02T00:00:00Z', novoId: () => `ev${++n}` });

const lata: Produto = {
  id: 'lata', lojaId: 'L1', nome: 'Lata', categoria: 'Bebidas', precoCentavos: 500, codigo: null,
  faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 450 }], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '',
};
const copao: Produto = {
  ...lata, id: 'copao', nome: 'Copão', precoCentavos: 2000, faixasPreco: [],
  ficha: { fixos: [], grupos: [{ id: 'alc', nome: 'Álcool', min: 1, max: 1, opcoes: [
    { id: 'vodka', nome: 'Vodka', componentes: [], acrescimoCentavos: 300 }] }] },
};

const item = (id: string, quantidade: number, extra: Partial<ItemComanda> = {}): ItemComanda => ({
  id, produtoId: 'lata', quantidade, escolhas: {}, observacao: '', pessoaId: 'u1', lancadoEm: '2026-01-01T00:00:00Z',
  escolhasCombo: null, retrato: { precoBaseCentavos: 500, promocao: null, combo: null, acrescimoCentavos: 0 },
  cancelado: false, pagas: [], origemIds: [], reducoes: Array.from({ length: quantidade }, () => []), ...extra,
});
const comanda = (id: string, itens: ItemComanda[], extra: Partial<EstadoComanda> = {}): EstadoComanda => ({
  id, mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1',
  fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [], ...extra,
});
const pg = (id: string, valorCentavos: number, estornado = false) =>
  ({ id, forma: 'pix' as const, valorCentavos, recebidoCentavos: null, estornado, sessaoId: 'S1' });

const situacao = (comandas: EstadoComanda[] = [], extra: Partial<Situacao> = {}): Situacao => ({
  comandas: new Map(comandas.map((c) => [c.id, c])), abertasPorCartao: new Map(),
  mesas: new Map([['M1', { id: 'M1', lojaId: 'L1', numero: 1, nome: null, ativo: true, atualizadoEm: '' }]]),
  produtos: new Map([['lata', lata], ['copao', copao]]), sessaoAberta: 'S1', itensImpressos: new Set(), itensExistentes: new Set(),
  regras: [], descontoMaximoPercentual: 0, ...extra,
});

const erro = (cmd: Comando, s: Situacao, autor: Autor = caixa): string => {
  try { decidir(cmd, s, autor, ctx()); } catch (e) {
    expect(e).toBeInstanceOf(Error);
    return (e as Error).message;
  }
  throw new Error('não lançou');
};

describe('abrir', () => {
  it('abre com mesa e cartão, com id, sessão e autor', () => {
    const [e] = decidir({ tipo: 'abrir', comandaId: 'C1', mesaId: 'M1', cartao: 5 }, situacao(), caixa, ctx()) as [Evento];
    expect(e).toMatchObject({ tipo: 'comanda_aberta', comandaId: 'C1', mesaId: 'M1', cartao: 5, lojaId: 'L1',
      sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc', criadoEm: '2026-01-02T00:00:00Z' });
    expect(e.id).toMatch(/^ev/);
  });
  it('cartão já aberto', () => {
    const s = situacao([], { abertasPorCartao: new Map([[57, 'C9']]) });
    expect(erro({ tipo: 'abrir', comandaId: 'C1', mesaId: null, cartao: 57 }, s)).toBe('Cartão 57 já está aberto');
  });
  it('mesa inexistente', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'C1', mesaId: 'X', cartao: null }, situacao())).toBe('Mesa não encontrada');
  });
  it('sem mesa e sem cartão', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'C1', mesaId: null, cartao: null }, situacao())).toBe('Informe a mesa, o cartão ou o nome');
  });
  it('balcão: sem mesa e sem cartão, só no caixa, evento com balcao', () => {
    const [e] = decidir({ tipo: 'abrir', comandaId: 'C1', mesaId: null, cartao: null, balcao: true }, situacao(), caixa, ctx());
    expect(e).toMatchObject({ tipo: 'comanda_aberta', balcao: true, mesaId: null, cartao: null });
    expect(erro({ tipo: 'abrir', comandaId: 'C1', mesaId: null, cartao: null, balcao: true }, situacao(), celular))
      .toBe('Só o caixa pode fazer isso');
  });
});

describe('lancar', () => {
  const lanc = (itens: Comando & { tipo: 'lancar' } extends infer C ? (C extends { itens: infer I } ? I : never) : never) =>
    ({ tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens }) as Comando;
  const base = { id: 'i1', produtoId: 'lata', quantidade: 2, escolhas: {}, observacao: '', escolhasCombo: null };
  it('lança em comanda aberta', () => {
    const [e] = decidir(lanc([base]), situacao([comanda('C1', [])]), celular, ctx());
    expect(e).toMatchObject({ tipo: 'itens_lancados', comandaId: 'C1', loteId: 'L', pessoaId: 'u1' });
  });
  it('tira o retrato do preço na hora do lançamento', () => {
    const [e] = decidir(lanc([{ ...base, produtoId: 'copao', escolhas: { alc: ['vodka'] } }]), situacao([comanda('C1', [])]), caixa, ctx());
    expect(e).toMatchObject({ itens: [{ retrato: { precoBaseCentavos: 2000, promocao: null, combo: null, acrescimoCentavos: 300 } }] });
  });
  it('comanda fechada', () => {
    expect(erro(lanc([base]), situacao([comanda('C1', [], { situacao: 'fechada' })]))).toBe('Comanda não está aberta');
  });
  it('grupo obrigatório sem escolha (ErroEscolha)', () => {
    const cmd = lanc([{ ...base, produtoId: 'copao' }]);
    expect(() => decidir(cmd, situacao([comanda('C1', [])]), caixa, ctx())).toThrow(ErroEscolha);
    expect(erro(cmd, situacao([comanda('C1', [])]))).toBe('Escolha 1 em Álcool');
  });
  it('escolha válida passa', () => {
    expect(decidir(lanc([{ ...base, produtoId: 'copao', escolhas: { alc: ['vodka'] } }]), situacao([comanda('C1', [])]), caixa, ctx()))
      .toHaveLength(1);
  });
  it('quantidade inválida', () => {
    for (const q of [0, -1, 1.5]) {
      expect(erro(lanc([{ ...base, quantidade: q }]), situacao([comanda('C1', [])]))).toBe('Quantidade inválida');
    }
  });
  it('id de item que já existe na loja, ou repetido no lote', () => {
    expect(erro(lanc([base]), situacao([comanda('C1', [])], { itensExistentes: new Set(['i1']) }))).toBe('Item repetido');
    expect(erro(lanc([base, { ...base, quantidade: 1 }]), situacao([comanda('C1', [])]))).toBe('Item repetido');
  });
});

describe('cancelar_item', () => {
  const cmd = (motivo = 'errei'): Comando => ({ tipo: 'cancelar_item', comandaId: 'C1', itemId: 'i1', motivo });
  const s = (extra: Partial<Situacao> = {}, i = item('i1', 2)) => situacao([comanda('C1', [i])], extra);
  it('cancela item não impresso sem gerente', () => {
    const [e] = decidir(cmd(), s(), caixa, ctx());
    expect(e).toMatchObject({ tipo: 'item_cancelado', itemId: 'i1', motivo: 'errei', gerenteId: null });
  });
  it('sem motivo', () => { expect(erro(cmd('  '), s())).toBe('Informe o motivo'); });
  it('item impresso sem gerente', () => {
    expect(erro(cmd(), s({ itensImpressos: new Set(['i1']) }))).toBe('Precisa do PIN de um gerente');
  });
  it('item impresso com gerente grava gerenteId', () => {
    const [e] = decidir(cmd(), s({ itensImpressos: new Set(['i1']) }), comGerente, ctx());
    expect(e).toMatchObject({ gerenteId: 'g1' });
  });
  it('gerente inativo ou não-gerente não vale', () => {
    const sI = s({ itensImpressos: new Set(['i1']) });
    expect(erro(cmd(), sI, { ...caixa, gerente: pessoa('g1', { gerente: true, ativo: false }) })).toBe('Precisa do PIN de um gerente');
    expect(erro(cmd(), sI, { ...caixa, gerente: pessoa('g1') })).toBe('Precisa do PIN de um gerente');
  });
  it('item com unidades pagas', () => {
    const i = item('i1', 2, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P1' }] });
    expect(erro(cmd(), s({}, i))).toBe('Estorne o pagamento antes de cancelar');
  });
  it('item inexistente', () => {
    expect(erro({ ...cmd(), itemId: 'zz' } as Comando, s())).toBe('Item não está nesta comanda');
  });
});

describe('transferir e juntar', () => {
  const tr = (itens = [{ itemId: 'i1', quantidade: 1, novoItemId: 'n1' }]): Comando =>
    ({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2', itens });
  const dois = (i: ItemComanda[], extra: Partial<EstadoComanda> = {}, dest: Partial<EstadoComanda> = {}) =>
    situacao([comanda('C1', i, extra), comanda('C2', [], dest)]);

  it('devolve o evento duas vezes (origem e destino) com snapshot, e o estado bate', () => {
    const s = dois([item('i1', 3)]);
    const evs = decidir(tr(), s, celular, ctx());
    expect(evs).toHaveLength(2);
    expect(evs.map((e) => e.comandaId)).toEqual(['C1', 'C2']);
    expect(evs[0]?.id).not.toBe(evs[1]?.id);
    expect(evs[0]).toMatchObject({ tipo: 'itens_transferidos', paraComandaId: 'C2',
      itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'n1', item: { produtoId: 'lata', pessoaId: 'u1' } }] });
    const abertura = (id: string): Evento => ({ id: 'a' + id, lojaId: 'L1', comandaId: id, sessaoId: null, pessoaId: 'u1',
      aparelho: 'pc', criadoEm: '', tipo: 'comanda_aberta', mesaId: null, cartao: 1 });
    const dest = estadoComanda([abertura('C2'), evs[1] as Evento]);
    expect(dest.itens).toMatchObject([{ id: 'n1', quantidade: 1 }]);
  });
  it('unidades pagas não transferem', () => {
    const i = item('i1', 2, { pagas: [{ quantidade: 2, precoUnitarioCentavos: 500, pagamentoId: 'P1' }] });
    expect(erro(tr([{ itemId: 'i1', quantidade: 1, novoItemId: 'n1' }]), dois([i]))).toBe('Itens pagos não podem ser transferidos');
  });
  it('só as unidades abertas transferem', () => {
    const i = item('i1', 3, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P1' }] });
    expect(decidir(tr([{ itemId: 'i1', quantidade: 2, novoItemId: 'n1' }]), dois([i]), caixa, ctx())).toHaveLength(2);
    expect(erro(tr([{ itemId: 'i1', quantidade: 3, novoItemId: 'n1' }]), dois([i]))).toBe('Itens pagos não podem ser transferidos');
  });
  it('item cancelado ou inexistente', () => {
    expect(erro(tr(), dois([item('i1', 1, { cancelado: true })]))).toBe('Item não está nesta comanda');
    expect(erro(tr([{ itemId: 'zz', quantidade: 1, novoItemId: 'n1' }]), dois([item('i1', 1)]))).toBe('Item não está nesta comanda');
  });
  it('quantidade inválida ou acima da comanda', () => {
    expect(erro(tr([{ itemId: 'i1', quantidade: 0, novoItemId: 'n' }]), dois([item('i1', 2)]))).toBe('Quantidade inválida');
    expect(erro(tr([{ itemId: 'i1', quantidade: 5, novoItemId: 'n' }]), dois([item('i1', 2)]))).toBe('Quantidade inválida');
  });
  it('novoItemId que já existe na loja, ou repetido no comando', () => {
    const s = dois([item('i1', 3)]);
    expect(erro(tr([{ itemId: 'i1', quantidade: 1, novoItemId: 'i1' }]), s)).toBe('Item repetido');
    expect(erro(tr(), situacao([comanda('C1', [item('i1', 3)]), comanda('C2', [])], { itensExistentes: new Set(['n1']) })))
      .toBe('Item repetido');
    expect(erro(tr([{ itemId: 'i1', quantidade: 1, novoItemId: 'n1' }, { itemId: 'i1', quantidade: 1, novoItemId: 'n1' }]), s))
      .toBe('Item repetido');
    const j: Comando = { tipo: 'juntar', comandaId: 'C1', paraComandaId: 'C2', novosIds: { i1: 'n1', i2: 'n1' } };
    expect(erro(j, dois([item('i1', 1), item('i2', 1)]))).toBe('Item repetido');
  });
  it('não transfere nem junta para o balcão', () => {
    const s = dois([item('i1', 1)], {}, { balcao: true, cartao: null });
    expect(erro(tr(), s)).toBe('Não dá para transferir para o balcão');
    expect(erro({ tipo: 'juntar', comandaId: 'C1', paraComandaId: 'C2', novosIds: { i1: 'n1' } }, s))
      .toBe('Não dá para transferir para o balcão');
  });
  it('destino não aberto', () => {
    expect(erro(tr(), dois([item('i1', 1)], {}, { situacao: 'fechada' }))).toBe('Comanda de destino não está aberta');
    expect(erro(tr(), situacao([comanda('C1', [item('i1', 1)])]))).toBe('Comanda de destino não está aberta');
  });

  const jn: Comando = { tipo: 'juntar', comandaId: 'C1', paraComandaId: 'C2', novosIds: { i1: 'n1', i2: 'n2' } };
  it('juntar transfere itens ativos (2 cópias) e fecha a origem', () => {
    const s = dois([item('i1', 2), item('i2', 1), item('i3', 1, { cancelado: true })]);
    const evs = decidir(jn, s, caixa, ctx());
    expect(evs.map((e) => [e.tipo, e.comandaId])).toEqual([
      ['itens_transferidos', 'C1'], ['itens_transferidos', 'C2'], ['comanda_fechada', 'C1']]);
    expect((evs[0] as Extract<Evento, { tipo: 'itens_transferidos' }>).itens.map((t) => t.novoItemId)).toEqual(['n1', 'n2']);
  });
  it('juntar comanda vazia só fecha a origem', () => {
    expect(decidir(jn, dois([]), caixa, ctx()).map((e) => e.tipo)).toEqual(['comanda_fechada']);
  });
  it('juntar com pagamento válido na origem', () => {
    expect(erro(jn, dois([item('i1', 1)], { pagamentos: [pg('P1', 500)] }))).toBe('Estorne os pagamentos antes de juntar');
  });
  it('juntar com pagamento estornado passa', () => {
    expect(decidir(jn, dois([item('i1', 1)], { pagamentos: [pg('P1', 500, true)] }), caixa, ctx())).toHaveLength(3);
  });
});

describe('trocar_mesa', () => {
  it('troca e valida', () => {
    const s = situacao([comanda('C1', [])]);
    expect(decidir({ tipo: 'trocar_mesa', comandaId: 'C1', mesaId: 'M1' }, s, celular, ctx())[0])
      .toMatchObject({ tipo: 'mesa_trocada', mesaId: 'M1' });
    expect(erro({ tipo: 'trocar_mesa', comandaId: 'C1', mesaId: 'X' }, s)).toBe('Mesa não encontrada');
  });
});

describe('só o caixa', () => {
  const s = situacao([comanda('C1', [item('i1', 1)])]);
  const cmds: Comando[] = [
    { tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P', forma: 'pix', valorCentavos: 100, recebidoCentavos: null, itens: [] },
    { tipo: 'estornar', comandaId: 'C1', pagamentoId: 'P', motivo: 'x' },
    { tipo: 'fechar', comandaId: 'C1' },
    { tipo: 'reabrir', comandaId: 'C1', motivo: 'x' },
    { tipo: 'juntar', comandaId: 'C1', paraComandaId: 'C2', novosIds: {} },
    { tipo: 'cancelar_comanda', comandaId: 'C1', motivo: 'x' },
  ];
  for (const c of cmds) {
    it(`celular não faz ${c.tipo}`, () => {
      expect(erro(c, s, { ...celular, gerente: pessoa('g1', { gerente: true }) })).toBe('Só o caixa pode fazer isso');
    });
  }
});

describe('pagar', () => {
  const pagar = (extra: Partial<Extract<Comando, { tipo: 'pagar' }>> = {}): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 1000, recebidoCentavos: null, itens: [], ...extra });
  const s = (itens: ItemComanda[] = [item('i1', 2)], extra: Partial<EstadoComanda> = {}, sx: Partial<Situacao> = {}) =>
    situacao([comanda('C1', itens, extra)], sx);

  it('sem sessão', () => {
    expect(erro(pagar(), s([item('i1', 2)], {}, { sessaoAberta: null }))).toBe('Abra o caixa antes de receber');
  });
  it('dinheiro, pix, débito, crédito e fiado', () => {
    for (const forma of ['cheque', '']) {
      expect(erro(pagar({ forma: forma as 'pix' }), s())).toBe('Forma de pagamento inválida');
    }
    expect(decidir(pagar({ forma: 'fiado', valorCentavos: 100, devedor: { tipo: 'cliente', id: 'K1' } }), s(), caixa, ctx())[0])
      .toMatchObject({ forma: 'fiado' });
    for (const forma of ['dinheiro', 'pix', 'debito', 'credito'] as const) {
      expect(decidir(pagar({ forma, valorCentavos: 100 }), s(), caixa, ctx())[0]).toMatchObject({ forma });
    }
  });
  it('pagamento parcial sem itens', () => {
    const [e] = decidir(pagar({ valorCentavos: 400 }), s(), caixa, ctx());
    expect(e).toMatchObject({ tipo: 'pagamento', pagamentoId: 'P1', valorCentavos: 400, itens: [], sessaoId: 'S1' });
  });
  it('por itens grava o preço da conta (faixa) e exige valor igual', () => {
    const lista = [item('i1', 4), item('i2', 2)]; // 6 latas -> faixa 450
    const [e] = decidir(pagar({ valorCentavos: 900, itens: [{ itemId: 'i2', quantidade: 2 }] }), s(lista), caixa, ctx());
    expect(e).toMatchObject({ valorCentavos: 900, itens: [
      { itemId: 'i2', quantidade: 1, precoUnitarioCentavos: 450 }, { itemId: 'i2', quantidade: 1, precoUnitarioCentavos: 450 }] });
    expect(erro(pagar({ valorCentavos: 1000, itens: [{ itemId: 'i2', quantidade: 2 }] }), s(lista)))
      .toBe('Valor diferente dos itens escolhidos');
  });
  it('acréscimo das escolhas entra no preço do item', () => {
    const c = item('i1', 1, { produtoId: 'copao', escolhas: { alc: ['vodka'] },
      retrato: { precoBaseCentavos: 2000, promocao: null, combo: null, acrescimoCentavos: 300 } });
    const [e] = decidir(pagar({ valorCentavos: 2300, itens: [{ itemId: 'i1', quantidade: 1 }] }), s([c]), caixa, ctx());
    expect(e).toMatchObject({ itens: [{ precoUnitarioCentavos: 2300 }] });
  });
  it('quantidade maior que a aberta', () => {
    const i = item('i1', 2, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P0' }] });
    expect(erro(pagar({ valorCentavos: 1000, itens: [{ itemId: 'i1', quantidade: 2 }] }), s([i], { pagamentos: [pg('P0', 500)] })))
      .toBe('Quantidade maior que a aberta');
  });
  it('item inexistente e quantidade inválida', () => {
    expect(erro(pagar({ itens: [{ itemId: 'zz', quantidade: 1 }] }), s())).toBe('Item não está nesta comanda');
    expect(erro(pagar({ itens: [{ itemId: 'i1', quantidade: 0 }] }), s())).toBe('Quantidade inválida');
  });
  it('dinheiro acima do restante grava o valor aplicado e o recebido', () => {
    const [e] = decidir(pagar({ forma: 'dinheiro', valorCentavos: 5000, recebidoCentavos: 5000 }), s(), caixa, ctx());
    expect(e).toMatchObject({ valorCentavos: 1000, recebidoCentavos: 5000 });
  });
  it('outras formas acima do restante', () => {
    expect(erro(pagar({ valorCentavos: 1500 }), s())).toBe('Valor maior que o restante');
  });
  it('nada a pagar quando já está quitada', () => {
    expect(erro(pagar({ forma: 'dinheiro' }), s([item('i1', 2)], { pagamentos: [pg('P0', 1000)] }))).toBe('Nada a pagar');
    expect(erro(pagar(), s([item('i1', 2)], { pagamentos: [pg('P0', 1000)] }))).toBe('Nada a pagar');
  });
  it('comanda fechada', () => {
    expect(erro(pagar(), s([item('i1', 2)], { situacao: 'fechada' }))).toBe('Comanda não está aberta');
  });
});

describe('pagar: valores e recebido', () => {
  const s = situacao([comanda('C1', [item('i1', 2)])]);
  const p = (extra: Record<string, unknown>): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 100, recebidoCentavos: null, itens: [], ...extra }) as Comando;
  it('rejeita valor ou recebido não inteiro', () => {
    expect(erro(p({ valorCentavos: 100.5 }), s)).toBe('Valor inválido');
    expect(erro(p({ forma: 'dinheiro', recebidoCentavos: Infinity }), s)).toBe('Valor inválido');
    expect(erro(p({ valorCentavos: Infinity }), s)).toBe('Valor inválido');
  });
  it('recebido só é gravado em dinheiro', () => {
    expect(decidir(p({ recebidoCentavos: 500 }), s, caixa, ctx())[0]).toMatchObject({ recebidoCentavos: null });
    expect(decidir(p({ forma: 'dinheiro', recebidoCentavos: 500 }), s, caixa, ctx())[0]).toMatchObject({ recebidoCentavos: 500 });
  });
});

describe('impresso segue a transferência', () => {
  it('item impresso transferido continua exigindo gerente', () => {
    const s0 = situacao([comanda('C1', [item('i1', 2)]), comanda('C2', [])], { itensImpressos: new Set(['i1']) });
    const evs = decidir({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2',
      itens: [{ itemId: 'i1', quantidade: 2, novoItemId: 'n1' }] }, s0, caixa, ctx());
    expect(evs[0]).toMatchObject({ itens: [{ item: { origemIds: [] } }] });
    const abertura: Evento = { id: 'a', lojaId: 'L1', comandaId: 'C2', sessaoId: null, pessoaId: 'u1', aparelho: 'pc',
      criadoEm: '', tipo: 'comanda_aberta', mesaId: null, cartao: 2 };
    const c2 = estadoComanda([abertura, evs[1] as Evento]);
    const s1 = situacao([c2], { itensImpressos: new Set(['i1']) });
    const cmd: Comando = { tipo: 'cancelar_item', comandaId: 'C2', itemId: 'n1', motivo: 'x' };
    expect(erro(cmd, s1)).toBe('Precisa do PIN de um gerente');
    expect(decidir(cmd, s1, comGerente, ctx())[0]).toMatchObject({ gerenteId: 'g1' });
  });
  it('transferências de transferências, cópias independentes', () => {
    const s = situacao([comanda('C1', [item('i1', 1)]), comanda('C2', [])]);
    const [a, b] = decidir({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2',
      itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'n1' }] }, s, caixa, ctx()) as [Evento, Evento];
    expect((a as { itens: unknown }).itens).not.toBe((b as { itens: unknown }).itens);
  });
});

describe('estornar', () => {
  const s = situacao([comanda('C1', [item('i1', 1)], { pagamentos: [pg('P1', 500), pg('P2', 100, true)] })]);
  it('estorna pagamento válido', () => {
    expect(decidir({ tipo: 'estornar', comandaId: 'C1', pagamentoId: 'P1', motivo: 'errado' }, s, caixa, ctx())[0])
      .toMatchObject({ tipo: 'pagamento_estornado', pagamentoId: 'P1', motivo: 'errado' });
  });
  it('sem motivo, inexistente ou já estornado', () => {
    expect(erro({ tipo: 'estornar', comandaId: 'C1', pagamentoId: 'P1', motivo: '' }, s)).toBe('Informe o motivo');
    expect(erro({ tipo: 'estornar', comandaId: 'C1', pagamentoId: 'P2', motivo: 'x' }, s)).toBe('Pagamento não encontrado');
    expect(erro({ tipo: 'estornar', comandaId: 'C1', pagamentoId: 'PX', motivo: 'x' }, s)).toBe('Pagamento não encontrado');
  });
});

describe('fechar', () => {
  const fechar: Comando = { tipo: 'fechar', comandaId: 'C1' };
  it('sem nenhum pagamento', () => {
    const s = situacao([comanda('C1', [item('i1', 2)])]);
    expect(erro(fechar, s)).toBe(`Ainda falta ${formatarReais(1000)}`);
  });
  it('com restante parcial usa R$ 12,00', () => {
    const s = situacao([comanda('C1', [item('i1', 3)], { pagamentos: [pg('P1', 300)] })]);
    expect(erro(fechar, s)).toBe(`Ainda falta ${formatarReais(1200)}`);
  });
  it('com crédito', () => {
    const s = situacao([comanda('C1', [item('i1', 1)], { pagamentos: [pg('P1', 1500)] })]);
    expect(erro(fechar, s)).toBe(`Há crédito de ${formatarReais(1000)}: estorne a diferença`);
  });
  it('quitada fecha', () => {
    const s = situacao([comanda('C1', [item('i1', 1)], { pagamentos: [pg('P1', 500)] })]);
    expect(decidir(fechar, s, caixa, ctx())[0]).toMatchObject({ tipo: 'comanda_fechada', sessaoId: 'S1' });
  });
  it('grava linhasFinais e totalCentavos com unidades pagas e abertas', () => {
    const i1 = item('i1', 3, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 400, pagamentoId: 'P0' }] });
    const s = situacao([comanda('C1', [i1], { pagamentos: [pg('P0', 1400)] })]);
    expect(decidir(fechar, s, caixa, ctx())[0]).toMatchObject({
      tipo: 'comanda_fechada', totalCentavos: 1400,
      linhasFinais: [{ itemId: 'i1', unidades: [
        { precoCentavos: 400, reducaoCentavos: 0, regra: 'Pago' }, { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' },
        { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' }] }],
    });
  });
  it('sem sessão', () => {
    const s = situacao([comanda('C1', [])], { sessaoAberta: null });
    expect(erro(fechar, s)).toBe('Abra o caixa antes de fechar');
  });
});

describe('reabrir', () => {
  const reabrir: Comando = { tipo: 'reabrir', comandaId: 'C1', motivo: 'esqueci' };
  const fechada = (sessao: string | null, itens: ItemComanda[] = [item('i1', 1)]) =>
    situacao([comanda('C1', itens, { situacao: 'fechada', fechadaNaSessao: sessao })]);
  it('sem gerente', () => { expect(erro(reabrir, fechada('S1'))).toBe('Precisa do PIN de um gerente'); });
  it('reabre com gerente na mesma sessão', () => {
    expect(decidir(reabrir, fechada('S1'), comGerente, ctx())[0])
      .toMatchObject({ tipo: 'comanda_reaberta', motivo: 'esqueci', gerenteId: 'g1' });
  });
  it('comanda sem itens (fechada ao juntar) não reabre', () => {
    expect(erro(reabrir, fechada('S1', []), comGerente)).toBe('Comanda sem itens');
    expect(erro(reabrir, fechada('S1', [item('i1', 1, { cancelado: true })]), comGerente)).toBe('Comanda sem itens');
  });
  it('fechada em outra sessão', () => {
    expect(erro(reabrir, fechada('S0'), comGerente)).toBe('O caixa em que ela fechou já foi fechado');
  });
  it('sem caixa aberto', () => {
    const s = situacao([comanda('C1', [item('i1', 1)], { situacao: 'fechada', fechadaNaSessao: 'S1' })], { sessaoAberta: null });
    expect(erro(reabrir, s, comGerente)).toBe('Abra o caixa antes de reabrir');
  });
  it('sem motivo e comanda aberta', () => {
    expect(erro({ ...reabrir, motivo: '' } as Comando, fechada('S1'), comGerente)).toBe('Informe o motivo');
    expect(erro(reabrir, situacao([comanda('C1', [])]), comGerente)).toBe('Comanda não está fechada');
  });
});

describe('cancelar_comanda', () => {
  const cancelar: Comando = { tipo: 'cancelar_comanda', comandaId: 'C1', motivo: 'desistiu' };
  it('exige gerente', () => {
    expect(erro(cancelar, situacao([comanda('C1', [])]))).toBe('Precisa do PIN de um gerente');
  });
  it('com pagamento válido', () => {
    const s = situacao([comanda('C1', [item('i1', 1)], { pagamentos: [pg('P1', 100)] })]);
    expect(erro(cancelar, s, comGerente)).toBe('Estorne os pagamentos antes de cancelar');
  });
  it('gera comanda_cancelada e os itens viram cancelados no estado', () => {
    const s = situacao([comanda('C1', [item('i1', 1)], { pagamentos: [pg('P1', 100, true)] })]);
    const [e] = decidir(cancelar, s, comGerente, ctx()) as [Evento];
    expect(e).toMatchObject({ tipo: 'comanda_cancelada', motivo: 'desistiu', gerenteId: 'g1' });
    const aberta: Evento = { id: 'a', lojaId: 'L1', comandaId: 'C1', sessaoId: null, pessoaId: 'u1', aparelho: 'pc',
      criadoEm: '', tipo: 'comanda_aberta', mesaId: null, cartao: 1 };
    expect(estadoComanda([aberta, e]).situacao).toBe('cancelada');
  });
  it('sem motivo', () => {
    expect(erro({ ...cancelar, motivo: ' ' } as Comando, situacao([comanda('C1', [])]), comGerente)).toBe('Informe o motivo');
  });
});

describe('ErroComando', () => {
  it('é Error com nome', () => {
    expect(new ErroComando('x')).toMatchObject({ name: 'ErroComando', message: 'x' });
  });
});

// ---------- parte 3a: desconto, pagar por unidade, fechamento congelado ----------

const retrato = (precoBaseCentavos: number) => ({ precoBaseCentavos, promocao: null, combo: null, acrescimoCentavos: 0 });
const leve3 = (precoGrupoCentavos: number): RegraLeveN => ({
  id: 'r1', lojaId: 'L1', nome: '3 latas', categorias: ['Bebidas'], produtos: [], n: 3, precoGrupoCentavos,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z',
});
type Desconto = Extract<Comando, { tipo: 'aplicar_desconto' }>;
type EventoDe<T extends Evento['tipo']> = Extract<Evento, { tipo: T }>;
const desconto = (extra: Partial<Desconto> = {}): Comando => ({
  tipo: 'aplicar_desconto', comandaId: 'C1', descontoId: 'D1', alvo: 'conta', itemId: null, modo: 'reais',
  valor: 1000, motivo: 'cliente fiel', ...extra,
});
const reducoesDe = (cmd: Comando, s: Situacao, autor: Autor = caixa) =>
  (decidir(cmd, s, autor, ctx())[0] as EventoDe<'desconto_aplicado'>).reducoes;
const sem = { descontoMaximoPercentual: 100 };
const batata: Produto = { ...lata, id: 'batata', nome: 'Batata', categoria: 'Cozinha', precoCentavos: 800, faixasPreco: [] };
const todos = () => new Map([['lata', lata], ['copao', copao], ['batata', batata]]);

/** Livro de eventos das comandas, para seguir o estado de verdade pelo redutor. */
const livro = () => {
  const evs: Evento[] = [];
  const base = { lojaId: 'L1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc', criadoEm: '2026-01-01T00:00:00Z' };
  const api = {
    evs,
    abrir(id: string) {
      evs.push({ ...base, id: `a${id}`, comandaId: id, tipo: 'comanda_aberta', mesaId: null, cartao: id === 'C1' ? 1 : 2 });
      return api;
    },
    lancar(id: string, itens: { id: string; quantidade: number; preco?: number; produtoId?: string }[]) {
      evs.push({ ...base, id: `l${evs.length}`, comandaId: id, tipo: 'itens_lancados', loteId: `L${evs.length}`,
        itens: itens.map((i) => ({ id: i.id, produtoId: i.produtoId ?? 'lata', quantidade: i.quantidade, escolhas: {}, observacao: '',
          escolhasCombo: null, retrato: retrato(i.preco ?? 500) })) });
      return api;
    },
    estado: (id: string) => estadoComanda(evs.filter((e) => e.comandaId === id)),
    situacao: (extra: Partial<Situacao> = {}) => {
      const ids = evs.filter((e) => e.tipo === 'comanda_aberta').map((e) => e.comandaId!);
      return situacao(ids.map((id) => api.estado(id)), { produtos: todos(), ...extra });
    },
    fazer(cmd: Comando, extra: Partial<Situacao> = {}, autor: Autor = caixa) {
      evs.push(...decidir(cmd, api.situacao(extra), autor, ctx()));
      return api;
    },
    conta: (id: string, regras: RegraLeveN[] = []) => calcularConta(api.estado(id), todos(), regras),
  };
  return api;
};

describe('aplicar_desconto', () => {
  const tres = () => [item('a', 1, { retrato: retrato(2000) }), item('b', 1, { retrato: retrato(1000) }), item('c', 1, { retrato: retrato(1000) })];
  it('R$ 10 na conta de 3 itens (2000/1000/1000) gera 500/250/250 por unidade', () => {
    const s = situacao([comanda('C1', tres())], sem);
    const [e] = decidir(desconto(), s, caixa, ctx());
    expect(e).toMatchObject({ tipo: 'desconto_aplicado', comandaId: 'C1', descontoId: 'D1', alvo: 'conta', itemId: null,
      motivo: 'cliente fiel', gerenteId: null,
      reducoes: [{ itemId: 'a', centavosPorUnidade: [500] }, { itemId: 'b', centavosPorUnidade: [250] }, { itemId: 'c', centavosPorUnidade: [250] }] });
  });
  it('proporcional por unidade, arredonda para baixo e o resto vai na última unidade do último item', () => {
    expect(reducoesDe(desconto({ valor: 100 }), situacao([comanda('C1', [item('i1', 3)])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [33, 33, 34] }]);
    expect(reducoesDe(desconto({ valor: 100 }), situacao([comanda('C1', [item('i1', 1), item('i2', 2)])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [33] }, { itemId: 'i2', centavosPorUnidade: [33, 34] }]);
  });
  it('só as unidades abertas, proporcional ao valor que ainda têm (descontado o desconto anterior)', () => {
    const pago = item('i1', 3, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P0' }] });
    expect(reducoesDe(desconto({ valor: 100 }), situacao([comanda('C1', [pago], { pagamentos: [pg('P0', 500)] })], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [50, 50] }]);
    const comDesconto = item('i1', 2, { reducoes: [[{ descontoId: 'D0', centavos: 100 }], []] });
    expect(reducoesDe(desconto({ valor: 90 }), situacao([comanda('C1', [comDesconto])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [40, 50] }]);
  });
  it('item todo pago fica de fora da repartição', () => {
    const pago = item('i1', 1, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P0' }] });
    expect(reducoesDe(desconto({ valor: 100 }), situacao([comanda('C1', [pago, item('i2', 1)], { pagamentos: [pg('P0', 500)] })], sem)))
      .toEqual([{ itemId: 'i2', centavosPorUnidade: [100] }]);
  });
  it('nenhuma unidade fica negativa: o resto que não cabe na última volta para as anteriores', () => {
    const centavo = item('i1', 3, { retrato: retrato(1) });
    expect(reducoesDe(desconto({ valor: 2 }), situacao([comanda('C1', [centavo])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [0, 1, 1] }]);
    expect(reducoesDe(desconto({ valor: 3 }), situacao([comanda('C1', [centavo])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [1, 1, 1] }]);
  });
  it('% é calculado sobre o aberto e gravado em R$ (arredonda para baixo)', () => {
    const s = situacao([comanda('C1', tres().concat(item('d', 1, { retrato: retrato(0) })))], sem);
    expect(reducoesDe(desconto({ modo: 'percentual', valor: 10 }), s))
      .toEqual([{ itemId: 'a', centavosPorUnidade: [200] }, { itemId: 'b', centavosPorUnidade: [100] },
        { itemId: 'c', centavosPorUnidade: [100] }, { itemId: 'd', centavosPorUnidade: [0] }]);
    expect(reducoesDe(desconto({ modo: 'percentual', valor: 10 }), situacao([comanda('C1', [item('i1', 1, { retrato: retrato(1005) })])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [100] }]);
    expect(reducoesDe(desconto({ modo: 'percentual', valor: 100 }), situacao([comanda('C1', [item('i1', 2)])], sem)))
      .toEqual([{ itemId: 'i1', centavosPorUnidade: [500, 500] }]);
  });
  it('alvo item: só as unidades abertas daquele item', () => {
    const s = situacao([comanda('C1', tres())], sem);
    expect(reducoesDe(desconto({ alvo: 'item', itemId: 'b', valor: 300 }), s)).toEqual([{ itemId: 'b', centavosPorUnidade: [300] }]);
    expect(erro(desconto({ alvo: 'item', itemId: 'zz' }), s)).toBe('Item não está nesta comanda');
    expect(erro(desconto({ alvo: 'item', itemId: null }), s)).toBe('Item não está nesta comanda');
    const cancelado = situacao([comanda('C1', [item('a', 1, { cancelado: true }), item('b', 1)])], sem);
    expect(erro(desconto({ alvo: 'item', itemId: 'a', valor: 100 }), cancelado)).toBe('Item não está nesta comanda');
    expect(reducoesDe(desconto({ valor: 100 }), cancelado)).toEqual([{ itemId: 'b', centavosPorUnidade: [100] }]);
  });
  it('acima do limite % da loja sem gerente pede PIN; até o limite, qualquer operador', () => {
    const s = situacao([comanda('C1', tres())], { descontoMaximoPercentual: 10 }); // aberto 4000
    expect(decidir(desconto({ valor: 400 }), s, caixa, ctx())[0]).toMatchObject({ gerenteId: null });
    expect(erro(desconto({ valor: 401 }), s)).toBe('Precisa do PIN de um gerente');
    expect(erro(desconto({ modo: 'percentual', valor: 10.5 }), s)).toBe('Precisa do PIN de um gerente');
    expect(decidir(desconto({ valor: 401 }), s, comGerente, ctx())[0]).toMatchObject({ gerenteId: 'g1' });
    const naoGerente = { ...caixa, gerente: pessoa('u2') };
    expect(erro(desconto({ valor: 401 }), s, naoGerente)).toBe('Precisa do PIN de um gerente');
  });
  it('o limite compara com o valor em aberto do alvo, não da conta', () => {
    const s = situacao([comanda('C1', tres())], { descontoMaximoPercentual: 10 });
    // 200 de 4000 é 5%, mas de 1000 (o item b) é 20%
    expect(erro(desconto({ alvo: 'item', itemId: 'b', valor: 200 }), s)).toBe('Precisa do PIN de um gerente');
    expect(decidir(desconto({ alvo: 'item', itemId: 'b', valor: 100 }), s, caixa, ctx())).toHaveLength(1);
  });
  it('com limite 0 (padrão) qualquer desconto pede gerente', () => {
    const s = situacao([comanda('C1', tres())]);
    expect(erro(desconto({ valor: 1 }), s)).toBe('Precisa do PIN de um gerente');
    expect(decidir(desconto({ valor: 1 }), s, comGerente, ctx())[0]).toMatchObject({ gerenteId: 'g1' });
  });
  it('o limite é do desconto acumulado no alvo, sobre o valor bruto: 5% e depois mais 5% pede o PIN', () => {
    const cinco = { descontoMaximoPercentual: 5 };
    // 2 × 1000 = 2000 bruto; 5% = 100 sem PIN
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 2, preco: 1000 }])
      .fazer(desconto({ modo: 'percentual', valor: 5 }), cinco);
    expect(l.conta('C1').descontoCentavos).toBe(100);
    // mais 5% do aberto (1900) = 95; acumulado 195 > 5% de 2000
    const segundo = desconto({ descontoId: 'D2', modo: 'percentual', valor: 5 });
    expect(erro(segundo, l.situacao(cinco))).toBe('Precisa do PIN de um gerente');
    expect(decidir(segundo, l.situacao(cinco), comGerente, ctx())[0]).toMatchObject({ gerenteId: 'g1', reducoes: [{ itemId: 'i1', centavosPorUnidade: [47, 48] }] });
  });
  it('acumulado no item conta os descontos da conta que caíram nele; o bruto inclui as pagas', () => {
    const dez = { descontoMaximoPercentual: 10 };
    // a: 1000, b: 1000; desconto na conta de 100 → 50 em cada
    const l = livro().abrir('C1').lancar('C1', [{ id: 'a', quantidade: 1, preco: 1000 }, { id: 'b', quantidade: 1, preco: 1000 }])
      .fazer(desconto({ valor: 100 }), dez);
    // item b: 50 já tem + 50 = 100 = 10% de 1000 → sem PIN; + 51 passa
    expect(decidir(desconto({ descontoId: 'D2', alvo: 'item', itemId: 'b', valor: 50 }), l.situacao(dez), caixa, ctx())).toHaveLength(1);
    expect(erro(desconto({ descontoId: 'D2', alvo: 'item', itemId: 'b', valor: 51 }), l.situacao(dez))).toBe('Precisa do PIN de um gerente');
    // paga o item a (950): conta bruta continua 2000; já tem 100, mais 100 = 200 = 10% → sem PIN; 101 passa
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 950, recebidoCentavos: null, itens: [{ itemId: 'a', quantidade: 1 }] });
    expect(decidir(desconto({ descontoId: 'D3', valor: 100 }), l.situacao(dez), caixa, ctx())).toHaveLength(1);
    expect(erro(desconto({ descontoId: 'D3', valor: 101 }), l.situacao(dez))).toBe('Precisa do PIN de um gerente');
  });
  it('sem motivo', () => {
    expect(erro(desconto({ motivo: ' ' }), situacao([comanda('C1', tres())], sem))).toBe('Informe o motivo');
  });
  it('celular não dá desconto', () => {
    expect(erro(desconto(), situacao([comanda('C1', tres())], sem), { ...celular, gerente: pessoa('g1', { gerente: true }) }))
      .toBe('Só o caixa pode fazer isso');
  });
  it('desconto maior que o valor em aberto', () => {
    const s = situacao([comanda('C1', tres())], sem);
    expect(erro(desconto({ valor: 4001 }), s, comGerente)).toBe('Desconto maior que o valor em aberto');
    expect(erro(desconto({ modo: 'percentual', valor: 101 }), s, comGerente)).toBe('Desconto maior que o valor em aberto');
    const pago = item('i1', 1, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P0' }] });
    expect(erro(desconto({ valor: 1 }), situacao([comanda('C1', [pago], { pagamentos: [pg('P0', 500)] })], sem)))
      .toBe('Desconto maior que o valor em aberto');
  });
  it('valor inválido', () => {
    const s = situacao([comanda('C1', tres())], sem);
    for (const valor of [0, -1, 1.5, NaN, Infinity]) expect(erro(desconto({ valor }), s)).toBe('Valor inválido');
    for (const valor of [0, -5, NaN, Infinity]) expect(erro(desconto({ modo: 'percentual', valor }), s)).toBe('Valor inválido');
    // 0,01% de R$ 40,00 = 0,4 centavo: nada a descontar
    expect(erro(desconto({ modo: 'percentual', valor: 0.01 }), s)).toBe('Valor inválido');
    expect(erro(desconto({ modo: 'outro' as 'reais' }), s)).toBe('Valor inválido');
    expect(erro(desconto({ alvo: 'outro' as 'conta' }), s)).toBe('Item não está nesta comanda');
  });
  it('só com a comanda aberta', () => {
    expect(erro(desconto(), situacao([comanda('C1', tres(), { situacao: 'fechada' })], sem))).toBe('Comanda não está aberta');
  });
  it('o estado aplica as reduções e a conta fica com o desconto', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'a', quantidade: 1, preco: 2000 }, { id: 'b', quantidade: 2, preco: 1000 }])
      .fazer(desconto({ valor: 1000 }), sem);
    const conta = l.conta('C1');
    expect(conta.totalCentavos).toBe(3000);
    expect(conta.descontoCentavos).toBe(1000);
    expect(conta.linhas.map((x) => x.unidades.map((u) => u.reducaoCentavos))).toEqual([[500], [250, 250]]);
  });
});

describe('remover_desconto', () => {
  const remover = (extra: Partial<Extract<Comando, { tipo: 'remover_desconto' }>> = {}): Comando =>
    ({ tipo: 'remover_desconto', comandaId: 'C1', descontoId: 'D1', motivo: 'errei', ...extra });
  const comD1 = () => livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 2 }]).fazer(desconto({ valor: 200 }), sem);
  it('remove e a conta volta ao preço cheio', () => {
    const l = comD1();
    expect(l.conta('C1').totalCentavos).toBe(800);
    const [e] = decidir(remover(), l.situacao(), caixa, ctx());
    expect(e).toMatchObject({ tipo: 'desconto_removido', comandaId: 'C1', descontoId: 'D1', motivo: 'errei' });
    l.evs.push(e!);
    expect(l.conta('C1').totalCentavos).toBe(1000);
    expect(erro(remover(), l.situacao())).toBe('Desconto não encontrado');
  });
  it('desconto inexistente, sem motivo, celular', () => {
    const l = comD1();
    expect(erro(remover({ descontoId: 'DX' }), l.situacao())).toBe('Desconto não encontrado');
    expect(erro(remover({ motivo: '' }), l.situacao())).toBe('Informe o motivo');
    expect(erro(remover(), l.situacao(), celular)).toBe('Só o caixa pode fazer isso');
  });
  it('só com a comanda aberta', () => {
    const i = item('i1', 1, { reducoes: [[{ descontoId: 'D1', centavos: 100 }]] });
    expect(erro(remover(), situacao([comanda('C1', [i], { situacao: 'fechada' })]))).toBe('Comanda não está aberta');
    expect(erro(remover(), situacao([comanda('C1', [i], { situacao: 'cancelada' })]))).toBe('Comanda não está aberta');
  });
});

describe('pagar por unidade', () => {
  const pagar = (quantidade: number, valorCentavos: number): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: `P${quantidade}`, forma: 'pix', valorCentavos, recebidoCentavos: null,
      itens: [{ itemId: 'i1', quantidade }] });
  const regras = [leve3(1000)];
  it('Review Focus 2: 4 latas, 3 no grupo e 1 avulsa; pagar 1 cobra a 1ª unidade aberta e o resto bate', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 4 }]);
    expect(l.conta('C1', regras).linhas[0]!.unidades.map((u) => u.precoCentavos)).toEqual([333, 333, 334, 500]);
    expect(erro(pagar(1, 500), l.situacao({ regras }))).toBe('Valor diferente dos itens escolhidos');
    const [e] = decidir(pagar(1, 333), l.situacao({ regras }), caixa, ctx());
    expect(e).toMatchObject({ valorCentavos: 333, itens: [{ itemId: 'i1', quantidade: 1, precoUnitarioCentavos: 333 }] });
    l.evs.push(e!);
    const conta = l.conta('C1', regras);
    // o grupo respeita o total (1000): a paga 333 + abertas 333/334; a avulsa 500
    expect(conta.linhas[0]!.unidades.map((u) => u.precoCentavos)).toEqual([333, 334, 500]);
    expect(conta).toMatchObject({ totalCentavos: 1500, pagoCentavos: 333, restanteCentavos: 1167 });
  });
  it('k unidades = soma das k primeiras abertas, uma entrada por unidade', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 4 }]);
    expect(decidir(pagar(3, 1000), l.situacao({ regras }), caixa, ctx())[0]).toMatchObject({ valorCentavos: 1000, itens: [
      { itemId: 'i1', quantidade: 1, precoUnitarioCentavos: 333 }, { itemId: 'i1', quantidade: 1, precoUnitarioCentavos: 333 },
      { itemId: 'i1', quantidade: 1, precoUnitarioCentavos: 334 }] });
    l.fazer(pagar(4, 1500), { regras });
    expect(l.conta('C1', regras)).toMatchObject({ totalCentavos: 1500, restanteCentavos: 0 });
    expect(l.estado('C1').itens[0]!.pagas.map((p) => p.precoUnitarioCentavos)).toEqual([333, 333, 334, 500]);
  });
  it('a mesma linha em duas entradas do comando consome unidades seguidas', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 4 }]);
    const cmd = (valorCentavos: number): Comando => ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P', forma: 'pix', valorCentavos,
      recebidoCentavos: null, itens: [{ itemId: 'i1', quantidade: 2 }, { itemId: 'i1', quantidade: 2 }] });
    expect(erro(cmd(666 * 2), l.situacao({ regras }))).toBe('Valor diferente dos itens escolhidos');
    expect(decidir(cmd(1500), l.situacao({ regras }), caixa, ctx())[0]).toMatchObject({ itens: [
      { precoUnitarioCentavos: 333 }, { precoUnitarioCentavos: 333 }, { precoUnitarioCentavos: 334 }, { precoUnitarioCentavos: 500 }] });
  });
  it('a unidade paga leva a sua parte do desconto', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(desconto({ valor: 100 }), sem); // 33/33/34
    expect(erro(pagar(1, 500), l.situacao())).toBe('Valor diferente dos itens escolhidos');
    l.fazer(pagar(1, 467));
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 1400, pagoCentavos: 467, restanteCentavos: 933 });
    l.fazer(pagar(2, 933));
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 1400, restanteCentavos: 0, creditoCentavos: 0 });
  });
});

describe('Review Focus 4: desconto seguido de cancelamento ou transferência', () => {
  it('cancelar item: a redução sai com ele, total nunca negativo, restante bate', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'a', quantidade: 2 }, { id: 'b', quantidade: 1 }])
      .fazer(desconto({ valor: 1400 }), sem); // 466 / 466 / 468
    expect(l.conta('C1').totalCentavos).toBe(100);
    l.fazer({ tipo: 'cancelar_item', comandaId: 'C1', itemId: 'b', motivo: 'errei' });
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 68, descontoCentavos: 932, restanteCentavos: 68 });
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 34, recebidoCentavos: null,
      itens: [{ itemId: 'a', quantidade: 1 }] });
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 68, pagoCentavos: 34, restanteCentavos: 34 });
  });
  it('transferir: cada unidade leva a sua redução; origem e destino somam o total de antes', () => {
    const l = livro().abrir('C1').abrir('C2').lancar('C1', [{ id: 'a', quantidade: 3 }]).fazer(desconto({ valor: 100 }), sem); // 33/33/34
    l.fazer({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2', itens: [{ itemId: 'a', quantidade: 1, novoItemId: 'n1' }] });
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 934, restanteCentavos: 934 });
    expect(l.conta('C2')).toMatchObject({ totalCentavos: 466, restanteCentavos: 466, descontoCentavos: 34 });
    // remover na origem tira o desconto das unidades que ficaram; a transferida leva o seu junto
    l.fazer({ tipo: 'remover_desconto', comandaId: 'C1', descontoId: 'D1', motivo: 'x' });
    expect(l.conta('C1').totalCentavos).toBe(1000);
    expect(l.conta('C2').totalCentavos).toBe(466);
  });
  it('transferir direto de um item com unidade paga e desconto: o retrato leva os slots finais (as abertas)', () => {
    const i = item('i1', 3, {
      pagas: [{ quantidade: 1, precoUnitarioCentavos: 400, pagamentoId: 'P0' }],
      reducoes: [[{ descontoId: 'D1', centavos: 100 }], [{ descontoId: 'D1', centavos: 110 }], [{ descontoId: 'D1', centavos: 150 }]],
    });
    const s = situacao([comanda('C1', [i], { pagamentos: [pg('P0', 400)] }), comanda('C2', [])]);
    const tr = (quantidade: number) => decidir({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2',
      itens: [{ itemId: 'i1', quantidade, novoItemId: 'n1' }] }, s, caixa, ctx()) as EventoDe<'itens_transferidos'>[];
    expect(tr(2)[0]!.itens[0]!.item.reducoes).toEqual([[{ descontoId: 'D1', centavos: 110 }], [{ descontoId: 'D1', centavos: 150 }]]);
    expect(tr(1)[1]!.itens[0]!.item.reducoes).toEqual([[{ descontoId: 'D1', centavos: 150 }]]);
  });
});

describe('fechar: conta congelada', () => {
  it('grava linhasFinais iguais a calcularConta (pagas primeiro, abertas com regra e redução)', () => {
    const regras = [leve3(1000)];
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 4 }, { id: 'i2', quantidade: 1, preco: 800, produtoId: 'batata' }]);
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 333, recebidoCentavos: null,
      itens: [{ itemId: 'i1', quantidade: 1 }] }, { regras });
    l.fazer(desconto({ alvo: 'item', itemId: 'i2', valor: 100 }), { ...sem, regras });
    const conta = l.conta('C1', regras);
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P2', forma: 'pix', valorCentavos: conta.restanteCentavos,
      recebidoCentavos: null, itens: [] }, { regras });
    const [e] = decidir({ tipo: 'fechar', comandaId: 'C1' }, l.situacao({ regras }), caixa, ctx()) as [EventoDe<'comanda_fechada'>];
    expect(conta.totalCentavos).toBe(333 + 333 + 334 + 500 + 700);
    expect(e).toMatchObject({ tipo: 'comanda_fechada', totalCentavos: conta.totalCentavos });
    const g = { regraId: 'r1', grupoId: 'r1:i1#0' };
    expect(e.linhasFinais).toEqual([
      { itemId: 'i1', unidades: [
        { precoCentavos: 333, reducaoCentavos: 0, regra: 'Pago', ...g },
        { precoCentavos: 333, reducaoCentavos: 0, regra: 'Leve N: 3 latas', ...g },
        { precoCentavos: 334, reducaoCentavos: 0, regra: 'Leve N: 3 latas', ...g },
        { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' }] },
      { itemId: 'i2', unidades: [{ precoCentavos: 800, reducaoCentavos: 100, regra: 'Normal' }] },
    ]);
    // lida dos valores gravados: a mesma conta, mesmo sem as regras
    l.evs.push(e);
    const fechada = l.conta('C1', []);
    expect(fechada.linhas).toEqual(conta.linhas);
    expect(fechada.grupos).toEqual(conta.grupos);
    expect(fechada).toMatchObject({ totalCentavos: conta.totalCentavos, restanteCentavos: 0, creditoCentavos: 0 });
  });
  it('item cancelado fica de fora; item todo pago entra só com as pagas', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 1 }, { id: 'i2', quantidade: 1 }])
      .fazer({ tipo: 'cancelar_item', comandaId: 'C1', itemId: 'i2', motivo: 'x' })
      .fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 500, recebidoCentavos: null,
        itens: [{ itemId: 'i1', quantidade: 1 }] });
    expect(decidir({ tipo: 'fechar', comandaId: 'C1' }, l.situacao(), caixa, ctx())[0]).toMatchObject({ totalCentavos: 500,
      linhasFinais: [{ itemId: 'i1', unidades: [{ precoCentavos: 500, reducaoCentavos: 0, regra: 'Pago' }] }] });
  });
  it('as regras da loja entram no restante', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]);
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 1000, recebidoCentavos: null, itens: [] },
      { regras: [leve3(1000)] });
    expect(decidir({ tipo: 'fechar', comandaId: 'C1' }, l.situacao({ regras: [leve3(1000)] }), caixa, ctx())).toHaveLength(1);
    expect(erro({ tipo: 'fechar', comandaId: 'C1' }, l.situacao())).toBe(`Ainda falta ${formatarReais(500)}`);
  });
});

describe('lancar combo', () => {
  const combo: Produto = {
    ...lata, id: 'combo', nome: 'Combo 2 copões', precoCentavos: 4500, faixasPreco: [],
    combo: { componentes: [{ produtoId: 'copao', quantidade: 2 }, { produtoId: 'lata', quantidade: 1 }], utensilios: [] },
  };
  const s = () => situacao([comanda('C1', [])], { produtos: new Map([['lata', lata], ['copao', copao], ['combo', combo]]) });
  const vodka = { produtoId: 'copao', escolhas: { alc: ['vodka'] } };
  const latinha = { produtoId: 'lata', escolhas: {} };
  type Escolha = { produtoId: string; escolhas: Record<string, string[]> };
  const lancarCombo = (quantidade: number, escolhasCombo: Escolha[] | null, produtoId = 'combo'): Comando =>
    ({ tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens: [{ id: 'i1', produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo }] });
  it('2 copões sem a escolha do 2º', () => {
    const cmd = lancarCombo(1, [vodka, { produtoId: 'copao', escolhas: {} }, latinha]);
    expect(() => decidir(cmd, s(), caixa, ctx())).toThrow(ErroEscolha);
    expect(erro(cmd, s())).toBe('Escolha 1 em Álcool');
  });
  it('escolhas completas passam e o acréscimo de cada copão entra no retrato', () => {
    const [e] = decidir(lancarCombo(1, [vodka, vodka, latinha]), s(), caixa, ctx());
    expect(e).toMatchObject({ itens: [{ escolhasCombo: [vodka, vodka, latinha],
      retrato: { precoBaseCentavos: 4500, acrescimoCentavos: 0, acrescimosPorUnidadeCentavos: [600], combo: combo.combo } }] });
  });
  it('uma entrada por unidade de componente × quantidade do combo, na ordem dos componentes', () => {
    expect(decidir(lancarCombo(2, [vodka, vodka, latinha, vodka, vodka, latinha]), s(), caixa, ctx())).toHaveLength(1);
    expect(erro(lancarCombo(2, [vodka, vodka, latinha]), s())).toBe('Escolhas do combo não conferem');
    expect(erro(lancarCombo(2, [vodka, vodka, latinha, vodka, { ...vodka, escolhas: {} }, latinha]), s())).toBe('Escolha 1 em Álcool');
    expect(erro(lancarCombo(1, null), s())).toBe('Escolhas do combo não conferem');
    expect(erro(lancarCombo(1, [vodka, latinha, vodka]), s())).toBe('Escolhas do combo não conferem');
    expect(erro(lancarCombo(1, [vodka, vodka, { produtoId: 'lata' } as Escolha]), s())).toBe('Escolhas do combo não conferem');
  });
  it('produto comum não aceita escolhas de combo', () => {
    expect(erro(lancarCombo(1, [vodka], 'lata'), s())).toBe('Escolhas do combo não conferem');
    expect(decidir(lancarCombo(1, [], 'lata'), s(), caixa, ctx())).toHaveLength(1);
  });
});

describe('fix 1: desconto, Leve N e pagar por unidade', () => {
  const regras = [leve3(1000)];
  const pagar1 = (id: string, valorCentavos: number, itemId = 'i1'): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: id, forma: 'pix', valorCentavos, recebidoCentavos: null, itens: [{ itemId, quantidade: 1 }] });
  const proxima = (l: ReturnType<typeof livro>, rs: RegraLeveN[]) => {
    const u = l.conta('C1', rs).linhas[0]!.unidades[0]!;
    return u.precoCentavos - u.reducaoCentavos;
  };
  it('pagar 1 unidade de um grupo com desconto não recobra o desconto: 700 continua 700', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(desconto({ valor: 300 }), { ...sem, regras }); // 99/99/102
    expect(l.conta('C1', regras).totalCentavos).toBe(700);
    l.fazer(pagar1('P1', 234), { regras });
    expect(l.conta('C1', regras)).toMatchObject({ totalCentavos: 700, restanteCentavos: 466 });
    l.fazer(pagar1('P2', proxima(l, regras)), { regras });
    expect(l.conta('C1', regras)).toMatchObject({ totalCentavos: 700 });
    l.fazer(pagar1('P3', proxima(l, regras)), { regras });
    expect(l.conta('C1', regras)).toMatchObject({ totalCentavos: 700, restanteCentavos: 0, creditoCentavos: 0 });
  });
  it('4 latas no grupo + desconto R$ 1: 1400 em cada pagamento por unidade', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 4 }]).fazer(desconto({ valor: 100 }), { ...sem, regras });
    expect(l.conta('C1', regras).totalCentavos).toBe(1400);
    for (const id of ['P1', 'P2', 'P3', 'P4']) {
      l.fazer(pagar1(id, proxima(l, regras)), { regras });
      expect(l.conta('C1', regras).totalCentavos).toBe(1400);
    }
    expect(l.conta('C1', regras)).toMatchObject({ restanteCentavos: 0, creditoCentavos: 0 });
  });
  it('remover o desconto depois de pagar 1 unidade só cobra a parte das abertas', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(desconto({ valor: 300 }), { ...sem, regras });
    l.fazer(pagar1('P1', 234), { regras });
    l.fazer({ tipo: 'remover_desconto', comandaId: 'C1', descontoId: 'D1', motivo: 'x' }, { regras });
    // a paga fica com o seu desconto (99): no grupo vale 333; as abertas voltam a 333/334
    expect(l.conta('C1', regras)).toMatchObject({ totalCentavos: 234 + 667, pagoCentavos: 234 });
    expect(l.estado('C1').itens[0]!.reducoes[0]).toEqual([{ descontoId: 'D1', centavos: 99 }]);
  });
  it('desconto só em unidades pagas não é encontrado para remover', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 1 }]).fazer(desconto({ valor: 100 }), sem).fazer(pagar1('P1', 400));
    expect(erro({ tipo: 'remover_desconto', comandaId: 'C1', descontoId: 'D1', motivo: 'x' }, l.situacao())).toBe('Desconto não encontrado');
  });
});

describe('fix 2: estorno de pagamento por unidade com desconto', () => {
  const pagar1 = (id: string, valorCentavos: number): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: id, forma: 'pix', valorCentavos, recebidoCentavos: null, itens: [{ itemId: 'i1', quantidade: 1 }] });
  const estornar = (id: string): Comando => ({ tipo: 'estornar', comandaId: 'C1', pagamentoId: id, motivo: 'errei' });
  it('estornar o 1º pagamento não aplica o desconto duas vezes', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(pagar1('P1', 500))
      .fazer(desconto({ valor: 200 }), sem); // abertas 100/100
    expect(l.conta('C1').totalCentavos).toBe(1300);
    l.fazer(pagar1('P2', 400)).fazer(estornar('P1'));
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 1300, pagoCentavos: 400, restanteCentavos: 900 });
    expect(l.estado('C1').itens[0]!.reducoes.map((u) => u.reduce((t, r) => t + r.centavos, 0))).toEqual([100, 0, 100]);
  });
  it('variante de 1 centavo', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(pagar1('P1', 500))
      .fazer(desconto({ valor: 2 }), sem); // abertas 1/1
    expect(l.conta('C1').totalCentavos).toBe(1498);
    l.fazer(pagar1('P2', 499)).fazer(estornar('P1'));
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 1498, pagoCentavos: 499, restanteCentavos: 999 });
  });
});

describe('fix 3 e 4: teto do desconto', () => {
  it('não passa do restante da comanda (pagamento genérico)', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 2 }])
      .fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 900, recebidoCentavos: null, itens: [] });
    expect(erro(desconto({ valor: 101 }), l.situacao(sem))).toBe('Desconto maior que o restante');
    expect(erro(desconto({ modo: 'percentual', valor: 50 }), l.situacao(sem))).toBe('Desconto maior que o restante');
    l.fazer(desconto({ valor: 100 }), sem);
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 900, restanteCentavos: 0, creditoCentavos: 0 });
  });
  it('% num alvo sem nada em aberto', () => {
    const pago = item('i1', 1, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 500, pagamentoId: 'P0' }] });
    const s = situacao([comanda('C1', [pago, item('i2', 1)], { pagamentos: [pg('P0', 500)] })], sem);
    expect(erro(desconto({ alvo: 'item', itemId: 'i1', modo: 'percentual', valor: 10 }), s)).toBe('Desconto maior que o valor em aberto');
  });
});

describe('fix 5: linhasFinais das pagas com o desconto', () => {
  it('a paga grava preço cheio e a sua redução; a conta fechada mostra o desconto todo', () => {
    const pagar1 = (id: string): Comando =>
      ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: id, forma: 'pix', valorCentavos: 400, recebidoCentavos: null, itens: [{ itemId: 'i1', quantidade: 1 }] });
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(desconto({ valor: 300 }), sem)
      .fazer(pagar1('P1')).fazer(pagar1('P2')).fazer(pagar1('P3'));
    const [e] = decidir({ tipo: 'fechar', comandaId: 'C1' }, l.situacao(), caixa, ctx()) as [EventoDe<'comanda_fechada'>];
    expect(e).toMatchObject({ totalCentavos: 1200, linhasFinais: [{ itemId: 'i1', unidades: [
      { precoCentavos: 500, reducaoCentavos: 100, regra: 'Pago' }, { precoCentavos: 500, reducaoCentavos: 100, regra: 'Pago' },
      { precoCentavos: 500, reducaoCentavos: 100, regra: 'Pago' }] }] });
    l.evs.push(e);
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 1200, pagoCentavos: 1200, restanteCentavos: 0, descontoCentavos: 300 });
    expect(l.conta('C1').linhas[0]).toMatchObject({ totalPagoPorItemCentavos: 1200, totalAbertoCentavos: 0 });
  });
});

describe('grupos Leve N na conta (acompanha)', () => {
  const grupos = (l: ReturnType<typeof livro>) => gruposLeveN(l.conta('C1', [leve3(1000)]));
  const pagar = (l: ReturnType<typeof livro>, n: number, id: string) => {
    const valor = l.conta('C1', [leve3(1000)]).linhas[0]!.unidades.slice(0, n).reduce((t, u) => t + u.precoCentavos - u.reducaoCentavos, 0);
    return l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: id, forma: 'pix', valorCentavos: valor, recebidoCentavos: null,
      itens: [{ itemId: 'i1', quantidade: n }] }, { regras: [leve3(1000)] });
  };

  it('o grupo continua contado depois de pagar 1, 2 e as 3 unidades por item', () => {
    for (const n of [0, 1, 2, 3]) {
      const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]);
      if (n > 0) pagar(l, n, 'P1');
      expect(grupos(l), `pagas ${n}`).toEqual(new Map([['r1', 1]]));
    }
  });

  it('depois de fechar, a conta fechada tem o mesmo grupo; sem regras ainda assim', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]);
    pagar(l, 1, 'P1');
    const regras = [leve3(1000)];
    const antes = l.conta('C1', regras);
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P2', forma: 'pix', valorCentavos: antes.restanteCentavos,
      recebidoCentavos: null, itens: [] }, { regras });
    const [e] = decidir({ tipo: 'fechar', comandaId: 'C1' }, l.situacao({ regras }), caixa, ctx()) as [EventoDe<'comanda_fechada'>];
    expect(e.linhasFinais[0]!.unidades.filter((u) => u.grupoId)).toHaveLength(3);
    l.evs.push(e);
    expect(gruposLeveN(l.conta('C1', []))).toEqual(new Map([['r1', 1]]));
  });

  it('fechamento antigo, sem ids, dá mapa vazio', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]);
    pagar(l, 3, 'P1');
    const regras = [leve3(1000)];
    const [e] = decidir({ tipo: 'fechar', comandaId: 'C1' }, l.situacao({ regras }), caixa, ctx()) as [EventoDe<'comanda_fechada'>];
    for (const li of e.linhasFinais) for (const u of li.unidades) { delete u.regraId; delete u.grupoId; }
    l.evs.push(e);
    expect(gruposLeveN(l.conta('C1', [])).size).toBe(0);
  });
});

describe('grupos Leve N: grupo todo pago não atrapalha o próximo', () => {
  const regras = [leve3(1000)];
  const pagarItem = (l: ReturnType<typeof livro>, itemId: string, n: number, id: string) => {
    const linha = l.conta('C1', regras).linhas.find((x) => x.itemId === itemId)!;
    const valor = linha.unidades.slice(0, n).reduce((t, u) => t + u.precoCentavos - u.reducaoCentavos, 0);
    l.fazer({ tipo: 'pagar', comandaId: 'C1', pagamentoId: id, forma: 'pix', valorCentavos: valor, recebidoCentavos: null,
      itens: [{ itemId, quantidade: n }] }, { regras });
  };
  const estado = (l: ReturnType<typeof livro>) => {
    const c = l.conta('C1', regras);
    return { total: c.totalCentavos, grupos: gruposLeveN(c).get('r1') ?? 0 };
  };

  it('6 unidades do mesmo produto: pagar o grupo 1 mantém 2 grupos e o total', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 6 }]);
    expect(estado(l)).toEqual({ total: 2000, grupos: 2 });
    pagarItem(l, 'i1', 3, 'P1');
    expect(estado(l)).toEqual({ total: 2000, grupos: 2 });
    pagarItem(l, 'i1', 3, 'P2');
    expect(estado(l)).toEqual({ total: 2000, grupos: 2 });
  });

  it('dois produtos da mesma categoria: pagar um grupo inteiro mantém os 2 grupos', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }, { id: 'i2', quantidade: 3, produtoId: 'copao', preco: 2000 }]);
    expect(estado(l)).toEqual({ total: 2000, grupos: 2 });
    pagarItem(l, 'i2', 3, 'P1');
    expect(estado(l)).toEqual({ total: 2000, grupos: 2 });
    pagarItem(l, 'i1', 3, 'P2');
    expect(estado(l)).toEqual({ total: 2000, grupos: 2 });
  });
});

describe('pagar fiado', () => {
  const fiado = (extra: Partial<Extract<Comando, { tipo: 'pagar' }>> = {}): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'fiado', valorCentavos: 1000, recebidoCentavos: null, itens: [], ...extra });
  const s = () => situacao([comanda('C1', [item('i1', 2)])]);

  it('grava o devedor no pagamento', () => {
    for (const devedor of [{ tipo: 'cliente', id: 'K1' }, { tipo: 'equipe', id: 'u7' }] as const) {
      const [e] = decidir(fiado({ devedor }), s(), caixa, ctx());
      expect(e).toMatchObject({ tipo: 'pagamento', forma: 'fiado', valorCentavos: 1000, recebidoCentavos: null, devedor });
    }
  });
  it('sem devedor', () => {
    expect(erro(fiado(), s())).toBe('Escolha para quem fica a conta');
    expect(erro(fiado({ devedor: { tipo: 'cliente', id: '' } }), s())).toBe('Escolha para quem fica a conta');
    expect(erro(fiado({ devedor: { tipo: 'x', id: 'K1' } as never }), s())).toBe('Escolha para quem fica a conta');
  });
  it('pelo celular', () => {
    expect(erro(fiado({ devedor: { tipo: 'cliente', id: 'K1' } }), s(), celular)).toBe('Só o caixa pode fazer isso');
  });
  it('consumo da loja pede gerente', () => {
    const devedor = { tipo: 'loja', id: null } as const;
    expect(erro(fiado({ devedor }), s())).toBe('Precisa do PIN de um gerente');
    expect(decidir(fiado({ devedor }), s(), comGerente, ctx())[0]).toMatchObject({ forma: 'fiado', devedor });
  });
  it('consumo da loja grava o gerente que autorizou; cliente e equipe não levam gerenteId', () => {
    const [loja] = decidir(fiado({ devedor: { tipo: 'loja', id: null } }), s(), comGerente, ctx());
    expect(loja).toMatchObject({ tipo: 'pagamento', gerenteId: comGerente.gerente!.id });
    const [cliente] = decidir(fiado({ devedor: { tipo: 'cliente', id: 'K1' } }), s(), comGerente, ctx());
    expect(cliente).not.toHaveProperty('gerenteId');
  });
  it('fiado não passa do restante', () => {
    expect(erro(fiado({ valorCentavos: 1001, devedor: { tipo: 'cliente', id: 'K1' } }), s())).toBe('Valor maior que o restante');
  });
  it('outras formas não levam devedor', () => {
    const [e] = decidir({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 100, recebidoCentavos: null,
      itens: [], devedor: { tipo: 'cliente', id: 'K1' } }, s(), caixa, ctx());
    expect(e).not.toHaveProperty('devedor');
  });
});

describe('vincular_cliente', () => {
  const vincular = (clienteId: string | null): Comando => ({ tipo: 'vincular_cliente', comandaId: 'C1', clienteId });
  it('grava, troca e desvincula o cliente', () => {
    const abertura = { id: 'a', lojaId: 'L1', comandaId: 'C1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc',
      criadoEm: '2026-01-01T00:00:00Z', tipo: 'comanda_aberta', mesaId: null, cartao: 1 } as Evento;
    const eventos: Evento[] = [abertura];
    const estado = () => estadoComanda(eventos);
    expect(estado().clienteId).toBeNull();
    for (const id of ['K1', 'K2', null]) {
      const novos = decidir(vincular(id), situacao([estado()]), caixa, ctx());
      expect(novos).toHaveLength(1);
      expect(novos[0]).toMatchObject({ tipo: 'cliente_vinculado', comandaId: 'C1', clienteId: id });
      eventos.push(...novos);
      expect(estado().clienteId).toBe(id);
    }
  });
  it('só o caixa, em comanda aberta', () => {
    expect(erro(vincular('K1'), situacao([comanda('C1', [])]), celular)).toBe('Só o caixa pode fazer isso');
    expect(erro(vincular('K1'), situacao([comanda('C1', [], { situacao: 'fechada' })]))).toBe('Comanda não está aberta');
    expect(erro(vincular('K1'), situacao([]))).toBe('Comanda não encontrada');
  });
  it('cliente em branco é recusado (null desvincula)', () => {
    for (const id of ['', '   ']) expect(erro(vincular(id), situacao([comanda('C1', [])]))).toBe('Cliente inválido');
    expect(decidir(vincular(null), situacao([comanda('C1', [])]), caixa, ctx())[0]).toMatchObject({ clienteId: null });
  });
});

describe('atacado permitido', () => {
  it('sem permissão, a faixa alcançada não vale', () => {
    const seis = [item('i1', 6)]; // 6 latas alcançam a faixa de 450
    const pagar = (s: Situacao) => decidir({ tipo: 'pagar', comandaId: 'C1', pagamentoId: 'P1', forma: 'pix', valorCentavos: 500,
      recebidoCentavos: null, itens: [{ itemId: 'i1', quantidade: 1 }] }, s, caixa, ctx());
    expect(() => pagar(situacao([comanda('C1', seis)]))).toThrow('Valor diferente dos itens escolhidos');
    expect(pagar(situacao([comanda('C1', seis)], { atacadoPermitido: false }))[0]).toMatchObject({ itens: [{ precoUnitarioCentavos: 500 }] });
    expect(erro({ tipo: 'fechar', comandaId: 'C1' }, situacao([comanda('C1', seis, { pagamentos: [pg('P0', 2700)] })], { atacadoPermitido: false })))
      .toBe(`Ainda falta ${formatarReais(300)}`);
  });
});

describe('descontos da comanda (tela)', () => {
  const pagar1 = (id: string): Comando =>
    ({ tipo: 'pagar', comandaId: 'C1', pagamentoId: id, forma: 'pix', valorCentavos: 400, recebidoCentavos: null, itens: [{ itemId: 'i1', quantidade: 1 }] });
  it('a conta aberta conta o desconto das unidades pagas, igual à fechada', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(desconto({ valor: 300 }), sem).fazer(pagar1('P1'));
    expect(l.conta('C1')).toMatchObject({ totalCentavos: 1200, descontoCentavos: 300 });
    l.fazer(pagar1('P2')).fazer(pagar1('P3')).fazer({ tipo: 'fechar', comandaId: 'C1' });
    expect(l.conta('C1').descontoCentavos).toBe(300);
  });
  it('lista cada desconto com o motivo, o valor e se ainda dá para remover', () => {
    const l = livro().abrir('C1').lancar('C1', [{ id: 'i1', quantidade: 3 }]).fazer(desconto({ valor: 300 }), sem);
    expect(l.estado('C1').descontos).toEqual([{ id: 'D1', alvo: 'conta', itemId: null, motivo: 'cliente fiel' }]);
    expect(descontosDaComanda(l.estado('C1'))).toEqual([{ descontoId: 'D1', motivo: 'cliente fiel', centavos: 300, removivel: true }]);
    l.fazer(pagar1('P1')).fazer({ tipo: 'remover_desconto', comandaId: 'C1', descontoId: 'D1', motivo: 'errei' });
    // a unidade paga fica com a parte dela, que não sai mais
    expect(descontosDaComanda(l.estado('C1'))).toEqual([{ descontoId: 'D1', motivo: 'cliente fiel', centavos: 100, removivel: false }]);
  });
  it('item cancelado sai da lista; desconto vindo de transferência aparece como Desconto', () => {
    const l = livro().abrir('C1').abrir('C2').lancar('C1', [{ id: 'a', quantidade: 2 }, { id: 'b', quantidade: 1 }])
      .fazer(desconto({ alvo: 'item', itemId: 'b', valor: 100, descontoId: 'D2', motivo: 'quebrou' }), sem)
      .fazer(desconto({ valor: 300 }), sem);
    l.fazer({ tipo: 'transferir', comandaId: 'C1', paraComandaId: 'C2', itens: [{ itemId: 'a', quantidade: 1, novoItemId: 'n1' }] });
    l.fazer({ tipo: 'cancelar_item', comandaId: 'C1', itemId: 'b', motivo: 'errei' });
    expect(descontosDaComanda(l.estado('C1'))).toEqual([{ descontoId: 'D1', motivo: 'cliente fiel', centavos: 107, removivel: true }]);
    expect(descontosDaComanda(l.estado('C2'))).toEqual([{ descontoId: 'D1', motivo: 'Desconto', centavos: 107, removivel: true }]);
  });
});

describe('comanda por nome', () => {
  const abrirNome = (nome: string, comandaId = 'C1'): Comando => ({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, nome });
  it('abre sem mesa e sem cartão, só com o nome (aparado), e recebe o próximo número', () => {
    const [e] = decidir(abrirNome('  walter cavalo  '), situacao([], { maiorNumeroComanda: 23 }), celular, ctx());
    expect(e).toMatchObject({ tipo: 'comanda_aberta', mesaId: null, cartao: null, nome: 'walter cavalo', numero: 24 });
  });
  it('primeira comanda por nome da loja é a 1; sem nome não ganha número', () => {
    const [e] = decidir(abrirNome('Ana'), situacao(), caixa, ctx());
    expect(e).toMatchObject({ nome: 'Ana', numero: 1 });
    const [m] = decidir({ tipo: 'abrir', comandaId: 'C2', mesaId: 'M1', cartao: null }, situacao(), caixa, ctx());
    expect(m).not.toHaveProperty('nome');
    expect(m).not.toHaveProperty('numero');
  });
  it('sem mesa, cartão nem nome: pede os três', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'C1', mesaId: null, cartao: null, nome: '   ' }, situacao())).toBe('Informe a mesa, o cartão ou o nome');
  });
  it('nome com mais de 40 letras é recusado', () => {
    expect(erro(abrirNome('x'.repeat(41)), situacao())).toBe('O nome deve ter de 1 a 40 letras');
    expect(decidir(abrirNome('x'.repeat(40)), situacao(), caixa, ctx())).toHaveLength(1);
  });
  it('nome igual ao de outra comanda aberta (sem diferenciar maiúscula e acento) é recusado', () => {
    const s = situacao([], { nomesAbertos: new Map([['jose', 'C9']]) });
    expect(erro(abrirNome(' JOSÉ '), s)).toBe('Já existe uma comanda aberta com esse nome');
  });
  it('mesa com nome: fica com a mesa e o nome', () => {
    const [e] = decidir({ tipo: 'abrir', comandaId: 'C1', mesaId: 'M1', cartao: null, nome: 'walter' }, situacao(), caixa, ctx());
    expect(e).toMatchObject({ mesaId: 'M1', nome: 'walter', numero: 1 });
  });
});

describe('renomear', () => {
  const ren = (nome: string, comandaId = 'C1'): Comando => ({ tipo: 'renomear', comandaId, nome });
  it('renomeia a comanda aberta (caixa e celular)', () => {
    const s = situacao([comanda('C1', [], { nome: 'walter', numeroNome: 3 })]);
    expect(decidir(ren(' Walter Cavalo '), s, celular, ctx())[0]).toMatchObject({ tipo: 'comanda_renomeada', comandaId: 'C1', nome: 'Walter Cavalo' });
    expect(decidir(ren('W'), s, caixa, ctx())).toHaveLength(1);
  });
  it('nome vazio ou longo', () => {
    const s = situacao([comanda('C1', [])]);
    expect(erro(ren('  '), s)).toBe('O nome deve ter de 1 a 40 letras');
    expect(erro(ren('y'.repeat(41)), s)).toBe('O nome deve ter de 1 a 40 letras');
  });
  it('só comanda aberta', () => {
    expect(erro(ren('x'), situacao([comanda('C1', [], { situacao: 'fechada' })]))).toBe('Comanda não está aberta');
    expect(erro(ren('x'), situacao())).toBe('Comanda não encontrada');
  });
  it('nome de outra aberta é recusado; o próprio nome (outra grafia) pode', () => {
    const s = situacao([comanda('C1', [], { nome: 'Marcelo' })], { nomesAbertos: new Map([['marcelo', 'C1'], ['ana', 'C2']]) });
    expect(erro(ren('Aná'), s)).toBe('Já existe uma comanda aberta com esse nome');
    expect(decidir(ren('MARCELO'), s, caixa, ctx())[0]).toMatchObject({ nome: 'MARCELO' });
  });
});

describe('trocar_mesa de comanda por nome', () => {
  it('comanda com nome pode ficar sem mesa', () => {
    const s = situacao([comanda('C1', [], { cartao: null, mesaId: 'M1', nome: 'walter' })]);
    expect(decidir({ tipo: 'trocar_mesa', comandaId: 'C1', mesaId: null }, s, caixa, ctx())[0]).toMatchObject({ tipo: 'mesa_trocada', mesaId: null });
  });
});

describe('ajustes da revisão: comanda por nome', () => {
  it('reabrir é recusado se outra comanda aberta já tem o mesmo nome; sem conflito, reabre', () => {
    const fechada = comanda('C1', [item('i1', 1)], { situacao: 'fechada', fechadaNaSessao: 'S1', cartao: null, nome: 'José' });
    const reabrir: Comando = { tipo: 'reabrir', comandaId: 'C1', motivo: 'esqueci' };
    expect(erro(reabrir, situacao([fechada], { nomesAbertos: new Map([['jose', 'C2']]) }), comGerente))
      .toBe('Já existe uma comanda aberta com esse nome');
    expect(decidir(reabrir, situacao([fechada], { nomesAbertos: new Map() }), comGerente, ctx())[0]).toMatchObject({ tipo: 'comanda_reaberta' });
  });
  it('trocar para sem mesa sem cartão nem nome: pede os três', () => {
    const s = situacao([comanda('C1', [], { cartao: null, mesaId: 'M1' })]);
    expect(erro({ tipo: 'trocar_mesa', comandaId: 'C1', mesaId: null }, s)).toBe('Informe a mesa, o cartão ou o nome');
  });
});

describe('abrir pela loja online', () => {
  const cliente: Autor = { ...caixa, origem: 'cliente', pessoa: pessoa('cliente-online') };
  const online = { tipo: 'entrega' as const, pedidoNuvemId: 'n1', numero: 7, telefone: '11999990000', endereco: null,
    pagamento: { forma: 'pix' as const, trocoParaCentavos: null }, taxaCentavos: 500, de: '' };

  it('o cliente online abre sem mesa nem cartão e o evento leva o online, sem o qr', () => {
    const [e] = decidir({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, nome: ' João  Silva ', online }, situacao(), cliente, ctx());
    expect(e).toMatchObject({ tipo: 'comanda_aberta', mesaId: null, cartao: null, nome: 'João Silva', numero: 1, online });
    expect(e).not.toHaveProperty('qr');
  });

  it('só o cliente abre com online, e sempre com nome, sem mesa e sem cartão', () => {
    expect(erro({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, nome: 'João', online }, situacao(), caixa)).toBeTruthy();
    expect(erro({ tipo: 'abrir', comandaId: 'c1', mesaId: 'M1', cartao: null, nome: 'João', online }, situacao(), cliente)).toBeTruthy();
    expect(erro({ tipo: 'abrir', comandaId: 'c1', mesaId: null, cartao: null, nome: ' ', online }, situacao(), cliente)).toBe('O nome deve ter de 1 a 40 letras');
  });
});
