// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { lerNfe, type CompraResumo, type Fornecedor, type Insumo } from '@origem/core';
import type { CodigoInsumo, LancamentoCompra } from '@origem/db';
import { LancarNota } from '../src/renderer/src/telas/compras/LancarNota';
import { NovaCompra } from '../src/renderer/src/telas/compras/NovaCompra';
import { diaLocal } from '../src/renderer/src/telas/Posicao';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const XML = readFileSync(resolve(__dirname, '../../../packages/core/test/fixtures/nfe-exemplo.xml'), 'utf-8');
const NOTA = lerNfe(XML);

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const cerveja: Insumo = { ...base, id: 'cerveja', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'fardo', fator: 12 }] };
const gelo: Insumo = { ...base, id: 'gelo', nome: 'Gelo', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'saco', fator: 5000 }] };
const vodka: Insumo = { ...base, id: 'vodka', nome: 'Vodka', unidade: 'un', tipo: 'garrafa', volumeMl: 1000, embalagens: [] };
const coca: Insumo = { ...base, id: 'coca', nome: 'Coca lata', unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [{ nome: 'CX', fator: 12 }] };

const ambev: Fornecedor = {
  id: 'f1', lojaId: 'origem', nome: 'Ambev Distribuidora', cnpj: '11222333000181', telefone: '', celular: '', email: null, endereco: null,
  observacoes: '', arquivado: false, atualizadoEm: '2026-01-01T00:00:00Z',
};

const codigo = (c: string, insumoId: string | null, embalagem: string | null, tipo: CodigoInsumo['tipo'] = 'ean'): CodigoInsumo => ({
  id: `c-${c}`, lojaId: 'origem', tipo, codigo: c, insumoId, embalagem, atualizadoEm: '2026-01-01T00:00:00Z',
});

const compraNota: CompraResumo = {
  compraId: 'k1', fornecedorId: 'f1', numeroPedido: null, nota: { chave: 'x', numero: '1234', serie: '1', emitidaEm: '2026-11-01' },
  dataEntrada: '2026-11-01', criadoEm: '2026-11-01T12:00:00Z', totalCentavos: 132000, situacao: 'a_prazo',
  itens: [{ insumoId: 'cerveja', embalagem: 'fardo', quantidade: 10, custoTotalCentavos: 132000, descricao: 'Cerveja Brahma 350ml', codigoNota: '77', ean: null }],
};
const compraPedido: CompraResumo = {
  compraId: 'k2', fornecedorId: null, numeroPedido: '55', nota: null, dataEntrada: '2026-10-10', criadoEm: '2026-10-10T12:00:00Z',
  totalCentavos: 5000, situacao: 'paga',
  itens: [{ insumoId: 'gelo', embalagem: null, quantidade: 2, custoTotalCentavos: 5000, descricao: 'Gelo', codigoNota: null, ean: null }],
};

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarInsumos: vi.fn(async () => [cerveja, gelo, vodka, coca]),
    salvarInsumo: vi.fn(async (_i: Insumo) => {}),
    listarFornecedores: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? [] : [ambev])),
    salvarFornecedor: vi.fn(async (_f: Fornecedor) => {}),
    sessaoAberta: vi.fn(async () => null),
    acharCodigoBarras: vi.fn(async (_c: string): Promise<CodigoInsumo | null> => null),
    conferirNota: vi.fn(async (_xml: string) => ({ nota: NOTA, fornecedor: null, ligacoes: [codigo(NOTA.itens[0]!.ean!, 'coca', 'CX'), null, null], jaLancadaEm: null })),
    lancarCompra: vi.fn(async (_l: LancamentoCompra) => ({ compra: compraPedido, avisos: [] })),
    listarCompras: vi.fn(async (): Promise<CompraResumo[]> => []),
    estornarCompra: vi.fn(async () => ({ avisos: [] })),
    buscarCep: vi.fn(async () => { throw new Error('sem rede'); }),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

const botao = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const linha = (nome: string) => screen.getByRole('listitem', { name: nome });
const busca = () => screen.getByPlaceholderText('Bipe o produto ou pesquise pelo nome');

/** O histórico de compras fica na página Lançar nota, embaixo do cartão "Enviar a nota" (print inventory_notas). */
const paginaNota = () => <LancarNota aoVoltar={() => {}} />;

