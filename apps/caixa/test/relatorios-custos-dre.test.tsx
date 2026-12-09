// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { Dre, PeriodoEscolhido, PeriodoRelatorio } from '@origem/core';
import type { NomesRelatorio } from '@origem/db';
import type {
  RelatorioAjustes, RelatorioCentralDeCustos, RelatorioConsumoComNomes, RelatorioDescontosComNomes, RelatorioEstoqueParado, RelatorioTaxas,
} from '../src/shared/api';
import { Relatorios } from '../src/renderer/src/telas/relatorios/Relatorios';
import { csvDaTabela } from '../src/renderer/src/telas/relatorios/exportar';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const ESTE_MES: PeriodoRelatorio = { chave: 'este_mes', de: '2026-12-01T03:00:00.000Z', ate: '2027-01-01T03:00:00.000Z', diaDe: '2026-12-01', diaAte: '2026-12-31' };

const NOMES: NomesRelatorio = {
  pessoas: { ana: 'Ana', bia: 'Bia', gil: 'Gil' }, mesas: { m1: 3 }, clientes: {}, produtos: { picanha: 'Picanha', cerveja: 'Cerveja' },
};

const CUSTOS: RelatorioCentralDeCustos = {
  totalCentavos: 40000,
  categorias: [
    { categoria: 'Aluguel', valorCentavos: 30000, centesimos: 7500, lancamentos: [
      { em: '2026-12-05T13:00:00.000Z', descricao: 'Aluguel dezembro', origem: 'financeiro', forma: 'pix', valorCentavos: 30000, ref: {} },
    ] },
    { categoria: 'Energia', valorCentavos: 10000, centesimos: 2500, lancamentos: [
      { em: '2026-12-08T13:00:00.000Z', descricao: 'Conta de luz', origem: 'financeiro', forma: 'dinheiro', valorCentavos: 6000, ref: {} },
      { em: '2026-12-02T13:00:00.000Z', descricao: 'Gerador', origem: 'financeiro', forma: null, valorCentavos: 4000, ref: {} },
    ] },
  ],
};

const DESCONTOS: RelatorioDescontosComNomes = {
  linhas: [
    { descontoId: 'd1', comandaId: 'c1', criadoEm: '2026-12-05T23:00:00.000Z', alvo: 'conta', itemId: null, produtoId: null, motivo: 'Cliente fiel',
      pedidoPor: 'ana', gerenteId: 'bia', valorCentavos: 500 },
    { descontoId: 'd2', comandaId: 'c2', criadoEm: '2026-12-06T23:00:00.000Z', alvo: 'item', itemId: 'i1', produtoId: 'picanha', motivo: 'Demorou',
      pedidoPor: 'ana', gerenteId: null, valorCentavos: 1000 },
    { descontoId: 'd3', comandaId: 'c2', criadoEm: '2026-12-06T23:10:00.000Z', alvo: 'conta', itemId: null, produtoId: null, motivo: 'Cliente fiel',
      pedidoPor: 'gil', gerenteId: 'bia', valorCentavos: 300 },
  ],
  totalCentavos: 1800, vendasComDesconto: 2,
  porMotivo: [{ motivo: 'Demorou', valorCentavos: 1000, quantidade: 1 }, { motivo: 'Cliente fiel', valorCentavos: 800, quantidade: 2 }],
  porGerente: [{ gerenteId: null, valorCentavos: 1000, quantidade: 1 }, { gerenteId: 'bia', valorCentavos: 800, quantidade: 2 }],
  vendidoCentavos: 20000, numeros: { c1: 7, c2: 8 }, nomes: NOMES,
};

const TAXAS: RelatorioTaxas = {
  porForma: {
    debito: { recebidoCentavos: 10000, taxaCentavos: 199 },
    credito: { recebidoCentavos: 20000, taxaCentavos: 698 },
    pix: { recebidoCentavos: 5000, taxaCentavos: 50 },
  },
  totalCentavos: 947,
  atual: { definicaoId: 'd0', percentuais: { debito: 199, credito: 349, pix: 99 }, desde: '2026-12-01', criadoEm: '2026-12-01T12:00:00.000Z',
    pessoaId: 'ana', gerenteId: 'bia' },
};

