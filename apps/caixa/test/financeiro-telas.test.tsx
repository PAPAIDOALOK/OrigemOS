// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import type { MovimentoFinanceiro, ResumoPeriodo } from '@origem/core';
import type { AReceber, ItemAPagar, ItemPago } from '@origem/db';
import type { PeriodoFinanceiro, RecorrenteAtivo } from '../src/shared/api';
import { App } from '../src/renderer/src/App';
import { Financeiro } from '../src/renderer/src/telas/financeiro/Financeiro';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const ZERO: ResumoPeriodo = { entradasCentavos: 0, saidasCentavos: 0, saldoCentavos: 0, cmvCentavos: 0, lucroRecebidoCentavos: 0 };
const vazio: PeriodoFinanceiro = { de: '2026-11-27T03:00:00.000Z', ate: '2026-12-04T03:00:00.000Z', resumo: ZERO, movimentos: [] };
const mov = (over: Partial<MovimentoFinanceiro>): MovimentoFinanceiro => ({
  em: '2026-12-03T15:00:00.000Z', descricao: 'Mesa 3', categoria: 'Vendas', origem: 'caixa', valorCentavos: 5000, vendaCentavos: 5000,
  forma: 'pix', ref: { comandaId: 'c1', pagamentoId: 'pg1' }, ...over,
});
const comMovimentos: PeriodoFinanceiro = {
  ...vazio,
  resumo: { entradasCentavos: 8000, saidasCentavos: 12000, saldoCentavos: -4000, cmvCentavos: 1500, lucroRecebidoCentavos: 6500 },
  movimentos: [
    mov({}),
    mov({ descricao: 'Fiado de Rita', origem: 'fiado', valorCentavos: 3000, ref: { recebimentoId: 'rb1' } }),
    mov({ descricao: 'Compra – NF 1234', categoria: 'Mercadoria', origem: 'fornecedores', valorCentavos: -10000, vendaCentavos: 0, ref: { compraId: 'k1', pagamentoId: 'cp1' } }),
    mov({ descricao: 'Conta de luz', categoria: 'Energia', origem: 'financeiro', valorCentavos: -2000, vendaCentavos: 0, ref: { lancamentoId: 'l9' } }),
  ],
};

