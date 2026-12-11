// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Conta, EstadoComanda, Produto } from '@origem/core';
import { Fechamento } from '../src/renderer/src/telas/Fechamento';

const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const prod = (id: string, nome: string, preco: number): Produto => ({
  ...base, id, nome, categoria: 'Bar', precoCentavos: preco, codigo: null, faixasPreco: [], combo: null, promocao: null, ficha: { fixos: [], grupos: [] },
});
const produtos = new Map([['lata', prod('lata', 'Lata', 500)], ['pic', prod('pic', 'Picanha', 10000)]]);

function comanda(itens: EstadoComanda['itens'], extra: Partial<EstadoComanda> = {}): EstadoComanda {
  return { id: 'c1', mesaId: 'm1', cartao: null, balcao: false, situacao: 'aberta', abertaEm: '2026-01-01T10:00:00Z',
    abertaPor: 'g1', fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [], ...extra };
}
const item = (id: string, produtoId: string, quantidade: number) => ({
  id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null, retrato: { precoBaseCentavos: 500, promocao: null, combo: null, acrescimoCentavos: 0 }, reducoes: Array.from({ length: quantidade }, () => []), pessoaId: 'g1', lancadoEm: '2026-01-01T10:00:00Z',
  cancelado: false, origemIds: [], pagas: [],
});
type Linha = Omit<Conta['linhas'][number], 'unidades'>;
const conta = (linhas: Linha[], total: number, pago: number): Conta => ({
  linhas: linhas.map((l) => ({ ...l, unidades: Array.from({ length: l.quantidadeAberta }, () => ({ precoCentavos: l.precoUnitarioCentavos, reducaoCentavos: 0, regra: 'Normal' })) })),
  totalCentavos: total, pagoCentavos: pago, restanteCentavos: Math.max(0, total - pago), creditoCentavos: Math.max(0, pago - total), descontoCentavos: 0, grupos: [],
});

let executarComando: ReturnType<typeof vi.fn>;
beforeEach(() => {
  executarComando = vi.fn(async () => ({ eventos: [], avisos: [], jaExecutado: false, comandasAlteradas: ['c1'] }));
  (window as unknown as { api: unknown }).api = {
    executarComando,
    listarImpressoras: vi.fn(async () => []),
  };
});
afterEach(() => cleanup());

const cmds = () => executarComando.mock.calls.map((c) => c[0] as Record<string, unknown>);