const PARADO: RelatorioEstoqueParado = {
  linhas: [
    { insumoId: 'vinho', nome: 'Vinho tinto', unidade: 'un', saldo: { insumoId: 'vinho', principal: 4, abertaMl: 300 }, valorCentavos: 16000,
      ultimaVendaEm: '2026-10-20T23:00:00.000Z', diasSemVender: 50 },
    { insumoId: 'farinha', nome: 'Farinha', unidade: 'g', saldo: { insumoId: 'farinha', principal: 5000, abertaMl: 0 }, valorCentavos: 2500,
      ultimaVendaEm: null, diasSemVender: null },
  ],
  paradoCentavos: 18500,
};

const AJUSTES: RelatorioAjustes = {
  linhas: [
    { movimentoId: 'm1', em: '2026-12-03T14:00:00.000Z', insumoId: 'picanha', nome: 'Picanha', tipo: 'perda', parte: 'principal', quantidade: -2,
      valorCentavos: -6000, motivo: 'Vencido', aparelho: 'caixa-1' },
    { movimentoId: 'm2', em: '2026-12-04T14:00:00.000Z', insumoId: 'cerveja', nome: 'Cerveja', tipo: 'ajuste_contagem', parte: 'principal', quantidade: 3,
      valorCentavos: 1500, motivo: null, aparelho: 'caixa-1' },
    { movimentoId: 'm3', em: '2026-12-05T14:00:00.000Z', insumoId: 'vinho', nome: 'Vinho tinto', tipo: 'abertura_garrafa', parte: 'aberta', quantidade: 750,
      valorCentavos: 4000, motivo: null, aparelho: 'tablet' },
  ],
  perdasCentavos: 6000, ajustesContagemCentavos: 1500,
};

const CONSUMO: RelatorioConsumoComNomes = {
  linhas: [
    { pagamentoId: 'p1', comandaId: 'c1', criadoEm: '2026-12-05T23:00:00.000Z', tipo: 'casa', pessoaId: null, registradoPor: 'ana', gerenteId: 'bia',
      itens: [{ itemId: 'i1', produtoId: 'picanha', quantidade: 2 }, { itemId: 'i2', produtoId: 'cerveja', quantidade: 1 }],
      valorCentavos: 1000, custoCentavos: 400 },
    { pagamentoId: 'p2', comandaId: 'c2', criadoEm: '2026-12-06T23:00:00.000Z', tipo: 'equipe', pessoaId: 'gil', registradoPor: 'ana', gerenteId: null,
      itens: [], valorCentavos: 1500, custoCentavos: 600 },
  ],
  casaCentavos: 1000, equipeCentavos: 1500, nomes: NOMES,
};

// a régua da Review Focus: Resultado R$ 38
const DRE: Dre = {
  receitaBrutaCentavos: 10000, descontosCentavos: 1000, receitaLiquidaCentavos: 9000, cmvCentavos: 3000, lucroBrutoCentavos: 6000,
  margemBrutaCentesimos: 6667, taxasCentavos: 200, despesas: [{ categoria: 'Energia', valorCentavos: 2000 }], despesasCentavos: 2000,
  resultadoCentavos: 3800, resultadoCentesimos: 4222, consumoInternoCustoCentavos: 0,
};

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    relatorioPeriodo: vi.fn(async (_p: PeriodoEscolhido) => ESTE_MES),
    relatorioVendas: vi.fn(async () => new Promise(() => {})),
    relatorioCentralDeCustos: vi.fn(async (_p: PeriodoEscolhido) => CUSTOS),
    relatorioDescontos: vi.fn(async (_p: PeriodoEscolhido) => DESCONTOS),
    relatorioTaxas: vi.fn(async (_p: PeriodoEscolhido) => TAXAS),
    definirTaxasMaquininha: vi.fn(async () => TAXAS.atual),
    relatorioEstoqueParado: vi.fn(async (_p: PeriodoEscolhido) => PARADO),
    relatorioAjustes: vi.fn(async (_p: PeriodoEscolhido) => AJUSTES),
    relatorioConsumoInterno: vi.fn(async (_p: PeriodoEscolhido) => CONSUMO),
    relatorioDre: vi.fn(async (_p: PeriodoEscolhido) => DRE),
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