const parcelaAReceber = (over: Partial<AReceber['financeiro'][number]> = {}): AReceber['financeiro'][number] => ({
  lancamentoId: 'r1', parcela: 1, vencimento: '2026-12-01', valorCentavos: 5000, recebidoCentavos: 0, saldoCentavos: 5000,
  clienteId: 'k1', clienteNome: 'Rita', descricao: 'Encomenda', categoria: 'Vendas', vencida: true, venceEmBreve: false, ...over,
});
const aReceber: AReceber = {
  fiado: [{ devedor: { tipo: 'cliente', id: 'k2' }, nome: 'Maria', devidoCentavos: 4200 }],
  financeiro: [parcelaAReceber()],
};
const itemAPagar = (over: Partial<ItemAPagar>): ItemAPagar => ({
  origem: 'financeiro', id: 'p1', parcela: 1, vencimento: '2026-12-05', valorCentavos: 12000, pagoCentavos: 0, saldoCentavos: 12000,
  descricao: 'Conta de luz', categoria: 'Energia', fornecedorId: null, fornecedorNome: 'Enel', forma: null, vencida: false, venceEmBreve: true, ...over,
});
const aPagarLista: ItemAPagar[] = [
  itemAPagar({ origem: 'fornecedores', id: 'k1', vencimento: '2026-11-20', descricao: 'Compra – NF 1234', categoria: 'Mercadoria',
    fornecedorId: 'f1', fornecedorNome: 'Ambev', valorCentavos: 132000, saldoCentavos: 132000, vencida: true, venceEmBreve: false }),
  itemAPagar({}),
  itemAPagar({ origem: 'recorrente', id: 'recorrente:rec:2026-12', vencimento: '2026-12-10', descricao: 'Aluguel', categoria: 'Aluguel',
    fornecedorNome: null, valorCentavos: 300000, saldoCentavos: 300000, venceEmBreve: false }),
];
const pagosLista: ItemPago[] = [
  { estorno: 'quitacao', id: 'q2', em: '2026-12-03T15:00:00.000Z', descricao: 'Conta de luz', categoria: 'Energia', origem: 'financeiro',
    fornecedorNome: 'Enel', valorCentavos: 12000, forma: 'boleto' },
];
const recorrentesLista: RecorrenteAtivo[] = [{
  recorrenteId: 'rec', descricao: 'Aluguel', categoria: 'Aluguel', valorCentavos: 300000, dia: 10, fornecedorId: null, fornecedorNome: null,
  forma: null, desde: '2026-12', encerradoEm: null, criadoEm: '2026-12-01T12:00:00Z',
  proxima: {
    ocorrenciaId: 'recorrente:rec:2026-12', recorrenteId: 'rec', mes: '2026-12', descricao: 'Aluguel', categoria: 'Aluguel', fornecedorId: null,
    fornecedorNome: null, forma: null, numero: 1, vencimento: '2026-12-10', valorCentavos: 300000, quitadoCentavos: 0, saldoCentavos: 300000, quitacoes: [],
  },
}];

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    financeiroPeriodo: vi.fn(async () => vazio),
    financeiroAReceber: vi.fn(async () => aReceber),
    financeiroAPagar: vi.fn(async () => aPagarLista),
    financeiroPagos: vi.fn(async () => pagosLista),
    financeiroRecorrentes: vi.fn(async () => recorrentesLista),
    quitarFinanceiro: vi.fn(async () => {}),
    estornarQuitacaoFinanceiro: vi.fn(async () => {}),
    estornarLancamentoFinanceiro: vi.fn(async () => {}),
    encerrarRecorrente: vi.fn(async () => {}),
    pagarConta: vi.fn(async () => {}),
    estornarPagamentoConta: vi.fn(async () => {}),
    sessaoAberta: vi.fn(async () => null),
    imprimirComprovanteAReceber: vi.fn(async (_id: string, _duas: boolean) => {}),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

const linhaDe = (texto: string): HTMLElement => screen.getByText(texto, { selector: 'strong' }).closest('li')!;

