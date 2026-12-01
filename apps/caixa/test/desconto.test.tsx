// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen } from '@testing-library/react';
import type { Comando, Conta, EstadoComanda, Produto } from '@origem/core';
import { Fechamento } from '../src/renderer/src/telas/Fechamento';

const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const prod = (id: string, nome: string, preco: number): Produto => ({
  ...base, id, nome, categoria: 'Bar', precoCentavos: preco, codigo: null, faixasPreco: [], combo: null, promocao: null, ficha: { fixos: [], grupos: [] },
});
const produtos = new Map([['lata', prod('lata', 'Lata', 500)], ['pic', prod('pic', 'Picanha', 10000)]]);
const item = (id: string, produtoId: string, quantidade: number, reducoes: EstadoComanda['itens'][number]['reducoes'] = Array.from({ length: quantidade }, () => [])) => ({
  id, produtoId, quantidade, escolhas: {}, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: 500, promocao: null, combo: null, acrescimoCentavos: 0 }, reducoes, pessoaId: 'g1',
  lancadoEm: '2026-01-01T10:00:00Z', cancelado: false, origemIds: [], pagas: [],
});
const comanda = (itens: EstadoComanda['itens'], extra: Partial<EstadoComanda> = {}): EstadoComanda => ({
  id: 'c1', mesaId: 'm1', cartao: null, balcao: false, situacao: 'aberta', abertaEm: '2026-01-01T10:00:00Z', abertaPor: 'g1',
  fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens, pagamentos: [], final: null, descontos: [], ...extra,
});
const conta: Conta = {
  linhas: [
    { itemId: 'l1', quantidadeAberta: 2, precoUnitarioCentavos: 500, unidades: [
      { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' }, { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' }],
    totalAbertoCentavos: 1000, totalPagoPorItemCentavos: 0 },
    { itemId: 'p1', quantidadeAberta: 1, precoUnitarioCentavos: 10000, unidades: [{ precoCentavos: 10000, reducaoCentavos: 0, regra: 'Normal' }],
      totalAbertoCentavos: 10000, totalPagoPorItemCentavos: 0 },
  ],
  totalCentavos: 11000, pagoCentavos: 0, restanteCentavos: 11000, creditoCentavos: 0, descontoCentavos: 0, grupos: [],
};
const estado = () => comanda([item('l1', 'lata', 2), item('p1', 'pic', 1)]);

let executarComando: ReturnType<typeof vi.fn>;
beforeEach(() => {
  executarComando = vi.fn(async () => ({ eventos: [], avisos: [], jaExecutado: false, comandasAlteradas: ['c1'] }));
  (window as unknown as { api: unknown }).api = { executarComando, listarImpressoras: vi.fn(async () => []) };
});
afterEach(() => cleanup());

const chamadas = () => executarComando.mock.calls.map((c) => ({ cmd: c[0] as Record<string, unknown>, pin: c[1] as string | undefined, id: c[2] as string }));

