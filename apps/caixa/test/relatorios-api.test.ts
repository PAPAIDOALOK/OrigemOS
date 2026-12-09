import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { htmlRelatorio, nomeDoPdf, salvarRelatorioPdf, type JanelaPdf } from '../src/main/relatorioPdf';
import type { RelatorioPdf } from '../src/shared/api';
import { semearPessoas } from './fixtures/pessoas';

// 09/12/2026 12:00 em São Paulo
const AGORA = '2026-12-09T15:00:00.000Z';

const PDF: RelatorioPdf = {
  aba: 'Vendas detalhadas', periodo: 'Este mês · 01/12/2026 – 31/12/2026',
  cards: [{ rotulo: 'Vendido', valor: 'R$ 95,00', nota: 'O recebido está no Financeiro' }, { rotulo: 'Vendas', valor: '3' }],
  tabela: {
    titulo: 'Todas as vendas', subtitulo: 'Balcão e loja online, na ordem em que aconteceram.', colunas: ['Nº', 'Cliente', 'Total'],
    linhas: [['7', 'Rita <& Cia>', 'R$ 45,00'], ['8', '—', 'R$ 50,00']], riscadas: [false, true], registros: '2 registro(s)', total: 'R$ 95,00',
  },
};

describe('htmlRelatorio (o HTML do PDF)', () => {
  it('cabeçalho Origem Porções, aba, período, cards e tabela, com o texto escapado', () => {
    const h = htmlRelatorio(PDF);
    expect(h).toContain('<title>Origem Porções – Vendas detalhadas</title>');
    expect(h).toContain('Origem Porções');
    expect(h).toContain('<h1>Vendas detalhadas</h1>');
    expect(h).toContain('Este mês · 01/12/2026 – 31/12/2026');
    expect(h).toContain('O recebido está no Financeiro');
    expect(h).toContain('<th>Nº</th><th>Cliente</th><th>Total</th>');
    expect(h).toContain('<td>Rita &lt;&amp; Cia&gt;</td>');
    expect(h).toContain('<tr class="riscada"><td>8</td>');
    expect(h).toContain('2 registro(s)');
    expect(h).toContain('@page { size: A4');
    expect(h).not.toContain('<script');
  });

  it('sem linhas: "Sem registros no período."', () => {
    const h = htmlRelatorio({ ...PDF, tabela: { ...PDF.tabela, linhas: [], riscadas: [] } });
    expect(h).toContain('Sem registros no período.');
  });

  it('outras tabelas (seções a mais) vêm depois da principal, cada uma com o cabeçalho dela', () => {
    const h = htmlRelatorio({ ...PDF, outrasTabelas: [
      { titulo: 'Cancelado depois de pronto', subtitulo: 'Itens cancelados <depois>', colunas: ['Item'], linhas: [['Picanha']], registros: '1 registro(s)', total: 'R$ 50,00' },
      { titulo: 'A pagar', subtitulo: 'x', colunas: ['Item'], linhas: [], registros: '0 registro(s)', total: 'R$ 0,00' },
    ] });
    expect(h.indexOf('<h2>Todas as vendas</h2>')).toBeLessThan(h.indexOf('<h2>Cancelado depois de pronto</h2>'));
    expect(h).toContain('Itens cancelados &lt;depois&gt;');
    expect(h).toContain('<td>Picanha</td>');
    expect(h.indexOf('<h2>A pagar</h2>')).toBeLessThan(h.lastIndexOf('Sem registros no período.'));
  });

  it('o nome sugerido do arquivo', () => {
    expect(nomeDoPdf(PDF)).toBe('Relatório – Vendas detalhadas.pdf');
  });
});