describe('Financeiro: Lançamentos', () => {
  it('abas, cards e textos do print; período padrão Últimos 7 dias; lista vazia', async () => {
    const api = instalar();
    render(comTopo(<Financeiro />));
    expect(await screen.findByText('Sem movimentações no período selecionado.')).toBeTruthy();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Lançamentos', 'A receber', 'A pagar', 'Pagos', 'Recorrentes']);
    expect(screen.getByRole('tab', { name: 'Lançamentos' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('button', { name: 'Lançar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Filtrar' })).toBeTruthy();
    expect(screen.getByText('Lançamentos do período')).toBeTruthy();
    expect(screen.getByText('Tudo que foi lançado, pago ou não. Para ver só o dinheiro que entrou e saiu de fato, use Relatórios › Fluxo de caixa.')).toBeTruthy();
    for (const c of ['Entradas', 'Saídas', 'Saldo', 'Custo (CMV)', 'Lucro recebido']) expect(screen.getByText(c)).toBeTruthy();
    expect(screen.getByText('Sobre o que entrou. No DRE, sobre o vendido.')).toBeTruthy();
    expect(screen.getAllByText('R$ 0,00')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Últimos 7 dias' })).toBeTruthy();
    expect(api.financeiroPeriodo).toHaveBeenCalledWith('ultimos_7');
    // Entradas, Saídas e Custo têm ">"; Saldo e Lucro não
    expect(screen.getByRole('button', { name: /Entradas/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Saídas/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Custo \(CMV\)/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Saldo/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Lucro recebido/ })).toBeNull();
  });

  it('o seletor troca o período (o main calcula as datas)', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro />));
    await screen.findByText('Sem movimentações no período selecionado.');
    await u.click(screen.getByRole('button', { name: 'Últimos 7 dias' }));
    expect(screen.getAllByRole('menuitemradio').map((b) => b.textContent)).toEqual(['Hoje', 'Últimos 7 dias', 'Últimos 30 dias', 'Este mês', 'Mês passado']);
    await u.click(screen.getByRole('menuitemradio', { name: 'Este mês' }));
    expect(api.financeiroPeriodo).toHaveBeenLastCalledWith('este_mes');
    expect(screen.getByRole('button', { name: 'Este mês' })).toBeTruthy();
  });

  it('a resposta de um período velho que chega depois não toma o lugar da do período novo (F8)', async () => {
    const u = userEvent.setup();
    let soltarVelho: (p: PeriodoFinanceiro) => void = () => {};
    let primeira = true;
    const velho = { ...vazio, movimentos: [mov({ descricao: 'Do período velho' })] };
    const novo = { ...vazio, movimentos: [mov({ descricao: 'Do período novo' })] };
    instalar({
      financeiroPeriodo: vi.fn((p: string) => {
        if (p === 'ultimos_7' && primeira) { primeira = false; return new Promise<PeriodoFinanceiro>((r) => { soltarVelho = r; }); }
        return Promise.resolve(p === 'este_mes' ? novo : vazio);
      }),
    });
    render(comTopo(<Financeiro />));
    await u.click(screen.getByRole('button', { name: 'Últimos 7 dias' }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Este mês' }));
    expect(await screen.findByText('Do período novo')).toBeTruthy();
    await act(async () => { soltarVelho(velho); });
    expect(screen.queryByText('Do período velho')).toBeNull();
    expect(screen.getByText('Do período novo')).toBeTruthy();
  });

  it('a lista: data, descrição, categoria, origem e valor com sinal; Entradas e Saídas filtram; Custo abre Métricas', async () => {
    const u = userEvent.setup();
    instalar({ financeiroPeriodo: vi.fn(async () => comMovimentos) });
    const aoAbrirMetricas = vi.fn();
    render(comTopo(<Financeiro aoAbrirMetricas={aoAbrirMetricas} />));
    const lista = await screen.findByRole('list', { name: 'Lançamentos' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(4);
    const mesa = linhaDe('Mesa 3');
    expect(within(mesa).getByText('03/12/2026')).toBeTruthy();
    expect(within(mesa).getByText('Vendas')).toBeTruthy();
    expect(within(mesa).getByText('Caixa')).toBeTruthy();
    expect(within(mesa).getByText('+ R$ 50,00')).toBeTruthy();
    expect(within(linhaDe('Fiado de Rita')).getByText('Fiado')).toBeTruthy();
    expect(within(linhaDe('Compra – NF 1234')).getByText('Fornecedores')).toBeTruthy();
    expect(within(linhaDe('Compra – NF 1234')).getByText('− R$ 100,00')).toBeTruthy();
    expect(within(linhaDe('Conta de luz')).getByText('Financeiro')).toBeTruthy();
    expect(screen.getByText('− R$ 40,00')).toBeTruthy(); // saldo negativo

    await u.click(screen.getByRole('button', { name: /Entradas/ }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    await u.click(screen.getByRole('button', { name: /Saídas/ }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('Mesa 3')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Mostrar tudo' }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(4);

    // o filtro (ícone): por origem
    await u.click(screen.getByRole('button', { name: 'Filtrar' }));
    await u.click(screen.getByRole('menuitemradio', { name: 'Fornecedores' }));
    expect(within(lista).getAllByRole('listitem')).toHaveLength(1);

    await u.click(screen.getByRole('button', { name: /Custo \(CMV\)/ }));
    expect(aoAbrirMetricas).toHaveBeenCalled();
  });

  it('o Pago do Financeiro na lista estorna com motivo e PIN do gerente', async () => {
    const u = userEvent.setup();
    const api = instalar({ financeiroPeriodo: vi.fn(async () => comMovimentos) });
    render(comTopo(<Financeiro />));
    await screen.findByRole('list', { name: 'Lançamentos' });
    expect(within(linhaDe('Mesa 3')).queryByRole('button', { name: 'Estornar' })).toBeNull();
    await u.click(within(linhaDe('Conta de luz')).getByRole('button', { name: 'Estornar' }));
    const d = screen.getByRole('dialog');
    await u.type(within(d).getByLabelText('Motivo'), 'lançado errado');
    await u.type(within(d).getByLabelText('PIN do gerente'), '9999');
    await u.click(within(d).getByRole('button', { name: 'Estornar' }));
    expect(api.estornarLancamentoFinanceiro).toHaveBeenCalledWith('l9', 'lançado errado', '9999');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.financeiroPeriodo).toHaveBeenCalledTimes(2);
  });

  it('+ Lançar abre a subpágina Lançar', async () => {
    const u = userEvent.setup();
    instalar();
    render(comTopo(<Financeiro />));
    await screen.findByText('Sem movimentações no período selecionado.');
    await u.click(screen.getByRole('button', { name: 'Lançar' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Lançar' })).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('tab', { name: 'Lançamentos' })).toBeTruthy();
  });

  it('relê ao voltar o foco para a janela', async () => {
    const api = instalar();
    render(comTopo(<Financeiro />));
    await screen.findByText('Sem movimentações no período selecionado.');
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(api.financeiroPeriodo).toHaveBeenCalledTimes(2));
  });
});

describe('Financeiro: A receber', () => {
  it('fiado por cliente (só leitura, com link ao perfil) e as parcelas do Financeiro; vencida em vermelho', async () => {
    const u = userEvent.setup();
    instalar();
    const aoAbrirCliente = vi.fn();
    render(comTopo(<Financeiro abaInicial="A receber" aoAbrirCliente={aoAbrirCliente} />));
    const fiado = await screen.findByRole('list', { name: 'Fiado' });
    expect(within(fiado).getByText('Maria')).toBeTruthy();
    expect(within(fiado).getByText('R$ 42,00')).toBeTruthy();
    expect(within(fiado).queryByRole('button', { name: 'Receber' })).toBeNull();
    await u.click(within(fiado).getByRole('button', { name: 'Ver perfil' }));
    expect(aoAbrirCliente).toHaveBeenCalledWith('k2');

    const fin = screen.getByRole('list', { name: 'A receber do Financeiro' });
    const linha = within(fin).getByText('Encomenda').closest('li')!;
    expect(linha.className).toContain('fin-vencida');
    expect(within(linha).getByText('01/12/2026')).toBeTruthy();
    expect(within(linha).getByText('Rita')).toBeTruthy();
    expect(within(linha).getByText('Vencida')).toBeTruthy();
  });

  it('Receber: valor padrão = saldo, parcial com a forma', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro abaInicial="A receber" />));
    const fin = await screen.findByRole('list', { name: 'A receber do Financeiro' });
    await u.click(within(fin).getByRole('button', { name: 'Receber' }));
    const d = screen.getByRole('dialog', { name: 'Receber' });
    const valor = within(d).getByLabelText('Valor') as HTMLInputElement;
    expect(valor.value).toBe('50,00');
    await u.clear(valor);
    await u.type(valor, '15,00');
    await u.click(within(d).getByLabelText('Pix'));
    await u.click(within(d).getByRole('button', { name: 'Receber' }));
    expect(api.quitarFinanceiro).toHaveBeenCalledWith(expect.objectContaining({
      lancamentoId: 'r1', parcela: 1, valorCentavos: 1500, forma: 'pix',
    }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.financeiroAReceber).toHaveBeenCalledTimes(2);
  });

  it('Comprovante tira de novo o comprovante do A receber, em 2 vias (F4)', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro abaInicial="A receber" />));
    const fin = await screen.findByRole('list', { name: 'A receber do Financeiro' });
    await u.click(within(fin).getByRole('button', { name: 'Comprovante' }));
    expect(api.imprimirComprovanteAReceber).toHaveBeenCalledWith('r1', true);
    expect((await screen.findByRole('status')).textContent).toBe('Comprovante enviado para a impressora do caixa.');
  });

  it('a data do recebimento não passa de hoje (F2)', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro abaInicial="A receber" />));
    const fin = await screen.findByRole('list', { name: 'A receber do Financeiro' });
    await u.click(within(fin).getByRole('button', { name: 'Receber' }));
    const d = screen.getByRole('dialog', { name: 'Receber' });
    const data = within(d).getByLabelText('Recebido em') as HTMLInputElement;
    expect(data.getAttribute('max')).toBe(data.value);
    const [a, m, dd] = data.value.split('-').map(Number) as [number, number, number];
    const amanha = new Date(a, m - 1, dd + 1);
    const p = (x: number) => String(x).padStart(2, '0');
    await u.clear(data);
    await u.type(data, `${amanha.getFullYear()}-${p(amanha.getMonth() + 1)}-${p(amanha.getDate())}`);
    await u.click(within(d).getByRole('button', { name: 'Receber' }));
    expect(within(d).getByRole('alert').textContent).toBe('A data não pode ser depois de hoje.');
    expect(api.quitarFinanceiro).not.toHaveBeenCalled();
  });

  it('Estornar pede motivo e PIN do gerente; o erro do main aparece', async () => {
    const u = userEvent.setup();
    const api = instalar({ estornarLancamentoFinanceiro: vi.fn(async () => { throw new Error('Estorne os recebimentos antes.'); }) });
    render(comTopo(<Financeiro abaInicial="A receber" />));
    const fin = await screen.findByRole('list', { name: 'A receber do Financeiro' });
    await u.click(within(fin).getByRole('button', { name: 'Estornar' }));
    const d = screen.getByRole('dialog');
    expect((within(d).getByRole('button', { name: 'Estornar' }) as HTMLButtonElement).disabled).toBe(true);
    await u.type(within(d).getByLabelText('Motivo'), 'erro');
    await u.type(within(d).getByLabelText('PIN do gerente'), '9999');
    await u.click(within(d).getByRole('button', { name: 'Estornar' }));
    expect(api.estornarLancamentoFinanceiro).toHaveBeenCalledWith('r1', 'erro', '9999');
    expect(await within(d).findByText('Estorne os recebimentos antes.')).toBeTruthy();
  });
});

describe('Financeiro: A pagar', () => {
  it('vencidos em vermelho e os de até 3 dias em amarelo; origem de cada linha', async () => {
    instalar();
    render(comTopo(<Financeiro abaInicial="A pagar" />));
    const lista = await screen.findByRole('list', { name: 'A pagar' });
    expect(within(lista).getAllByRole('listitem')).toHaveLength(3);
    expect(linhaDe('Compra – NF 1234').className).toContain('fin-vencida');
    expect(within(linhaDe('Compra – NF 1234')).getByText('Fornecedores')).toBeTruthy();
    expect(within(linhaDe('Compra – NF 1234')).getByText('Ambev · Mercadoria')).toBeTruthy();
    expect(linhaDe('Conta de luz').className).toContain('fin-em-breve');
    expect(within(linhaDe('Aluguel')).getByText('Recorrente')).toBeTruthy();
    expect(linhaDe('Aluguel').className).not.toMatch(/fin-vencida|fin-em-breve/);
  });

  it('a conta de fornecedor paga com o pagarConta de sempre', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro abaInicial="A pagar" />));
    await screen.findByRole('list', { name: 'A pagar' });
    await u.click(within(linhaDe('Compra – NF 1234')).getByRole('button', { name: 'Pagar' }));
    const d = screen.getByRole('dialog', { name: 'Pagar conta' });
    await u.click(within(d).getByRole('button', { name: 'Pagar' }));
    expect(api.pagarConta).toHaveBeenCalledWith(expect.objectContaining({ compraId: 'k1', parcela: 1, valorCentavos: 132000, forma: 'dinheiro' }));
    expect(api.quitarFinanceiro).not.toHaveBeenCalled();
  });

  it('A pagar do Financeiro e recorrente pagam com quitarFinanceiro; Dinheiro do caixa só com o caixa aberto', async () => {
    const u = userEvent.setup();
    const api = instalar({ sessaoAberta: vi.fn(async () => ({ abertaEm: '2026-12-03T11:00:00Z' })) });
    render(comTopo(<Financeiro abaInicial="A pagar" />));
    await screen.findByRole('list', { name: 'A pagar' });
    await u.click(within(linhaDe('Aluguel')).getByRole('button', { name: 'Pagar' }));
    const d = screen.getByRole('dialog', { name: 'Pagar' });
    await u.click(await within(d).findByLabelText('Dinheiro do caixa'));
    await u.click(within(d).getByRole('button', { name: 'Pagar' }));
    expect(api.quitarFinanceiro).toHaveBeenCalledWith(expect.objectContaining({
      lancamentoId: 'recorrente:rec:2026-12', parcela: 1, valorCentavos: 300000, forma: 'dinheiro_caixa',
    }));
  });
});

