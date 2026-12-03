// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Conta, EstadoComanda, ItemComanda, LinhaConta, Pessoa, Produto, RegraLeveN, UnidadeAberta } from '@origem/core';
import { ComandaView, textoRegras } from '../src/ComandaView';

afterEach(cleanup);

const produto = (id: string, nome: string, precoCentavos: number): Produto => ({
  id, lojaId: 'origem', nome, categoria: 'Cervejas', precoCentavos, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: '',
});
const lata = produto('lata', 'Lata', 1000);
const item = (id: string, quantidade: number, o: Partial<ItemComanda> = {}): ItemComanda => ({
  id, produtoId: 'lata', quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: 1000, promocao: null, combo: null, acrescimoCentavos: 0 },
  pessoaId: 'p1', lancadoEm: '2026-12-01T20:00:00Z', cancelado: false, origemIds: [], pagas: [],
  reducoes: Array.from({ length: quantidade }, () => []), ...o,
});
const comanda = (itens: ItemComanda[], o: Partial<EstadoComanda> = {}): EstadoComanda => ({
  id: 'c1', mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '2026-12-01T19:30:00Z', abertaPor: 'p1',
  fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [], ...o,
});
const un = (precoCentavos: number, regra: string, o: Partial<UnidadeAberta> = {}): UnidadeAberta => ({ precoCentavos, reducaoCentavos: 0, regra, ...o });
const linha = (itemId: string, unidades: UnidadeAberta[]): LinhaConta => {
  const total = unidades.reduce((t, u) => t + u.precoCentavos - u.reducaoCentavos, 0);
  return { itemId, quantidadeAberta: unidades.length, unidades, totalAbertoCentavos: total, totalPagoPorItemCentavos: 0,
    precoUnitarioCentavos: unidades[0] ? unidades[0].precoCentavos - unidades[0].reducaoCentavos : 0 };
};
const conta = (linhas: LinhaConta[]): Conta => {
  const total = linhas.reduce((t, l) => t + l.totalAbertoCentavos, 0);
  return { grupos: [], linhas, totalCentavos: total, pagoCentavos: 0, restanteCentavos: total, creditoCentavos: 0,
    descontoCentavos: linhas.flatMap((l) => l.unidades).reduce((t, u) => t + u.reducaoCentavos, 0) };
};
const regra: RegraLeveN = {
  id: 'r1', lojaId: 'origem', nome: 'Cervejas', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2500,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '',
};
const pessoas = new Map<string, Pessoa>([['p1', { id: 'p1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '' }]]);
const produtos = new Map([['lata', lata]]);
const leve = (preco: number) => un(preco, 'Leve N: Cervejas', { regraId: 'r1', grupoId: 'g1' });

describe('textoRegras', () => {
  it('uma regra só: o rótulo; Normal e Combo não aparecem', () => {
    expect(textoRegras([un(1000, 'Normal'), un(1000, 'Normal')])).toBe('');
    expect(textoRegras([un(4000, 'Combo')])).toBe('');
    expect(textoRegras([un(800, 'Promoção'), un(800, 'Promoção')])).toBe('Promoção');
    expect(textoRegras([leve(833), leve(833), leve(834)], [regra])).toBe('Leve 3 por R$ 25');
    // sem a regra (apagada ou não carregada), o texto do motor
    expect(textoRegras([leve(833), leve(833), leve(834)])).toBe('Leve N: Cervejas');
  });
  it('regras diferentes na mesma linha: quantas unidades em cada, com o preço bruto por unidade quando é um só', () => {
    expect(textoRegras([leve(833), leve(833), leve(834), un(1000, 'Normal')], [regra]))
      .toBe('3× Leve 3 por R$ 25 · 1× R$ 10,00 Normal');
    expect(textoRegras([un(900, 'Atacado 6+'), un(1000, 'Normal', { reducaoCentavos: 100 })]))
      .toBe('1× R$ 9,00 Atacado 6+ · 1× R$ 10,00 Normal');
  });
});

describe('ComandaView: regras e descontos', () => {
  const itens = [item('i1', 4, { reducoes: [[], [], [], [{ descontoId: 'D1', centavos: 200 }]] })];
  const estado = comanda(itens, { descontos: [{ id: 'D1', alvo: 'conta', itemId: null, motivo: 'cliente fiel' }] });
  const c = conta([linha('i1', [leve(833), leve(833), leve(834), un(1000, 'Normal', { reducaoCentavos: 200 })])]);

  it('mostra a regra da linha e a linha de desconto com o motivo', () => {
    render(<ComandaView estado={estado} conta={c} produtos={produtos} pessoas={pessoas} acoes={{}} regras={[regra]} />);
    expect(screen.getByText('3× Leve 3 por R$ 25 · 1× R$ 10,00 Normal')).toBeTruthy();
    const descontos = screen.getByRole('list', { name: 'Descontos' });
    expect(descontos.textContent).toContain('Desconto: cliente fiel');
    expect(descontos.textContent).toContain('−R$ 2,00');
    // sem a ação, não há botão de remover
    expect(within(descontos).queryByRole('button')).toBeNull();
  });

  it('a linha mostra o bruto e o desconto subtrai: Σ linhas − Σ descontos = Total', () => {
    const { container } = render(<ComandaView estado={estado} conta={c} produtos={produtos} pessoas={pessoas} acoes={{}} regras={[regra]} />);
    const centavos = (t: string | null) => Number((t ?? '').replace(/[^\d]/g, ''));
    const linhas = [...container.querySelectorAll('ul:not(.descontos) .total-linha')].map((e) => centavos(e.textContent));
    const descontos = [...container.querySelectorAll('ul.descontos .total-linha')].map((e) => centavos(e.textContent));
    expect(linhas).toEqual([3500]); // 2500 do grupo + 1000 da avulsa, antes do desconto
    expect(descontos).toEqual([200]);
    expect(linhas.reduce((t, v) => t + v, 0) - descontos.reduce((t, v) => t + v, 0)).toBe(c.totalCentavos);
    expect(screen.getByText(/^Total:/).textContent).toBe('Total: R$ 33,00');
  });

  it('botão remover chama removerDesconto com o id', async () => {
    const u = userEvent.setup();
    const removerDesconto = vi.fn();
    render(<ComandaView estado={estado} conta={c} produtos={produtos} pessoas={pessoas} acoes={{ removerDesconto }} />);
    await u.click(screen.getByRole('button', { name: 'Remover desconto: cliente fiel' }));
    expect(removerDesconto).toHaveBeenCalledWith('D1');
  });

  it('desconto só em unidades pagas aparece, mas sem remover', () => {
    const pago = comanda([item('i1', 1, { pagas: [{ quantidade: 1, precoUnitarioCentavos: 800, pagamentoId: 'P1' }],
      reducoes: [[{ descontoId: 'D1', centavos: 200 }]] })], { descontos: [{ id: 'D1', alvo: 'conta', itemId: null, motivo: 'cliente fiel' }] });
    render(<ComandaView estado={pago} conta={conta([linha('i1', [])])} produtos={produtos} pessoas={pessoas} acoes={{ removerDesconto: () => {} }} />);
    expect(screen.getByRole('list', { name: 'Descontos' }).textContent).toContain('cliente fiel');
    expect(screen.queryByRole('button', { name: /Remover desconto/ })).toBeNull();
  });

  it('sem desconto, sem lista de descontos', () => {
    render(<ComandaView estado={comanda([item('i1', 1)])} conta={conta([linha('i1', [un(1000, 'Normal')])])} produtos={produtos} pessoas={pessoas} acoes={{}} />);
    expect(screen.queryByRole('list', { name: 'Descontos' })).toBeNull();
  });
});

describe('ComandaView: "sem X"', () => {
  it('a linha mostra "sem <nome>" com os nomes dos insumos (o id, sem o nome)', () => {
    const estado = comanda([item('i1', 1, { removidos: ['acucar', 'gelo'] }), item('i2', 1)]);
    const c = conta([linha('i1', [un(1000, 'Normal')]), linha('i2', [un(1000, 'Normal')])]);
    const { container } = render(<ComandaView estado={estado} conta={c} produtos={produtos} pessoas={pessoas} acoes={{}}
      nomesInsumos={new Map([['acucar', 'Açúcar']])} />);
    const linhas = [...container.querySelectorAll('.comanda-view > ul > li')].map((l) => l.textContent ?? '');
    expect(linhas[0]).toContain('1x Lata (sem Açúcar, sem gelo)');
    expect(linhas[1]).not.toContain('sem');
  });
});

describe('ComandaView: sabores da combinação', () => {
  it('a linha mostra "½ Batata + ½ Calabresa"; unidades diferentes saem uma a uma', () => {
    const meio = { ...produto('meio', 'Meio a meio', 0), ficha: { fixos: [], grupos: [],
      combinacao: { categorias: ['Porções'], partes: 2 as const, preco: 'mais_cara' as const, utensilios: [] } } };
    const ps = new Map([['lata', lata], ['meio', meio], ['batata', produto('batata', 'Batata', 3000)],
      ['calabresa', produto('calabresa', 'Calabresa', 3500)], ['frango', produto('frango', 'Frango', 3200)]]);
    const estado = comanda([
      item('i1', 1, { produtoId: 'meio', sabores: ['batata', 'calabresa'] }),
      item('i2', 2, { produtoId: 'meio', sabores: ['batata', 'calabresa', 'batata', 'calabresa'] }),
      item('i3', 2, { produtoId: 'meio', sabores: ['batata', 'calabresa', 'frango', 'batata'] }),
    ]);
    const c = conta([linha('i1', [un(3500, 'Normal')]), linha('i2', [un(3500, 'Normal'), un(3500, 'Normal')]),
      linha('i3', [un(3500, 'Normal'), un(3200, 'Normal')])]);
    const { container } = render(<ComandaView estado={estado} conta={c} produtos={ps} pessoas={pessoas} acoes={{}} />);
    const linhas = [...container.querySelectorAll('.comanda-view > ul > li')].map((l) => l.textContent ?? '');
    expect(linhas[0]).toContain('1x Meio a meio (½ Batata + ½ Calabresa)');
    expect(linhas[1]).toContain('2x Meio a meio (½ Batata + ½ Calabresa)');
    expect(linhas[2]).toContain('2x Meio a meio (½ Batata + ½ Calabresa · ½ Frango + ½ Batata)');
  });
});

describe('ComandaView: item por quilo', () => {
  it('a linha mostra "0,679 kg × R$ 59,90/kg" pelo retrato', () => {
    const picanha = { ...produto('picanha', 'Picanha', 5990), ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } };
    const ps = new Map([['lata', lata], ['picanha', picanha]]);
    const estado = comanda([item('i1', 1, { produtoId: 'picanha', pesoGramas: 679,
      retrato: { precoBaseCentavos: 5990, promocao: null, combo: null, acrescimoCentavos: 0, precosBasePorUnidadeCentavos: [4067] } })]);
    const c = conta([linha('i1', [un(4067, 'Normal')])]);
    const { container } = render(<ComandaView estado={estado} conta={c} produtos={ps} pessoas={pessoas} acoes={{}} />);
    const linhas = [...container.querySelectorAll('.comanda-view > ul > li')].map((l) => l.textContent ?? '');
    expect(linhas[0]).toContain('1x Picanha (0,679 kg × R$ 59,90/kg)');
  });
});
