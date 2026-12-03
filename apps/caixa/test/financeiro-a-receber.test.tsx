// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import { CATEGORIAS_PADRAO, type Cliente, type NovoLancamento, type Produto, type ResumoPeriodo } from '@origem/core';
import type { PeriodoFinanceiro } from '../src/shared/api';
import { Financeiro } from '../src/renderer/src/telas/financeiro/Financeiro';
import { comTopo } from './topo-de-teste';

// 03/12/2026 12:00 em São Paulo
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T15:00:00.000Z'));
  try { localStorage.clear(); } catch { /* sem Storage */ }
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const ZERO: ResumoPeriodo = { entradasCentavos: 0, saidasCentavos: 0, saldoCentavos: 0, cmvCentavos: 0, lucroRecebidoCentavos: 0 };
const vazio: PeriodoFinanceiro = { de: '2026-11-27T03:00:00.000Z', ate: '2026-12-04T03:00:00.000Z', resumo: ZERO, movimentos: [] };
const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const produto = (id: string, nome: string, precoCentavos: number, extra: Partial<Produto> = {}): Produto => ({
  ...base, id, nome, categoria: 'Doces', precoCentavos, codigo: null, faixasPreco: [], combo: null, promocao: null, ficha: { fixos: [], grupos: [] }, ...extra,
});
const PRODUTOS = [
  produto('bolo', 'Bolo de cenoura', 4500, { codigo: '789100' }),
  produto('brigadeiro', 'Brigadeiro', 250),
  produto('pizza', 'Pizza meio a meio', 6000, { ficha: { fixos: [], grupos: [], combinacao: { maxSabores: 2, preco: 'maior' } } as unknown as Produto['ficha'] }),
  produto('velho', 'Produto desativado', 100, { ativo: false }),
];
const cliente = (id: string, nome: string, telefone = ''): Cliente => ({
  id, lojaId: 'origem', nome, telefone, email: null, aniversarioDia: null, aniversarioMes: null, tipoDocumento: null, documento: null,
  razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '', atacadoLiberado: false, arquivado: false, anonimizado: false,
  atualizadoEm: '2026-01-01T00:00:00Z',
});

