// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { FluxoDeCaixa, LinhaGarcom, LinhaOperador, PeriodoEscolhido, PeriodoRelatorio, Salao } from '@origem/core';
import type { NomesRelatorio } from '@origem/db';
import { Relatorios } from '../src/renderer/src/telas/relatorios/Relatorios';
import { useRelatorio } from '../src/renderer/src/telas/relatorios/dados';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const ESTE_MES: PeriodoRelatorio = { chave: 'este_mes', de: '2026-12-01T03:00:00.000Z', ate: '2027-01-01T03:00:00.000Z', diaDe: '2026-12-01', diaAte: '2026-12-31' };

const NOMES: NomesRelatorio = {
  pessoas: { ana: 'Ana', bia: 'Bia', gil: 'Gil' }, mesas: { m1: 3, m2: 5 }, clientes: {}, produtos: { picanha: 'Picanha', cerveja: 'Cerveja' },
};

const FLUXO: FluxoDeCaixa = {
  resumo: { entradasCentavos: 15000, saidasCentavos: 25000, saldoCentavos: -10000 },
  dias: [
    { dia: '2026-12-02', entradasCentavos: 10000, saidasCentavos: 4000, saldoCentavos: 6000, acumuladoCentavos: 6000 },
    { dia: '2026-12-05', entradasCentavos: 5000, saidasCentavos: 21000, saldoCentavos: -16000, acumuladoCentavos: -10000 },
  ],
  previsto: {
    aReceber: [{ vencimento: '2026-12-20', saldoCentavos: 3000, descricao: 'Evento da firma', categoria: 'Eventos', origem: 'financeiro' }],
    aPagar: [
      { vencimento: '2026-12-15', saldoCentavos: 20000, descricao: 'Aluguel', categoria: 'Aluguel', origem: 'recorrente' },
      { vencimento: '2026-12-18', saldoCentavos: 8000, descricao: 'Distribuidora Sol', categoria: 'Mercadoria (compras)', origem: 'fornecedores' },
    ],
    aReceberCentavos: 3000, aPagarCentavos: 28000, saldoCentavos: -25000,
  },
};

const formas = (dinheiro: number, pix = 0, debito = 0, credito = 0, fiado = 0) => ({ dinheiro, pix, debito, credito, fiado });
const OPERADORES: { linhas: LinhaOperador[]; caixasAbertos: number; vendidoCentavos: number; diferencaTotalCentavos: number; nomes: NomesRelatorio } = {
  linhas: [
    { sessaoId: 's1', operadorId: 'ana', abertaEm: '2026-12-05T11:00:00.000Z', fechadaEm: '2026-12-05T23:00:00.000Z', vendas: 3,
      vendidoCentavos: 9500, porForma: formas(500, 1500, 4500, 3000), sangriasCentavos: 1000, suprimentosCentavos: 2000,
      esperadoDinheiroCentavos: 11500, contadoDinheiroCentavos: 11000, diferencaCentavos: -500 },
    { sessaoId: 's2', operadorId: 'bia', abertaEm: '2026-12-06T11:00:00.000Z', fechadaEm: null, vendas: 1,
      vendidoCentavos: 2000, porForma: formas(2000), sangriasCentavos: 0, suprimentosCentavos: 0,
      esperadoDinheiroCentavos: 12000, contadoDinheiroCentavos: null, diferencaCentavos: null },
  ],
  caixasAbertos: 2, vendidoCentavos: 11500, diferencaTotalCentavos: -500, nomes: NOMES,
};

