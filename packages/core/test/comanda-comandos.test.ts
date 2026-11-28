import { describe, expect, it } from 'vitest';
import { decidir, ErroComando, estadoComanda, formatarReais, ErroEscolha } from '../src';
import type { Autor, Comando, EstadoComanda, Evento, ItemComanda, Pessoa, Situacao } from '../src';
import type { Contexto, Produto } from '../src/tipos';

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
  fechadaNaSessao: null, itens, pagamentos: [], final: null, ...extra,
});
const pg = (id: string, valorCentavos: number, estornado = false) =>
  ({ id, forma: 'pix' as const, valorCentavos, recebidoCentavos: null, estornado, sessaoId: 'S1' });

const situacao = (comandas: EstadoComanda[] = [], extra: Partial<Situacao> = {}): Situacao => ({
  comandas: new Map(comandas.map((c) => [c.id, c])), abertasPorCartao: new Map(),
  mesas: new Map([['M1', { id: 'M1', lojaId: 'L1', numero: 1, nome: null, ativo: true, atualizadoEm: '' }]]),
  produtos: new Map([['lata', lata], ['copao', copao]]), sessaoAberta: 'S1', itensImpressos: new Set(), itensExistentes: new Set(), ...extra,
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
    expect(erro({ tipo: 'abrir', comandaId: 'C1', mesaId: null, cartao: null }, situacao())).toBe('Informe a mesa ou o cartão');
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
  it('só dinheiro, pix, débito e crédito (fiado fica para a parte 3)', () => {
    for (const forma of ['fiado', 'cheque', '']) {
      expect(erro(pagar({ forma: forma as 'pix' }), s())).toBe('Forma de pagamento inválida');
    }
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
    expect(e).toMatchObject({ valorCentavos: 900, itens: [{ itemId: 'i2', quantidade: 2, precoUnitarioCentavos: 450 }] });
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
        { precoCentavos: 400, regra: 'pago' }, { precoCentavos: 500, regra: 'normal' }, { precoCentavos: 500, regra: 'normal' }] }],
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
