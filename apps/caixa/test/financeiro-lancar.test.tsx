// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CATEGORIAS_PADRAO, type Fornecedor, type ResumoPeriodo } from '@origem/core';
import { reais } from '@origem/ui';
import type { PeriodoFinanceiro } from '../src/shared/api';
import { Financeiro } from '../src/renderer/src/telas/financeiro/Financeiro';
import { comTopo } from './topo-de-teste';

// 03/12/2026 12:00 em São Paulo
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const ZERO: ResumoPeriodo = { entradasCentavos: 0, saidasCentavos: 0, saldoCentavos: 0, cmvCentavos: 0, lucroRecebidoCentavos: 0 };
const vazio: PeriodoFinanceiro = { de: '2026-11-27T03:00:00.000Z', ate: '2026-12-04T03:00:00.000Z', resumo: ZERO, movimentos: [] };
const ambev = { id: 'f1', lojaId: 'origem', nome: 'Ambev', ativo: true } as unknown as Fornecedor;

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    financeiroPeriodo: vi.fn(async () => vazio),
    financeiroAReceber: vi.fn(async () => ({ fiado: [], financeiro: [] })),
    financeiroAPagar: vi.fn(async () => []),
    financeiroPagos: vi.fn(async () => []),
    financeiroRecorrentes: vi.fn(async () => []),
    sessaoAberta: vi.fn(async () => null),
    listarFornecedores: vi.fn(async () => [ambev]),
    categoriasFinanceiro: vi.fn(async () => [...CATEGORIAS_PADRAO, 'Limpeza']),
    lancarFinanceiro: vi.fn(async (_l: unknown) => ({ lancamentos: [{}], avisos: [] })),
    criarRecorrente: vi.fn(async () => {}),
    listarProdutos: vi.fn(async () => []),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

type U = ReturnType<typeof userEvent.setup>;

async function abrirLancar(u: U) {
  render(comTopo(<Financeiro />));
  await screen.findByText('Sem movimentações no período selecionado.');
  await u.click(screen.getByRole('button', { name: 'Lançar' }));
}

const cartao = (titulo: string) => screen.getByRole('button', { name: new RegExp(`^${titulo.replace(/[()]/g, '\\$&')}`) });

async function irParaConfira(u: U, tipo: 'A pagar' | 'Pago' | 'Recorrente (pago todo mês)') {
  await abrirLancar(u);
  await u.click(cartao(tipo));
  await u.click(cartao('Digitar na mão'));
  await screen.findByRole('heading', { name: 'Confira e lance' });
}

const item = (n: number) => screen.getByRole('listitem', { name: `Item ${n}` });

async function preencherItem(u: U, n: number, oQue: string, qtd: string, valor: string, categoria?: string) {
  const li = item(n);
  await u.type(within(li).getByLabelText('O que é'), oQue);
  const q = within(li).getByLabelText('Quantidade');
  await u.clear(q);
  await u.type(q, qtd);
  await u.type(within(li).getByLabelText('Valor unitário'), valor);
  if (categoria) await u.selectOptions(within(li).getByLabelText('Categoria do item'), categoria);
}