describe('Lançar nota: histórico', () => {
  it('vazio mostra o convite do print embaixo do cartão Enviar a nota', async () => {
    instalar();
    render(paginaNota());
    expect(await screen.findByText('As notas que você enviar aparecem aqui, com o fornecedor, os produtos e o que entrou no estoque.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Histórico' })).toBeTruthy();
    expect(botao('Enviar a nota')).toBeTruthy();
  });

  it('uma linha por compra; tocar abre os detalhes e Estornar compra pede motivo e PIN do gerente', async () => {
    const api = instalar({ listarCompras: vi.fn(async () => [compraNota, compraPedido]) });
    const user = userEvent.setup();
    render(paginaNota());
    const nota = await screen.findByRole('button', { name: /NF 1234/ });
    expect(nota.textContent).toContain('Ambev Distribuidora');
    expect(nota.textContent).toContain('01/11/2026');
    expect(nota.textContent).toContain('A prazo');
    expect(nota.textContent).toContain('R$ 1.320,00');
    const pedido = screen.getByRole('button', { name: /Pedido 55/ });
    expect(pedido.textContent).toContain('Sem fornecedor');
    expect(pedido.textContent).toContain('Paga');

    await user.click(nota);
    expect(screen.getByText(/Cerveja Brahma 350ml/)).toBeTruthy();
    await user.click(botao('Estornar compra'));
    expect(botao('Confirmar').disabled).toBe(true);
    await user.type(screen.getByLabelText('Motivo'), 'Nota errada');
    await user.type(screen.getByLabelText('PIN do gerente'), '1234');
    await user.click(botao('Confirmar'));
    expect(api.estornarCompra).toHaveBeenCalledWith('k1', 'Nota errada', '1234');
    await waitFor(() => expect(api.listarCompras).toHaveBeenCalledTimes(2));
  });

  it('o erro do estorno aparece (ex.: parcela já paga)', async () => {
    instalar({
      listarCompras: vi.fn(async () => [compraNota]),
      estornarCompra: vi.fn(async () => { throw new Error('Estorne os pagamentos antes.'); }),
    });
    const user = userEvent.setup();
    render(paginaNota());
    await user.click(await screen.findByRole('button', { name: /NF 1234/ }));
    await user.click(botao('Estornar compra'));
    await user.type(screen.getByLabelText('Motivo'), 'x');
    await user.type(screen.getByLabelText('PIN do gerente'), '1');
    await user.click(botao('Confirmar'));
    expect(await screen.findByText('Estorne os pagamentos antes.')).toBeTruthy();
  });

  it('compra estornada não oferece estornar de novo', async () => {
    instalar({ listarCompras: vi.fn(async () => [{ ...compraNota, situacao: 'estornada' }]) });
    const user = userEvent.setup();
    render(paginaNota());
    const nota = await screen.findByRole('button', { name: /NF 1234/ });
    expect(nota.textContent).toContain('Estornada');
    await user.click(nota);
    expect(screen.queryByRole('button', { name: 'Estornar compra' })).toBeNull();
  });
});

