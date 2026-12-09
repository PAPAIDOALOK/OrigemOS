// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { PeriodoEscolhido, PeriodoRelatorio, RelatorioVendas, VendaRelatorio } from '@origem/core';
import type { NomesRelatorio } from '@origem/db';
import { App } from '../src/renderer/src/App';
import { Relatorios } from '../src/renderer/src/telas/relatorios/Relatorios';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const ESTE_MES: PeriodoRelatorio = { chave: 'este_mes', de: '2026-12-01T03:00:00.000Z', ate: '2027-01-01T03:00:00.000Z', diaDe: '2026-12-01', diaAte: '2026-12-31' };
const MES_PASSADO: PeriodoRelatorio = { chave: 'mes_passado', de: '2026-11-01T03:00:00.000Z', ate: '2026-12-01T03:00:00.000Z', diaDe: '2026-11-01', diaAte: '2026-11-30' };
const periodoDe = (p: PeriodoEscolhido): PeriodoRelatorio => {
  if (p === 'mes_passado') return MES_PASSADO;
  if (typeof p === 'object') {
    const [a, b] = p.de <= p.ate ? [p.de, p.ate] : [p.ate, p.de];
    return { chave: 'personalizado', de: `${a}T03:00:00.000Z`, ate: `${b}T03:00:00.000Z`, diaDe: a, diaAte: b };
  }
  return ESTE_MES;
};