describe('Relatórios › Central de custos', () => {
  it('barras com a % de cada categoria; clicar na categoria lista só os lançamentos dela', async () => {
    const api = instalar();
    const u = await abrir('Central de custos');
    const barras = await screen.findByRole('region', { name: 'Por categoria' });
    expect(api.relatorioCentralDeCustos).toHaveBeenCalledWith('este_mes');
    expect(within(cartao('Saídas')).getByText('R$ 400,00')).toBeTruthy();
    const aluguel = within(barras).getByRole('button', { name: /Aluguel/ });
    expect(aluguel.textContent).toContain('75,00%');
    expect(aluguel.textContent).toContain('R$ 300,00');
    expect((aluguel.querySelector('.rel-barra-valor') as HTMLElement).style.width).toBe('75%');
    expect(within(barras).getByRole('button', { name: /Energia/ }).textContent).toContain('25,00%');

    const tabela = (): HTMLElement => within(secao(screen.getByRole('heading', { level: 3, name: /^Lançamentos/ }).textContent!)).getByRole('table');
    expect(cabecasDe(tabela())).toEqual(['Data', 'Categoria', 'Descrição', 'Origem', 'Forma', 'Valor']);
    expect(linhasDe(tabela()).map((l) => l[2])).toEqual(['Conta de luz', 'Aluguel dezembro', 'Gerador']);

    await u.click(within(barras).getByRole('button', { name: /Energia/ }));
    expect(within(barras).getByRole('button', { name: /Energia/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('heading', { level: 3, name: 'Lançamentos – Energia' })).toBeTruthy();
    expect(linhasDe(tabela())).toEqual([
      ['08/12/2026 10:00', 'Energia', 'Conta de luz', 'Financeiro', 'Dinheiro', 'R$ 60,00'],
      ['02/12/2026 10:00', 'Energia', 'Gerador', 'Financeiro', '—', 'R$ 40,00'],
    ]);
    expect(within(secao('Lançamentos – Energia')).getByText('R$ 100,00')).toBeTruthy();
    // clicar de novo volta a mostrar todas
    await u.click(within(barras).getByRole('button', { name: /Energia/ }));
    expect(linhasDe(tabela())).toHaveLength(3);
  });
});

describe('Relatórios › Descontos', () => {
  it('cards, a tabela e Agrupar por: Nenhum · Motivo · Gerente', async () => {
    instalar();
    const u = await abrir('Descontos');
    const t = await screen.findByRole('region', { name: 'Descontos' });
    expect(within(cartao('Descontos dados')).getByText('R$ 18,00')).toBeTruthy();
    expect(within(cartao('Vendas com desconto')).getByText('2')).toBeTruthy();
    expect(within(cartao('% do vendido')).getByText('9,00%')).toBeTruthy();
    expect(cabecasDe(within(t).getByRole('table'))).toEqual(['Data', 'Venda', 'Item ou conta', 'Motivo', 'Quem pediu', 'Gerente que liberou', 'Valor']);
    expect(linhasDe(within(t).getByRole('table'))).toEqual([
      ['05/12/2026 20:00', '7', 'Conta', 'Cliente fiel', 'Ana', 'Bia', 'R$ 5,00'],
      ['06/12/2026 20:00', '8', 'Picanha', 'Demorou', 'Ana', '—', 'R$ 10,00'],
      ['06/12/2026 20:10', '8', 'Conta', 'Cliente fiel', 'Gil', 'Bia', 'R$ 3,00'],
    ]);

    const grupo = screen.getByRole('group', { name: 'Agrupar por' });
    expect(within(grupo).getAllByRole('button').map((b) => b.textContent)).toEqual(['Nenhum', 'Motivo', 'Gerente']);
    expect(within(grupo).getByRole('button', { name: 'Nenhum' }).getAttribute('aria-pressed')).toBe('true');
    await u.click(within(grupo).getByRole('button', { name: 'Motivo' }));
    const motivo = within(secao('Descontos por motivo')).getByRole('table');
    expect(cabecasDe(motivo)).toEqual(['Motivo', 'Descontos', 'Valor']);
    expect(linhasDe(motivo)).toEqual([['Demorou', '1', 'R$ 10,00'], ['Cliente fiel', '2', 'R$ 8,00']]);
    await u.click(within(grupo).getByRole('button', { name: 'Gerente' }));
    const gerente = within(secao('Descontos por gerente')).getByRole('table');
    expect(cabecasDe(gerente)).toEqual(['Gerente', 'Descontos', 'Valor']);
    expect(linhasDe(gerente)).toEqual([['—', '1', 'R$ 10,00'], ['Bia', '2', 'R$ 8,00']]);
  });
});

describe('Relatórios › Taxas', () => {
  it('cards por forma, o texto da estimativa e as taxas ainda não cobradas', async () => {
    instalar();
    await abrir('Taxas');
    expect(await screen.findByText('Taxas da maquininha')).toBeTruthy();
    expect(within(cartao('Taxa estimada')).getByText('R$ 9,47')).toBeTruthy();
    expect(screen.getByText('Estimativa: confira com o extrato da maquininha.')).toBeTruthy();
    expect(within(cartao('Débito')).getByText('R$ 1,99')).toBeTruthy();
    expect(within(cartao('Crédito')).getByText('R$ 6,98')).toBeTruthy();
    expect(within(cartao('Pix')).getByText('R$ 0,50')).toBeTruthy();
    expect((screen.getByLabelText('Débito (%)') as HTMLInputElement).value).toBe('1,99');
    expect((screen.getByLabelText('Crédito (%)') as HTMLInputElement).value).toBe('3,49');
    expect((screen.getByLabelText('Pix (%)') as HTMLInputElement).value).toBe('0,99');
    expect(screen.getByText('Em vigor desde 01/12/2026.')).toBeTruthy();
    const outras = secao('Outras taxas');
    expect(within(outras).getByText('Taxa de serviço')).toBeTruthy();
    expect(within(outras).getByText('Taxa de entrega')).toBeTruthy();
    expect(within(outras).getAllByText('Ainda não cobrada no Origem.')).toHaveLength(2);
    const t = within(secao('Taxas por forma')).getByRole('table');
    expect(cabecasDe(t)).toEqual(['Forma', 'Recebido', 'Taxa atual', 'Taxa estimada']);
    expect(linhasDe(t)).toEqual([
      ['Débito', 'R$ 100,00', '1,99%', 'R$ 1,99'], ['Crédito', 'R$ 200,00', '3,49%', 'R$ 6,98'], ['Pix', 'R$ 50,00', '0,99%', 'R$ 0,50'],
    ]);
  });

  it('Salvar pede o PIN do gerente, grava em centésimos e recarrega', async () => {
    const api = instalar();
    const u = await abrir('Taxas');
    await screen.findByText('Taxas da maquininha');
    const credito = screen.getByLabelText('Crédito (%)');
    await u.clear(credito);
    await u.type(credito, '3,5');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    const dialogo = screen.getByRole('dialog', { name: 'Salvar as taxas da maquininha?' });
    expect(within(dialogo).getByText('Valem a partir de hoje.')).toBeTruthy();
    expect(api.definirTaxasMaquininha).not.toHaveBeenCalled();
    await u.type(within(dialogo).getByLabelText('PIN do gerente'), '9999');
    await u.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.definirTaxasMaquininha).toHaveBeenCalledTimes(1));
    expect(api.definirTaxasMaquininha).toHaveBeenCalledWith(
      { definicaoId: expect.any(String), percentuais: { debito: 199, credito: 350, pix: 99 } }, '9999',
    );
    expect(await screen.findByText('Taxas salvas.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.relatorioTaxas).toHaveBeenCalledTimes(2);
  });

  it('percentual inválido não abre o PIN; PIN errado mostra o erro e não fecha', async () => {
    const api = instalar({ definirTaxasMaquininha: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }) });
    const u = await abrir('Taxas');
    await screen.findByText('Taxas da maquininha');
    const pix = screen.getByLabelText('Pix (%)');
    await u.clear(pix);
    await u.type(pix, '120');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByRole('alert').textContent).toBe('Use um percentual de 0 a 100, como 1,99.');
    expect(screen.queryByRole('dialog')).toBeNull();
    await u.clear(pix);
    await u.type(pix, '1');
    await u.click(screen.getByRole('button', { name: 'Salvar' }));
    const dialogo = screen.getByRole('dialog');
    await u.type(within(dialogo).getByLabelText('PIN do gerente'), '1234');
    await u.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialogo).findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(api.definirTaxasMaquininha).toHaveBeenCalledWith(expect.objectContaining({ percentuais: { debito: 199, credito: 349, pix: 100 } }), '1234');
  });

  it('sem taxas definidas: campos em branco e o aviso', async () => {
    instalar({ relatorioTaxas: vi.fn(async () => ({ ...TAXAS, atual: null })) });
    await abrir('Taxas');
    expect(await screen.findByText('Nenhuma taxa definida ainda: a estimativa fica em R$ 0,00.')).toBeTruthy();
    expect((screen.getByLabelText('Débito (%)') as HTMLInputElement).value).toBe('');
  });
});