describe('salvarRelatorioPdf', () => {
  const janela = () => {
    const j = {
      carregarHtml: vi.fn(async (_h: string) => {}),
      printToPDF: vi.fn(async (_o: unknown) => new Uint8Array([1, 2, 3])),
      destroy: vi.fn(),
    };
    return j satisfies JanelaPdf;
  };

  it('carrega o HTML numa janela escondida, imprime A4 e grava onde o dono escolheu', async () => {
    const j = janela();
    const gravar = vi.fn(async () => {});
    const caminho = await salvarRelatorioPdf('<p>oi</p>', 'Relatório.pdf', {
      criarJanela: () => j, escolherCaminho: vi.fn(async () => 'C:/r.pdf'), gravar,
    });
    expect(caminho).toBe('C:/r.pdf');
    expect(j.carregarHtml).toHaveBeenCalledWith('<p>oi</p>');
    expect(j.printToPDF).toHaveBeenCalledWith(expect.objectContaining({ pageSize: 'A4', printBackground: true }));
    expect(gravar).toHaveBeenCalledWith('C:/r.pdf', new Uint8Array([1, 2, 3]));
    expect(j.destroy).toHaveBeenCalled();
  });

  it('cancelar a escolha não grava nada (e a janela fecha)', async () => {
    const j = janela();
    const gravar = vi.fn(async () => {});
    expect(await salvarRelatorioPdf('<p/>', 'R.pdf', { criarJanela: () => j, escolherCaminho: vi.fn(async () => null), gravar })).toBeNull();
    expect(gravar).not.toHaveBeenCalled();
    expect(j.destroy).toHaveBeenCalled();
  });
});

