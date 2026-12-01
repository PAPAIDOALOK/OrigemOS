import { describe, expect, it } from 'vitest';
import { estadoComanda, nomeComanda } from '../src/comanda';
import type { Evento } from '../src/comanda';

let n = 0;
const base = (comandaId: string | null, extra: Record<string, unknown> = {}) => ({
  id: `e${++n}`, lojaId: 'L1', comandaId, sessaoId: 'S1', pessoaId: 'u1', aparelho: 'a1',
  criadoEm: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`, ...extra,
});
const ev = (comandaId: string | null, corpo: object, extra: Record<string, unknown> = {}) =>
  ({ ...base(comandaId, extra), ...corpo }) as Evento;
const retrato = { precoBaseCentavos: 1000, promocao: null, combo: null, acrescimoCentavos: 0 };
const item = (id: string, qtd = 1) => ({ id, produtoId: 'p1', quantidade: qtd, escolhas: { A: ['x'] }, observacao: 'obs', escolhasCombo: null, retrato });
const FECHO = { linhasFinais: [], totalCentavos: 0 };
const abre = (id = 'C1') => ev(id, { tipo: 'comanda_aberta', mesaId: null, cartao: 7 });

describe('estadoComanda', () => {
  it('abre por cartão', () => {
    const s = estadoComanda([abre()]);
    expect(s).toMatchObject({ id: 'C1', cartao: 7, mesaId: null, balcao: false, situacao: 'aberta', abertaPor: 'u1', itens: [], pagamentos: [] });
  });

  it('lança dois itens e cancela um (cancelado=true, continua na lista)', () => {
    const s = estadoComanda([abre(),
      ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1'), item('i2')] }),
      ev('C1', { tipo: 'item_cancelado', itemId: 'i1', motivo: 'erro', gerenteId: null })]);
    expect(s.itens.map((i) => [i.id, i.cancelado])).toEqual([['i1', true], ['i2', false]]);
  });

  it('transferir 2 de 5 sai como novo item com novoItemId na comanda destino e deixa 3 na origem', () => {
    const lanc = ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1', 5)] });
    const transf = ev('C1', { tipo: 'itens_transferidos', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 2, novoItemId: 'n1', item: { ...item('i1', 5), reducoes: [[{ descontoId: 'D1', centavos: 100 }], [{ descontoId: 'D1', centavos: 200 }]], pessoaId: 'u1', lancadoEm: '2026-01-01T00:00:01Z', origemIds: [] } }] });
    const copiaDestino = { ...transf, comandaId: 'C2' } as Evento;
    const origem = estadoComanda([abre(), lanc, transf]);
    expect(origem.itens).toMatchObject([{ id: 'i1', quantidade: 3 }]);
    const destino = estadoComanda([abre('C2'), copiaDestino]);
    expect(destino.itens).toMatchObject([{ id: 'n1', quantidade: 2, produtoId: 'p1', escolhas: { A: ['x'] }, observacao: 'obs', pessoaId: 'u1', cancelado: false, lancadoEm: '2026-01-01T00:00:01Z' }]);
    expect(destino.itens).toHaveLength(1);
  });

  it('pagamento por itens marca pagas com o preço congelado; estorno marca estornado=true e libera as pagas', () => {
    const antes = [abre(), ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1', 2)] }),
      ev('C1', { tipo: 'pagamento', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 3000, recebidoCentavos: null,
        itens: [{ itemId: 'i1', quantidade: 1, precoUnitarioCentavos: 3000 }] })];
    const s = estadoComanda(antes);
    expect(s.itens[0]?.pagas).toEqual([{ quantidade: 1, precoUnitarioCentavos: 3000, pagamentoId: 'pg1' }]);
    expect(s.pagamentos[0]).toMatchObject({ id: 'pg1', forma: 'pix', estornado: false, sessaoId: 'S1' });
    const e = estadoComanda([...antes, ev('C1', { tipo: 'pagamento_estornado', pagamentoId: 'pg1', motivo: 'x' })]);
    expect(e.pagamentos[0]?.estornado).toBe(true);
    expect(e.itens[0]?.pagas).toEqual([]);
  });

  it('fechada, reaberta, aberta', () => {
    const f = estadoComanda([abre(), ev('C1', { tipo: 'comanda_fechada', ...FECHO }, { sessaoId: 'S9' })]);
    expect(f).toMatchObject({ situacao: 'fechada', fechadaNaSessao: 'S9' });
    const r = estadoComanda([abre(), ev('C1', { tipo: 'comanda_fechada', ...FECHO }), ev('C1', { tipo: 'comanda_reaberta', motivo: 'm', gerenteId: 'g' })]);
    expect(r).toMatchObject({ situacao: 'aberta', fechadaNaSessao: null });
  });

  it('desconto aplicado e removido atualizam as reduções por unidade', () => {
    const lanc = ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1', 3)] });
    const desc = ev('C1', { tipo: 'desconto_aplicado', descontoId: 'D1', alvo: 'conta', itemId: null, motivo: 'cortesia', gerenteId: null,
      reducoes: [{ itemId: 'i1', centavosPorUnidade: [100, 0, 50] }] });
    const s = estadoComanda([abre(), lanc, desc]);
    expect(s.itens[0]?.reducoes).toEqual([[{ descontoId: 'D1', centavos: 100 }], [], [{ descontoId: 'D1', centavos: 50 }]]);
    const r = estadoComanda([abre(), lanc, desc, ev('C1', { tipo: 'desconto_removido', descontoId: 'D1', motivo: 'engano' })]);
    expect(r.itens[0]?.reducoes).toEqual([[], [], []]);
  });

  it('transferir as 2 abertas de 4 unidades (2 pagas) leva as reduções das abertas', () => {
    const lanc = ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1', 4)] });
    const pago = ev('C1', { tipo: 'pagamento', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 2000, recebidoCentavos: null,
      itens: [{ itemId: 'i1', quantidade: 2, precoUnitarioCentavos: 1000 }] });
    const desc = ev('C1', { tipo: 'desconto_aplicado', descontoId: 'D1', alvo: 'item', itemId: 'i1', motivo: 'm', gerenteId: null,
      reducoes: [{ itemId: 'i1', centavosPorUnidade: [10, 20] }] });
    const origem0 = estadoComanda([abre(), lanc, pago, desc]);
    expect(origem0.itens[0]?.reducoes.map((u) => u[0]?.centavos)).toEqual([undefined, undefined, 10, 20]);
    const snap = { ...item('i1', 2), reducoes: origem0.itens[0]!.reducoes.slice(-2), pessoaId: 'u1', lancadoEm: '2026-01-01T00:00:01Z', origemIds: [] };
    const transf = ev('C1', { tipo: 'itens_transferidos', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 2, novoItemId: 'n1', item: snap }] });
    const origem = estadoComanda([abre(), lanc, pago, desc, transf]);
    expect(origem.itens[0]).toMatchObject({ quantidade: 2, reducoes: [[], []] });
    const destino = estadoComanda([abre('C2'), { ...transf, comandaId: 'C2' } as Evento]);
    expect(destino.itens[0]).toMatchObject({ id: 'n1', quantidade: 2, escolhasCombo: null, retrato });
    expect(destino.itens[0]?.reducoes.map((u) => u[0]?.centavos)).toEqual([10, 20]);
  });

  it('eventos antigos (sem retrato, reduções nem linhasFinais) reduzem sem lançar', () => {
    const { retrato: _r, escolhasCombo: _e, ...antigo } = item('i1', 3);
    const lanc = ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [antigo] });
    const { retrato: _r2, escolhasCombo: _e2, ...antigoSnap } = item('i1', 1);
    const transf = ev('C1', { tipo: 'itens_transferidos', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'n1',
      item: { ...antigoSnap, pessoaId: 'u1', lancadoEm: '', origemIds: [] } }] });
    const desc = ev('C2', { tipo: 'desconto_aplicado', descontoId: 'D1', alvo: 'conta', itemId: null, motivo: 'm', gerenteId: null,
      reducoes: [{ itemId: 'n1', centavosPorUnidade: [50] }] });
    const fecha = ev('C1', { tipo: 'comanda_fechada' });
    const origem = estadoComanda([abre(), lanc, transf, fecha]);
    expect(origem.itens[0]).toMatchObject({ quantidade: 2, escolhasCombo: null, reducoes: [[], []] });
    expect(origem.final).toBeNull();
    const destino = estadoComanda([abre('C2'), { ...transf, comandaId: 'C2' } as Evento, desc]);
    expect(destino.itens[0]?.reducoes).toEqual([[{ descontoId: 'D1', centavos: 50 }]]);
  });

  it('fechamento grava final lido dos valores gravados; reabertura limpa', () => {
    const linhasFinais = [{ itemId: 'i1', unidades: [{ precoCentavos: 900, regra: 'leve_n' }, { precoCentavos: 1000, regra: 'normal' }] }];
    const f = estadoComanda([abre(), ev('C1', { tipo: 'comanda_fechada', linhasFinais, totalCentavos: 1900 })]);
    expect(f.final).toEqual({ linhas: linhasFinais, totalCentavos: 1900 });
    const r = estadoComanda([abre(), ev('C1', { tipo: 'comanda_fechada', linhasFinais, totalCentavos: 1900 }),
      ev('C1', { tipo: 'comanda_reaberta', motivo: 'm', gerenteId: 'g' })]);
    expect(r.final).toBeNull();
    expect(estadoComanda([abre()]).final).toBeNull();
  });

  it('cancelada marca todos os itens como cancelados', () => {
    const s = estadoComanda([abre(), ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1')] }),
      ev('C1', { tipo: 'comanda_cancelada', motivo: 'm', gerenteId: 'g' })]);
    expect(s.situacao).toBe('cancelada');
    expect(s.itens[0]?.cancelado).toBe(true);
  });

  it('ignora eventos de outra comanda e aplica troca de mesa', () => {
    const s = estadoComanda([abre(), ev('C9', { tipo: 'comanda_fechada', ...FECHO }), ev('C1', { tipo: 'mesa_trocada', mesaId: 'M2' })]);
    expect(s).toMatchObject({ situacao: 'aberta', mesaId: 'M2' });
  });
});

describe('origemIds', () => {
  it('acumula o id de origem a cada transferência', () => {
    const base = { lojaId: 'L1', sessaoId: null, pessoaId: 'u1', aparelho: 'pc', criadoEm: '2026-01-01T00:00:00Z' };
    const ab = (c: string): Evento => ({ ...base, id: 'a' + c, comandaId: c, tipo: 'comanda_aberta', mesaId: null, cartao: 1 });
    const lanc: Evento = { ...base, id: 'l', comandaId: 'C1', tipo: 'itens_lancados', loteId: 'L',
      itens: [{ id: 'i1', produtoId: 'p', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null, retrato }] };
    const c1 = estadoComanda([ab('C1'), lanc]);
    expect(c1.itens[0]?.origemIds).toEqual([]);
    const t1: Evento = { ...base, id: 't1', comandaId: 'C2', tipo: 'itens_transferidos', paraComandaId: 'C2',
      itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'n1', item: { id: 'i1', produtoId: 'p', quantidade: 1, escolhas: {},
        observacao: '', escolhasCombo: null, retrato, reducoes: [[]], pessoaId: 'u1', lancadoEm: '', origemIds: [] } }] };
    const c2 = estadoComanda([ab('C2'), t1]);
    expect(c2.itens[0]).toMatchObject({ id: 'n1', origemIds: ['i1'] });
    const t2: Evento = { ...base, id: 't2', comandaId: 'C3', tipo: 'itens_transferidos', paraComandaId: 'C3',
      itens: [{ itemId: 'n1', quantidade: 1, novoItemId: 'n2', item: { id: 'n1', produtoId: 'p', quantidade: 1, escolhas: {},
        observacao: '', escolhasCombo: null, retrato, reducoes: [[]], pessoaId: 'u1', lancadoEm: '', origemIds: ['i1'] } }] };
    expect(estadoComanda([ab('C3'), t2]).itens[0]).toMatchObject({ id: 'n2', origemIds: ['i1', 'n1'] });
  });
});

describe('reduções das unidades pagas', () => {
  const lanc = () => ev('C1', { tipo: 'itens_lancados', loteId: 'L', itens: [item('i1', 3)] });
  const pagar = (id: string, preco: number) => ev('C1', { tipo: 'pagamento', pagamentoId: id, forma: 'pix', valorCentavos: preco,
    recebidoCentavos: null, itens: [{ itemId: 'i1', quantidade: 1, precoUnitarioCentavos: preco }] });
  const desc = (porUnidade: number[]) => ev('C1', { tipo: 'desconto_aplicado', descontoId: 'D1', alvo: 'conta', itemId: null, motivo: 'm',
    gerenteId: null, reducoes: [{ itemId: 'i1', centavosPorUnidade: porUnidade }] });
  const soma = (s: ReturnType<typeof estadoComanda>) => s.itens[0]!.reducoes.map((u) => u.reduce((t, r) => t + r.centavos, 0));
  it('desconto removido tira só das unidades abertas; a paga fica com o seu', () => {
    const s = estadoComanda([abre(), lanc(), desc([100, 100, 100]), pagar('pg1', 900),
      ev('C1', { tipo: 'desconto_removido', descontoId: 'D1', motivo: 'x' })]);
    expect(soma(s)).toEqual([100, 0, 0]);
  });
  it('estorno tira as unidades do pagamento do bloco pago e as põe na frente das abertas, com as reduções', () => {
    const s = estadoComanda([abre(), lanc(), pagar('pg1', 1000), desc([100, 100]), pagar('pg2', 900),
      ev('C1', { tipo: 'pagamento_estornado', pagamentoId: 'pg1', motivo: 'x' })]);
    expect(s.itens[0]!.pagas).toMatchObject([{ pagamentoId: 'pg2', precoUnitarioCentavos: 900 }]);
    expect(soma(s)).toEqual([100, 0, 100]);
  });
  it('estorno de pagamento agregado (várias unidades numa entrada) move todas', () => {
    const agregado = ev('C1', { tipo: 'pagamento', pagamentoId: 'pg1', forma: 'pix', valorCentavos: 1800, recebidoCentavos: null,
      itens: [{ itemId: 'i1', quantidade: 2, precoUnitarioCentavos: 900 }] });
    const s = estadoComanda([abre(), lanc(), desc([100, 100, 50]), agregado, pagar('pg2', 950),
      ev('C1', { tipo: 'pagamento_estornado', pagamentoId: 'pg1', motivo: 'x' })]);
    expect(soma(s)).toEqual([50, 100, 100]);
  });
});

describe('nomeComanda', () => {
  const mesa = (id: string, numero: number, nome: string | null) => ({ id, lojaId: 'L1', numero, nome, ativo: true, atualizadoEm: '' });
  const mesas = [mesa('M1', 3, null), mesa('M2', 5, 'Varanda')];
  it('mesa, mesa com nome, cartão e balcão', () => {
    expect(nomeComanda(estadoComanda([ev('A', { tipo: 'comanda_aberta', mesaId: 'M1', cartao: 12 })]), mesas)).toBe('Mesa 3 · Cartão 12');
    expect(nomeComanda(estadoComanda([ev('B', { tipo: 'comanda_aberta', mesaId: 'M2', cartao: null })]), mesas)).toBe('Mesa 5 (Varanda)');
    expect(nomeComanda(estadoComanda([abre('C')]), mesas)).toBe('Cartão 7');
    expect(nomeComanda(estadoComanda([ev('D', { tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true })]), mesas)).toBe('Balcão');
  });
});

describe('comanda por nome', () => {
  const mesa = (id: string, numero: number, nome: string | null) => ({ id, lojaId: 'L1', numero, nome, ativo: true, atualizadoEm: '' });
  const porNome = (id: string, nome: string, numero: number, extra: object = {}) =>
    ev(id, { tipo: 'comanda_aberta', mesaId: null, cartao: null, nome, numero, ...extra });
  it('abre com nome e número; renomear troca o nome e mantém o número', () => {
    const s = estadoComanda([porNome('N1', 'walter', 24), ev('N1', { tipo: 'comanda_renomeada', nome: 'walter cavalo' })]);
    expect(s).toMatchObject({ nome: 'walter cavalo', numeroNome: 24, mesaId: null, cartao: null });
  });
  it('comanda antiga (sem nome) fica com nome e número nulos', () => {
    expect(estadoComanda([abre()])).toMatchObject({ nome: null, numeroNome: null, contaPedidaEm: null });
  });
  it('conta pedida guarda o instante do último pedido', () => {
    const pedida = ev('C1', { tipo: 'conta_pedida' });
    expect(estadoComanda([abre(), pedida]).contaPedidaEm).toBe(pedida.criadoEm);
  });
  it('nomeComanda mostra o nome; com mesa, "Mesa 3 · walter"', () => {
    const mesas = [mesa('M1', 3, null)];
    expect(nomeComanda(estadoComanda([porNome('N1', 'walter cavalo', 1)]), mesas)).toBe('walter cavalo');
    expect(nomeComanda(estadoComanda([porNome('N2', 'walter', 2, { mesaId: 'M1' })]), mesas)).toBe('Mesa 3 · walter');
  });
});