const SALAO_VAZIO: Salao = {
  tempos: { cozinhaMinutos: null, balcaoMinutos: null, mesaMinutos: null },
  movimento: { mesas: 0, clientes: 0, giro: null, giradoCentavos: 0 },
  pico: null, ritmoMinutos: null, pratosEsperando: [], canceladosDepoisDePronto: [],
};
const SALAO: Salao = {
  tempos: { cozinhaMinutos: 12, balcaoMinutos: 13, mesaMinutos: 65 },
  movimento: { mesas: 2, clientes: 3, giro: 1.5, giradoCentavos: 12000 },
  pico: { deHora: 20, ateHora: 21, porHora: [{ hora: 19, comandas: 4 }, { hora: 20, comandas: 16 }] },
  ritmoMinutos: 9,
  pratosEsperando: [{
    comandaId: 'c1', mesaId: 'm1', loteId: 'l1', numeroCozinha: 42,
    itens: [{ itemId: 'i1', produtoId: 'picanha', quantidade: 2 }, { itemId: 'i2', produtoId: 'cerveja', quantidade: 1 }],
    prontoEm: '2026-12-05T23:12:00.000Z', finalizadoEm: '2026-12-05T23:25:00.000Z', esperaMinutos: 13,
  }],
  canceladosDepoisDePronto: [{
    comandaId: 'c1', mesaId: 'm1', loteId: 'l1', itemId: 'i1', produtoId: 'picanha', quantidade: 1, motivo: 'Cliente desistiu',
    gerenteId: 'gil', canceladoEm: '2026-12-05T23:15:00.000Z', valorCentavos: 5000,
  }],
};
const GARCONS: LinhaGarcom[] = [
  { pessoaId: 'bia', itensUnidades: 5, itensCentavos: 9000, pedidosLevados: 3, comandasFechadas: 1, fechadoCentavos: 4500 },
  { pessoaId: 'ana', itensUnidades: 2, itensCentavos: 3000, pedidosLevados: 0, comandasFechadas: 2, fechadoCentavos: 7500 },
];

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    relatorioPeriodo: vi.fn(async (_p: PeriodoEscolhido) => ESTE_MES),
    relatorioVendas: vi.fn(async () => new Promise(() => {})),
    relatorioFluxoDeCaixa: vi.fn(async (_p: PeriodoEscolhido) => FLUXO),
    relatorioOperadores: vi.fn(async (_p: PeriodoEscolhido) => OPERADORES),
    relatorioMesas: vi.fn(async (_p: PeriodoEscolhido) => ({ salao: SALAO_VAZIO, garcons: [], nomes: NOMES })),
    exportarPdfRelatorio: vi.fn(async () => 'C:/relatorio.pdf'),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

async function abrir(aba: string) {
  const u = userEvent.setup();
  render(comTopo(<Relatorios />));
  await u.click(screen.getByRole('tab', { name: aba }));
  return u;
}

const linhasDe = (t: HTMLElement): string[][] => within(t).getAllByRole('row').slice(1)
  .map((r) => within(r).queryAllByRole('cell').map((c) => c.textContent ?? ''));
const cabecasDe = (t: HTMLElement): string[] => within(t).getAllByRole('columnheader').map((c) => c.textContent ?? '');
const secao = (nome: string): HTMLElement => screen.getByRole('region', { name: nome });
const cartao = (rotulo: string, dentro: HTMLElement = document.body): HTMLElement =>
  within(dentro).getByText(rotulo, { selector: '.rel-card-rotulo' }).closest('.rel-card') as HTMLElement;

function capturarCsv() {
  const blobs: Blob[] = [];
  const urlOriginal = { criar: URL.createObjectURL, revogar: URL.revokeObjectURL };
  Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => { blobs.push(b); return 'blob:csv'; }), revokeObjectURL: vi.fn() });
  const r = { nome: '', blobs, restaurar: () => {} };
  const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { r.nome = this.download; });
  r.restaurar = () => { clique.mockRestore(); Object.assign(URL, { createObjectURL: urlOriginal.criar, revokeObjectURL: urlOriginal.revogar }); };
  return r;
}