describe('Lançar: os 4 cartões (print lancar-custo)', () => {
  it('textos do print; Voltar volta para o Financeiro', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirLancar(u);
    expect(screen.getByRole('heading', { level: 1, name: 'Lançar' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Lançar' })).toBeTruthy();
    expect(screen.getByText('O que você está lançando? Cada escolha vai para a aba com esse nome.')).toBeTruthy();
    for (const [t, d] of [
      ['A receber', 'Alguém vai me pagar. Ex.: cliente que combinou pagar dia 30.'],
      ['A pagar', 'Ainda vou pagar, tem vencimento. Ex.: boleto da luz que vence dia 10.'],
      ['Pago', 'Já paguei e quero lançar. Ex.: compras do mercadinho de hoje.'],
      ['Recorrente (pago todo mês)', 'Vence todo mês no mesmo dia. Ex.: aluguel, internet, água.'],
    ]) {
      expect(cartao(t!)).toBeTruthy();
      expect(screen.getByText(d!)).toBeTruthy();
    }
    await u.click(screen.getByRole('button', { name: '← Voltar' }));
    expect(screen.getByRole('tab', { name: 'Lançamentos' })).toBeTruthy();
  });
});

describe('Por foto ou na mão? (prints 3, 5 e 6)', () => {
  it('A pagar: textos, pílula com trocar; foto e PDF em construção; o ‹ do topo volta um passo', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirLancar(u);
    await u.click(cartao('A pagar'));
    expect(screen.getByRole('heading', { level: 2, name: 'Por foto ou na mão?' })).toBeTruthy();
    expect(screen.getByText('Tire a foto do papel e a IA lê tudo, ou digite você mesmo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A pagar · trocar' })).toBeTruthy();
    expect(screen.getByText('Cupom, nota, boleto ou recibo. A IA lê e preenche.')).toBeTruthy();
    expect(screen.getByText('Uma foto da galeria ou o PDF do boleto.')).toBeTruthy();
    expect(screen.getByText('Sem papel: você escreve o que foi, o valor e a categoria.')).toBeTruthy();

    await u.click(cartao('Tirar foto agora'));
    expect(screen.getByRole('heading', { name: 'Tirar foto agora' }).closest('.em-construcao')).toBeTruthy();
    await u.click(cartao('Enviar imagem ou PDF'));
    expect(screen.getByRole('heading', { name: 'Enviar imagem ou PDF' }).closest('.em-construcao')).toBeTruthy();

    await u.click(screen.getByRole('button', { name: 'A pagar · trocar' }));
    expect(screen.getByText('O que você está lançando? Cada escolha vai para a aba com esse nome.')).toBeTruthy();

    await u.click(cartao('Pago'));
    expect(screen.getByRole('button', { name: 'Pago · trocar' })).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Lançar' })).toBeTruthy();

    await u.click(cartao('Recorrente (pago todo mês)'));
    expect(screen.getByRole('button', { name: 'Recorrente (pago todo mês) · trocar' })).toBeTruthy();
  });

  it('A receber vai direto para o formulário dele', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirLancar(u);
    await u.click(cartao('A receber'));
    expect(screen.getByRole('button', { name: 'A receber · trocar' })).toBeTruthy();
    expect(screen.queryByText('Por foto ou na mão?')).toBeNull();
    expect(screen.getByLabelText('Buscar produto ou bipar')).toBeTruthy();
    await u.click(screen.getByRole('button', { name: '← Voltar' }));
    expect(cartao('A receber')).toBeTruthy();
  });
});