describe('Desconto no fechamento', () => {
  it('R$ na conta: manda aplicar_desconto com o motivo e volta ao fechamento', async () => {
    const user = userEvent.setup();
    render(<Fechamento estado={estado()} conta={conta} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Desconto' }));
    expect((screen.getByRole('radio', { name: 'Na conta' }) as HTMLInputElement).checked).toBe(true);
    await user.type(screen.getByLabelText('Valor'), '5,00');
    expect((screen.getByRole('button', { name: 'Aplicar desconto' }) as HTMLButtonElement).disabled).toBe(true); // falta o motivo
    await user.type(screen.getByLabelText('Motivo'), 'cliente fiel');
    await user.click(screen.getByRole('button', { name: 'Aplicar desconto' }));
    const [c] = chamadas();
    expect(c!.cmd).toEqual({
      tipo: 'aplicar_desconto', comandaId: 'c1', descontoId: c!.id, alvo: 'conta', itemId: null, modo: 'reais', valor: 500, motivo: 'cliente fiel',
    });
    expect(c!.pin).toBeUndefined();
    expect(await screen.findByRole('heading', { name: 'Fechamento' })).toBeTruthy();
  });

  it('% num item: manda alvo item, o itemId e o percentual', async () => {
    const user = userEvent.setup();
    render(<Fechamento estado={estado()} conta={conta} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Desconto' }));
    await user.click(screen.getByRole('radio', { name: 'Num item' }));
    await user.selectOptions(screen.getByLabelText('Item'), 'Picanha (1)');
    await user.click(screen.getByRole('radio', { name: '%' }));
    await user.type(screen.getByLabelText('Valor'), '12,5');
    await user.type(screen.getByLabelText('Motivo'), 'passou do ponto');
    await user.click(screen.getByRole('button', { name: 'Aplicar desconto' }));
    expect(chamadas()[0]!.cmd).toMatchObject({ alvo: 'item', itemId: 'p1', modo: 'percentual', valor: 12.5, motivo: 'passou do ponto' });
  });

  it('acima do limite: pede o PIN do gerente e manda o mesmo desconto de novo com ele', async () => {
    const user = userEvent.setup();
    executarComando.mockImplementationOnce(async () => { throw new Error('Precisa do PIN de um gerente'); });
    render(<Fechamento estado={estado()} conta={conta} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Desconto' }));
    await user.type(screen.getByLabelText('Valor'), '50');
    await user.type(screen.getByLabelText('Motivo'), 'aniversário');
    await user.click(screen.getByRole('button', { name: 'Aplicar desconto' }));
    expect(await screen.findByText('Precisa do PIN de um gerente')).toBeTruthy();
    const pin = screen.getByLabelText('PIN do gerente');
    expect((screen.getByRole('button', { name: 'Aplicar desconto' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(pin, '9999');
    await user.click(screen.getByRole('button', { name: 'Aplicar desconto' }));
    const [primeira, segunda] = chamadas();
    expect(primeira!.pin).toBeUndefined();
    expect(segunda!.pin).toBe('9999');
    expect(segunda!.cmd).toEqual(primeira!.cmd); // mesmo descontoId: repetir não duplica
    expect(segunda!.id).toBe(primeira!.id);
    expect(await screen.findByRole('heading', { name: 'Fechamento' })).toBeTruthy();
  });

  it('mudar o valor, o tipo ou o alvo esconde o PIN: o desconto novo vai primeiro sem ele', async () => {
    const user = userEvent.setup();
    executarComando.mockImplementation(async () => { throw new Error('Precisa do PIN de um gerente'); });
    render(<Fechamento estado={estado()} conta={conta} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Desconto' }));
    await user.type(screen.getByLabelText('Valor'), '50');
    await user.type(screen.getByLabelText('Motivo'), 'x');
    const pedir = async () => {
      await user.click(screen.getByRole('button', { name: 'Aplicar desconto' }));
      expect(await screen.findByLabelText('PIN do gerente')).toBeTruthy();
    };
    await pedir();
    await user.type(screen.getByLabelText('Valor'), '0');
    expect(screen.queryByLabelText('PIN do gerente')).toBeNull();
    await pedir();
    await user.click(screen.getByRole('radio', { name: '%' }));
    expect(screen.queryByLabelText('PIN do gerente')).toBeNull();
    await user.clear(screen.getByLabelText('Valor'));
    await user.type(screen.getByLabelText('Valor'), '50');
    await pedir();
    await user.click(screen.getByRole('radio', { name: 'Num item' }));
    expect(screen.queryByLabelText('PIN do gerente')).toBeNull();
    expect(chamadas().every((c) => c.pin === undefined)).toBe(true);
  });

  it('outro erro do caixa aparece e não pede PIN', async () => {
    const user = userEvent.setup();
    executarComando.mockImplementationOnce(async () => { throw new Error('Desconto maior que o restante'); });
    render(<Fechamento estado={estado()} conta={conta} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Desconto' }));
    await user.type(screen.getByLabelText('Valor'), '500');
    await user.type(screen.getByLabelText('Motivo'), 'x');
    await user.click(screen.getByRole('button', { name: 'Aplicar desconto' }));
    expect(await screen.findByText('Desconto maior que o restante')).toBeTruthy();
    expect(screen.queryByLabelText('PIN do gerente')).toBeNull();
  });

  it('Remover desconto (lista do PDV) pede o motivo e manda remover_desconto', async () => {
    const user = userEvent.setup();
    const e = comanda([item('l1', 'lata', 2, [[{ descontoId: 'd1', centavos: 100 }], [{ descontoId: 'd1', centavos: 100 }]])], {
      descontos: [{ id: 'd1', alvo: 'conta', itemId: null, motivo: 'cliente fiel' }],
    });
    render(<Fechamento estado={e} conta={conta} produtos={produtos} recarregar={async () => {}} descontos />);
    expect(screen.getByRole('list', { name: 'Descontos' }).textContent).toContain('cliente fiel');
    await user.click(screen.getByRole('button', { name: 'Remover desconto: cliente fiel' }));
    await user.type(screen.getByLabelText('Motivo'), 'lançado errado');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(chamadas()[0]!.cmd).toEqual({ tipo: 'remover_desconto', comandaId: 'c1', descontoId: 'd1', motivo: 'lançado errado' } satisfies Comando);
  });

  it('pagar por itens soma as unidades abertas (cada uma com o seu preço já com desconto)', async () => {
    const user = userEvent.setup();
    const c: Conta = { ...conta, linhas: [{ ...conta.linhas[0]!, unidades: [
      { precoCentavos: 500, reducaoCentavos: 100, regra: 'Normal' }, { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' }] }] };
    render(<Fechamento estado={comanda([item('l1', 'lata', 2)])} conta={c} produtos={produtos} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Pagar por itens' }));
    await user.clear(screen.getByLabelText('Quantidade de Lata'));
    await user.type(screen.getByLabelText('Quantidade de Lata'), '1');
    expect(screen.getByText('Valor dos itens: R$ 4,00')).toBeTruthy();
    await user.clear(screen.getByLabelText('Quantidade de Lata'));
    await user.type(screen.getByLabelText('Quantidade de Lata'), '2');
    expect(screen.getByText('Valor dos itens: R$ 9,00')).toBeTruthy();
  });
});