describe('Relatórios › Estoque parado', () => {
  it('card R$ parado e a tabela do maior valor para o menor', async () => {
    const api = instalar();
    await abrir('Estoque parado');
    const t = await screen.findByRole('region', { name: 'Estoque parado' });
    expect(api.relatorioEstoqueParado).toHaveBeenCalledWith('este_mes');
    expect(within(cartao('R$ parado')).getByText('R$ 185,00')).toBeTruthy();
    expect(cabecasDe(within(t).getByRole('table'))).toEqual(['Item', 'Saldo', 'Valor parado', 'Última venda', 'Dias sem vender']);
    expect(linhasDe(within(t).getByRole('table'))).toEqual([
      ['Vinho tinto', '4 un + 300 ml aberta', 'R$ 160,00', '20/10/2026 20:00', '50'],
      ['Farinha', '5.000 g', 'R$ 25,00', 'Nunca vendeu', '—'],
    ]);
  });
});

describe('Relatórios › Ajustes de estoque', () => {
  it('cards Perdas e Ajustes de contagem (+/−) e a tabela com o motivo da perda', async () => {
    instalar();
    await abrir('Ajustes de estoque');
    const t = await screen.findByRole('region', { name: 'Ajustes de estoque' });
    expect(within(cartao('Perdas')).getByText('R$ 60,00')).toBeTruthy();
    expect(within(cartao('Ajustes de contagem')).getByText('+ R$ 15,00')).toBeTruthy();
    expect(cabecasDe(within(t).getByRole('table'))).toEqual(['Data', 'Item', 'Tipo', 'Motivo', 'Quantidade', 'Valor', 'Quem fez']);
    expect(linhasDe(within(t).getByRole('table'))).toEqual([
      ['03/12/2026 11:00', 'Picanha', 'Perda', 'Vencido', '-2', '− R$ 60,00', 'caixa-1'],
      ['04/12/2026 11:00', 'Cerveja', 'Ajuste de contagem', '—', '+3', 'R$ 15,00', 'caixa-1'],
      ['05/12/2026 11:00', 'Vinho tinto', 'Abertura de garrafa', '—', '+750 ml', 'R$ 40,00', 'tablet'],
    ]);
  });

  it('ajuste de contagem negativo fica em vermelho', async () => {
    instalar({ relatorioAjustes: vi.fn(async () => ({ ...AJUSTES, ajustesContagemCentavos: -700 })) });
    await abrir('Ajustes de estoque');
    await screen.findByRole('region', { name: 'Ajustes de estoque' });
    expect(within(cartao('Ajustes de contagem')).getByText('− R$ 7,00').classList.contains('rel-negativo')).toBe(true);
  });
});

