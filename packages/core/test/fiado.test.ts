import { describe, expect, it } from 'vitest';
import { comprasAPrazo, decidir, decidirCaixa, ErroComando, estadoComanda, resumoSessao, saldoFiado } from '../src';
import type { Autor, Comando, ComandoCaixa, Devedor, Evento, Pessoa, Situacao } from '../src';
import type { Contexto, Produto } from '../src/tipos';

const pessoa = (id: string, extra: Partial<Pessoa> = {}): Pessoa =>
  ({ id, lojaId: 'L1', nome: id, gerente: false, ativo: true, atualizadoEm: '', ...extra });
const caixa: Autor = { pessoa: pessoa('u1'), gerente: null, origem: 'caixa', aparelho: 'pc' };
const comGerente: Autor = { ...caixa, gerente: pessoa('g1', { gerente: true }) };

const lata: Produto = {
  id: 'lata', lojaId: 'L1', nome: 'Lata', categoria: 'Bebidas', precoCentavos: 500, codigo: null,
  faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '',
};

const joao: Devedor = { tipo: 'cliente', id: 'K1' };

/** Uma loja de mentira: grava os eventos em ordem e decide os comandos contra eles. */
function loja() {
  const eventos: Evento[] = [];
  let n = 0;
  let minuto = 0;
  const ctx = (): Contexto => ({
    lojaId: 'L1', aparelho: 'pc', novoId: () => `ev${++n}`,
    agora: `2026-11-29T10:${String(minuto++).padStart(2, '0')}:00Z`,
  });
  const sessao = () => {
    const ultima = [...eventos].reverse().find((e) => e.tipo === 'caixa_aberto');
    return ultima ? resumoSessao(eventos.filter((e) => e.sessaoId === ultima.sessaoId)) : null;
  };
  const situacao = (comandaId: string): Situacao => {
    const r = sessao();
    const daComanda = eventos.filter((e) => e.comandaId === comandaId);
    return {
      comandas: daComanda.length ? new Map([[comandaId, estadoComanda(daComanda)]]) : new Map(),
      abertasPorCartao: new Map(), mesas: new Map(), produtos: new Map([['lata', lata]]),
      sessaoAberta: r && !r.fechada ? r.sessaoId : null, itensImpressos: new Set(), itensExistentes: new Set(),
      regras: [], descontoMaximoPercentual: 0,
    };
  };
  const comando = (cmd: Comando, autor: Autor = caixa) => {
    eventos.push(...decidir(cmd, situacao(cmd.comandaId), autor, ctx()));
  };
  const doCaixa = (cmd: ComandoCaixa, autor: Autor = caixa) => {
    eventos.push(...decidirCaixa(cmd, sessao(), autor, ctx(), eventos));
  };
  /** abre a comanda e lança `latas` latas de R$ 5 */
  const consumir = (comandaId: string, latas: number) => {
    comando({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true });
    comando({ tipo: 'lancar', comandaId, loteId: `lote-${comandaId}`, itens: [
      { id: `i-${comandaId}`, produtoId: 'lata', quantidade: latas, escolhas: {}, observacao: '', escolhasCombo: null }] });
  };
  const pendurar = (comandaId: string, pagamentoId: string, valorCentavos: number, devedor: Devedor = joao, autor: Autor = caixa) =>
    comando({ tipo: 'pagar', comandaId, pagamentoId, forma: 'fiado', valorCentavos, recebidoCentavos: null, itens: [], devedor }, autor);
  const receber = (recebimentoId: string, valorCentavos: number, forma: 'dinheiro' | 'pix' = 'dinheiro', devedor: Devedor = joao) =>
    doCaixa({ tipo: 'receber_fiado', recebimentoId, devedor, valorCentavos, forma, observacao: '' });
  return { eventos, sessao, comando, doCaixa, consumir, pendurar, receber };
}

const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { expect(e).toBeInstanceOf(ErroComando); return (e as Error).message; }
  throw new Error('não lançou');
};

const aberta = () => {
  const l = loja();
  l.doCaixa({ tipo: 'abrir_caixa', sessaoId: 'S1', trocoCentavos: 10000 });
  return l;
};