describe('Confira e lance: A pagar (print 4)', () => {
  it('textos do print e o lançamento de uma vez só, com fornecedor digitado; volta para A pagar com o recado', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await irParaConfira(u, 'A pagar');
    expect(screen.getByText('Confira os valores e diga a categoria. Um lançamento por categoria.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A pagar · trocar' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar cadastrado ou digitar')).toBeTruthy();
    expect((screen.getByLabelText('Forma de pagamento') as HTMLSelectElement).value).toBe('dinheiro');
    expect(screen.queryByRole('option', { name: 'Dinheiro do caixa' })).toBeNull();
    expect((screen.getByLabelText('Data de emissão') as HTMLInputElement).value).toBe('2026-12-03');
    expect((screen.getByLabelText('Vence em') as HTMLInputElement).value).toBe('2026-12-03');
    expect(screen.getByText('É nesta data que o aviso chega.')).toBeTruthy();
    expect(screen.getByText('Em quantas vezes')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Uma vez só' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Observação')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Escolha a categoria' })).toBeTruthy();
    expect(screen.getByText('Marca todos os itens de uma vez. Dá para trocar um ou outro abaixo.')).toBeTruthy();
    expect(screen.getByText('Itens (1)')).toBeTruthy();
    expect(within(item(1)).getByPlaceholderText('O que é')).toBeTruthy();
    expect(within(item(1)).getByRole('option', { name: 'Sem categoria' })).toBeTruthy();
    expect(screen.getByText('TOTAL')).toBeTruthy();
    expect(screen.getByTestId('total').textContent).toBe(reais(0));
    const lancar = screen.getByRole('button', { name: 'Lançar em A pagar' }) as HTMLButtonElement;
    expect(lancar.disabled).toBe(true);

    await u.type(screen.getByLabelText('Fornecedor'), 'Enel');
    await u.selectOptions(screen.getByLabelText('Forma de pagamento'), 'boleto');
    await u.clear(screen.getByLabelText('Vence em'));
    await u.type(screen.getByLabelText('Vence em'), '2026-12-10');
    await u.type(screen.getByLabelText('Observação'), 'conta de novembro');
    await preencherItem(u, 1, 'Conta de luz', '1', '120,50');
    expect(screen.getByText('Escolha a categoria de todos os itens.')).toBeTruthy();
    await u.selectOptions(screen.getByLabelText('Categoria de tudo'), 'Energia');
    expect((within(item(1)).getByLabelText('Categoria do item') as HTMLSelectElement).value).toBe('Energia');
    expect(within(item(1)).getByLabelText('Total do item').textContent).toBe(reais(12050));
    expect(screen.getByTestId('total').textContent).toBe(reais(12050));

    await u.click(lancar);
    expect(api.lancarFinanceiro).toHaveBeenCalledTimes(1);
    const l = api.lancarFinanceiro.mock.calls[0]![0] as Record<string, unknown>;
    expect(l).toEqual({
      lancamentoId: expect.any(String), natureza: 'a_pagar', fornecedorId: null, fornecedorNome: 'Enel', forma: 'boleto',
      emitidoEm: '2026-12-03', observacao: 'conta de novembro',
      itens: [{ descricao: 'Conta de luz', quantidade: 1, valorUnitarioCentavos: 12050, categoria: 'Energia' }],
      parcelas: [{ numero: 1, vencimento: '2026-12-10', valorCentavos: 12050 }],
    });
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Lançado em A pagar.');
    expect(screen.getByRole('tab', { name: 'A pagar' }).getAttribute('aria-selected')).toBe('true');
  });

  it('fornecedor cadastrado; duas categorias e parcelado (a cada 30 dias, editável; a soma tem de bater)', async () => {
    const u = userEvent.setup();
    const api = instalar({ lancarFinanceiro: vi.fn(async (_l: unknown) => ({ lancamentos: [{}, {}], avisos: [] })) });
    await irParaConfira(u, 'A pagar');
    await u.type(screen.getByLabelText('Fornecedor'), 'amb');
    await u.click(await screen.findByRole('option', { name: 'Ambev' }));
    expect((screen.getByLabelText('Fornecedor') as HTMLInputElement).value).toBe('Ambev');
    expect(screen.getByText('cadastrado')).toBeTruthy();

    await preencherItem(u, 1, 'Detergente', '2', '5', 'Limpeza');
    await u.click(screen.getByRole('button', { name: 'Adicionar item' }));
    expect(screen.getByText('Itens (2)')).toBeTruthy();
    await preencherItem(u, 2, 'Botijão', '1', '100', 'Gás');
    expect(screen.getByTestId('total').textContent).toBe(reais(11000));

    await u.click(screen.getByRole('button', { name: 'Parcelado' }));
    const n = screen.getByLabelText('Número de parcelas');
    await u.clear(n);
    await u.type(n, '3');
    expect(screen.getAllByLabelText(/^Vencimento da parcela/).map((x) => (x as HTMLInputElement).value)).toEqual(['2026-12-03', '2027-01-02', '2027-02-01']);
    expect(screen.getAllByLabelText(/^Valor da parcela/).map((x) => (x as HTMLInputElement).value)).toEqual(['36,66', '36,66', '36,68']);

    fireEvent.change(screen.getByLabelText('Vencimento da parcela 2'), { target: { value: '2027-01-05' } });
    const v1 = screen.getByLabelText('Valor da parcela 1');
    await u.clear(v1);
    await u.type(v1, '40');
    const lancar = screen.getByRole('button', { name: 'Lançar em A pagar' }) as HTMLButtonElement;
    expect(screen.getByText(`As parcelas somam ${reais(11334)}; o total é ${reais(11000)}.`)).toBeTruthy();
    expect(lancar.disabled).toBe(true);
    const v3 = screen.getByLabelText('Valor da parcela 3');
    await u.clear(v3);
    await u.type(v3, '33,34');
    expect(lancar.disabled).toBe(false);

    await u.click(screen.getByRole('button', { name: `Tirar o item 1` }));
    await u.click(screen.getByRole('button', { name: 'Adicionar item' }));
    await preencherItem(u, 2, 'Detergente', '2', '5', 'Limpeza');

    await u.click(lancar);
    expect(api.lancarFinanceiro.mock.calls[0]![0]).toMatchObject({
      natureza: 'a_pagar', fornecedorId: 'f1', fornecedorNome: 'Ambev', forma: 'dinheiro',
      itens: [
        { descricao: 'Botijão', quantidade: 1, valorUnitarioCentavos: 10000, categoria: 'Gás' },
        { descricao: 'Detergente', quantidade: 2, valorUnitarioCentavos: 500, categoria: 'Limpeza' },
      ],
      parcelas: [
        { numero: 1, vencimento: '2026-12-03', valorCentavos: 4000 },
        { numero: 2, vencimento: '2027-01-05', valorCentavos: 3666 },
        { numero: 3, vencimento: '2027-02-01', valorCentavos: 3334 },
      ],
    });
    expect(await screen.findByRole('status')).toHaveProperty('textContent', '2 lançamentos em A pagar, um por categoria.');
  });

  it('+ nova categoria (texto livre) e o erro do main aparece; tentar de novo usa o mesmo lancamentoId', async () => {
    const u = userEvent.setup();
    const lancarFinanceiro = vi.fn().mockRejectedValueOnce(new Error('Fornecedor não encontrado'))
      .mockResolvedValueOnce({ lancamentos: [{}], avisos: [] });
    instalar({ lancarFinanceiro });
    await irParaConfira(u, 'A pagar');
    await preencherItem(u, 1, 'Dedetização', '1', '200');
    await u.selectOptions(screen.getByLabelText('Categoria de tudo'), '+ nova');
    await u.type(screen.getByLabelText('Nova categoria'), 'Controle de pragas');
    await u.click(screen.getByRole('button', { name: 'Usar' }));
    expect((within(item(1)).getByLabelText('Categoria do item') as HTMLSelectElement).value).toBe('Controle de pragas');
    await u.click(screen.getByRole('button', { name: 'Lançar em A pagar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Fornecedor não encontrado');
    await u.click(screen.getByRole('button', { name: 'Lançar em A pagar' }));
    expect(lancarFinanceiro).toHaveBeenCalledTimes(2);
    const [a, b] = lancarFinanceiro.mock.calls.map((c) => (c[0] as { lancamentoId: string }).lancamentoId);
    expect(a).toBe(b);
    expect(lancarFinanceiro.mock.calls[1]![0]).toMatchObject({ itens: [{ categoria: 'Controle de pragas' }] });
  });
});

describe('Confira e lance: fornecedor digitado e valor do item (F1, F6)', () => {
  it('nome digitado igual a um cadastrado liga o id; item sem valor ou com R$ 0,00 pede o valor', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await irParaConfira(u, 'A pagar');
    await u.type(screen.getByLabelText('Fornecedor'), '  aMBEV ');
    await u.type(within(item(1)).getByLabelText('O que é'), 'Cerveja');
    await u.selectOptions(within(item(1)).getByLabelText('Categoria do item'), 'Mercadoria');
    const lancar = screen.getByRole('button', { name: 'Lançar em A pagar' }) as HTMLButtonElement;
    expect(screen.getByText('Informe o valor de cada item')).toBeTruthy();
    await u.type(within(item(1)).getByLabelText('Valor unitário'), '0');
    expect(screen.getByText('Informe o valor de cada item')).toBeTruthy();
    expect(lancar.disabled).toBe(true);
    await u.clear(within(item(1)).getByLabelText('Valor unitário'));
    await u.type(within(item(1)).getByLabelText('Valor unitário'), '10');
    await u.click(lancar);
    expect(api.lancarFinanceiro.mock.calls[0]![0]).toMatchObject({ fornecedorId: 'f1', fornecedorNome: 'Ambev' });
  });

  it('no Recorrente também', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await irParaConfira(u, 'Recorrente (pago todo mês)');
    await u.type(screen.getByLabelText('Descrição'), 'Chopp');
    await u.type(screen.getByLabelText('Valor'), '50');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'Mercadoria');
    await u.type(screen.getByLabelText('Fornecedor (opcional)'), 'ambev');
    await u.click(screen.getByRole('button', { name: 'Lançar em Recorrentes' }));
    expect(api.criarRecorrente).toHaveBeenCalledWith(expect.objectContaining({ fornecedorId: 'f1', fornecedorNome: 'Ambev' }));
  });
});