describe('Relatórios › Consumo interno', () => {
  it('cards Casa e Equipe e a tabela com itens, quem consumiu, quem liberou, ao preço e ao custo', async () => {
    instalar();
    await abrir('Consumo interno');
    const t = await screen.findByRole('region', { name: 'Consumo interno' });
    expect(within(cartao('Casa')).getByText('R$ 10,00')).toBeTruthy();
    expect(within(cartao('Equipe')).getByText('R$ 15,00')).toBeTruthy();
    expect(cabecasDe(within(t).getByRole('table'))).toEqual(['Data', 'Consumo', 'Itens', 'Quem consumiu', 'Quem liberou', 'Ao preço', 'Ao custo']);
    expect(linhasDe(within(t).getByRole('table'))).toEqual([
      ['05/12/2026 20:00', 'Casa', '2× Picanha, 1× Cerveja', 'Casa', 'Bia', 'R$ 10,00', 'R$ 4,00'],
      ['06/12/2026 20:00', 'Equipe', '—', 'Gil', 'Ana', 'R$ 15,00', 'R$ 6,00'],
    ]);
    expect(within(t).getByText('R$ 25,00')).toBeTruthy();
  });
});

describe('Relatórios › DRE', () => {
  it('as linhas com a % da receita líquida, subtotais em negrito, Resultado verde e o texto', async () => {
    instalar();
    await abrir('DRE');
    const s = await screen.findByRole('region', { name: 'DRE' });
    const t = within(s).getByRole('table');
    expect(cabecasDe(t)).toEqual(['Linha', 'Valor', '% da receita líquida']);
    expect(linhasDe(t)).toEqual([
      ['Receita bruta', 'R$ 100,00', '111,11%'],
      ['(−) Descontos', '− R$ 10,00', '11,11%'],
      ['= Receita líquida', 'R$ 90,00', '100,00%'],
      ['(−) CMV', '− R$ 30,00', '33,33%'],
      ['= Lucro bruto', 'R$ 60,00', '66,67%'],
      ['(−) Taxas da maquininha (estimadas)', '− R$ 2,00', '2,22%'],
      ['(−) Consumo interno (a custo)', 'R$ 0,00', '0,00%'],
      ['(−) Energia', '− R$ 20,00', '22,22%'],
      ['= Resultado', 'R$ 38,00', '42,22%'],
    ]);
    const linhas = within(t).getAllByRole('row').slice(1);
    expect(linhas.map((l) => l.classList.contains('rel-dre-subtotal'))).toEqual([false, false, true, false, true, false, false, false, true]);
    expect(linhas[8]!.querySelector('td:nth-child(2)')!.classList.contains('rel-positivo')).toBe(true);
    expect(screen.getByText('Despesas pelo que foi pago no período. Compras de mercadoria entram pelo CMV. CMV: o custo do que foi vendido no período.'))
      .toBeTruthy();
    expect(within(s).queryByText(/não entra no resultado/)).toBeNull();
    expect(within(cartao('Resultado')).getByText('R$ 38,00').classList.contains('rel-positivo')).toBe(true);
  });

  it('o consumo interno a custo é uma linha que entra no resultado, logo depois das taxas', async () => {
    instalar({ relatorioDre: vi.fn(async (): Promise<Dre> => ({ ...DRE, consumoInternoCustoCentavos: 400, resultadoCentavos: 3400, resultadoCentesimos: 3778 })) });
    await abrir('DRE');
    const t = within(await screen.findByRole('region', { name: 'DRE' })).getByRole('table');
    expect(linhasDe(t).slice(5)).toEqual([
      ['(−) Taxas da maquininha (estimadas)', '− R$ 2,00', '2,22%'],
      ['(−) Consumo interno (a custo)', '− R$ 4,00', '4,44%'],
      ['(−) Energia', '− R$ 20,00', '22,22%'],
      ['= Resultado', 'R$ 34,00', '37,78%'],
    ]);
  });

  it('uma categoria com o nome de uma linha fixa não some (chave única por linha)', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    instalar({ relatorioDre: vi.fn(async (): Promise<Dre> => ({ ...DRE, despesas: [{ categoria: 'Energia', valorCentavos: 1000 }, { categoria: 'Energia', valorCentavos: 1000 }] })) });
    await abrir('DRE');
    const t = within(await screen.findByRole('region', { name: 'DRE' })).getByRole('table');
    expect(linhasDe(t).filter((l) => l[0] === '(−) Energia')).toHaveLength(2);
    expect(erro.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
    erro.mockRestore();
  });

  it('Resultado negativo em vermelho; sem receita a % fica em —', async () => {
    instalar({ relatorioDre: vi.fn(async (): Promise<Dre> => ({
      receitaBrutaCentavos: 0, descontosCentavos: 0, receitaLiquidaCentavos: 0, cmvCentavos: 0, lucroBrutoCentavos: 0, margemBrutaCentesimos: null,
      taxasCentavos: 0, despesas: [{ categoria: 'Aluguel', valorCentavos: 30000 }], despesasCentavos: 30000, resultadoCentavos: -30000,
      resultadoCentesimos: null, consumoInternoCustoCentavos: 0,
    })) });
    await abrir('DRE');
    const s = await screen.findByRole('region', { name: 'DRE' });
    const ultima = within(s).getAllByRole('row').at(-1)!;
    expect(within(ultima).getAllByRole('cell').map((c) => c.textContent)).toEqual(['= Resultado', '− R$ 300,00', '—']);
    expect(ultima.querySelector('td:nth-child(2)')!.classList.contains('rel-negativo')).toBe(true);
    expect(within(cartao('Resultado')).getByText('− R$ 300,00').classList.contains('rel-negativo')).toBe(true);
  });

  it('Exportar: CSV com as linhas e PDF com a tabela', async () => {
    const api = instalar();
    const u = await abrir('DRE');
    await screen.findByRole('region', { name: 'DRE' });
    const csv = capturarCsv();
    try {
      await u.click(screen.getByRole('button', { name: 'Exportar CSV' }));
      expect(csv.nome).toBe('relatorio-dre-2026-12-01-a-2026-12-31.csv');
      const linhas = (await csv.blobs[0]!.text()).replace(/^\uFEFF/, '').split('\r\n');
      expect(linhas[0]).toBe('Linha;Valor;% da receita líquida');
      // o rótulo que começa com "=" vai com apóstrofo (o Excel não lê como fórmula)
      expect(linhas).toContain("'= Resultado;38,00;42,22");
      expect(linhas).toContain('(−) Consumo interno (a custo);0,00;0,00');
    } finally { csv.restaurar(); }
    await u.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(api.exportarPdfRelatorio).toHaveBeenCalledTimes(1));
    expect(api.exportarPdfRelatorio).toHaveBeenCalledWith(expect.objectContaining({
      aba: 'DRE', tabela: expect.objectContaining({ titulo: 'DRE', total: 'R$ 38,00' }),
    }));
  });
});