describe('fiado: lançar, receber e estornar', () => {
  it('pagar R$ 50 em fiado para o cliente deixa saldo de 5000', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    expect(l.eventos.at(-1)).toMatchObject({ tipo: 'pagamento', forma: 'fiado', devedor: joao, valorCentavos: 5000 });
    expect(saldoFiado(l.eventos, joao)).toEqual({ lancadoCentavos: 5000, recebidoCentavos: 0, devidoCentavos: 5000 });
    expect(l.sessao()!.porForma.fiado).toBe(5000);
  });

  it('Review Focus 5: receber 2000 em dinheiro baixa o saldo e sobe o esperado em dinheiro', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    const antes = l.sessao()!.esperadoDinheiroCentavos;
    l.receber('R1', 2000);
    expect(l.eventos.at(-1)).toMatchObject({ tipo: 'fiado_recebido', recebimentoId: 'R1', devedor: joao, valorCentavos: 2000,
      forma: 'dinheiro', sessaoId: 'S1', comandaId: null });
    expect(saldoFiado(l.eventos, joao).devidoCentavos).toBe(3000);
    const r = l.sessao()!;
    expect(r.esperadoDinheiroCentavos).toBe(antes + 2000);
    expect(r.recebimentosFiadoPorForma).toEqual({ dinheiro: 2000, pix: 0, debito: 0, credito: 0 });
    // o recebimento não é venda: não entra em porForma
    expect(r.porForma.dinheiro).toBe(0);
  });

  it('recebimento em pix não mexe no dinheiro esperado', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    l.receber('R1', 1500, 'pix');
    expect(l.sessao()!.recebimentosFiadoPorForma.pix).toBe(1500);
    expect(l.sessao()!.esperadoDinheiroCentavos).toBe(10000);
  });

  it('receber mais que o devido', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    l.receber('R1', 2000);
    expect(erro(() => l.receber('R2', 4000))).toBe('Valor maior que o devido');
    expect(l.receber('R3', 3000)).toBeUndefined();
    expect(saldoFiado(l.eventos, joao).devidoCentavos).toBe(0);
    expect(erro(() => l.receber('R4', 1))).toBe('Valor maior que o devido');
  });

  it('Review Focus 2: estornar o recebimento (com gerente) devolve o saldo', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    l.receber('R1', 2000);
    const cmd: ComandoCaixa = { tipo: 'estornar_recebimento_fiado', recebimentoId: 'R1', motivo: 'errei' };
    expect(erro(() => l.doCaixa(cmd))).toBe('Precisa do PIN de um gerente');
    expect(erro(() => l.doCaixa({ ...cmd, motivo: ' ' }, comGerente))).toBe('Informe o motivo');
    l.doCaixa(cmd, comGerente);
    expect(l.eventos.at(-1)).toMatchObject({ tipo: 'fiado_recebimento_estornado', recebimentoId: 'R1', motivo: 'errei',
      gerenteId: 'g1', sessaoId: 'S1' });
    expect(saldoFiado(l.eventos, joao)).toEqual({ lancadoCentavos: 5000, recebidoCentavos: 0, devidoCentavos: 5000 });
    const r = l.sessao()!;
    expect(r.recebimentosFiadoPorForma.dinheiro).toBe(0);
    expect(r.esperadoDinheiroCentavos).toBe(10000);
    // não estorna duas vezes nem o que não existe
    expect(erro(() => l.doCaixa(cmd, comGerente))).toBe('Recebimento não encontrado');
    expect(erro(() => l.doCaixa({ ...cmd, recebimentoId: 'RX' }, comGerente))).toBe('Recebimento não encontrado');
  });

  it('estorno em outra sessão sai do caixa que estornou', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    l.receber('R1', 2000);
    l.doCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 12000 });
    l.doCaixa({ tipo: 'abrir_caixa', sessaoId: 'S2', trocoCentavos: 5000 });
    l.doCaixa({ tipo: 'estornar_recebimento_fiado', recebimentoId: 'R1', motivo: 'errei' }, comGerente);
    expect(l.sessao()!.recebimentosFiadoPorForma.dinheiro).toBe(-2000);
    expect(l.sessao()!.esperadoDinheiroCentavos).toBe(3000);
    expect(resumoSessao(l.eventos.filter((e) => e.sessaoId === 'S1')).recebimentosFiadoPorForma.dinheiro).toBe(2000);
    expect(saldoFiado(l.eventos, joao).devidoCentavos).toBe(5000);
  });

  it('Review Focus 3: estornar o pagamento a prazo da comanda tira a dívida', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    l.comando({ tipo: 'estornar', comandaId: 'C1', pagamentoId: 'P1', motivo: 'era pix' });
    expect(saldoFiado(l.eventos, joao)).toEqual({ lancadoCentavos: 0, recebidoCentavos: 0, devidoCentavos: 0 });
    expect(comprasAPrazo(l.eventos, joao)).toEqual([]);
    expect(l.sessao()!.porForma.fiado).toBe(0);
    expect(erro(() => l.receber('R1', 100))).toBe('Valor maior que o devido');
  });

  it('receber: caixa aberto, valor, forma e devedor', () => {
    const l = loja();
    expect(erro(() => l.receber('R1', 100))).toBe('Abra o caixa primeiro');
    expect(erro(() => l.doCaixa({ tipo: 'estornar_recebimento_fiado', recebimentoId: 'R1', motivo: 'x' }, comGerente)))
      .toBe('Abra o caixa primeiro');
    l.doCaixa({ tipo: 'abrir_caixa', sessaoId: 'S1', trocoCentavos: 0 });
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    for (const v of [0, -1, 1.5]) expect(erro(() => l.receber('R1', v))).toBe('Valor inválido');
    expect(erro(() => l.doCaixa({ tipo: 'receber_fiado', recebimentoId: 'R1', devedor: joao, valorCentavos: 100,
      forma: 'fiado' as 'pix', observacao: '' }))).toBe('Forma de pagamento inválida');
    expect(erro(() => l.doCaixa({ tipo: 'receber_fiado', recebimentoId: 'R1', devedor: undefined as unknown as Devedor,
      valorCentavos: 100, forma: 'pix', observacao: '' }))).toBe('Escolha para quem fica a conta');
    expect(erro(() => l.doCaixa({ tipo: 'receber_fiado', recebimentoId: 'R1', devedor: joao, valorCentavos: 100,
      forma: 'pix', observacao: '' }, { ...caixa, origem: 'celular' }))).toBe('Só o caixa pode fazer isso');
    // a loja não deve nada
    expect(erro(() => l.receber('R1', 100, 'pix', { tipo: 'loja', id: null }))).toBe('Valor maior que o devido');
  });

  it('a observação vai no evento', () => {
    const l = aberta();
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 5000);
    l.doCaixa({ tipo: 'receber_fiado', recebimentoId: 'R1', devedor: joao, valorCentavos: 100, forma: 'pix', observacao: 'adiantou' });
    expect(l.eventos.at(-1)).toMatchObject({ observacao: 'adiantou' });
  });
});