describe('Relatórios › Fluxo de caixa', () => {
  it('os cards do Financeiro, a tabela por dia com o saldo acumulado e o Previsto', async () => {
    const api = instalar();
    await abrir('Fluxo de caixa');
    expect(await screen.findByText('Fluxo por dia')).toBeTruthy();
    expect(api.relatorioFluxoDeCaixa).toHaveBeenCalledWith('este_mes');
    expect(within(cartao('Entradas')).getByText('R$ 150,00')).toBeTruthy();
    expect(within(cartao('Saídas')).getByText('R$ 250,00')).toBeTruthy();
    const saldo = within(cartao('Saldo')).getByText('− R$ 100,00');
    expect(saldo.classList.contains('rel-negativo')).toBe(true);

    const dia = within(secao('Fluxo por dia')).getByRole('table');
    expect(cabecasDe(dia)).toEqual(['Dia', 'Entradas', 'Saídas', 'Saldo do dia', 'Saldo acumulado']);
    expect(linhasDe(dia)).toEqual([
      ['02/12/2026', 'R$ 100,00', 'R$ 40,00', 'R$ 60,00', 'R$ 60,00'],
      ['05/12/2026', 'R$ 50,00', 'R$ 210,00', '− R$ 160,00', '− R$ 100,00'],
    ]);
    const negativas = within(dia).getAllByRole('cell').filter((c) => c.classList.contains('rel-negativo')).map((c) => c.textContent);
    expect(negativas).toEqual(['− R$ 160,00', '− R$ 100,00']);
    expect(within(secao('Fluxo por dia')).getByText('2 registro(s)')).toBeTruthy();

    const previsto = secao('Previsto');
    expect(within(previsto).getByText('A receber e a pagar que vencem no período e ainda estão em aberto.')).toBeTruthy();
    expect(within(cartao('A receber', previsto)).getByText('R$ 30,00')).toBeTruthy();
    expect(within(cartao('A pagar', previsto)).getByText('R$ 280,00')).toBeTruthy();
    expect(within(cartao('Saldo previsto', previsto)).getByText('− R$ 250,00')).toBeTruthy();
    const pagar = within(secao('A pagar')).getByRole('table');
    expect(cabecasDe(pagar)).toEqual(['Vencimento', 'Descrição', 'Categoria', 'Origem', 'Valor']);
    expect(linhasDe(pagar)).toEqual([
      ['15/12/2026', 'Aluguel', 'Aluguel', 'Recorrente', 'R$ 200,00'],
      ['18/12/2026', 'Distribuidora Sol', 'Mercadoria (compras)', 'Fornecedores', 'R$ 80,00'],
    ]);
    expect(linhasDe(within(secao('A receber')).getByRole('table'))).toEqual([['20/12/2026', 'Evento da firma', 'Eventos', 'Financeiro', 'R$ 30,00']]);
  });

  it('Exportar: o CSV é a tabela por dia; o PDF leva também A receber e A pagar', async () => {
    const api = instalar();
    const u = await abrir('Fluxo de caixa');
    await screen.findByText('Fluxo por dia');
    const csv = capturarCsv();
    try {
      await u.click(screen.getByRole('button', { name: 'Exportar CSV' }));
      expect(csv.nome).toBe('relatorio-fluxo-de-caixa-2026-12-01-a-2026-12-31.csv');
      expect((await csv.blobs[0]!.text()).replace(/^\uFEFF/, '').split('\r\n')).toEqual([
        'Dia;Entradas;Saídas;Saldo do dia;Saldo acumulado', '02/12/2026;100,00;40,00;60,00;60,00', '05/12/2026;50,00;210,00;-160,00;-100,00',
      ]);
    } finally { csv.restaurar(); }
    await u.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(api.exportarPdfRelatorio).toHaveBeenCalledTimes(1));
    expect(api.exportarPdfRelatorio).toHaveBeenCalledWith(expect.objectContaining({
      aba: 'Fluxo de caixa',
      tabela: expect.objectContaining({ titulo: 'Fluxo por dia', total: '− R$ 100,00' }),
      outrasTabelas: [
        expect.objectContaining({ titulo: 'A receber', registros: '1 registro(s)', total: 'R$ 30,00' }),
        expect.objectContaining({ titulo: 'A pagar', registros: '2 registro(s)', total: 'R$ 280,00' }),
      ],
    }));
  });
});

describe('Relatórios › Operador de caixa', () => {
  it('uma linha por abertura; caixa aberto mostra "aberto"; diferença negativa em vermelho', async () => {
    const api = instalar();
    await abrir('Operador de caixa');
    expect(await screen.findByText('Caixas')).toBeTruthy();
    expect(api.relatorioOperadores).toHaveBeenCalledWith('este_mes');
    expect(within(cartao('Caixas abertos')).getByText('2')).toBeTruthy();
    expect(within(cartao('Vendido')).getByText('R$ 115,00')).toBeTruthy();
    expect(within(cartao('Diferença total')).getByText('− R$ 5,00').classList.contains('rel-negativo')).toBe(true);
    const t = within(secao('Caixas')).getByRole('table');
    expect(cabecasDe(t)).toEqual(['Operador', 'Abriu', 'Fechou', 'Vendas', 'Dinheiro', 'Pix', 'Débito', 'Crédito', 'Fiado',
      'Sangrias', 'Suprimentos', 'Esperado', 'Contado', 'Diferença']);
    expect(linhasDe(t)).toEqual([
      ['Ana', '05/12/2026 08:00', '05/12/2026 20:00', '3', 'R$ 5,00', 'R$ 15,00', 'R$ 45,00', 'R$ 30,00', 'R$ 0,00',
        'R$ 10,00', 'R$ 20,00', 'R$ 115,00', 'R$ 110,00', '− R$ 5,00'],
      ['Bia', '06/12/2026 08:00', 'aberto', '1', 'R$ 20,00', 'R$ 0,00', 'R$ 0,00', 'R$ 0,00', 'R$ 0,00',
        'R$ 0,00', 'R$ 0,00', 'R$ 120,00', 'aberto', 'aberto'],
    ]);
    const vermelhas = within(t).getAllByRole('cell').filter((c) => c.classList.contains('rel-negativo')).map((c) => c.textContent);
    expect(vermelhas).toEqual(['− R$ 5,00']);
    expect(secao('Caixas').querySelector('.rel-tabela-total strong')?.textContent).toBe('R$ 115,00');
    expect(within(secao('Caixas')).getByText(/Fiado inclui consumo da casa e da equipe\./)).toBeTruthy();
  });
});