const NOMES: NomesRelatorio = {
  pessoas: { ana: 'Ana', bia: 'Bia' }, mesas: { m1: 3 }, clientes: { k1: 'Rita' }, produtos: { picanha: 'Picanha', cerveja: 'Cerveja' },
};
const venda = (over: Partial<VendaRelatorio>): VendaRelatorio => ({
  numero: 1, comandaId: 'c', abertaEm: '2026-12-05T19:00:00.000Z', fechadaEm: '2026-12-05T20:00:00.000Z', fechadaPor: 'ana', sessaoId: 's1',
  tipo: 'balcao', mesaId: null, cartao: null, nome: null, numeroNome: null, clienteId: null, itens: [], unidades: 0,
  totalCentavos: 0, brutoCentavos: 0, descontoCentavos: 0, vendidoCentavos: 0, consumoInternoCentavos: 0, formas: [], pagamentos: [], ...over,
});
const item = (produtoId: string, quantidade: number, vendido: number, desconto = 0, lancadoPor = 'bia') => ({
  itemId: `i-${produtoId}`, produtoId, lancadoPor, lancadoEm: '2026-12-05T19:10:00.000Z', quantidade, unidades: quantidade,
  brutoCentavos: vendido + desconto, descontoCentavos: desconto, vendidoCentavos: vendido,
});
const VENDAS: VendaRelatorio[] = [
  venda({ numero: 7, comandaId: 'c1', tipo: 'mesa', mesaId: 'm1', itens: [item('picanha', 1, 4500, 500)], unidades: 1,
    totalCentavos: 4500, brutoCentavos: 5000, descontoCentavos: 500, vendidoCentavos: 4500, formas: [{ forma: 'debito', valorCentavos: 4500 }] }),
  venda({ numero: 8, comandaId: 'c2', tipo: 'comanda', nome: 'Rita', numeroNome: 24, clienteId: 'k1', fechadaEm: '2026-12-05T21:00:00.000Z',
    itens: [item('cerveja', 2, 3000, 0, 'ana')], unidades: 2, totalCentavos: 3000, brutoCentavos: 3000, vendidoCentavos: 3000,
    formas: [{ forma: 'credito', valorCentavos: 3000 }] }),
  venda({ numero: 9, comandaId: 'c3', fechadaEm: '2026-12-05T22:00:00.000Z', itens: [item('cerveja', 1, 2000)], unidades: 1,
    totalCentavos: 2000, brutoCentavos: 2000, vendidoCentavos: 2000, formas: [{ forma: 'pix', valorCentavos: 1500 }, { forma: 'dinheiro', valorCentavos: 500 }] }),
];
const SEM_VENDAS: RelatorioVendas & { nomes: NomesRelatorio } = {
  vendas: [], nomes: NOMES,
  resumo: { vendidoCentavos: 0, vendas: 0, ticketMedioCentavos: 0, unidades: 0, brutoCentavos: 0, descontosCentavos: 0, consumoInternoCentavos: 0 },
  porta: { balcao: { valorCentavos: 0, vendas: 0 }, lojaOnline: { valorCentavos: 0, pedidos: 0 } },
};
const COM_VENDAS: RelatorioVendas & { nomes: NomesRelatorio } = {
  vendas: VENDAS, nomes: NOMES,
  resumo: { vendidoCentavos: 9500, vendas: 3, ticketMedioCentavos: 3167, unidades: 4, brutoCentavos: 10000, descontosCentavos: 500, consumoInternoCentavos: 0 },
  porta: { balcao: { valorCentavos: 9500, vendas: 3 }, lojaOnline: { valorCentavos: 0, pedidos: 0 } },
};
const POR_PRODUTO = {
  produtos: [
    { produtoId: 'cerveja', nome: 'Cerveja', categoria: 'Bar', quantidade: 3, unidades: 3, vendidoCentavos: 5000, custoCentavos: 1500, margemCentavos: 3500, margemCentesimos: 7000 },
    { produtoId: 'picanha', nome: 'Picanha', categoria: 'Porções', quantidade: 1, unidades: 1, vendidoCentavos: 4500, custoCentavos: 2000, margemCentavos: 2500, margemCentesimos: 5556 },
  ],
  resumo: { produtos: 2, unidades: 4, vendidoCentavos: 9500, custoCentavos: 3500, margemCentavos: 6000 },
};
const pagamento = (over: Record<string, unknown>) => ({
  pagamentoId: 'p', criadoEm: '2026-12-05T20:00:00.000Z', forma: 'pix', valorCentavos: 0, recebidoCentavos: null, trocoCentavos: 0,
  recebidoPor: 'ana', sessaoId: 's1', estornado: false, devedor: null, comandaId: 'c1', numero: 7, ...over,
});
const FORMAS = {
  formas: {
    dinheiro: { valorCentavos: 500, quantidade: 1 }, pix: { valorCentavos: 1500, quantidade: 1 }, debito: { valorCentavos: 4500, quantidade: 1 },
    credito: { valorCentavos: 3000, quantidade: 1 }, fiado: { valorCentavos: 0, quantidade: 0 },
  },
  pagamentos: [
    pagamento({ pagamentoId: 'p1', forma: 'debito', valorCentavos: 4500 }),
    pagamento({ pagamentoId: 'p2', forma: 'pix', valorCentavos: 9900, estornado: true, numero: 8, criadoEm: '2026-12-05T20:30:00.000Z' }),
    pagamento({ pagamentoId: 'p3', forma: 'credito', valorCentavos: 3000, numero: 8, criadoEm: '2026-12-05T21:00:00.000Z', recebidoPor: 'bia' }),
    pagamento({ pagamentoId: 'p4', forma: 'pix', valorCentavos: 1500, numero: 9, criadoEm: '2026-12-05T22:00:00.000Z' }),
    pagamento({ pagamentoId: 'p5', forma: 'dinheiro', valorCentavos: 500, recebidoCentavos: 1000, trocoCentavos: 500, numero: 9, criadoEm: '2026-12-05T22:01:00.000Z' }),
  ],
  nomes: NOMES,
};

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    relatorioPeriodo: vi.fn(async (p: PeriodoEscolhido) => periodoDe(p)),
    relatorioVendas: vi.fn(async (_p: PeriodoEscolhido) => SEM_VENDAS),
    relatorioPorProduto: vi.fn(async (_p: PeriodoEscolhido) => POR_PRODUTO),
    relatorioFormas: vi.fn(async (_p: PeriodoEscolhido) => FORMAS),
    exportarPdfRelatorio: vi.fn(async () => 'C:/relatorio.pdf'),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

const ABAS = ['Vendas detalhadas', 'Vendas por produto', 'Por forma de pagamento', 'Fluxo de caixa', 'Operador de caixa', 'Mesas',
  'Central de custos', 'Descontos', 'Taxas', 'Estoque parado', 'Ajustes de estoque', 'Consumo interno', 'DRE'];

const tabela = (): HTMLElement => screen.getByRole('table');
const linhas = (): string[][] => within(tabela()).getAllByRole('row').slice(1)
  .map((r) => within(r).queryAllByRole('cell').map((c) => c.textContent ?? ''));