describe('Relatórios: todas as abas', () => {
  it('nenhuma aba fica Em construção', async () => {
    instalar({
      relatorioFormas: vi.fn(async () => new Promise(() => {})), relatorioPorProduto: vi.fn(async () => new Promise(() => {})),
      relatorioFluxoDeCaixa: vi.fn(async () => new Promise(() => {})), relatorioOperadores: vi.fn(async () => new Promise(() => {})),
      relatorioMesas: vi.fn(async () => new Promise(() => {})),
    });
    const u = userEvent.setup();
    render(comTopo(<Relatorios />));
    for (const aba of screen.getAllByRole('tab')) {
      await u.click(aba);
      expect(screen.queryByText('Esta aba está sendo construída. Em breve ela aparece aqui.')).toBeNull();
    }
  });
});

describe('CSV dos relatórios: injeção de fórmula', () => {
  it('texto que começa com = + - @, tab ou CR ganha apóstrofo; dinheiro, número e texto comum ficam iguais', () => {
    const csv = csvDaTabela({
      titulo: 'X', subtitulo: '', totalCentavos: null,
      colunas: [{ rotulo: 'Texto' }, { rotulo: 'Valor', tipo: 'dinheiro' }, { rotulo: 'Qtd', tipo: 'numero' }],
      linhas: [
        ['=HYPERLINK("http://x")', -1250, -2], ['+1', 0, 1.5], ['-2', 100, 0], ['@SUM(A1)', 1, 1], ['\tTab', 1, 1], ['\rCR', 1, 1],
        ['Picanha', 1, 1], ['(−) Energia', -2000, 3],
      ],
    });
    expect(csv.split('\r\n')).toEqual([
      'Texto;Valor;Qtd',
      `"'=HYPERLINK(""http://x"")";-12,50;-2`, "'+1;0,00;1,5", "'-2;1,00;0", "'@SUM(A1);0,01;1", "'\tTab;0,01;1", `"'\rCR";0,01;1`,
      'Picanha;0,01;1', '(−) Energia;-20,00;3',
    ]);
  });
});