describe('fiado: para quem fica a conta', () => {
  it('cliente e equipe com o mesmo id são devedores diferentes', () => {
    const l = aberta();
    const equipe: Devedor = { tipo: 'equipe', id: 'K1' };
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 1000);
    l.pendurar('C1', 'P2', 700, equipe);
    expect(saldoFiado(l.eventos, joao).devidoCentavos).toBe(1000);
    expect(saldoFiado(l.eventos, equipe).devidoCentavos).toBe(700);
    expect(saldoFiado(l.eventos, { tipo: 'cliente', id: 'K2' }).devidoCentavos).toBe(0);
  });

  it('consumo da loja não vira dívida, mas aparece no fiado da sessão', () => {
    const l = aberta();
    const daLoja: Devedor = { tipo: 'loja', id: null };
    l.consumir('C1', 10);
    l.pendurar('C1', 'P1', 2000, daLoja, comGerente);
    expect(l.eventos.at(-1)).toMatchObject({ devedor: daLoja });
    expect(saldoFiado(l.eventos, daLoja)).toEqual({ lancadoCentavos: 0, recebidoCentavos: 0, devidoCentavos: 0 });
    expect(comprasAPrazo(l.eventos, daLoja)).toEqual([]);
    expect(l.sessao()!.porForma.fiado).toBe(2000);
  });

  it('pagamento antigo sem devedor não conta para ninguém', () => {
    const antigo = { id: 'x', lojaId: 'L1', comandaId: 'C1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc',
      criadoEm: '2026-01-01T00:00:00Z', tipo: 'pagamento', pagamentoId: 'P0', forma: 'fiado', valorCentavos: 900,
      recebidoCentavos: null, itens: [] } as Evento;
    expect(saldoFiado([antigo], joao).devidoCentavos).toBe(0);
    expect(comprasAPrazo([antigo], joao)).toEqual([]);
  });
});

describe('comprasAPrazo', () => {
  it('os recebimentos abatem as compras mais antigas primeiro', () => {
    const l = aberta();
    l.consumir('C1', 4);
    l.pendurar('C1', 'P1', 2000);
    l.consumir('C2', 6);
    l.pendurar('C2', 'P2', 3000);
    l.receber('R1', 2500);
    const compras = comprasAPrazo(l.eventos, joao);
    expect(compras).toEqual([
      { comandaId: 'C1', em: expect.any(String), valorCentavos: 2000, quitadoCentavos: 2000 },
      { comandaId: 'C2', em: expect.any(String), valorCentavos: 3000, quitadoCentavos: 500 },
    ]);
    expect(compras[0]!.em < compras[1]!.em).toBe(true);
    // recebimento estornado deixa de abater
    l.doCaixa({ tipo: 'estornar_recebimento_fiado', recebimentoId: 'R1', motivo: 'errei' }, comGerente);
    expect(comprasAPrazo(l.eventos, joao).map((c) => c.quitadoCentavos)).toEqual([0, 0]);
  });

  it('ordena pela data mesmo se os eventos chegarem fora de ordem', () => {
    const base = { lojaId: 'L1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc', tipo: 'pagamento', forma: 'fiado',
      recebidoCentavos: null, itens: [], devedor: joao };
    const novo = { ...base, id: 'a', comandaId: 'C2', criadoEm: '2026-11-29T12:00:00Z', pagamentoId: 'P2', valorCentavos: 300 } as Evento;
    const velho = { ...base, id: 'b', comandaId: 'C1', criadoEm: '2026-11-28T12:00:00Z', pagamentoId: 'P1', valorCentavos: 200 } as Evento;
    const recebido = { id: 'c', lojaId: 'L1', comandaId: null, sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc',
      criadoEm: '2026-11-29T13:00:00Z', tipo: 'fiado_recebido', recebimentoId: 'R1', devedor: joao, valorCentavos: 250,
      forma: 'pix', observacao: '' } as Evento;
    expect(comprasAPrazo([novo, velho, recebido], joao).map((c) => [c.comandaId, c.quitadoCentavos]))
      .toEqual([['C1', 200], ['C2', 50]]);
  });
});