describe('Fechamento', () => {
  const picanha = () => ({
    estado: comanda([item('i1', 'pic', 1)]),
    conta: conta([{ itemId: 'i1', quantidadeAberta: 1, precoUnitarioCentavos: 10000, totalAbertoCentavos: 10000, totalPagoPorItemCentavos: 0 }], 10000, 0),
  });

  it('dividir igual por 3 mostra 33,33 / 33,33 / 33,34 e cada Receber manda um pagar com a parte', async () => {
    const user = userEvent.setup();
    const { estado, conta: c } = picanha();
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Dividir igual' }));
    await user.clear(screen.getByLabelText('Pessoas'));
    await user.type(screen.getByLabelText('Pessoas'), '3');
    await user.click(screen.getByRole('button', { name: 'Calcular partes' }));
    const partes = screen.getAllByRole('listitem').filter((li) => /^Parte/.test(li.textContent ?? ''));
    expect(partes.map((p) => p.textContent)).toEqual([
      expect.stringContaining('R$ 33,33'), expect.stringContaining('R$ 33,33'), expect.stringContaining('R$ 33,34'),
    ]);
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    for (const p of partes) await user.click(within(p).getByRole('button', { name: 'Receber' }));
    expect(cmds().map((m) => [m['tipo'], m['valorCentavos'], m['forma']])).toEqual([
      ['pagar', 3333, 'pix'], ['pagar', 3333, 'pix'], ['pagar', 3334, 'pix'],
    ]);
    expect(new Set(cmds().map((m) => m['pagamentoId'])).size).toBe(3);
  });

  it('pagar por itens: 2 de 6 latas manda itens com a quantidade e o valor das unidades', async () => {
    const user = userEvent.setup();
    const estado = comanda([item('l1', 'lata', 6)]);
    const c = conta([{ itemId: 'l1', quantidadeAberta: 6, precoUnitarioCentavos: 500, totalAbertoCentavos: 3000, totalPagoPorItemCentavos: 0 }], 3000, 0);
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Pagar por itens' }));
    await user.clear(screen.getByLabelText('Quantidade de Lata'));
    await user.type(screen.getByLabelText('Quantidade de Lata'), '2');
    await user.click(screen.getByRole('radio', { name: 'Débito' }));
    await user.click(screen.getByRole('button', { name: 'Receber itens' }));
    expect(cmds()).toEqual([expect.objectContaining({
      tipo: 'pagar', comandaId: 'c1', forma: 'debito', valorCentavos: 1000, recebidoCentavos: null, itens: [{ itemId: 'l1', quantidade: 2 }],
    })]);
  });

  it('pagar por itens: a linha com removidos mostra "(sem Gelo)" com o nome do insumo', async () => {
    const user = userEvent.setup();
    (window as unknown as { api: Record<string, unknown> }).api['listarInsumos'] = vi.fn(async () => [{ id: 'gelo', nome: 'Gelo' }]);
    const estado = comanda([{ ...item('l1', 'lata', 1), removidos: ['gelo'] }, item('l2', 'lata', 1)]);
    const c = conta([
      { itemId: 'l1', quantidadeAberta: 1, precoUnitarioCentavos: 500, totalAbertoCentavos: 500, totalPagoPorItemCentavos: 0 },
      { itemId: 'l2', quantidadeAberta: 1, precoUnitarioCentavos: 500, totalAbertoCentavos: 500, totalPagoPorItemCentavos: 0 },
    ], 1000, 0);
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Pagar por itens' }));
    expect(await screen.findByLabelText('Quantidade de Lata (sem Gelo)')).toBeTruthy();
    expect(screen.getByLabelText('Quantidade de Lata')).toBeTruthy();
  });

  it('pagar por itens: a linha da combinação mostra os sabores', async () => {
    const user = userEvent.setup();
    const ps = new Map([...produtos, ['meio', prod('meio', 'Meio a meio', 0)], ['batata', prod('batata', 'Batata', 3000)],
      ['calabresa', prod('calabresa', 'Calabresa', 3500)]]);
    const estado = comanda([{ ...item('m1', 'meio', 1), sabores: ['batata', 'calabresa'] }]);
    const c = conta([{ itemId: 'm1', quantidadeAberta: 1, precoUnitarioCentavos: 3500, totalAbertoCentavos: 3500, totalPagoPorItemCentavos: 0 }], 3500, 0);
    render(<Fechamento estado={estado} conta={c} produtos={ps} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Pagar por itens' }));
    expect(await screen.findByLabelText('Quantidade de Meio a meio (½ Batata + ½ Calabresa)')).toBeTruthy();
  });

  it('dinheiro: recebido R$ 50,00 para restante R$ 45,00 mostra Troco R$ 5,00 e manda o recebido', async () => {
    const user = userEvent.setup();
    const estado = comanda([item('i1', 'pic', 1)]);
    const c = conta([{ itemId: 'i1', quantidadeAberta: 1, precoUnitarioCentavos: 4500, totalAbertoCentavos: 4500, totalPagoPorItemCentavos: 0 }], 4500, 0);
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.type(screen.getByLabelText('Recebido'), '50,00');
    expect(screen.getByText('Troco R$ 5,00')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Receber' }));
    expect(cmds()[0]).toMatchObject({ tipo: 'pagar', forma: 'dinheiro', valorCentavos: 4500, recebidoCentavos: 5000 });
  });

  it('Fechar só habilita com restante 0 e sem crédito; com crédito mostra Estorne', async () => {
    const user = userEvent.setup();
    const { estado, conta: aberta } = picanha();
    const { rerender } = render(<Fechamento estado={estado} conta={aberta} produtos={produtos} recarregar={async () => {}} />);
    expect((screen.getByRole('button', { name: 'Fechar comanda' }) as HTMLButtonElement).disabled).toBe(true);

    const paga = conta(aberta.linhas, 10000, 10000);
    rerender(<Fechamento estado={estado} conta={paga} produtos={produtos} recarregar={async () => {}} />);
    expect((screen.getByRole('button', { name: 'Fechar comanda' }) as HTMLButtonElement).disabled).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Fechar comanda' }));
    expect(cmds()).toEqual([{ tipo: 'fechar', comandaId: 'c1' }]);

    const credito = conta(aberta.linhas, 10000, 11000);
    rerender(<Fechamento estado={estado} conta={credito} produtos={produtos} recarregar={async () => {}} />);
    expect(screen.getByText(/Estorne R\$ 10,00/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Fechar comanda' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('estornar pede o motivo', async () => {
    const user = userEvent.setup();
    const { estado, conta: c } = picanha();
    estado.pagamentos = [{ id: 'pg1', forma: 'pix', valorCentavos: 3000, recebidoCentavos: null, estornado: false, sessaoId: 's1' }];
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Estornar' }));
    expect((screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('Motivo'), 'errei a forma');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(executarComando).toHaveBeenCalledTimes(1);
    expect(cmds()[0]).toEqual({ tipo: 'estornar', comandaId: 'c1', pagamentoId: 'pg1', motivo: 'errei a forma' });
    expect(executarComando.mock.calls[0]![1]).toBeUndefined();
    expect(typeof executarComando.mock.calls[0]![2]).toBe('string');
  });

  it('cancelar comanda pede PIN de gerente e motivo; reabrir (fechada) também', async () => {
    const user = userEvent.setup();
    const { estado, conta: c } = picanha();
    const { rerender } = render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Cancelar comanda' }));
    await user.type(screen.getByLabelText('Motivo'), 'cliente foi embora');
    expect((screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByLabelText('PIN do gerente'), '9999');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(cmds()[0]).toEqual({ tipo: 'cancelar_comanda', comandaId: 'c1', motivo: 'cliente foi embora' });
    expect(executarComando.mock.calls[0]![1]).toBe('9999');

    rerender(<Fechamento estado={{ ...estado, situacao: 'fechada' }} conta={conta(c.linhas, 10000, 10000)} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Reabrir' }));
    await user.type(screen.getByLabelText('Motivo'), 'faltou pedir');
    await user.type(screen.getByLabelText('PIN do gerente'), '1234');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(cmds()[1]).toEqual({ tipo: 'reabrir', comandaId: 'c1', motivo: 'faltou pedir' });
    expect(executarComando.mock.calls[1]![1]).toBe('1234');
  });

  it('mostra o texto de erro do PIN (bloqueio) e mantém o pedido aberto', async () => {
    const user = userEvent.setup();
    executarComando.mockRejectedValueOnce(new Error('PIN bloqueado por 5 minutos'));
    const { estado, conta: c } = picanha();
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Cancelar comanda' }));
    await user.type(screen.getByLabelText('Motivo'), 'x');
    await user.type(screen.getByLabelText('PIN do gerente'), '0000');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('PIN bloqueado por 5 minutos');
    expect(screen.getByLabelText('PIN do gerente')).toBeTruthy();
  });

  it('Abrir gaveta só aparece com impressora do caixa com gaveta', async () => {
    const { estado, conta: c } = picanha();
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await Promise.resolve();
    expect(screen.queryByRole('button', { name: /Abrir gaveta/ })).toBeNull();
    cleanup();
    (window as unknown as { api: { listarImpressoras: unknown } }).api.listarImpressoras = vi.fn(async () => [
      { id: 'i1', lojaId: 'origem', nome: 'Caixa', tipo: 'rede', endereco: '1.1.1.1', largura: 80, papel: 'caixa', gaveta: true },
    ]);
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    expect(await screen.findByRole('button', { name: /Abrir gaveta/ })).toBeTruthy();
  });

  it('Abrir gaveta chama o main; erro da impressora aparece', async () => {
    const user = userEvent.setup();
    const { estado, conta: c } = picanha();
    const abrirGaveta = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Impressora desligada'));
    Object.assign((window as unknown as { api: object }).api, {
      abrirGaveta,
      listarImpressoras: vi.fn(async () => [
        { id: 'i1', lojaId: 'origem', nome: 'Caixa', tipo: 'rede', endereco: '1.1.1.1', largura: 80, papel: 'caixa', gaveta: true },
      ]),
    });
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    const botao = await screen.findByRole('button', { name: 'Abrir gaveta' });
    expect((botao as HTMLButtonElement).disabled).toBe(false);
    await user.click(botao);
    expect(abrirGaveta).toHaveBeenCalledTimes(1);
    await user.click(botao);
    expect((await screen.findByText('Impressora desligada')).textContent).toBe('Impressora desligada');
  });

  it('dinheiro: recebido menor que o valor bloqueia o Receber', async () => {
    const user = userEvent.setup();
    const { estado, conta: c } = picanha();
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.type(screen.getByLabelText('Recebido'), '90,00');
    expect((screen.getByRole('button', { name: 'Receber' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('dividir e itens em dinheiro pedem Recebido, mostram Troco e mandam recebidoCentavos', async () => {
    const user = userEvent.setup();
    const estado = comanda([item('l1', 'lata', 6)]);
    const c = conta([{ itemId: 'l1', quantidadeAberta: 6, precoUnitarioCentavos: 500, totalAbertoCentavos: 3000, totalPagoPorItemCentavos: 0 }], 3000, 0);
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Dividir igual' }));
    await user.click(screen.getByRole('button', { name: 'Calcular partes' }));
    await user.type(screen.getByLabelText('Recebido da parte 1'), '20,00');
    expect(screen.getByText(/Troco R\$ 5,00/)).toBeTruthy();
    await user.click(within(screen.getAllByRole('listitem').find((li) => /^Parte 1/.test(li.textContent ?? ''))!).getByRole('button', { name: 'Receber' }));
    expect(cmds()[0]).toMatchObject({ valorCentavos: 1500, recebidoCentavos: 2000, forma: 'dinheiro' });

    await user.click(screen.getByRole('button', { name: 'Pagar por itens' }));
    await user.clear(screen.getByLabelText('Quantidade de Lata'));
    await user.type(screen.getByLabelText('Quantidade de Lata'), '2');
    await user.type(screen.getByLabelText('Recebido'), '20,00');
    expect(screen.getByText('Troco R$ 10,00')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Receber itens' }));
    expect(cmds()[1]).toMatchObject({ valorCentavos: 1000, recebidoCentavos: 2000 });
  });

  it('partes calculadas somem quando o total muda por fora', async () => {
    const user = userEvent.setup();
    const { estado, conta: c } = picanha();
    const { rerender } = render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Dividir igual' }));
    await user.click(screen.getByRole('button', { name: 'Calcular partes' }));
    expect(screen.getByRole('list', { name: 'Partes' })).toBeTruthy();
    rerender(<Fechamento estado={estado} conta={conta(c.linhas, 10000, 2500)} produtos={produtos} recarregar={async () => {}} />);
    expect(screen.getByText('O total mudou, calcule de novo')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Partes' })).toBeNull();
  });

  it('clique duplo não repete; tentar de novo após falha reusa comandoId e pagamentoId', async () => {
    const user = userEvent.setup();
    let solta: () => void = () => {};
    executarComando.mockImplementationOnce(() => new Promise((_, rej) => { solta = () => rej(new Error('falhou')); }));
    const { estado, conta: c } = picanha();
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    await user.dblClick(screen.getByRole('button', { name: 'Receber' }));
    expect(executarComando).toHaveBeenCalledTimes(1);
    solta();
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Receber' }));
    expect(executarComando).toHaveBeenCalledTimes(2);
    const [a, b] = executarComando.mock.calls;
    expect(b![2]).toBe(a![2]);
    expect((b![0] as { pagamentoId: string }).pagamentoId).toBe((a![0] as { pagamentoId: string }).pagamentoId);
  });
});

describe('Fechamento: por quilo', () => {
  it('pagar por itens: a linha da pesagem mostra o peso', async () => {
    const user = userEvent.setup();
    const picanha = { ...prod('picanha', 'Picanha', 5990), ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } };
    const ps = new Map([...produtos, ['picanha', picanha]]);
    const estado = comanda([{ ...item('k1', 'picanha', 1), pesoGramas: 679,
      retrato: { precoBaseCentavos: 5990, promocao: null, combo: null, acrescimoCentavos: 0, precosBasePorUnidadeCentavos: [4067] } }]);
    const c = conta([{ itemId: 'k1', quantidadeAberta: 1, precoUnitarioCentavos: 4067, totalAbertoCentavos: 4067, totalPagoPorItemCentavos: 0 }], 4067, 0);
    render(<Fechamento estado={estado} conta={c} produtos={ps} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Pagar por itens' }));
    expect(await screen.findByLabelText('Quantidade de Picanha (0,679 kg × R$ 59,90/kg)')).toBeTruthy();
  });
});

describe('Fechamento de comanda online: a forma prevista já vem marcada', () => {
  const online = (forma: 'dinheiro' | 'cartao' | 'pix', trocoParaCentavos: number | null) => ({
    tipo: 'entrega' as const, pedidoNuvemId: 'n1', numero: 7, telefone: '11912345678', endereco: null,
    pagamento: { forma, trocoParaCentavos }, taxaCentavos: 0, de: '',
  });
  const vender = (o: ReturnType<typeof online>) => ({
    estado: comanda([item('i1', 'pic', 1)], { mesaId: null, nome: 'Ana', online: o }),
    conta: conta([{ itemId: 'i1', quantidadeAberta: 1, precoUnitarioCentavos: 10000, totalAbertoCentavos: 10000, totalPagoPorItemCentavos: 0 }], 10000, 0),
  });
  const abrir = (o: ReturnType<typeof online>) => {
    const { estado, conta: c } = vender(o);
    return render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
  };
  const marcada = () => (screen.getAllByRole('radio') as HTMLInputElement[]).filter((r) => r.checked).map((r) => r.parentElement!.textContent);

  it('pix: abre com Pix selecionado e o aviso "Pagamento previsto: Pix"', () => {
    abrir(online('pix', null));
    expect(marcada()).toEqual(['Pix']);
    expect(screen.getByRole('note').textContent).toBe('Pagamento previsto: Pix');
  });

  it('dinheiro com troco: Dinheiro selecionado e "Troco para R$ 150,00"', () => {
    abrir(online('dinheiro', 15000));
    expect(marcada()).toEqual(['Dinheiro']);
    expect(screen.getByRole('note').textContent).toBe('Pagamento previsto: Dinheiro · Troco para R$ 150,00');
  });

  it('cartão não decide entre débito e crédito: avisa e deixa o padrão, sem troco', () => {
    abrir(online('cartao', null));
    expect(screen.getByRole('note').textContent).toBe('Pagamento previsto: Cartão (escolha Débito ou Crédito)');
    expect(marcada()).toEqual(['Dinheiro']);
  });

  it('comanda que não é online: sem aviso e com Dinheiro, como sempre', () => {
    const { estado, conta: c } = picanhaSimples();
    render(<Fechamento estado={estado} conta={c} produtos={produtos} recarregar={async () => {}} />);
    expect(screen.queryByRole('note')).toBeNull();
    expect(marcada()).toEqual(['Dinheiro']);
  });

  it('receber com Pix marcado manda o pagar em pix', async () => {
    const user = userEvent.setup();
    abrir(online('pix', null));
    await user.click(screen.getByRole('button', { name: 'Receber' }));
    expect(cmds()[0]).toMatchObject({ tipo: 'pagar', forma: 'pix', valorCentavos: 10000 });
  });
});

function picanhaSimples() {
  return {
    estado: comanda([item('i1', 'pic', 1)]),
    conta: conta([{ itemId: 'i1', quantidadeAberta: 1, precoUnitarioCentavos: 10000, totalAbertoCentavos: 10000, totalPagoPorItemCentavos: 0 }], 10000, 0),
  };
}