describe('Relatórios: cabeçalho, abas e Vendas detalhadas', () => {
  it('textos literais do print, período Este mês e a tabela vazia', async () => {
    const api = instalar();
    render(comTopo(<Relatorios />));
    expect(await screen.findByText('Sem registros no período.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Relatórios' })).toBeTruthy();
    expect(screen.getByText('Vendas, produtos e fluxo de caixa.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Este mês' })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(ABAS);
    expect(screen.getByRole('tab', { name: 'Vendas detalhadas' }).getAttribute('aria-selected')).toBe('true');
    for (const t of ['Vendido', 'O recebido está no Financeiro', 'Vendas', 'Ticket médio', 'Unidades vendidas', 'o pacote conta as unidades dele',
      'PORTA', 'Todas as vendas', 'Balcão e loja online, na ordem em que aconteceram.', '0 registro(s)', '0 venda(s)', '0 pedido(s)']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getAllByRole('button', { name: /^(Todos|Balcão|Loja online)$/ }).map((b) => b.textContent)).toEqual(['Todos', 'Balcão', 'Loja online']);
    expect(screen.getByRole('button', { name: 'Todos' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByPlaceholderText('Nº da venda ou cliente')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeTruthy();
    expect(screen.getAllByText('R$ 0,00').length).toBeGreaterThanOrEqual(5);
    expect(api.relatorioVendas).toHaveBeenCalledWith('este_mes');
  });

  it('as vendas: Nº, data e hora, tipo, cliente, operador, itens, desconto, total e formas; cards e porta', async () => {
    instalar({ relatorioVendas: vi.fn(async () => COM_VENDAS) });
    render(comTopo(<Relatorios />));
    expect(await screen.findByText('3 registro(s)')).toBeTruthy();
    expect(within(tabela()).getAllByRole('columnheader').map((c) => c.textContent))
      .toEqual(['Nº', 'Data e hora', 'Tipo', 'Cliente', 'Operador', 'Itens', 'Desconto', 'Total', 'Formas']);
    expect(linhas()).toEqual([
      ['7', '05/12/2026 17:00', 'Mesa 3', '—', 'Ana', '1', 'R$ 5,00', 'R$ 45,00', 'Débito'],
      ['8', '05/12/2026 18:00', 'C: Rita', 'Rita', 'Ana', '2', 'R$ 0,00', 'R$ 30,00', 'Crédito'],
      ['9', '05/12/2026 19:00', 'Balcão', '—', 'Ana', '1', 'R$ 0,00', 'R$ 20,00', 'Pix + Dinheiro'],
    ]);
    const cartao = (rotulo: string) => screen.getByText(rotulo, { selector: '.rel-card-rotulo' }).closest('.rel-card')!;
    expect(within(cartao('Vendido') as HTMLElement).getByText('R$ 95,00')).toBeTruthy();
    expect(within(cartao('Ticket médio') as HTMLElement).getByText('R$ 31,67')).toBeTruthy();
    expect(within(cartao('Unidades vendidas') as HTMLElement).getByText('4')).toBeTruthy();
    expect(screen.getByText('3 venda(s)')).toBeTruthy();
    // o total da tabela
    expect(within(screen.getByRole('region', { name: 'Todas as vendas' })).getAllByText('R$ 95,00').length).toBeGreaterThan(0);
  });

  it('PORTA: Loja online não tem vendas ainda; Balcão são todas', async () => {
    const u = userEvent.setup();
    instalar({ relatorioVendas: vi.fn(async () => COM_VENDAS) });
    render(comTopo(<Relatorios />));
    await screen.findByText('3 registro(s)');
    await u.click(screen.getByRole('button', { name: 'Loja online' }));
    expect(screen.getByText('Sem registros no período.')).toBeTruthy();
    expect(screen.getByText('0 registro(s)')).toBeTruthy();
    await u.click(screen.getByRole('button', { name: 'Balcão' }));
    expect(screen.getByText('3 registro(s)')).toBeTruthy();
  });

  it('a busca acha pelo Nº da venda ou pelo cliente', async () => {
    const u = userEvent.setup();
    instalar({ relatorioVendas: vi.fn(async () => COM_VENDAS) });
    render(comTopo(<Relatorios />));
    await screen.findByText('3 registro(s)');
    const busca = screen.getByPlaceholderText('Nº da venda ou cliente');
    await u.type(busca, '8');
    expect(linhas().map((l) => l[0])).toEqual(['8']);
    await u.clear(busca);
    await u.type(busca, 'rit');
    expect(linhas().map((l) => l[0])).toEqual(['8']);
    await u.clear(busca);
    await u.type(busca, '99');
    expect(screen.getByText('Sem registros no período.')).toBeTruthy();
  });

  it('clicar na venda abre o detalhe com os itens e quem lançou', async () => {
    const u = userEvent.setup();
    instalar({ relatorioVendas: vi.fn(async () => COM_VENDAS) });
    render(comTopo(<Relatorios />));
    await screen.findByText('3 registro(s)');
    await u.click(within(tabela()).getByText('Mesa 3'));
    const d = screen.getByRole('dialog', { name: 'Venda Nº 7' });
    expect(within(d).getByText('1 × Picanha')).toBeTruthy();
    expect(within(d).getByText('lançado por Bia às 16:10')).toBeTruthy();
    expect(within(d).getByText('R$ 45,00')).toBeTruthy();
    await u.click(within(d).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Exportar CSV: a tabela visível com ";", vírgula decimal e BOM', async () => {
    const u = userEvent.setup();
    instalar({ relatorioVendas: vi.fn(async () => COM_VENDAS) });
    const blobs: Blob[] = [];
    const urlOriginal = { criar: URL.createObjectURL, revogar: URL.revokeObjectURL };
    Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => { blobs.push(b); return 'blob:csv'; }), revokeObjectURL: vi.fn() });
    let nome = '';
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nome = this.download; });
    try {
      render(comTopo(<Relatorios />));
      await screen.findByText('3 registro(s)');
      await u.type(screen.getByPlaceholderText('Nº da venda ou cliente'), '9');
      await u.click(screen.getByRole('button', { name: 'Exportar CSV' }));
      expect(nome).toBe('relatorio-vendas-detalhadas-2026-12-01-a-2026-12-31.csv');
      const bytes = new Uint8Array(await blobs[0]!.arrayBuffer());
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect((await blobs[0]!.text()).replace(/^\uFEFF/, '').split('\r\n')).toEqual([
        'Nº;Data e hora;Tipo;Cliente;Operador;Itens;Desconto;Total;Formas',
        '9;05/12/2026 19:00;Balcão;;Ana;1;0,00;20,00;Pix + Dinheiro',
      ]);
    } finally {
      clique.mockRestore();
      Object.assign(URL, { createObjectURL: urlOriginal.criar, revokeObjectURL: urlOriginal.revogar });
    }
  });

  it('Exportar PDF chama o main com a aba, o período, os cards e a tabela', async () => {
    const u = userEvent.setup();
    const api = instalar({ relatorioVendas: vi.fn(async () => COM_VENDAS) });
    render(comTopo(<Relatorios />));
    await screen.findByText('3 registro(s)');
    await u.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(api.exportarPdfRelatorio).toHaveBeenCalledTimes(1));
    expect(api.exportarPdfRelatorio).toHaveBeenCalledWith(expect.objectContaining({
      aba: 'Vendas detalhadas', periodo: 'Este mês · 01/12/2026 – 31/12/2026',
      cards: expect.arrayContaining([{ rotulo: 'Vendido', valor: 'R$ 95,00', nota: 'O recebido está no Financeiro' }]),
      tabela: expect.objectContaining({
        titulo: 'Todas as vendas', registros: '3 registro(s)', total: 'R$ 95,00',
        colunas: ['Nº', 'Data e hora', 'Tipo', 'Cliente', 'Operador', 'Itens', 'Desconto', 'Total', 'Formas'],
      }),
    }));
    expect(await screen.findByText('PDF salvo.')).toBeTruthy();
  });

  it('as abas ainda não construídas mostram Em construção', async () => {
    const u = userEvent.setup();
    instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('tab', { name: 'DRE' }));
    expect(screen.getByRole('tab', { name: 'DRE' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Esta aba está sendo construída. Em breve ela aparece aqui.')).toBeTruthy();
  });
});

