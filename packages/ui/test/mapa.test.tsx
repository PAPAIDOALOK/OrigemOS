// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Conta, EstadoComanda, ItemComanda, Mesa, Pessoa, Produto } from '@origem/core';
import { ComandaView } from '../src/ComandaView';
import { MapaMesas } from '../src/MapaMesas';

afterEach(cleanup);

const agora = Date.parse('2026-11-28T20:00:00Z');
const mesa = (id: string, numero: number, nome: string | null = null): Mesa => ({ id, lojaId: 'origem', numero, nome, ativo: true, atualizadoEm: '' });
const comanda = (id: string, o: Partial<EstadoComanda>): EstadoComanda => ({
  id, mesaId: null, cartao: null, balcao: false, situacao: 'aberta', abertaEm: '2026-11-28T19:30:00Z', abertaPor: 'p1',
  fechadaNaSessao: null, clienteId: null, itens: [], pagamentos: [], final: null, descontos: [],
  nome: null, numeroNome: null, contaPedidaEm: null, ...o,
});
const conta = (total: number): Conta => ({ grupos: [], linhas: [], totalCentavos: total, pagoCentavos: 0, restanteCentavos: total, creditoCentavos: 0, descontoCentavos: 0 });

describe('MapaMesas', () => {
  const mesas = [mesa('m1', 1), mesa('m2', 2, 'Varanda')];
  const abertas = [
    comanda('c1', { mesaId: 'm1' }),
    comanda('c2', { cartao: 17 }),
    comanda('c3', { balcao: true }),
  ];
  const contas = new Map([['c1', conta(12345)], ['c2', conta(800)], ['c3', conta(100)]]);

  function montar(fns: { aoAbrirMesa?: (id: string) => void; aoAbrirCartao?: (n: number) => void; aoVerComanda?: (id: string) => void;
    aoAbrirNome?: (nome: string) => void } = {}, lista: EstadoComanda[] = abertas, cs: Map<string, Conta> = contas) {
    render(<MapaMesas mesas={mesas} abertas={lista} contas={cs} agora={agora}
      aoAbrirMesa={fns.aoAbrirMesa ?? (() => {})} aoAbrirCartao={fns.aoAbrirCartao ?? (() => {})} aoVerComanda={fns.aoVerComanda ?? (() => {})}
      aoAbrirNome={fns.aoAbrirNome ?? (() => {})} />);
  }

  it('mesa ocupada mostra total e tempo; mesa livre abre comanda', async () => {
    const u = userEvent.setup();
    const aoAbrirMesa = vi.fn(); const aoVerComanda = vi.fn();
    montar({ aoAbrirMesa, aoVerComanda });
    const ocupada = screen.getByRole('button', { name: /Mesa 1/ });
    expect(ocupada.textContent).toContain('R$ 123,45');
    expect(ocupada.textContent).toContain('30 min');
    await u.click(ocupada);
    expect(aoVerComanda).toHaveBeenCalledWith('c1');
    const livre = screen.getByRole('button', { name: /Varanda/ });
    expect(livre.textContent).not.toContain('R$');
    await u.click(livre);
    expect(aoAbrirMesa).toHaveBeenCalledWith('m2');
  });

  it('cartões abertos ficam numa lista à parte e balcão não aparece', async () => {
    const u = userEvent.setup();
    const aoVerComanda = vi.fn();
    montar({ aoVerComanda });
    const lista = screen.getByRole('list', { name: 'Cartões' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);
    expect(lista.textContent).toContain('Cartão 17');
    expect(lista.textContent).toContain('R$ 8,00');
    expect(screen.queryByText('R$ 1,00')).toBeNull();
    await u.click(within(lista).getByRole('button'));
    expect(aoVerComanda).toHaveBeenCalledWith('c2');
  });

  it('abre cartão pelo número', async () => {
    const u = userEvent.setup();
    const aoAbrirCartao = vi.fn();
    montar({ aoAbrirCartao });
    await u.type(screen.getByLabelText('Número do cartão'), '42');
    await u.click(screen.getByRole('button', { name: 'Abrir cartão' }));
    expect(aoAbrirCartao).toHaveBeenCalledWith(42);
  });
});

describe('MapaMesas: comandas sem mesa e cores', () => {
  const mesas = [mesa('m1', 1), mesa('m2', 2), mesa('m3', 3), mesa('m4', 4)];
  const item = (lancadoEm: string, cancelado = false) => ({ id: lancadoEm, produtoId: 'p', quantidade: 1, escolhas: {}, observacao: '', pessoaId: 'p1',
    lancadoEm, cancelado, origemIds: [], pagas: [], escolhasCombo: null, retrato: { precoBaseCentavos: 0, promocao: null, combo: null, acrescimoCentavos: 0 }, reducoes: [[]] });
  const montar = (abertas: EstadoComanda[], contas: Map<string, Conta>, fns: { aoAbrirNome?: (n: string) => void; aoVerComanda?: (id: string) => void } = {}) =>
    render(<MapaMesas mesas={mesas} abertas={abertas} contas={contas} agora={agora}
      aoAbrirMesa={() => {}} aoAbrirCartao={() => {}} aoVerComanda={fns.aoVerComanda ?? (() => {})} aoAbrirNome={fns.aoAbrirNome ?? (() => {})} />);

  it('abre comanda pelo nome; o botão fica desligado com o campo vazio', async () => {
    const u = userEvent.setup();
    const aoAbrirNome = vi.fn();
    montar([], new Map(), { aoAbrirNome });
    const botao = screen.getByRole('button', { name: 'Abrir comanda' });
    expect(botao).toHaveProperty('disabled', true);
    await u.type(screen.getByPlaceholderText('Comanda'), '   ');
    expect(botao).toHaveProperty('disabled', true);
    await u.type(screen.getByPlaceholderText('Comanda'), ' walter cavalo ');
    await u.click(botao);
    expect(aoAbrirNome).toHaveBeenCalledWith('walter cavalo');
    expect((screen.getByPlaceholderText('Comanda') as HTMLInputElement).value).toBe('');
  });

  it('cartão de cada comanda por nome: nome, (C: n), tempo aberta e total; cartões e mesas não entram', async () => {
    const u = userEvent.setup();
    const aoVerComanda = vi.fn();
    const abertas = [
      comanda('n1', { nome: 'walter cavalo', numeroNome: 24, abertaEm: new Date(agora - ((9 * 24 + 16) * 60 + 24) * 60000).toISOString() }),
      comanda('n2', { nome: 'Marcelo Jr.', numeroNome: 25, abertaEm: new Date(agora - (12 * 60 + 9) * 60000).toISOString() }),
      comanda('n3', { nome: 'Bia', numeroNome: 26, abertaEm: new Date(agora - 35 * 60000).toISOString() }),
      comanda('c1', { cartao: 5 }),
      comanda('c2', { mesaId: 'm1', nome: 'da mesa' }),
    ];
    montar(abertas, new Map([['n1', conta(26725)], ['n2', conta(1000)], ['n3', conta(0)]]), { aoVerComanda });
    const lista = screen.getByRole('list', { name: 'Comandas sem mesa' });
    const cards = within(lista).getAllByRole('button');
    expect(cards).toHaveLength(3);
    expect(cards[0]!.textContent).toContain('walter cavalo');
    expect(cards[0]!.textContent).toContain('(C: 24)');
    expect(cards[0]!.textContent).toContain('9d 16h24m');
    expect(cards[0]!.textContent).toContain('R$ 267,25');
    expect(cards[1]!.textContent).toContain('12h9m');
    expect(cards[1]!.textContent).toContain('R$ 10,00');
    expect(cards[2]!.textContent).toContain('35m');
    expect(screen.getByRole('heading', { name: 'Comandas sem mesa' })).toBeTruthy();
    await u.click(cards[1]!);
    expect(aoVerComanda).toHaveBeenCalledWith('n2');
  });

  it('cartão com nome fica nos Cartões como "Cartão N · nome", não nas comandas sem mesa', () => {
    montar([comanda('c1', { cartao: 5, nome: 'walter' }), comanda('n1', { nome: 'Ana', numeroNome: 1 })], new Map());
    const cartoes = screen.getByRole('list', { name: 'Cartões' });
    expect(within(cartoes).getAllByRole('button')).toHaveLength(1);
    expect(within(cartoes).getByRole('button').textContent).toContain('Cartão 5 · walter');
    const semMesa = screen.getByRole('list', { name: 'Comandas sem mesa' });
    expect(within(semMesa).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringContaining('Ana')]);
  });

  it('legenda com as quatro cores', () => {
    montar([], new Map());
    const legenda = screen.getByRole('list', { name: 'Legenda' });
    expect(within(legenda).getAllByRole('listitem').map((l) => [l.textContent, l.className])).toEqual([
      ['Disponível', 'status-disponivel'], ['Em consumo', 'status-em-consumo'],
      ['Pediu a conta', 'status-pediu-conta'], ['Ociosa (30min sem consumo)', 'status-ociosa'],
    ]);
  });

  it('cores: mesa livre, em consumo, ociosa depois de 30 min sem item e pediu a conta', () => {
    const min = (m: number) => new Date(agora - m * 60000).toISOString();
    const abertas = [
      comanda('a', { mesaId: 'm1', abertaEm: min(120), itens: [item(min(10))] }),
      comanda('b', { mesaId: 'm2', abertaEm: min(120), itens: [item(min(31)), item(min(5), true)] }),
      comanda('c', { mesaId: 'm3', abertaEm: min(120), itens: [item(min(50))], contaPedidaEm: min(40) }),
      comanda('d', { nome: 'walter', abertaEm: min(29) }),
      comanda('e', { nome: 'pediu e pediu mais', abertaEm: min(60), contaPedidaEm: min(20), itens: [item(min(10))] }),
    ];
    montar(abertas, new Map());
    const classe = (nome: RegExp) => screen.getByRole('button', { name: nome }).className;
    expect(classe(/Mesa 1/)).toContain('status-em-consumo');
    expect(classe(/Mesa 2/)).toContain('status-ociosa');
    expect(classe(/Mesa 3/)).toContain('status-pediu-conta');
    expect(classe(/Mesa 4/)).toContain('status-disponivel');
    expect(classe(/walter/)).toContain('status-em-consumo');
    expect(classe(/pediu e pediu mais/)).toContain('status-em-consumo');
  });
});