describe('Relatórios pela ponte', () => {
  let db: SqlDriver;
  let api: ApiCaixa;
  const salvarPdf = vi.fn(async (_html: string, _nome: string) => 'C:/r.pdf');

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(AGORA));
    db = driverNodeSqlite(':memory:');
    migrar(db);
    semearPessoas(db);
    salvarPdf.mockClear();
    api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { salvarPdf });
    await api.entrarOperador('1234');
  });
  afterEach(() => { vi.useRealTimers(); });

  it('sem operador, pedem o PIN', async () => {
    const sem = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' }, undefined, { salvarPdf });
    for (const c of [sem.relatorioPeriodo('este_mes'), sem.relatorioVendas('este_mes'), sem.relatorioPorProduto('este_mes'),
      sem.relatorioFormas('este_mes'), sem.relatorioFluxoDeCaixa('este_mes'), sem.relatorioOperadores('este_mes'),
      sem.relatorioMesas('este_mes'), sem.exportarPdfRelatorio(PDF), sem.relatorioCentralDeCustos('este_mes'),
      sem.relatorioDescontos('este_mes'), sem.relatorioTaxas('este_mes'), sem.relatorioEstoqueParado('este_mes'),
      sem.relatorioAjustes('este_mes'), sem.relatorioConsumoInterno('este_mes'), sem.relatorioDre('este_mes'),
      sem.definirTaxasMaquininha({ definicaoId: 'd0', percentuais: { debito: 199, credito: 349, pix: 99 } }, '9999'),
    ]) await expect(c).rejects.toThrow(/PIN/);
    expect(salvarPdf).not.toHaveBeenCalled();
  });

  it('taxas da maquininha: só com o PIN de gerente, valem desde hoje (dia da loja) e repetir não duplica', async () => {
    const t = { definicaoId: 'd1', percentuais: { debito: 199, credito: 349, pix: 99 } };
    await expect(api.definirTaxasMaquininha(t, '1234')).rejects.toThrow(/gerente/);
    expect((await api.relatorioTaxas('este_mes')).atual).toBeNull();
    const d = await api.definirTaxasMaquininha(t, '9999');
    expect(d).toMatchObject({ definicaoId: 'd1', percentuais: { debito: 199, credito: 349, pix: 99 }, desde: '2026-12-09', gerenteId: 'bia', pessoaId: 'ana' });
    await api.definirTaxasMaquininha(t, '9999');
    const n = db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM eventos WHERE tipo = 'taxas_maquininha_definidas'`)!.n;
    expect(n).toBe(1);
    const r = await api.relatorioTaxas('este_mes');
    expect(r.atual).toMatchObject({ definicaoId: 'd1', desde: '2026-12-09' });
    expect(r.totalCentavos).toBe(0);
  });

  it('central de custos, descontos, estoque parado, ajustes, consumo interno e DRE do período escolhido', async () => {
    expect(await api.relatorioCentralDeCustos('este_mes')).toEqual({ categorias: [], totalCentavos: 0 });
    const d = await api.relatorioDescontos('este_mes');
    expect(d).toMatchObject({ linhas: [], totalCentavos: 0, vendasComDesconto: 0, vendidoCentavos: 0, numeros: {} });
    expect(d.nomes.pessoas).toMatchObject({ bia: 'bia' });
    expect(await api.relatorioEstoqueParado('ultimos_30')).toEqual({ linhas: [], paradoCentavos: 0 });
    expect(await api.relatorioAjustes('este_mes')).toEqual({ linhas: [], perdasCentavos: 0, ajustesContagemCentavos: 0 });
    const c = await api.relatorioConsumoInterno('este_mes');
    expect(c).toMatchObject({ linhas: [], casaCentavos: 0, equipeCentavos: 0 });
    expect(c.nomes.pessoas).toMatchObject({ ana: 'ana' });
    expect(await api.relatorioDre('este_mes')).toMatchObject({ receitaBrutaCentavos: 0, resultadoCentavos: 0, resultadoCentesimos: null });
  });

  it('o período vem do relógio do main, no dia da loja; Personalizado com o fim inclusivo', async () => {
    expect(await api.relatorioPeriodo('este_mes')).toEqual({
      chave: 'este_mes', de: '2026-12-01T03:00:00.000Z', ate: '2027-01-01T03:00:00.000Z', diaDe: '2026-12-01', diaAte: '2026-12-31',
    });
    expect(await api.relatorioPeriodo({ de: '2026-12-03', ate: '2026-12-10' })).toMatchObject({
      chave: 'personalizado', de: '2026-12-03T03:00:00.000Z', ate: '2026-12-11T03:00:00.000Z',
    });
  });

  it('vendas, por produto e formas do período escolhido (com os nomes)', async () => {
    const v = await api.relatorioVendas('hoje');
    expect(v.resumo.vendas).toBe(0);
    expect(v.nomes.pessoas).toMatchObject({ ana: 'ana', bia: 'bia' });
    expect((await api.relatorioPorProduto('ontem')).produtos).toEqual([]);
    const f = await api.relatorioFormas({ de: '2026-12-01', ate: '2026-12-09' });
    expect(f.pagamentos).toEqual([]);
    expect(f.nomes.pessoas).toMatchObject({ ana: 'ana' });
  });

  it('fluxo de caixa, operador de caixa (com os nomes) e mesas do período escolhido', async () => {
    const f = await api.relatorioFluxoDeCaixa('este_mes');
    expect(f.resumo).toEqual({ entradasCentavos: 0, saidasCentavos: 0, saldoCentavos: 0 });
    expect(f.dias).toEqual([]);
    expect(f.previsto).toMatchObject({ aReceber: [], aPagar: [], aReceberCentavos: 0, aPagarCentavos: 0 });
    const o = await api.relatorioOperadores('hoje');
    expect(o).toMatchObject({ linhas: [], caixasAbertos: 0, vendidoCentavos: 0, diferencaTotalCentavos: 0 });
    expect(o.nomes.pessoas).toMatchObject({ ana: 'ana' });
    const m = await api.relatorioMesas({ de: '2026-12-01', ate: '2026-12-09' });
    expect(m.salao.movimento).toEqual({ mesas: 0, clientes: 0, giro: null, giradoCentavos: 0 });
    expect(m.salao.pico).toBeNull();
    expect(m.garcons).toEqual([]);
    expect(m.nomes.pessoas).toMatchObject({ bia: 'bia' });
  });

  it('Exportar PDF monta o HTML e pede ao main para salvar', async () => {
    expect(await api.exportarPdfRelatorio(PDF)).toBe('C:/r.pdf');
    expect(salvarPdf).toHaveBeenCalledWith(htmlRelatorio(PDF), 'Relatório – Vendas detalhadas.pdf');
  });
});