describe('Relatórios: período', () => {
  it('a lista do print, o calendário de dois meses e o intervalo', async () => {
    const u = userEvent.setup();
    instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('button', { name: 'Este mês' }));
    const d = screen.getByRole('dialog', { name: 'Período' });
    expect(within(d).getAllByRole('radio').map((b) => b.textContent)).toEqual(
      ['Hoje', 'Ontem', 'Últimos 7 dias', 'Últimos 14 dias', 'Últimos 30 dias', 'Este mês', 'Mês passado', 'Máximo', 'Personalizado']);
    expect(within(d).getByRole('radio', { name: 'Este mês' }).getAttribute('aria-checked')).toBe('true');
    expect(within(d).getByText('01/12/2026 – 31/12/2026')).toBeTruthy();
    // dezembro e janeiro, cada um com ano e mês em seletores
    expect(within(d).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['dezembro de 2026', 'janeiro de 2027']);
    expect(within(d).getAllByRole('combobox')).toHaveLength(4);
    expect(within(within(d).getAllByRole('group')[0]!).getAllByRole('columnheader').map((c) => c.textContent))
      .toEqual(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']);
    expect(within(d).getByRole('button', { name: 'Cancelar' })).toBeTruthy();
    expect(within(d).getByRole('button', { name: 'Aplicar' })).toBeTruthy();
  });

  it('clicar em dois dias vira Personalizado; Aplicar vale para a aba', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('button', { name: 'Este mês' }));
    const d = screen.getByRole('dialog', { name: 'Período' });
    await u.click(within(d).getByRole('button', { name: '10/12/2026' }));
    expect(within(d).getByRole('radio', { name: 'Personalizado' }).getAttribute('aria-checked')).toBe('true');
    expect(within(d).getByText('10/12/2026 – 10/12/2026')).toBeTruthy();
    await u.click(within(d).getByRole('button', { name: '03/12/2026' }));
    expect(within(d).getByText('03/12/2026 – 10/12/2026')).toBeTruthy();
    await u.click(within(d).getByRole('button', { name: 'Aplicar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(api.relatorioVendas).toHaveBeenLastCalledWith({ de: '2026-12-03', ate: '2026-12-10' }));
    expect(await screen.findByRole('button', { name: '03/12/2026 – 10/12/2026' })).toBeTruthy();
  });

  it('Cancelar não muda o período', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('button', { name: 'Este mês' }));
    const d = screen.getByRole('dialog', { name: 'Período' });
    await u.click(within(d).getByRole('button', { name: '10/12/2026' }));
    await u.click(within(d).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Este mês' })).toBeTruthy();
    expect(api.relatorioVendas).toHaveBeenCalledTimes(1);
  });

  it('um período da lista mostra o intervalo (o main calcula) e, aplicado, vale para todas as abas', async () => {
    const u = userEvent.setup();
    const api = instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('button', { name: 'Este mês' }));
    const d = screen.getByRole('dialog', { name: 'Período' });
    await u.click(within(d).getByRole('radio', { name: 'Mês passado' }));
    expect(api.relatorioPeriodo).toHaveBeenLastCalledWith('mes_passado');
    expect(await within(d).findByText('01/11/2026 – 30/11/2026')).toBeTruthy();
    expect(within(d).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['novembro de 2026', 'dezembro de 2026']);
    await u.click(within(d).getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(api.relatorioVendas).toHaveBeenLastCalledWith('mes_passado'));
    expect(screen.getByRole('button', { name: 'Mês passado' })).toBeTruthy();
    await u.click(screen.getByRole('tab', { name: 'Vendas por produto' }));
    await waitFor(() => expect(api.relatorioPorProduto).toHaveBeenLastCalledWith('mes_passado'));
  });

  it('os seletores de ano e mês trocam os meses do calendário', async () => {
    const u = userEvent.setup();
    instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('button', { name: 'Este mês' }));
    const d = screen.getByRole('dialog', { name: 'Período' });
    const [esquerda] = within(d).getAllByRole('group');
    await u.selectOptions(within(esquerda!).getByRole('combobox', { name: 'Mês' }), 'março');
    await u.selectOptions(within(within(d).getAllByRole('group')[0]!).getByRole('combobox', { name: 'Ano' }), '2025');
    expect(within(d).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['março de 2025', 'abril de 2025']);
    expect(within(d).getByRole('button', { name: '15/04/2025' })).toBeTruthy();
  });
});