describe('Confira e lance: Pago', () => {
  it('Pago em (até hoje), sem parcelas, Dinheiro do caixa só com o caixa aberto e Pago em hoje; Lançar em Pagos', async () => {
    const u = userEvent.setup();
    const api = instalar({ sessaoAberta: vi.fn(async () => ({ id: 's1' })) });
    await irParaConfira(u, 'Pago');
    expect(screen.getByRole('button', { name: 'Pago · trocar' })).toBeTruthy();
    expect(screen.queryByLabelText('Vence em')).toBeNull();
    expect(screen.queryByText('Em quantas vezes')).toBeNull();
    expect(screen.queryByText('É nesta data que o aviso chega.')).toBeNull();
    expect(await screen.findByRole('option', { name: 'Dinheiro do caixa' })).toBeTruthy();
    await u.selectOptions(screen.getByLabelText('Forma de pagamento'), 'dinheiro_caixa');
    await preencherItem(u, 1, 'Mercadinho', '1', '35', 'Mercadoria');

    const pagoEm = screen.getByLabelText('Pago em');
    fireEvent.change(pagoEm, { target: { value: '2026-12-04' } });
    const lancar = screen.getByRole('button', { name: 'Lançar em Pagos' }) as HTMLButtonElement;
    expect(screen.getByText('A data do pagamento não pode ser depois de hoje.')).toBeTruthy();
    expect(lancar.disabled).toBe(true);
    // Dinheiro do caixa só com Pago em hoje (F3): outro dia tira a opção e volta para Dinheiro
    fireEvent.change(pagoEm, { target: { value: '2026-12-02' } });
    expect(screen.queryByRole('option', { name: 'Dinheiro do caixa' })).toBeNull();
    expect((screen.getByLabelText('Forma de pagamento') as HTMLSelectElement).value).toBe('dinheiro');
    fireEvent.change(pagoEm, { target: { value: '2026-12-03' } });
    await u.selectOptions(screen.getByLabelText('Forma de pagamento'), 'dinheiro_caixa');

    await u.click(lancar);
    expect(api.lancarFinanceiro.mock.calls[0]![0]).toEqual({
      lancamentoId: expect.any(String), natureza: 'pago', fornecedorId: null, fornecedorNome: null, forma: 'dinheiro_caixa',
      emitidoEm: '2026-12-03', pagoEm: '2026-12-03', observacao: '',
      itens: [{ descricao: 'Mercadinho', quantidade: 1, valorUnitarioCentavos: 3500, categoria: 'Mercadoria' }],
    });
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Lançado em Pagos.');
    expect(screen.getByRole('tab', { name: 'Pagos' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('Confira e lance: Recorrente', () => {
  it('descrição, valor, dia, categoria, fornecedor opcional, forma e Começa em; Lançar em Recorrentes', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await irParaConfira(u, 'Recorrente (pago todo mês)');
    expect(screen.getByRole('button', { name: 'Recorrente (pago todo mês) · trocar' })).toBeTruthy();
    expect((screen.getByLabelText('Começa em') as HTMLInputElement).value).toBe('2026-12');
    expect(screen.queryByRole('option', { name: 'Dinheiro do caixa' })).toBeNull();
    const lancar = screen.getByRole('button', { name: 'Lançar em Recorrentes' }) as HTMLButtonElement;
    expect(lancar.disabled).toBe(true);

    await u.type(screen.getByLabelText('Descrição'), 'Aluguel da loja');
    await u.type(screen.getByLabelText('Valor'), '3.000,00');
    const dia = screen.getByLabelText('Dia do vencimento');
    await u.clear(dia);
    await u.type(dia, '32');
    expect(screen.getByText('Escolha um dia de 1 a 31.')).toBeTruthy();
    await u.clear(dia);
    await u.type(dia, '10');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'Aluguel');
    await u.selectOptions(screen.getByLabelText('Forma de pagamento'), 'pix');
    fireEvent.change(screen.getByLabelText('Começa em'), { target: { value: '2027-01' } });
    expect(screen.getByTestId('total').textContent).toBe(reais(300000));

    await u.click(lancar);
    expect(api.criarRecorrente).toHaveBeenCalledWith({
      recorrenteId: expect.any(String), descricao: 'Aluguel da loja', valorCentavos: 300000, dia: 10, categoria: 'Aluguel',
      fornecedorId: null, fornecedorNome: null, forma: 'pix', desde: '2027-01',
    });
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Lançado em Recorrentes.');
    expect(screen.getByRole('tab', { name: 'Recorrentes' }).getAttribute('aria-selected')).toBe('true');
  });
});