describe('Financeiro: Pagos e Recorrentes', () => {
  it('Pagos do período, com Estornar (gerente)', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro abaInicial="Pagos" />));
    const lista = await screen.findByRole('list', { name: 'Pagos' });
    expect(api.financeiroPagos).toHaveBeenCalledWith('ultimos_7');
    expect(within(lista).getByText('R$ 120,00')).toBeTruthy();
    expect(within(lista).getByText('Boleto')).toBeTruthy();
    await u.click(within(lista).getByRole('button', { name: 'Estornar' }));
    const d = screen.getByRole('dialog');
    await u.type(within(d).getByLabelText('Motivo'), 'pago duas vezes');
    await u.type(within(d).getByLabelText('PIN do gerente'), '9999');
    await u.click(within(d).getByRole('button', { name: 'Estornar' }));
    expect(api.estornarQuitacaoFinanceiro).toHaveBeenCalledWith('q2', 'pago duas vezes', '9999');
  });

  it('Pagos de conta de fornecedor estornam com estornarPagamentoConta', async () => {
    const u = userEvent.setup();
    const api = instalar({ financeiroPagos: vi.fn(async () => [{ ...pagosLista[0]!, estorno: 'conta', id: 'cp1', origem: 'fornecedores' }]) });
    render(comTopo(<Financeiro abaInicial="Pagos" />));
    const lista = await screen.findByRole('list', { name: 'Pagos' });
    await u.click(within(lista).getByRole('button', { name: 'Estornar' }));
    const d = screen.getByRole('dialog');
    await u.type(within(d).getByLabelText('Motivo'), 'x');
    await u.type(within(d).getByLabelText('PIN do gerente'), '9999');
    await u.click(within(d).getByRole('button', { name: 'Estornar' }));
    expect(api.estornarPagamentoConta).toHaveBeenCalledWith('cp1', 'x', '9999');
  });

  it('Recorrentes: descrição, dia, valor, categoria, próxima e Encerrar com PIN', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Financeiro abaInicial="Recorrentes" />));
    const lista = await screen.findByRole('list', { name: 'Recorrentes' });
    const linha = within(lista).getByText('Aluguel', { selector: 'strong' }).closest('li')!;
    expect(within(linha).getByText('Todo dia 10')).toBeTruthy();
    expect(within(linha).getByText('R$ 3.000,00')).toBeTruthy();
    expect(within(linha).getByText('Próxima: 10/12/2026')).toBeTruthy();
    await u.click(within(linha).getByRole('button', { name: 'Encerrar' }));
    const d = screen.getByRole('dialog');
    await u.type(within(d).getByLabelText('PIN do gerente'), '9999');
    await u.click(within(d).getByRole('button', { name: 'Encerrar' }));
    expect(api.encerrarRecorrente).toHaveBeenCalledWith('rec', '9999');
    expect(api.financeiroRecorrentes).toHaveBeenCalledTimes(2);
  });
});