describe('Compra sem nota', () => {
  it('duas linhas pagas em Pix: mostra o unitário e lança com os valores', async () => {
    const api = instalar();
    const user = userEvent.setup();
    const aoLancar = vi.fn();
    render(<NovaCompra aoLancar={aoLancar} aoVoltar={() => {}} />);
    expect(await screen.findByRole('heading', { name: 'Nova compra sem nota' })).toBeTruthy();
    expect(screen.getByText('Dá entrada no estoque dos produtos que você já tem.')).toBeTruthy();
    expect(screen.getByText('Bipe ou pesquise os produtos da compra.')).toBeTruthy();
    expect(botao('Lançar a compra').disabled).toBe(true);
    expect(botao('Enviar foto ou arquivo PNG, JPG, PDF').disabled).toBe(true);
    expect((screen.getByLabelText('Data de entrada') as HTMLInputElement).value).toBe(diaLocal());
    expect(screen.getByText('A compra entra como paga no Financeiro, em Compras de estoque.')).toBeTruthy();

    await user.type(busca(), 'cerv');
    await user.click(screen.getByRole('option', { name: 'Cerveja' }));
    const l1 = within(linha('Cerveja'));
    await user.selectOptions(l1.getByLabelText('Embalagem'), 'fardo');
    await user.clear(l1.getByLabelText('Quantidade'));
    await user.type(l1.getByLabelText('Quantidade'), '2');
    await user.type(l1.getByLabelText('Custo total'), '60,00');
    expect(l1.getByText('R$ 2,50 por un')).toBeTruthy();

    await user.type(busca(), 'Gelo{Enter}');
    const l2 = within(linha('Gelo'));
    await user.selectOptions(l2.getByLabelText('Embalagem'), 'saco');
    await user.type(l2.getByLabelText('Custo total'), '20,00');
    // unitário fracionário não vira zero: 5.000 g por R$ 20,00
    expect(l2.getByText('R$ 0,004 por g')).toBeTruthy();

    expect(screen.getByText('2 produtos · 3 unidades')).toBeTruthy();
    expect(screen.getByText('R$ 80,00')).toBeTruthy();
    expect(botao('Lançar a compra').disabled).toBe(true); // falta a forma
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    expect(screen.queryByRole('radio', { name: 'Dinheiro do caixa' })).toBeNull(); // caixa fechado
    await user.type(screen.getByLabelText('Nº do pedido'), '55');
    await user.click(botao('Lançar a compra'));

    expect(api.lancarCompra).toHaveBeenCalledTimes(1);
    const l = api.lancarCompra.mock.calls[0]![0];
    expect(typeof l.compraId).toBe('string');
    expect(l).toEqual({
      compraId: l.compraId, fornecedorId: null, numeroPedido: '55', nota: null, dataEntrada: diaLocal(), emitente: null, aprender: [],
      itens: [
        { insumoId: 'cerveja', embalagem: 'fardo', quantidade: 2, custoTotalCentavos: 6000, descricao: 'Cerveja', codigoNota: null, ean: null },
        { insumoId: 'gelo', embalagem: 'saco', quantidade: 1, custoTotalCentavos: 2000, descricao: 'Gelo', codigoNota: null, ean: null },
      ],
      pagamento: { tipo: 'pago', forma: 'pix', pagoEm: diaLocal() },
    });
    // devolve os avisos para quem abriu (o Estoque leva ao histórico, em Lançar nota)
    await waitFor(() => expect(aoLancar).toHaveBeenCalledWith([]));
  });

  it('bipar código conhecido adiciona a linha com a embalagem; desconhecido pergunta o insumo e aprende', async () => {
    const api = instalar({
      acharCodigoBarras: vi.fn(async (c: string) => (c === '7894900011517' ? codigo(c, 'coca', 'CX') : null)),
    });
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), '7894900011517{Enter}');
    const l1 = within(await screen.findByRole('listitem', { name: 'Coca lata' }));
    expect((l1.getByLabelText('Embalagem') as HTMLSelectElement).value).toBe('CX');
    expect(api.acharCodigoBarras).toHaveBeenCalledWith('7894900011517');

    await user.type(busca(), '7891149103102{Enter}');
    const pergunta = await screen.findByRole('group', { name: /7891149103102/ });
    await user.selectOptions(within(pergunta).getByLabelText('Insumo'), 'cerveja');
    await user.selectOptions(within(pergunta).getByLabelText('Embalagem'), 'fardo');
    await user.click(within(pergunta).getByRole('button', { name: 'Adicionar' }));
    const l2 = within(linha('Cerveja'));
    expect((l2.getByLabelText('Embalagem') as HTMLSelectElement).value).toBe('fardo');

    await user.type(l1.getByLabelText('Custo total'), '30,00');
    await user.type(l2.getByLabelText('Custo total'), '60,00');
    await user.click(screen.getByRole('radio', { name: 'Dinheiro' }));
    await user.click(botao('Lançar a compra'));
    const l = api.lancarCompra.mock.calls[0]![0];
    expect(l.aprender).toEqual([{ tipo: 'ean', codigo: '7891149103102', insumoId: 'cerveja', embalagem: 'fardo' }]);
    expect(l.itens.map((i) => [i.insumoId, i.embalagem, i.ean])).toEqual([['coca', 'CX', '7894900011517'], ['cerveja', 'fardo', '7891149103102']]);
  });

  it('código desconhecido respondido com insumo que já está na compra: soma na linha e ainda aprende o código', async () => {
    const api = instalar();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), 'Cerveja{Enter}');
    await user.selectOptions(within(linha('Cerveja')).getByLabelText('Embalagem'), 'fardo');
    await user.type(busca(), '7891149103102{Enter}');
    const pergunta = await screen.findByRole('group', { name: /7891149103102/ });
    await user.selectOptions(within(pergunta).getByLabelText('Insumo'), 'cerveja');
    await user.selectOptions(within(pergunta).getByLabelText('Embalagem'), 'fardo');
    await user.click(within(pergunta).getByRole('button', { name: 'Adicionar' }));
    const l1 = within(linha('Cerveja'));
    expect((l1.getByLabelText('Quantidade') as HTMLInputElement).value).toBe('2');
    await user.type(l1.getByLabelText('Custo total'), '120,00');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    await user.click(botao('Lançar a compra'));
    const l = api.lancarCompra.mock.calls[0]![0];
    expect(l.itens).toHaveLength(1);
    expect(l.itens[0]).toMatchObject({ insumoId: 'cerveja', embalagem: 'fardo', quantidade: 2, ean: '7891149103102' });
    expect(l.aprender).toEqual([{ tipo: 'ean', codigo: '7891149103102', insumoId: 'cerveja', embalagem: 'fardo' }]);
  });

  it('custo vazio e quantidade inválida dizem o que falta e não deixam lançar', async () => {
    instalar();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), 'Gelo{Enter}');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    expect(screen.getByText('Informe o custo total')).toBeTruthy();
    expect(botao('Lançar a compra').disabled).toBe(true);
    const l1 = within(linha('Gelo'));
    await user.type(l1.getByLabelText('Custo total'), '10,00');
    expect(botao('Lançar a compra').disabled).toBe(false);
    await user.clear(l1.getByLabelText('Quantidade'));
    await user.type(l1.getByLabelText('Quantidade'), '0');
    expect(screen.getByText('Quantidade inválida')).toBeTruthy();
    expect(botao('Lançar a compra').disabled).toBe(true);
  });

  it('garrafa mostra "por garrafa" e "1.000" é mil', async () => {
    const api = instalar();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), 'Vodka{Enter}');
    const l1 = within(linha('Vodka'));
    await user.clear(l1.getByLabelText('Quantidade'));
    await user.type(l1.getByLabelText('Quantidade'), '4');
    await user.type(l1.getByLabelText('Custo total'), '200,00');
    expect(l1.getByText('R$ 50,00 por garrafa')).toBeTruthy();
    await user.clear(l1.getByLabelText('Quantidade'));
    await user.type(l1.getByLabelText('Quantidade'), '1.000');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    await user.click(botao('Lançar a compra'));
    expect(api.lancarCompra.mock.calls[0]![0].itens[0]!.quantidade).toBe(1000);
  });

  it('custo inválido mostra "Valor inválido" e não deixa lançar', async () => {
    instalar();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), 'Gelo{Enter}');
    await user.type(within(linha('Gelo')).getByLabelText('Custo total'), 'abc');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    expect(screen.getAllByText('Valor inválido').length).toBeGreaterThan(0);
    expect(botao('Lançar a compra').disabled).toBe(true);
  });

  it('a prazo: uma parcela em 30 dias com o total; parcelas que não batem mostram o erro; + Parcela divide', async () => {
    const api = instalar();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), 'Gelo{Enter}');
    await user.type(within(linha('Gelo')).getByLabelText('Custo total'), '100,00');
    await user.click(botao('A prazo'));
    expect(screen.getByText('A compra entra como conta a pagar no Financeiro, em Compras de estoque.')).toBeTruthy();
    expect((screen.getByLabelText('Vencimento da parcela 1') as HTMLInputElement).value).toBe(diaLocal(-30));
    const valor1 = screen.getByLabelText('Valor da parcela 1') as HTMLInputElement;
    expect(valor1.value).toBe('100,00');

    await user.clear(valor1);
    await user.type(valor1, '90,00');
    expect(screen.getByText('As parcelas somam R$ 90,00; a compra é R$ 100,00.')).toBeTruthy();
    expect(botao('Lançar a compra').disabled).toBe(true);

    await user.click(botao('+ Parcela'));
    expect((screen.getByLabelText('Valor da parcela 1') as HTMLInputElement).value).toBe('50,00');
    expect((screen.getByLabelText('Valor da parcela 2') as HTMLInputElement).value).toBe('50,00');
    expect((screen.getByLabelText('Vencimento da parcela 2') as HTMLInputElement).value).toBe(diaLocal(-60));
    await user.click(botao('Lançar a compra'));
    expect(api.lancarCompra.mock.calls[0]![0].pagamento).toEqual({
      tipo: 'a_prazo', parcelas: [
        { numero: 1, vencimento: diaLocal(-30), valorCentavos: 5000 }, { numero: 2, vencimento: diaLocal(-60), valorCentavos: 5000 },
      ],
    });
  });

  it('dois cliques lançam uma vez; o erro mantém o mesmo compraId para tentar de novo', async () => {
    let falhar!: (e: Error) => void;
    const primeira = new Promise<never>((_, rej) => { falhar = rej; });
    const api = instalar({
      lancarCompra: vi.fn()
        .mockImplementationOnce(() => primeira)
        .mockImplementation(async () => ({ compra: compraPedido, avisos: [] })),
    });
    const aoLancar = vi.fn();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={aoLancar} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.type(busca(), 'Gelo{Enter}');
    await user.type(within(linha('Gelo')).getByLabelText('Custo total'), '10,00');
    await user.click(screen.getByRole('radio', { name: 'Pix' }));
    await user.dblClick(botao('Lançar a compra'));
    expect(api.lancarCompra).toHaveBeenCalledTimes(1);
    expect(botao('Lançar a compra').disabled).toBe(true);
    falhar(new Error('Precisa do PIN'));
    expect(await screen.findByText('Precisa do PIN')).toBeTruthy();
    await user.click(botao('Lançar a compra'));
    await waitFor(() => expect(aoLancar).toHaveBeenCalled());
    expect(api.lancarCompra).toHaveBeenCalledTimes(2);
    const [a, b] = api.lancarCompra.mock.calls.map((c: unknown[]) => (c[0] as LancamentoCompra).compraId);
    expect(a).toBe(b);
  });

  it('+ Novo fornecedor abre a janela e já escolhe quem foi cadastrado', async () => {
    const api = instalar();
    const user = userEvent.setup();
    render(<NovaCompra aoLancar={() => {}} aoVoltar={() => {}} />);
    await screen.findByRole('option', { name: 'Sem fornecedor' });
    await user.click(botao('+ Novo fornecedor'));
    const janela = screen.getByRole('dialog', { name: 'Novo fornecedor' });
    await user.type(within(janela).getByLabelText('Nome / Razão social'), 'Hortifruti do Zé');
    await user.click(within(janela).getByRole('button', { name: 'Cadastrar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const novo = api.salvarFornecedor.mock.calls[0]![0];
    expect((screen.getByLabelText('Fornecedor') as HTMLSelectElement).value).toBe(novo.id);
    expect(screen.getByRole('option', { name: 'Hortifruti do Zé' })).toBeTruthy();
  });
});

describe('Lançar nota', () => {
  async function enviarNota(user: ReturnType<typeof userEvent.setup>) {
    render(paginaNota());
    expect(screen.getByText('O XML da nota do fornecedor. O sistema lê os produtos, você confere e lança. O arquivo não fica guardado.')).toBeTruthy();
    expect(screen.getByText('Foto e PDF: em breve. Por enquanto, envie o XML.')).toBeTruthy();
    expect(botao('Enviar a nota')).toBeTruthy();
    await user.upload(screen.getByLabelText('Arquivo da nota'), new File([XML], 'nota.xml', { type: 'text/xml' }));
  }

  it('confere a nota: 3 linhas, Escolha o insumo, parcelas da nota; só lança depois de ligar tudo', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await enviarNota(user);
    expect(await screen.findByText('DISTRIBUIDORA EXEMPLO LTDA')).toBeTruthy();
    expect(api.conferirNota).toHaveBeenCalledWith(XML);
    expect(screen.getByText('NF 1234 · série 1')).toBeTruthy();
    expect(screen.getByText('28/11/2026')).toBeTruthy();

    const linhas = screen.getAllByRole('listitem').filter((li) => li.classList.contains('cmp-linha'));
    expect(linhas).toHaveLength(3);
    expect(screen.getAllByText('Escolha o insumo', { selector: '.cmp-pendente' })).toHaveLength(2);
    // linha já ligada pelo código: 10 CX × 12 = 120 un
    const coca1 = within(linhas[0]!);
    expect(coca1.getByText('Cód. 1001 · 10 CX')).toBeTruthy();
    expect(coca1.getByText('Entra no estoque: 120 un')).toBeTruthy();

    expect(screen.getByRole('button', { name: 'A prazo' }).getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('Valor da parcela 1') as HTMLInputElement).value).toBe('660,00');
    expect((screen.getByLabelText('Valor da parcela 2') as HTMLInputElement).value).toBe('660,00');
    expect((screen.getByLabelText('Vencimento da parcela 1') as HTMLInputElement).value).toBe('2026-12-30');
    expect(botao('Lançar a nota').disabled).toBe(true);

    await user.selectOptions(within(linhas[1]!).getByLabelText('Insumo'), 'gelo');
    await user.selectOptions(within(linhas[1]!).getByLabelText('Embalagem'), 'saco');
    expect(within(linhas[1]!).getByText('Entra no estoque: 100.000 g')).toBeTruthy();
    expect(botao('Lançar a nota').disabled).toBe(true);
    await user.selectOptions(within(linhas[2]!).getByLabelText('Insumo'), 'Não entra no estoque');
    expect(screen.queryByText('Escolha o insumo', { selector: '.cmp-pendente' })).toBeNull();

    await user.click(botao('Lançar a nota'));
    const l = api.lancarCompra.mock.calls[0]![0];
    expect(l).toEqual({
      compraId: l.compraId, fornecedorId: null, numeroPedido: null, dataEntrada: diaLocal(), emitente: NOTA.emitente,
      nota: { chave: NOTA.chave, numero: '1234', serie: '1', emitidaEm: NOTA.emitidaEm },
      itens: [
        { insumoId: 'coca', embalagem: 'CX', quantidade: 10, custoTotalCentavos: NOTA.itens[0]!.custoCentavos, descricao: NOTA.itens[0]!.descricao, codigoNota: '1001', ean: '7894900011517' },
        { insumoId: 'gelo', embalagem: 'saco', quantidade: 20, custoTotalCentavos: NOTA.itens[1]!.custoCentavos, descricao: NOTA.itens[1]!.descricao, codigoNota: '2002', ean: null },
        { insumoId: null, embalagem: null, quantidade: 5, custoTotalCentavos: NOTA.itens[2]!.custoCentavos, descricao: NOTA.itens[2]!.descricao, codigoNota: '3003', ean: '7891149103102' },
      ],
      pagamento: { tipo: 'a_prazo', parcelas: [{ numero: 1, vencimento: '2026-12-30', valorCentavos: 66000 }, { numero: 2, vencimento: '2027-01-29', valorCentavos: 66000 }] },
      aprender: [
        { tipo: 'fornecedor', codigo: '11222333000181:2002', insumoId: 'gelo', embalagem: 'saco' },
        { tipo: 'ean', codigo: '7891149103102', insumoId: null, embalagem: null },
      ],
    });
  });

  it('o topo mostra Lançar nota, depois Conferir a nota; o "‹" volta um passo de cada vez', async () => {
    instalar();
    const user = userEvent.setup();
    const aoVoltar = vi.fn();
    render(comTopo(<LancarNota aoVoltar={aoVoltar} />));
    expect(screen.getByRole('heading', { level: 1, name: 'Lançar nota' })).toBeTruthy();
    await user.upload(screen.getByLabelText('Arquivo da nota'), new File([XML], 'nota.xml', { type: 'text/xml' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Conferir a nota' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Lançar nota' })).toBeTruthy();
    expect(botao('Enviar a nota')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Histórico' })).toBeTruthy();
    expect(aoVoltar).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(aoVoltar).toHaveBeenCalledTimes(1);
  });

  it('depois de lançar a nota, volta para o histórico relido, com os avisos da compra', async () => {
    const api = instalar({
      conferirNota: vi.fn(async () => ({ nota: NOTA, fornecedor: null, ligacoes: [codigo(NOTA.itens[0]!.ean!, 'coca', 'CX'), codigo('g', 'gelo', 'saco'), codigo('x', null, null)], jaLancadaEm: null })),
      lancarCompra: vi.fn(async () => ({ compra: compraNota, avisos: [{ tipo: 'estoque_negativo', insumoId: 'gelo' }] })),
    });
    const user = userEvent.setup();
    render(comTopo(paginaNota()));
    await waitFor(() => expect(api.listarCompras).toHaveBeenCalledTimes(1));
    await user.upload(screen.getByLabelText('Arquivo da nota'), new File([XML], 'nota.xml', { type: 'text/xml' }));
    await user.click(await screen.findByRole('button', { name: 'Lançar a nota' }));
    expect(api.lancarCompra).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Estoque de Gelo ficou negativo')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Lançar nota' })).toBeTruthy();
    await waitFor(() => expect(api.listarCompras).toHaveBeenCalledTimes(2));
  });

  it('Compra sem nota: o título vai para o topo e o "‹" chama o voltar de quem abriu', async () => {
    instalar();
    const user = userEvent.setup();
    const aoVoltar = vi.fn();
    render(comTopo(<NovaCompra aoLancar={() => {}} aoVoltar={aoVoltar} />));
    expect(screen.getByRole('heading', { level: 1, name: 'Nova compra sem nota' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(aoVoltar).toHaveBeenCalledTimes(1);
  });

  it('nota já lançada mostra o erro e não deixa lançar', async () => {
    instalar({
      conferirNota: vi.fn(async () => ({ nota: NOTA, fornecedor: ambev, ligacoes: [null, null, null], jaLancadaEm: '28/11/26' })),
    });
    const user = userEvent.setup();
    await enviarNota(user);
    expect(await screen.findByText('Esta nota já foi lançada em 28/11/26.')).toBeTruthy();
    expect(screen.getByText('Ambev Distribuidora')).toBeTruthy();
    expect(botao('Lançar a nota').disabled).toBe(true);
  });

  it('arquivo que não é NF-e mostra o erro no cartão', async () => {
    instalar({ conferirNota: vi.fn(async () => { throw new Error('Este arquivo não é uma NF-e'); }) });
    const user = userEvent.setup();
    await enviarNota(user);
    expect(await screen.findByText('Este arquivo não é uma NF-e')).toBeTruthy();
    expect(botao('Enviar a nota')).toBeTruthy();
  });

  it('Insumo novo abre o cadastro curto com a embalagem da linha e liga a linha', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await enviarNota(user);
    await screen.findByText('DISTRIBUIDORA EXEMPLO LTDA');
    const linhas = screen.getAllByRole('listitem').filter((li) => li.classList.contains('cmp-linha'));
    await user.selectOptions(within(linhas[1]!).getByLabelText('Insumo'), 'Insumo novo');
    const janela = screen.getByRole('dialog', { name: 'Insumo novo' });
    expect((within(janela).getByLabelText('Nome') as HTMLInputElement).value).toBe('GELO EM CUBOS 5KG');
    expect((within(janela).getByLabelText('Embalagem') as HTMLInputElement).value).toBe('PCT');
    await user.selectOptions(within(janela).getByLabelText('Unidade'), 'g');
    await user.type(within(janela).getByLabelText('Quantas unidades vêm na embalagem'), '5000');
    await user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const novo = api.salvarInsumo.mock.calls[0]![0];
    expect(novo).toMatchObject({ nome: 'GELO EM CUBOS 5KG', unidade: 'g', tipo: 'simples', embalagens: [{ nome: 'PCT', fator: 5000 }], ativo: true });
    expect((within(linhas[1]!).getByLabelText('Insumo') as HTMLSelectElement).value).toBe(novo.id);
    expect((within(linhas[1]!).getByLabelText('Embalagem') as HTMLSelectElement).value).toBe('PCT');
    expect(within(linhas[1]!).getByText('Entra no estoque: 100.000 g')).toBeTruthy();
  });
});