describe('Relatórios › Mesas', () => {
  it('Salão (padrão) sem dados: os textos literais do print e "—"', async () => {
    const api = instalar();
    await abrir('Mesas');
    expect(await screen.findByText('OS TRÊS TEMPOS')).toBeTruthy();
    expect(api.relatorioMesas).toHaveBeenCalledWith('este_mes');
    const salao = screen.getByRole('button', { name: /Salão/ });
    expect(salao.getAttribute('aria-pressed')).toBe('true');
    expect(within(salao).getByText('Os três tempos, o giro e o pico')).toBeTruthy();
    const garcons = screen.getByRole('button', { name: /Garçons/ });
    expect(garcons.getAttribute('aria-pressed')).toBe('false');
    expect(within(garcons).getByText('Quem lançou, levou, fechou')).toBeTruthy();
    for (const t of ['O MOVIMENTO', 'RITMO DA MESA', 'PRATO ESPERANDO NO BALCÃO', 'CANCELADO DEPOIS DE PRONTO',
      'pedido até pronto', 'pronto até a mesa', 'abriu até fechar', 'por mesa no período',
      'Ainda não deu para ver horário de pico.', 'Nenhum prato pronto no período.', 'Nenhum. Comida feita foi comida servida.',
      'é o tempo médio entre um pedido e o seguinte da mesma mesa. Ritmo que cai no meio do jantar costuma ser mesa esperando alguém passar, não cliente satisfeito.']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    for (const r of ['COZINHA', 'BALCÃO', 'MESA', 'GIRO']) expect(within(cartao(r)).getByText('—')).toBeTruthy();
    expect(within(cartao('MESAS')).getByText('0')).toBeTruthy();
    expect(within(cartao('CLIENTES')).getByText('0')).toBeTruthy();
    expect(within(cartao('GIRADO')).getByText('R$ 0,00')).toBeTruthy();
    expect(within(secao('RITMO DA MESA')).getByText('—')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('Salão com dados: tempos em min, giro com uma casa, pico por hora, prato esperando e cancelado depois de pronto', async () => {
    instalar({ relatorioMesas: vi.fn(async () => ({ salao: SALAO, garcons: GARCONS, nomes: NOMES })) });
    await abrir('Mesas');
    expect(await screen.findByText('OS TRÊS TEMPOS')).toBeTruthy();
    expect(within(cartao('COZINHA')).getByText('12 min')).toBeTruthy();
    expect(within(cartao('BALCÃO')).getByText('13 min')).toBeTruthy();
    expect(within(cartao('MESA')).getByText('1h 05min')).toBeTruthy();
    expect(within(cartao('MESAS')).getByText('2')).toBeTruthy();
    expect(within(cartao('CLIENTES')).getByText('3')).toBeTruthy();
    expect(within(cartao('GIRO')).getByText('1,5')).toBeTruthy();
    expect(within(cartao('GIRADO')).getByText('R$ 120,00')).toBeTruthy();
    expect(screen.getByText('Pico: das 20h às 21h')).toBeTruthy();
    expect(screen.getByText('19h: 4 comanda(s)')).toBeTruthy();
    expect(screen.getByText('20h: 16 comanda(s)')).toBeTruthy();
    expect(screen.queryByText('Ainda não deu para ver horário de pico.')).toBeNull();
    expect(within(secao('RITMO DA MESA')).getByText('9 min')).toBeTruthy();

    const prato = within(secao('PRATO ESPERANDO NO BALCÃO')).getByRole('table');
    expect(cabecasDe(prato)).toEqual(['Mesa', 'Nº cozinha', 'Itens', 'Pronto', 'Esperou']);
    expect(linhasDe(prato)).toEqual([['Mesa 3', '42', '2× Picanha, 1× Cerveja', '05/12/2026 20:12', '13 min']]);
    const cancelado = within(secao('CANCELADO DEPOIS DE PRONTO')).getByRole('table');
    expect(cabecasDe(cancelado)).toEqual(['Item', 'Mesa', 'Motivo', 'Gerente', 'Valor']);
    expect(linhasDe(cancelado)).toEqual([['1× Picanha', 'Mesa 3', 'Cliente desistiu', 'Gil', 'R$ 50,00']]);
    expect(screen.queryByText('Nenhum prato pronto no período.')).toBeNull();
    expect(screen.queryByText('Nenhum. Comida feita foi comida servida.')).toBeNull();
  });

  it('Exportar no Salão: CSV do prato esperando; PDF com os cards, prato esperando e cancelado depois de pronto', async () => {
    const api = instalar({ relatorioMesas: vi.fn(async () => ({ salao: SALAO, garcons: GARCONS, nomes: NOMES })) });
    const u = await abrir('Mesas');
    await screen.findByText('OS TRÊS TEMPOS');
    const csv = capturarCsv();
    try {
      await u.click(screen.getByRole('button', { name: 'Exportar CSV' }));
      expect(csv.nome).toBe('relatorio-mesas-salao-2026-12-01-a-2026-12-31.csv');
      expect((await csv.blobs[0]!.text()).replace(/^\uFEFF/, '').split('\r\n')).toEqual([
        'Mesa;Nº cozinha;Itens;Pronto;Esperou', 'Mesa 3;42;2× Picanha, 1× Cerveja;05/12/2026 20:12;13 min',
      ]);
    } finally { csv.restaurar(); }
    await u.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(api.exportarPdfRelatorio).toHaveBeenCalledTimes(1));
    expect(api.exportarPdfRelatorio).toHaveBeenCalledWith(expect.objectContaining({
      aba: 'Mesas › Salão',
      cards: expect.arrayContaining([
        { rotulo: 'COZINHA', valor: '12 min', nota: 'pedido até pronto' }, { rotulo: 'GIRO', valor: '1,5', nota: 'por mesa no período' },
        { rotulo: 'RITMO DA MESA', valor: '9 min' },
      ]),
      tabela: expect.objectContaining({ titulo: 'Prato esperando no balcão', registros: '1 registro(s)' }),
      outrasTabelas: [expect.objectContaining({ titulo: 'Cancelado depois de pronto', total: 'R$ 50,00' })],
    }));
  });

  it('Garçons: uma linha por pessoa; o exportar passa a ser a tabela dos garçons', async () => {
    const api = instalar({ relatorioMesas: vi.fn(async () => ({ salao: SALAO, garcons: GARCONS, nomes: NOMES })) });
    const u = await abrir('Mesas');
    await screen.findByText('OS TRÊS TEMPOS');
    await u.click(screen.getByRole('button', { name: /Garçons/ }));
    expect(screen.getByRole('button', { name: /Garçons/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText('OS TRÊS TEMPOS')).toBeNull();
    const t = within(secao('Garçons')).getByRole('table');
    expect(cabecasDe(t)).toEqual(['Pessoa', 'Itens lançados', 'Lançado', 'Pedidos levados', 'Comandas fechadas', 'Valor fechado']);
    expect(linhasDe(t)).toEqual([
      ['Bia', '5', 'R$ 90,00', '3', '1', 'R$ 45,00'],
      ['Ana', '2', 'R$ 30,00', '0', '2', 'R$ 75,00'],
    ]);
    expect(secao('Garçons').querySelector('.rel-tabela-total strong')?.textContent).toBe('R$ 120,00');
    await u.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(api.exportarPdfRelatorio).toHaveBeenCalledTimes(1));
    expect(api.exportarPdfRelatorio).toHaveBeenCalledWith(expect.objectContaining({
      aba: 'Mesas › Garçons', tabela: expect.objectContaining({ titulo: 'Garçons', registros: '2 registro(s)' }),
    }));
  });
});

describe('useRelatorio: trocar o período limpa os dados velhos', () => {
  it('enquanto o novo período não chega, não mostra (nem exporta) os dados do anterior', async () => {
    const pendentes = new Map<string, (v: string) => void>();
    const ler = vi.fn((p: PeriodoEscolhido) => new Promise<string>((ok) => { pendentes.set(JSON.stringify(p), ok); }));
    const { result, rerender } = renderHook(({ p }: { p: PeriodoEscolhido }) => useRelatorio(ler, p), { initialProps: { p: 'este_mes' as PeriodoEscolhido } });
    await waitFor(() => expect(pendentes.has('"este_mes"')).toBe(true));
    await act(async () => { pendentes.get('"este_mes"')!('dezembro'); });
    expect(result.current.dados).toBe('dezembro');
    rerender({ p: 'mes_passado' });
    expect(result.current.dados).toBeNull();
    await waitFor(() => expect(pendentes.has('"mes_passado"')).toBe(true));
    await act(async () => { pendentes.get('"mes_passado"')!('novembro'); });
    expect(result.current.dados).toBe('novembro');
  });
});