describe('ComandaView', () => {
  const pessoas = new Map<string, Pessoa>([['p1', { id: 'p1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '' }]]);
  const prod: Produto = {
    id: 'copao', lojaId: 'origem', nome: 'Copão', categoria: 'Drinks', precoCentavos: 2500, codigo: null, faixasPreco: [], combo: null, promocao: null,
    ficha: { fixos: [], grupos: [{ id: 'g1', nome: 'Álcool', min: 1, max: 1, opcoes: [{ id: 'o1', nome: 'Vodka', componentes: [], acrescimoCentavos: 0 }] }] },
    ativo: true, atualizadoEm: '',
  };
  const item = (id: string, o: Partial<ItemComanda> = {}): ItemComanda => ({
    id, produtoId: 'copao', quantidade: 2, escolhas: { g1: ['o1'] }, observacao: '', pessoaId: 'p1', lancadoEm: '', cancelado: false, origemIds: [], pagas: [], escolhasCombo: null, retrato: { precoBaseCentavos: 2500, promocao: null, combo: null, acrescimoCentavos: 0 }, reducoes: [], ...o,
  });
  const estado = comanda('c1', { mesaId: 'm1', itens: [item('i1'), item('i2', { cancelado: true })] });
  const c: Conta = {
    linhas: [{ itemId: 'i1', quantidadeAberta: 2, precoUnitarioCentavos: 2500,
      unidades: [{ precoCentavos: 2500, reducaoCentavos: 0, regra: 'Normal' }, { precoCentavos: 2500, reducaoCentavos: 0, regra: 'Normal' }], totalAbertoCentavos: 5000, totalPagoPorItemCentavos: 0 }],
    totalCentavos: 5000, pagoCentavos: 1000, restanteCentavos: 4000, creditoCentavos: 0, descontoCentavos: 0, grupos: [],
  };

  it('lista itens com quantidade, nome, escolhas, total e garçom; cancelado riscado', () => {
    render(<ComandaView estado={estado} conta={c} produtos={new Map([[prod.id, prod]])} pessoas={pessoas} acoes={{}} />);
    const linhas = screen.getAllByRole('listitem');
    expect(linhas).toHaveLength(2);
    expect(linhas[0]!.textContent).toContain('2x Copão');
    expect(linhas[0]!.textContent).toContain('Vodka');
    expect(linhas[0]!.textContent).toContain('R$ 50,00');
    expect(linhas[0]!.textContent).toContain('Ana');
    expect(linhas[1]!.className).toContain('cancelado');
    expect(linhas[1]!.querySelector('s, del')).not.toBeNull();
    expect(screen.getByText(/Total/).textContent).toContain('R$ 50,00');
    expect(screen.getByText(/Pago/).textContent).toContain('R$ 10,00');
    expect(screen.getByText(/Restante/).textContent).toContain('R$ 40,00');
  });

  it('só mostra os botões das ações passadas', async () => {
    const u = userEvent.setup();
    const cancelar = vi.fn(); const conferencia = vi.fn();
    render(<ComandaView estado={estado} conta={c} produtos={new Map([[prod.id, prod]])} pessoas={pessoas} acoes={{ cancelar, conferencia }} />);
    expect(screen.queryByRole('button', { name: 'Transferir' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Trocar mesa' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Conferência' }));
    expect(conferencia).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', { name: 'Cancelar item' })).toHaveLength(1);
    await u.click(screen.getByRole('button', { name: 'Cancelar item' }));
    expect(cancelar).toHaveBeenCalledWith('i1');
  });
});