describe('Relatórios: Vendas por produto e Por forma de pagamento', () => {
  it('por produto: cards, colunas, ordem por vendido e busca por nome', async () => {
    const u = userEvent.setup();
    instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('tab', { name: 'Vendas por produto' }));
    expect(await screen.findByText('2 registro(s)')).toBeTruthy();
    for (const c of ['Produtos vendidos', 'Unidades', 'Vendido', 'Margem']) expect(screen.getByText(c, { selector: '.rel-card-rotulo' })).toBeTruthy();
    expect(within(tabela()).getAllByRole('columnheader').map((c) => c.textContent))
      .toEqual(['Produto', 'Categoria', 'Unidades', 'Vendido', 'Custo', 'Margem', 'Margem %']);
    expect(linhas()).toEqual([
      ['Cerveja', 'Bar', '3', 'R$ 50,00', 'R$ 15,00', 'R$ 35,00', '70,00%'],
      ['Picanha', 'Porções', '1', 'R$ 45,00', 'R$ 20,00', 'R$ 25,00', '55,56%'],
    ]);
    await u.type(screen.getByPlaceholderText('Buscar produto'), 'pica');
    expect(linhas().map((l) => l[0])).toEqual(['Picanha']);
  });

  it('por forma: um card por forma, o fiado com o aviso e os estornados riscados sem somar', async () => {
    const u = userEvent.setup();
    instalar();
    render(comTopo(<Relatorios />));
    await screen.findByText('Sem registros no período.');
    await u.click(screen.getByRole('tab', { name: 'Por forma de pagamento' }));
    expect(await screen.findByText('5 registro(s)')).toBeTruthy();
    expect([...document.querySelectorAll('.rel-card-rotulo')].map((c) => c.textContent)).toEqual(['Dinheiro', 'Pix', 'Débito', 'Crédito', 'Fiado']);
    expect(screen.getByText('não é dinheiro: entra quando o cliente paga')).toBeTruthy();
    expect(within(tabela()).getAllByRole('columnheader').map((c) => c.textContent))
      .toEqual(['Data e hora', 'Venda', 'Forma', 'Valor', 'Troco', 'Quem recebeu']);
    expect(linhas()[1]).toEqual(['05/12/2026 17:30', '8', 'Pix', 'R$ 99,00', 'R$ 0,00', 'Ana']);
    expect(within(tabela()).getAllByRole('row')[2]!.className).toContain('rel-riscada');
    expect(linhas()[4]).toEqual(['05/12/2026 19:01', '9', 'Dinheiro', 'R$ 5,00', 'R$ 5,00', 'Ana']);
    // o total não soma o estornado
    expect(within(screen.getByRole('region', { name: 'Pagamentos' })).getAllByText('R$ 95,00').length).toBeGreaterThan(0);
  });
});

describe('Relatórios no menu', () => {
  const ana = { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '2026-12-01T12:00:00Z' };
  const casca = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    devedores: vi.fn(async () => []), listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []),
    aPagarPorFornecedor: vi.fn(async () => []), comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
    listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), filaImpressao: vi.fn(async () => []),
    listarImpressoras: vi.fn(async () => []), sessaoAberta: vi.fn(async () => null),
  };

  it('o menu Relatórios abre a tela (não mais Em construção)', async () => {
    const u = userEvent.setup();
    instalar({ ...casca, operadorAtual: vi.fn(async () => ana) });
    render(<App />);
    await u.click(await screen.findByRole('button', { name: 'Relatórios' }));
    expect(await screen.findByRole('tab', { name: 'Vendas detalhadas' })).toBeTruthy();
    expect(screen.queryByText(/está sendo construído/)).toBeNull();
  });

  it('ver os relatórios exige operador', async () => {
    const u = userEvent.setup();
    const api = instalar({ ...casca, operadorAtual: vi.fn(async () => null) });
    render(<App />);
    await u.click(await screen.findByRole('button', { name: 'Relatórios' }));
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    expect(api.relatorioVendas).not.toHaveBeenCalled();
  });
});