describe('Financeiro no menu e no perfil do cliente', () => {
  const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
  const casca = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), devedores: vi.fn(async () => []), listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []),
    aPagarPorFornecedor: vi.fn(async () => []), comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
    listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), filaImpressao: vi.fn(async () => []),
    listarImpressoras: vi.fn(async () => []),
  };
  const perfil = {
    cliente: {
      id: 'k1', lojaId: 'origem', nome: 'Rita', telefone: '11988881111', email: null, aniversarioDia: null, aniversarioMes: null,
      tipoDocumento: null, documento: null, razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '',
      atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: '2026-12-01T12:00:00Z',
    },
    numeros: { totalGastoCentavos: 0, ticketMedioCentavos: 0, ultimaCompra: null, frequenciaDias: null, topProdutos: [] },
    compras: [],
    fiado: { devidoCentavos: 2000, recebidoCentavos: 0, comprasAPrazo: [], recebimentos: [] },
    aReceber: [{
      lancamentoId: 'r1', natureza: 'a_receber', itens: [], totalCentavos: 5000, categoria: 'Vendas', descricao: 'Encomenda', clienteId: 'k1',
      fornecedorId: null, fornecedorNome: null, emitidoEm: '2026-12-01', forma: null, pagoEm: null, observacao: '', comprovante: null,
      parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 5000, quitadoCentavos: 1000, saldoCentavos: 4000, quitacoes: [] }],
      estornado: false, criadoEm: '2026-12-01T12:00:00Z',
    }],
  };

  it('o menu Financeiro abre as abas (não mais Em construção)', async () => {
    const u = userEvent.setup();
    instalar(casca);
    render(<App />);
    await u.click(await screen.findByRole('button', { name: 'Financeiro' }));
    expect(await screen.findByRole('tab', { name: 'Lançamentos' })).toBeTruthy();
    expect(screen.queryByText(/está sendo construído/)).toBeNull();
  });

  it('o perfil mostra o fiado e o A receber (Financeiro) separados, e leva ao Financeiro › A receber', async () => {
    const u = userEvent.setup();
    instalar({ ...casca, listarClientes: vi.fn(async () => [perfil.cliente]), devedores: vi.fn(async () => [{ clienteId: 'k1', devidoCentavos: 6000 }]),
      perfilCliente: vi.fn(async () => perfil), listarRegrasLeveN: vi.fn(async () => []) });
    render(<App />);
    await u.click(await screen.findByRole('button', { name: 'Clientes' }));
    await u.click(await screen.findByText('Rita'));
    const fiado = await screen.findByRole('region', { name: 'Fiado' });
    expect(within(fiado).getByText('Fiado R$ 20,00')).toBeTruthy();
    expect(within(fiado).getByText('A receber (Financeiro) R$ 40,00')).toBeTruthy();
    const fin = screen.getByRole('region', { name: 'A receber (Financeiro)' });
    expect(within(fin).getByText('Encomenda')).toBeTruthy();
    expect(within(fin).getByText('10/12/2026')).toBeTruthy();
    await u.click(within(fin).getByRole('button', { name: 'Receber no Financeiro' }));
    expect(await screen.findByRole('list', { name: 'A receber do Financeiro' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'A receber' }).getAttribute('aria-selected')).toBe('true');
  });
  it('fiado zerado com A receber do Financeiro aberto: o cartão Fiado fica Em dia, sem a borda vermelha (F7)', async () => {
    const u = userEvent.setup();
    const semFiado = { ...perfil, fiado: { ...perfil.fiado, devidoCentavos: 0 } };
    instalar({ ...casca, listarClientes: vi.fn(async () => [perfil.cliente]), devedores: vi.fn(async () => [{ clienteId: 'k1', devidoCentavos: 4000 }]),
      perfilCliente: vi.fn(async () => semFiado), listarRegrasLeveN: vi.fn(async () => []) });
    render(<App />);
    await u.click(await screen.findByRole('button', { name: 'Clientes' }));
    await u.click(await screen.findByText('Rita'));
    const fiado = await screen.findByRole('region', { name: 'Fiado' });
    expect(within(fiado).getByText('Em dia')).toBeTruthy();
    expect(fiado.className).not.toContain('devendo');
    expect(within(screen.getByRole('region', { name: 'A receber (Financeiro)' })).getByText('Encomenda')).toBeTruthy();
  });
});