function instalar(over: Record<string, unknown> = {}) {
  const clientes = [cliente('k1', 'Rita Souza', '11988881111')];
  const api = {
    financeiroPeriodo: vi.fn(async () => vazio),
    financeiroAReceber: vi.fn(async () => ({ fiado: [], financeiro: [] })),
    financeiroAPagar: vi.fn(async () => []),
    financeiroPagos: vi.fn(async () => []),
    financeiroRecorrentes: vi.fn(async () => []),
    sessaoAberta: vi.fn(async () => null),
    listarFornecedores: vi.fn(async () => []),
    categoriasFinanceiro: vi.fn(async () => [...CATEGORIAS_PADRAO]),
    listarProdutos: vi.fn(async () => PRODUTOS),
    listarClientes: vi.fn(async () => [...clientes]),
    devedores: vi.fn(async () => []),
    salvarCliente: vi.fn(async (c: Cliente) => { clientes.push(c); }),
    lancarFinanceiro: vi.fn(async (l: NovoLancamento) => ({ lancamentos: [{ lancamentoId: l.lancamentoId }], avisos: [] })),
    imprimirComprovanteAReceber: vi.fn(async (_id: string, _duas: boolean) => {}),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

type U = ReturnType<typeof userEvent.setup>;

async function abrirAReceber(u: U) {
  render(comTopo(<Financeiro />));
  await screen.findByText('Sem movimentações no período selecionado.');
  await u.click(screen.getByRole('button', { name: 'Lançar' }));
  await u.click(screen.getByRole('button', { name: /^A receber/ }));
  await screen.findByRole('heading', { name: 'Confira e lance' });
}

const resumo = (rotulo: string) => screen.getByTestId(`resumo-${rotulo}`).textContent;
const busca = () => screen.getByLabelText('Buscar produto ou bipar');
const botaoLancar = () => screen.getByRole('button', { name: /^Lançar( e imprimir)?$/ });

async function bipar(u: U, codigo: string) {
  await u.type(busca(), `${codigo}{Enter}`);
}

async function avulso(u: U, oQue: string, valor: string) {
  await u.click(screen.getByRole('button', { name: 'Valor avulso' }));
  const linhas = screen.getAllByRole('listitem', { name: /^Avulso/ });
  const li = linhas[linhas.length - 1]!;
  await u.type(within(li).getByLabelText('O que é'), oQue);
  await u.type(within(li).getByLabelText('Valor'), valor);
}

describe('Lançar A receber (print 1)', () => {
  it('textos do print', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirAReceber(u);
    for (const t of [
      'Como no Caixa: o que ela leva, quem paga, quanto e quando.',
      'Produto do estoque baixa o estoque e conta como venda, igual ao Caixa. O avulso é só o valor: serviço, frete, o que você combinar.',
      'Só valor avulso, sem produto, é o lançamento de hoje: o que é e quanto.',
      'O mesmo Vincular cliente do Caixa: busca por nome, telefone ou CPF, e cadastra na hora.',
      'Com cliente, vira uma venda a prazo no nome dele, com Cobrar no WhatsApp e o histórico no perfil. Sem cliente, fica em Outros a receber, como hoje.',
      'Quando vence, e se é de uma vez ou parcelado.', 'Receber em', 'Em quantas vezes',
      'Imprimir o comprovante ao lançar',
      'O cupom da venda, com os itens e o bloco A prazo, igual ao do Caixa. Dá para tirar de novo depois, no A receber.',
      '2 vias, uma para o cliente assinar',
      'A 1ª via fica com a loja, assinada. A 2ª vai com o cliente. As duas chaves lembram a última escolha neste aparelho.',
      'TOTAL', 'Sem cliente, entra em Outros a receber, como o lançamento de hoje.',
    ]) expect(screen.getByText(t)).toBeTruthy();
    for (const h of ['O que ela está levando', 'Quem vai pagar', 'Prazo', 'Categoria e observação', 'Comprovante']) {
      expect(screen.getByRole('heading', { level: 3, name: h })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'A receber · trocar' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar produto ou bipar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Vincular cliente' })).toBeTruthy();
    for (const c of ['7 dias', '15 dias', '30 dias']) expect(screen.getByRole('button', { name: c })).toBeTruthy();
    expect(screen.getByRole('button', { name: '30 dias' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Data do recebimento') as HTMLInputElement).value).toBe('2027-01-02');
    expect(screen.getByRole('button', { name: 'Uma vez só' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Categoria') as HTMLSelectElement).value).toBe('Vendas');
    expect(screen.getByLabelText('Observação')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Imprimir o comprovante ao lançar' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: '2 vias, uma para o cliente assinar' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('total').textContent).toBe('R$ 0,00');
    expect(resumo('Itens')).toBe('nenhum');
    expect(resumo('Cliente')).toBe('sem cliente');
    expect(resumo('Prazo')).toBe('Uma vez só · 02/01/2027');
    expect(resumo('Comprovante')).toBe('2 vias');
    expect(botaoLancar().textContent).toBe('Lançar e imprimir');
    expect((botaoLancar() as HTMLButtonElement).disabled).toBe(true);
  });

  it('bipe e busca adicionam o produto (preço do balcão, só leitura); bipar de novo soma; o que não lança fica bloqueado', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirAReceber(u);
    await bipar(u, '789100');
    const bolo = await screen.findByRole('listitem', { name: 'Bolo de cenoura' });
    expect((within(bolo).getByLabelText('Quantidade') as HTMLInputElement).value).toBe('1');
    expect(within(bolo).getByLabelText('Preço').textContent).toBe('R$ 45,00');
    expect((busca() as HTMLInputElement).value).toBe('');
    await bipar(u, '789100');
    expect((within(bolo).getByLabelText('Quantidade') as HTMLInputElement).value).toBe('2');
    await bipar(u, '000');
    expect(screen.getByRole('alert').textContent).toBe('Produto não encontrado');
    await u.clear(busca());
    expect(screen.queryByRole('alert')).toBeNull();

    await u.type(busca(), 'brigad');
    await u.click(screen.getByRole('button', { name: 'Brigadeiro' }));
    const brig = screen.getByRole('listitem', { name: 'Brigadeiro' });
    const q = within(brig).getByLabelText('Quantidade');
    await u.clear(q);
    await u.type(q, '10');
    expect(within(brig).getByLabelText('Total do item').textContent).toBe('R$ 25,00');
    expect(screen.getByTestId('total').textContent).toBe('R$ 115,00');
    expect(resumo('Itens')).toBe('2 itens');

    await u.type(busca(), 'pizza');
    await u.click(screen.getByRole('button', { name: 'Pizza meio a meio' }));
    expect(screen.getByRole('alert').textContent).toBe('Este produto não pode ser lançado aqui');
    expect(screen.queryByRole('listitem', { name: 'Pizza meio a meio' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Produto desativado' })).toBeNull();

    await u.click(within(bolo).getByRole('button', { name: 'Tirar Bolo de cenoura' }));
    expect(screen.queryByRole('listitem', { name: 'Bolo de cenoura' })).toBeNull();
  });

  it('Valor avulso: o que é e quanto', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirAReceber(u);
    await u.click(screen.getByRole('button', { name: 'Valor avulso' }));
    expect(screen.getByText('Informe o que é cada item.')).toBeTruthy();
    const li = screen.getByRole('listitem', { name: 'Avulso 1' });
    await u.type(within(li).getByLabelText('O que é'), 'Frete');
    expect(screen.getByText('Informe o valor de cada item')).toBeTruthy();
    await u.type(within(li).getByLabelText('Valor'), '0');
    expect(screen.getByText('Informe o valor de cada item')).toBeTruthy();
    await u.clear(within(li).getByLabelText('Valor'));
    await u.type(within(li).getByLabelText('Valor'), '12,50');
    expect(screen.getByTestId('total').textContent).toBe('R$ 12,50');
    expect(resumo('Itens')).toBe('1 item');
    expect((botaoLancar() as HTMLButtonElement).disabled).toBe(false);
  });

  it('Vincular cliente: busca e escolhe; cadastra na hora; tirar volta para sem cliente', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await abrirAReceber(u);
    await u.click(screen.getByRole('button', { name: 'Vincular cliente' }));
    const janela = screen.getByRole('dialog');
    await u.type(within(janela).getByLabelText('Buscar cliente'), '98888');
    await u.click(await within(janela).findByRole('button', { name: /Rita Souza/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Rita Souza', { selector: '[data-testid="resumo-Cliente"]' })).toBeTruthy();
    expect(screen.queryByText('Sem cliente, entra em Outros a receber, como o lançamento de hoje.')).toBeNull();

    await u.click(screen.getByRole('button', { name: 'Tirar o cliente' }));
    expect(resumo('Cliente')).toBe('sem cliente');

    await u.click(screen.getByRole('button', { name: 'Vincular cliente' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cadastrar novo cliente' }));
    await u.type(screen.getByLabelText('Nome'), 'Joana Lima');
    await u.type(screen.getByLabelText('Telefone'), '11977776666');
    await u.click(screen.getByRole('button', { name: 'Salvar e selecionar' }));
    expect(api.salvarCliente).toHaveBeenCalled();
    expect(await screen.findByText('Joana Lima', { selector: '[data-testid="resumo-Cliente"]' })).toBeTruthy();
  });

  it('prazo: 7, 15 e 30 dias mudam a data; a data se edita; parcelado mensal com valores editáveis', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await abrirAReceber(u);
    await avulso(u, 'Encomenda', '100,00');
    const data = screen.getByLabelText('Data do recebimento') as HTMLInputElement;
    await u.click(screen.getByRole('button', { name: '7 dias' }));
    expect(data.value).toBe('2026-12-10');
    expect(resumo('Prazo')).toBe('Uma vez só · 10/12/2026');
    await u.click(screen.getByRole('button', { name: '15 dias' }));
    expect(data.value).toBe('2026-12-18');
    expect(screen.getByRole('button', { name: '15 dias' }).getAttribute('aria-pressed')).toBe('true');
    await u.clear(data);
    await u.type(data, '2026-12-20');
    expect(screen.getByRole('button', { name: '15 dias' }).getAttribute('aria-pressed')).toBe('false');
    expect(resumo('Prazo')).toBe('Uma vez só · 20/12/2026');

    await u.click(screen.getByRole('button', { name: 'Parcelado' }));
    const n = screen.getByLabelText('Número de parcelas');
    await u.clear(n);
    await u.type(n, '3');
    expect(resumo('Prazo')).toBe('3 vezes');
    expect((screen.getByLabelText('Vencimento da parcela 2') as HTMLInputElement).value).toBe('2027-01-20');
    expect((screen.getByLabelText('Vencimento da parcela 3') as HTMLInputElement).value).toBe('2027-02-20');
    expect((screen.getByLabelText('Valor da parcela 3') as HTMLInputElement).value).toBe('33,34');
    const v1 = screen.getByLabelText('Valor da parcela 1');
    await u.clear(v1);
    await u.type(v1, '40,00');
    expect(screen.getByText('As parcelas somam R$ 106,67; o total é R$ 100,00.')).toBeTruthy();
    const v3 = screen.getByLabelText('Valor da parcela 3');
    await u.clear(v3);
    await u.type(v3, '26,67');
    await u.click(botaoLancar());
    const l = api.lancarFinanceiro.mock.calls[0]![0];
    expect(l.parcelas).toEqual([
      { numero: 1, vencimento: '2026-12-20', valorCentavos: 4000 },
      { numero: 2, vencimento: '2027-01-20', valorCentavos: 3333 },
      { numero: 3, vencimento: '2027-02-20', valorCentavos: 2667 },
    ]);
  });

  it('as chaves do comprovante ficam lembradas neste aparelho; sem imprimir o botão é Lançar', async () => {
    const u = userEvent.setup();
    instalar();
    await abrirAReceber(u);
    await u.click(screen.getByRole('switch', { name: '2 vias, uma para o cliente assinar' }));
    expect(resumo('Comprovante')).toBe('1 via');
    cleanup();
    await abrirAReceber(u);
    expect(screen.getByRole('switch', { name: '2 vias, uma para o cliente assinar' }).getAttribute('aria-checked')).toBe('false');
    expect(resumo('Comprovante')).toBe('1 via');
    await u.click(screen.getByRole('switch', { name: 'Imprimir o comprovante ao lançar' }));
    expect(resumo('Comprovante')).toBe('não imprime');
    expect(botaoLancar().textContent).toBe('Lançar');
    cleanup();
    await abrirAReceber(u);
    expect(screen.getByRole('switch', { name: 'Imprimir o comprovante ao lançar' }).getAttribute('aria-checked')).toBe('false');
  });

  it('Lançar e imprimir grava (produto, avulso, cliente, Vendas) e imprime 2 vias; volta para A receber com o recado', async () => {
    const u = userEvent.setup();
    const api = instalar();
    await abrirAReceber(u);
    await bipar(u, '789100');
    await avulso(u, 'Frete', '10,00');
    await u.click(screen.getByRole('button', { name: 'Vincular cliente' }));
    await u.click(await within(screen.getByRole('dialog')).findByRole('button', { name: /Rita Souza/ }));
    await screen.findByText('Rita Souza', { selector: '[data-testid="resumo-Cliente"]' });
    await u.type(screen.getByLabelText('Observação'), 'Entregar sábado');
    await u.click(botaoLancar());
    const l = api.lancarFinanceiro.mock.calls[0]![0];
    expect(l).toEqual({
      lancamentoId: expect.any(String), natureza: 'a_receber', clienteId: 'k1', emitidoEm: '2026-12-03', observacao: 'Entregar sábado',
      itens: [
        { descricao: 'Bolo de cenoura', quantidade: 1, valorUnitarioCentavos: 4500, categoria: 'Vendas', produtoId: 'bolo' },
        { descricao: 'Frete', quantidade: 1, valorUnitarioCentavos: 1000, categoria: 'Vendas' },
      ],
      parcelas: [{ numero: 1, vencimento: '2027-01-02', valorCentavos: 5500 }],
      comprovante: { imprimir: true, duasVias: true },
    });
    expect(api.imprimirComprovanteAReceber).toHaveBeenCalledWith(l.lancamentoId, true);
    expect((await screen.findByRole('status')).textContent).toBe('Lançado em A receber.');
    expect(screen.getByRole('tab', { name: 'A receber' }).getAttribute('aria-selected')).toBe('true');
  });

  it('sem cliente vai para Outros a receber (sem clienteId); sem imprimir não vai para a fila', async () => {
    const u = userEvent.setup();
    const api = instalar();
    localStorage.setItem('origem.financeiro.comprovante', JSON.stringify({ imprimir: false, duasVias: true }));
    await abrirAReceber(u);
    await avulso(u, 'Conserto', '80,00');
    const categoria = screen.getByLabelText('Categoria');
    await u.selectOptions(categoria, 'Outros');
    await u.click(botaoLancar());
    const l = api.lancarFinanceiro.mock.calls[0]![0];
    expect(l.clienteId).toBeNull();
    expect(l.itens[0]!.categoria).toBe('Outros');
    expect(l.comprovante).toEqual({ imprimir: false, duasVias: true });
    expect(api.imprimirComprovanteAReceber).not.toHaveBeenCalled();
    expect((await screen.findByRole('status')).textContent).toBe('Lançado em A receber.');
  });

  it('a impressão que falha não desfaz o lançamento; um erro ao lançar deixa tentar de novo com a mesma chave', async () => {
    const u = userEvent.setup();
    let vez = 0;
    const api = instalar({
      lancarFinanceiro: vi.fn(async (l: NovoLancamento) => {
        if (vez++ === 0) throw new Error('Entre com o seu PIN');
        return { lancamentos: [{ lancamentoId: l.lancamentoId }], avisos: [] };
      }),
      imprimirComprovanteAReceber: vi.fn(async () => { throw new Error('Sem impressora'); }),
    });
    await abrirAReceber(u);
    await avulso(u, 'Frete', '10,00');
    await u.click(botaoLancar());
    expect((await screen.findByRole('alert')).textContent).toBe('Entre com o seu PIN');
    await u.click(botaoLancar());
    const [a, b] = api.lancarFinanceiro.mock.calls.map((c) => (c[0] as NovoLancamento).lancamentoId);
    expect(a).toBe(b);
    const recado = await screen.findByRole('status');
    expect(within(recado).getByText('Lançado em A receber. O comprovante não foi para a impressora: Sem impressora')).toBeTruthy();
    // com erro de impressão o recado fica até fechar (F5)
    await u.click(within(recado).getByRole('button', { name: 'Fechar o aviso' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
