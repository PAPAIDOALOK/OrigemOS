// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { montarEtiqueta, type Balanca, type ConfigAtacado, type Conta, type EstadoComanda, type Produto } from '@origem/core';
import { App } from '../src/renderer/src/App';
import { Pdv } from '../src/renderer/src/telas/pdv/Pdv';
import { paraCancelar, seloAtacado } from '../src/renderer/src/telas/pdv/Carrinho';
import { produtoDoCodigo } from '../src/renderer/src/telas/pdv/AreaVenda';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana Paula', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const produto = (id: string, nome: string, precoCentavos: number, extra: Partial<Produto> = {}): Produto => ({
  ...base, id, nome, categoria: 'Bar', precoCentavos, codigo: null, faixasPreco: [], combo: null, promocao: null, ficha: { fixos: [], grupos: [] }, ...extra,
});
const chopp = produto('chopp', 'Chopp', 1000, { codigo: '789' });
const agua = produto('agua', 'Água', 400, { codigo: '111' });
const caipi = produto('caipi', 'Caipirinha', 1500, {
  codigo: '222', categoria: 'Drinks',
  ficha: { fixos: [], grupos: [{ id: 'fruta', nome: 'Fruta', min: 1, max: 1, opcoes: [
    { id: 'lim', nome: 'Limão', componentes: [], acrescimoCentavos: 0 }, { id: 'mor', nome: 'Morango', componentes: [], acrescimoCentavos: 0 },
  ] }] },
});
const suco = produto('suco', 'Suco', 800, {
  codigo: '555', ficha: { fixos: [{ insumoId: 'laranja', quantidade: 200 }, { insumoId: 'gelo', quantidade: 1 }], grupos: [], removiveis: ['gelo'] },
});
const PRODUTOS = [chopp, agua, caipi, suco];
const preco = new Map(PRODUTOS.map((p) => [p.id, p.precoCentavos]));

type Item = EstadoComanda['itens'][number];
const item = (id: string, produtoId: string, quantidade: number, escolhas: Record<string, string[]> = {}): Item => ({
  id, produtoId, quantidade, escolhas, observacao: '', escolhasCombo: null,
  retrato: { precoBaseCentavos: preco.get(produtoId) ?? 0, promocao: null, combo: null, acrescimoCentavos: 0 },
  reducoes: Array.from({ length: quantidade }, () => []), pessoaId: 'g1', lancadoEm: '2026-01-01T10:00:00Z', cancelado: false, origemIds: [], pagas: [],
});
const comanda = (id: string, itens: Item[] = [], abertaEm = '2026-01-01T10:00:00Z'): EstadoComanda => ({
  id, mesaId: null, cartao: null, balcao: true, situacao: 'aberta', abertaEm, abertaPor: 'g1', fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null,
  itens, pagamentos: [], final: null, descontos: [],
});
/** o preço de cada unidade; combinação (mais cara de 2 partes): o maior preço entre os sabores da unidade */
const precosDasUnidades = (i: Item): number[] => Array.from({ length: i.quantidade }, (_, k) => (i.pesoGramas !== undefined
  ? i.valorEtiquetaCentavos ?? Math.floor(((preco.get(i.produtoId) ?? 0) * i.pesoGramas + 500) / 1000)
  : i.sabores
  ? Math.max(...i.sabores.slice(k * 2, k * 2 + 2).map((s) => preco.get(s) ?? 0))
  : preco.get(i.produtoId) ?? 0));
const contaDe = (c: EstadoComanda): Conta => {
  const ativos = c.itens.filter((i) => !i.cancelado);
  const total = ativos.reduce((t, i) => t + precosDasUnidades(i).reduce((a, b) => a + b, 0), 0);
  const pago = c.pagamentos.filter((p) => !p.estornado).reduce((t, p) => t + p.valorCentavos, 0);
  return {
    linhas: ativos.map((i) => {
      const us = precosDasUnidades(i);
      const soma = us.reduce((a, b) => a + b, 0);
      return { itemId: i.id, quantidadeAberta: i.quantidade, precoUnitarioCentavos: us[0] ?? 0, unidades: us.map((u) => ({ precoCentavos: u, reducaoCentavos: 0, regra: 'Normal' })), totalAbertoCentavos: soma, totalPagoPorItemCentavos: 0 };
    }),
    totalCentavos: total, pagoCentavos: pago, restanteCentavos: Math.max(0, total - pago), creditoCentavos: Math.max(0, pago - total), descontoCentavos: 0, grupos: [],
  };
};

/** um "servidor" de mentira: guarda as comandas e aplica os comandos do balcão */
let banco: Map<string, EstadoComanda>;
/** itens que já saíram na cozinha: cancelar pede o PIN de gerente */
let impressos: Set<string>;
const ok = { eventos: [], avisos: [], jaExecutado: false, comandasAlteradas: [] };
function aplicar(cmd: Record<string, unknown>, pin?: string) {
  const id = cmd['comandaId'] as string;
  const c = banco.get(id);
  if (cmd['tipo'] === 'cancelar_item') {
    const it = c!.itens.find((i) => i.id === cmd['itemId'] && !i.cancelado);
    if (!it) throw new Error('Item não está nesta comanda');
    if (impressos.has(it.id) && !pin) throw new Error('Precisa do PIN de um gerente');
  }
  switch (cmd['tipo']) {
    case 'abrir': banco.set(id, comanda(id, [], new Date().toISOString())); break;
    case 'lancar': {
      const novos = (cmd['itens'] as { id: string; produtoId: string; quantidade: number; escolhas: Record<string, string[]>; removidos?: string[]; sabores?: string[];
        pesoGramas?: number; valorEtiquetaCentavos?: number }[])
        .map((i) => ({ ...item(i.id, i.produtoId, i.quantidade, i.escolhas), ...(i.removidos ? { removidos: i.removidos } : {}),
          ...(i.sabores ? { sabores: i.sabores } : {}),
          ...(i.pesoGramas !== undefined ? { pesoGramas: i.pesoGramas } : {}),
          ...(i.valorEtiquetaCentavos !== undefined ? { valorEtiquetaCentavos: i.valorEtiquetaCentavos } : {}) }));
      banco.set(id, { ...c!, itens: [...c!.itens, ...novos] });
      break;
    }
    case 'cancelar_item': banco.set(id, { ...c!, itens: c!.itens.map((i) => (i.id === cmd['itemId'] ? { ...i, cancelado: true } : i)) }); break;
    case 'pagar': banco.set(id, { ...c!, pagamentos: [...c!.pagamentos, { id: cmd['pagamentoId'] as string, forma: cmd['forma'] as 'pix', valorCentavos: cmd['valorCentavos'] as number, recebidoCentavos: null, estornado: false, sessaoId: 's1' }] }); break;
    case 'fechar': banco.set(id, { ...c!, situacao: 'fechada', fechadaNaSessao: 's1' }); break;
    case 'cancelar_comanda': banco.set(id, { ...c!, situacao: 'cancelada' }); break;
  }
  return ok;
}

const HORARIO: ConfigAtacado = { modo: 'horario', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' };
const SEMPRE: ConfigAtacado = { ...HORARIO, modo: 'sempre' };
const configLoja = (extra: Partial<{ atacado: ConfigAtacado; atacadoParaTodos: boolean }> = {}) => ({
  lojaId: 'origem', descontoMaximoPercentual: 0, atacado: HORARIO, atacadoParaTodos: true, atualizadoEm: null, ...extra,
});

function instalar(over: Record<string, unknown> = {}) {
  const resumo = {
    sessaoId: 's1', abertaEm: new Date(Date.now() - 60 * 60_000).toISOString(), operadorId: 'g1', trocoCentavos: 0,
    porForma: { dinheiro: 0, pix: 0, debito: 0, credito: 0, fiado: 0 }, recebimentosFiadoPorForma: { dinheiro: 0, pix: 0, debito: 0, credito: 0 },
    sangriasCentavos: 0, suprimentosCentavos: 0, esperadoDinheiroCentavos: 0, contadoDinheiroCentavos: null, diferencaCentavos: null, fechada: false,
  };
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), entrarOperador: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => resumo),
    executarComando: vi.fn(async (cmd: Record<string, unknown>, pin?: string) => aplicar(cmd, pin)),
    comandasAbertas: vi.fn(async () => [...banco.values()].filter((c) => c.situacao === 'aberta')),
    comandasFechadasDaSessao: vi.fn(async () => []),
    lerComanda: vi.fn(async (id: string) => banco.get(id) ?? null),
    contaDe: vi.fn(async (id: string) => contaDe(banco.get(id)!)),
    listarProdutos: vi.fn(async () => PRODUTOS), listarPessoas: vi.fn(async () => [ana]), listarMesas: vi.fn(async () => []),
    listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), devedores: vi.fn(async () => []),
    listarClientes: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []),
    aparelhosPendentes: vi.fn(async () => []), aparelhosAprovados: vi.fn(async () => []),
    lerConfigLoja: vi.fn(async () => configLoja({ atacado: SEMPRE })),
    listarInsumos: vi.fn(async () => [{ id: 'gelo', nome: 'Gelo' }, { id: 'laranja', nome: 'Laranja' }]),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => {
  banco = new Map();
  impressos = new Set();
  try { localStorage.clear(); } catch { /* sem Storage */ }
});
afterEach(() => cleanup());

const cmds = (api: ReturnType<typeof instalar>) => api.executarComando.mock.calls.map((c) => c[0] as Record<string, unknown>);
const busca = () => screen.getByRole('textbox', { name: 'Buscar produto ou código de barras' }) as HTMLInputElement;
const carrinho = () => screen.getByRole('complementary', { name: 'Carrinho' });
const sairDoCampo = () => (document.activeElement as HTMLElement | null)?.blur();

async function abrirPdv() {
  const user = userEvent.setup();
  render(<Pdv restaurando={false} aoSair={() => {}} aoAbrirModulo={() => {}} />);
  await waitFor(() => expect(window.api.listarProdutos).toHaveBeenCalled());
  await screen.findByText('Bipe um produto para adicionar ao carrinho');
  return user;
}

async function bipar(user: ReturnType<typeof userEvent.setup>, codigo: string) {
  await user.click(busca());
  await user.type(busca(), `${codigo}{Enter}`);
}

describe('venda no PDV: bipe', () => {
  it('bipar um código lança 1 unidade do produto e limpa a busca; um código desconhecido mostra o erro', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    expect(await within(carrinho()).findByText('Chopp')).toBeTruthy();
    expect(cmds(api).map((c) => c['tipo'])).toEqual(['abrir', 'lancar']);
    expect(cmds(api)[0]).toMatchObject({ tipo: 'abrir', mesaId: null, cartao: null, balcao: true });
    expect(cmds(api)[1]).toMatchObject({ itens: [{ produtoId: 'chopp', quantidade: 1, escolhas: {}, escolhasCombo: null }] });
    expect(busca().value).toBe('');

    await bipar(user, '000');
    expect((await screen.findByRole('alert')).textContent).toBe('Produto não encontrado');
    expect(api.executarComando).toHaveBeenCalledTimes(2);
    expect(busca().value).toBe('000');
  });

  it('bipar um produto com escolhas obrigatórias abre a escolha e lança com ela', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '222');
    await user.click(await screen.findByRole('radio', { name: 'Morango' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    expect(await within(carrinho()).findByText('Caipirinha')).toBeTruthy();
    expect(within(carrinho()).getByText('Morango')).toBeTruthy();
    expect(cmds(api)[1]).toMatchObject({ tipo: 'lancar', itens: [{ produtoId: 'caipi', quantidade: 1, escolhas: { fruta: ['mor'] } }] });
    expect(await screen.findByText('Bipe um produto para adicionar ao carrinho')).toBeTruthy();
  });
});

describe('venda no PDV: catálogo', () => {
  it('F2 (mesmo com o foco na busca) troca para o Catálogo; tocar lança direto, e com escolhas lança com elas', async () => {
    const api = instalar();
    const user = await abrirPdv();
    expect(document.activeElement).toBe(busca()); // F2 vale com o foco na busca
    await user.keyboard('{F2}');
    expect(screen.getByRole('button', { name: 'Modo Catálogo' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Drinks' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Chopp' }));
    await within(carrinho()).findByText('Chopp');
    await user.click(screen.getByRole('button', { name: 'Caipirinha' }));
    await user.click(screen.getByRole('radio', { name: 'Limão' }));
    await user.click(screen.getByRole('button', { name: 'Mais' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await within(carrinho()).findByText('Caipirinha');
    expect(cmds(api).filter((c) => c['tipo'] === 'lancar').map((c) => c['itens'])).toEqual([
      [expect.objectContaining({ produtoId: 'chopp', quantidade: 1, escolhas: {} })],
      [expect.objectContaining({ produtoId: 'caipi', quantidade: 2, escolhas: { fruta: ['lim'] } })],
    ]);
    // a busca de cima filtra o catálogo
    await user.type(busca(), 'agua');
    expect(screen.getByRole('button', { name: 'Água' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chopp' })).toBeNull();
    // clicar no botão do modo volta para o Bipe
    await user.click(screen.getByRole('button', { name: 'Modo Catálogo' }));
    expect(screen.getByText('Bipe um produto para adicionar ao carrinho')).toBeTruthy();
  });
});

describe('venda no PDV: "sem" ingrediente', () => {
  /** no Catálogo, toca no Suco, liga "Sem Gelo" (se pedido) e adiciona */
  async function sucoPeloCatalogo(user: ReturnType<typeof userEvent.setup>, semGelo: boolean) {
    await user.click(screen.getByRole('button', { name: 'Suco' }));
    if (semGelo) await user.click(screen.getByRole('button', { name: 'Sem Gelo' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
  }

  it('bipar um produto só com removíveis (sem escolha obrigatória) lança direto, sem removidos', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '555');
    await within(carrinho()).findByText('Suco');
    expect(screen.queryByRole('button', { name: 'Sem Gelo' })).toBeNull();
    expect(cmds(api)[1]).toMatchObject({ tipo: 'lancar', itens: [{ produtoId: 'suco', quantidade: 1 }] });
    expect((cmds(api)[1]!['itens'] as object[])[0]).not.toHaveProperty('removidos');
  });

  it('no Catálogo, tocar num produto com removíveis abre a escolha; "Sem Gelo" vai no item e o carrinho separa a linha "sem Gelo" da comum', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await user.click(screen.getByRole('button', { name: 'Suco' }));
    expect(screen.getByRole('button', { name: 'Sem Gelo' })).toBeTruthy();
    expect(cmds(api).filter((c) => c['tipo'] === 'lancar')).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Trocar produto' }));
    await sucoPeloCatalogo(user, true);
    await within(carrinho()).findByText('Suco');
    expect(cmds(api).filter((c) => c['tipo'] === 'lancar').at(-1)).toMatchObject({ itens: [{ produtoId: 'suco', quantidade: 1, removidos: ['gelo'] }] });
    await sucoPeloCatalogo(user, false);
    await waitFor(() => expect(within(carrinho()).getByText('2 itens')).toBeTruthy());
    expect((cmds(api).filter((c) => c['tipo'] === 'lancar').at(-1)!['itens'] as object[])[0]).not.toHaveProperty('removidos');
    const linhas = within(within(carrinho()).getByRole('list', { name: 'Itens do carrinho' })).getAllByRole('listitem');
    expect(linhas.map((l) => l.textContent)).toEqual(['1xSucosem GeloR$ 8,00', '1xSucoR$ 8,00']);
  });

  it('* Mudar quantidade de uma linha "sem Gelo" lança as unidades novas também sem gelo', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await sucoPeloCatalogo(user, true);
    await within(carrinho()).findByText('Suco');
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar quantidade' });
    expect(within(janela).getByText(/sem Gelo/)).toBeTruthy();
    await user.clear(within(janela).getByLabelText('Quantidade'));
    await user.type(within(janela).getByLabelText('Quantidade'), '2{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cmds(api).filter((c) => c['tipo'] === 'lancar').at(-1)).toMatchObject({ itens: [{ produtoId: 'suco', quantidade: 1, removidos: ['gelo'] }] });
    await waitFor(() => expect(within(carrinho()).getByText('2x')).toBeTruthy());
  });
});

describe('venda no PDV: combinação', () => {
  const batata = produto('batata', 'Batata', 3000, { categoria: 'Porções' });
  const calabresa = produto('calabresa', 'Calabresa', 3500, { categoria: 'Porções' });
  const meio = produto('meio', 'Meio a meio', 0, { codigo: '333', categoria: 'Combinações',
    ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] } } });
  preco.set('batata', 3000);
  preco.set('calabresa', 3500);
  const comCombinacao = () => instalar({ listarProdutos: vi.fn(async () => [...PRODUTOS, batata, calabresa, meio]) });
  const parte = (n: number) => screen.getByRole('group', { name: `Parte ${n}` });
  async function escolherSabores(user: ReturnType<typeof userEvent.setup>, a: string, b: string) {
    await user.click(within(parte(1)).getByRole('radio', { name: a }));
    await user.click(within(parte(2)).getByRole('radio', { name: b }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
  }
  const lancamentos = (api: ReturnType<typeof instalar>) => cmds(api).filter((c) => c['tipo'] === 'lancar');

  it('bipar a combinação sempre abre a escolha das partes; lança com os sabores e o carrinho mostra "½ Batata + ½ Calabresa"', async () => {
    const api = comCombinacao();
    const user = await abrirPdv();
    await bipar(user, '333');
    expect(await screen.findByRole('group', { name: 'Parte 1' })).toBeTruthy();
    expect(lancamentos(api)).toEqual([]);
    expect(screen.getByLabelText('Preço').textContent).toBe('a partir de R$ 35,00');
    await escolherSabores(user, 'Batata', 'Calabresa');
    await within(carrinho()).findByText('Meio a meio');
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'meio', quantidade: 1, sabores: ['batata', 'calabresa'] }] });
    expect(within(carrinho()).getByText('½ Batata + ½ Calabresa')).toBeTruthy();
  });

  it('no Catálogo, tocar na combinação abre a escolha; sabores diferentes ficam em linhas separadas; * repete os sabores', async () => {
    const api = comCombinacao();
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await user.click(screen.getByRole('button', { name: 'Meio a meio' }));
    expect(lancamentos(api)).toEqual([]);
    await escolherSabores(user, 'Batata', 'Calabresa');
    await within(carrinho()).findByText('Meio a meio');
    await user.click(screen.getByRole('button', { name: 'Meio a meio' }));
    await escolherSabores(user, 'Calabresa', 'Batata');
    await waitFor(() => expect(within(carrinho()).getByText('2 itens')).toBeTruthy());
    const linhas = within(within(carrinho()).getByRole('list', { name: 'Itens do carrinho' })).getAllByRole('listitem');
    expect(linhas.map((l) => l.textContent)).toEqual(['1xMeio a meio½ Batata + ½ CalabresaR$ 35,00', '1xMeio a meio½ Calabresa + ½ BatataR$ 35,00']);
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar quantidade' });
    await user.clear(within(janela).getByLabelText('Quantidade'));
    await user.type(within(janela).getByLabelText('Quantidade'), '3{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'meio', quantidade: 2, sabores: ['calabresa', 'batata', 'calabresa', 'batata'] }] });
  });
});

describe('carrinho', () => {
  it('vazio: 0 itens, o texto literal e TOTAL R$ 0,00', async () => {
    instalar();
    await abrirPdv();
    const c = carrinho();
    expect(within(c).getByRole('heading', { name: 'Carrinho' })).toBeTruthy();
    expect(within(c).getByText('0 itens')).toBeTruthy();
    expect(within(c).getByText('Selecione produtos para adicionar à venda.')).toBeTruthy();
    expect(within(c).getByText('TOTAL')).toBeTruthy();
    expect(within(c).getByText('R$ 0,00')).toBeTruthy();
  });

  it('mostra N itens, cada linha (lançamentos iguais somados) com quantidade e preço, e o TOTAL', async () => {
    instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    await bipar(user, '789');
    await bipar(user, '111');
    await within(carrinho()).findByText('Água');
    await waitFor(() => expect(within(carrinho()).getByText('3 itens')).toBeTruthy());
    const linhas = within(within(carrinho()).getByRole('list', { name: 'Itens do carrinho' })).getAllByRole('listitem');
    expect(linhas.map((l) => l.textContent)).toEqual(['2xChoppR$ 20,00', '1xÁguaR$ 4,00']);
    expect(within(carrinho()).getByText('R$ 24,00')).toBeTruthy();
  });

  it('cancelar item pede motivo (e PIN se já saiu na cozinha) e cancela o lançamento', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await user.click(await screen.findByRole('button', { name: 'Cancelar item: Chopp' }));
    expect(screen.getByLabelText('PIN do gerente (se o item já saiu na cozinha)')).toBeTruthy();
    await user.type(screen.getByLabelText('Motivo'), 'errado');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(within(carrinho()).getByText('0 itens')).toBeTruthy());
    expect(cmds(api)[2]).toMatchObject({ tipo: 'cancelar_item', itemId: (cmds(api)[1]!['itens'] as { id: string }[])[0]!.id, motivo: 'errado' });
  });
});

describe('cancelar uma linha com vários lançamentos', () => {
  it('se o 2º precisa do PIN, para nele; tentar de novo com o PIN continua dali e cada um é cancelado uma vez', async () => {
    banco.set('b1', comanda('b1', [item('i1', 'chopp', 1), item('i2', 'chopp', 1)]));
    impressos.add('i2');
    const api = instalar();
    const user = await abrirPdv();
    await within(carrinho()).findByText('2x');
    await user.click(screen.getByRole('button', { name: 'Cancelar item: Chopp' }));
    await user.type(screen.getByLabelText('Motivo'), 'errado');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await within(carrinho()).findByRole('alert')).textContent).toBe('Precisa do PIN de um gerente');
    await user.type(screen.getByLabelText('PIN do gerente (se o item já saiu na cozinha)'), '1234');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(within(carrinho()).getByText('0 itens')).toBeTruthy());
    const cancelados = cmds(api).filter((c) => c['tipo'] === 'cancelar_item').map((c) => c['itemId']);
    expect(cancelados).toEqual(['i1', 'i2', 'i2']); // i2 falhou sem PIN e foi de novo com ele; i1 não se repete
    expect(api.executarComando.mock.calls.at(-1)![1]).toBe('1234');
    expect(banco.get('b1')!.itens.every((i) => i.cancelado)).toBe(true);
  });

  it('lançamentos já pagos ficam: a lixeira cancela só os outros e avisa', async () => {
    const pago = { ...item('i1', 'chopp', 1), pagas: [{ quantidade: 1, precoUnitarioCentavos: 1000, pagamentoId: 'x' }] };
    banco.set('b1', comanda('b1', [pago, item('i2', 'chopp', 1)]));
    const api = instalar();
    const user = await abrirPdv();
    await within(carrinho()).findByText('2x');
    await user.click(screen.getByRole('button', { name: 'Cancelar item: Chopp' }));
    expect(within(carrinho()).getByText('Itens já pagos ficam: estorne o pagamento antes.')).toBeTruthy();
    expect(within(carrinho()).getByText('Cancelar item: 1x Chopp')).toBeTruthy();
    await user.type(screen.getByLabelText('Motivo'), 'errado');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(within(carrinho()).getByText('1 item')).toBeTruthy());
    expect(cmds(api).map((c) => c['itemId'])).toEqual(['i2']);
  });

  it('linha toda paga: a lixeira só avisa', async () => {
    const pago = { ...item('i1', 'chopp', 1), pagas: [{ quantidade: 1, precoUnitarioCentavos: 1000, pagamentoId: 'x' }] };
    banco.set('b1', comanda('b1', [pago]));
    const api = instalar();
    const user = await abrirPdv();
    await within(carrinho()).findByText('Chopp');
    await user.click(screen.getByRole('button', { name: 'Cancelar item: Chopp' }));
    expect(within(carrinho()).getByRole('alert').textContent).toBe('Itens já pagos ficam: estorne o pagamento antes.');
    expect(screen.queryByLabelText('Motivo')).toBeNull();
    expect(api.executarComando).not.toHaveBeenCalled();
  });
});

describe('selo de atacado', () => {
  const agoraDentro = '2026-11-30T15:00:00Z'; // 12h em São Paulo
  const agoraFora = '2026-11-30T23:30:00Z'; // 20h30
  it('sempre: Atacado; no horário: Atacado até 17h; fora: Varejo · atacado volta às 8h', () => {
    const sempre = configLoja({ atacado: SEMPRE });
    expect(seloAtacado(sempre, agoraFora)).toEqual({ texto: 'Atacado', vale: true });
    expect(seloAtacado(configLoja(), agoraDentro)).toEqual({ texto: 'Atacado até 17h', vale: true });
    expect(seloAtacado(configLoja(), agoraFora)).toEqual({ texto: 'Varejo · atacado volta às 8h', vale: false });
    expect(seloAtacado(configLoja({ atacado: { ...HORARIO, inicio: '10:30', fim: '18:00' } }), agoraFora)?.texto)
      .toBe('Varejo · atacado volta às 10h30');
    expect(seloAtacado(configLoja({ atacadoParaTodos: false }), agoraDentro)).toBeNull();
  });

  it('aparece no carrinho nos 3 casos, verde quando vale e amarelo fora do horário', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
      instalar({ lerConfigLoja: vi.fn(async () => configLoja()) });
      await abrirPdv();
      const dentro = await within(carrinho()).findByText('Atacado até 17h');
      expect(dentro.classList.contains('vale')).toBe(true);
      cleanup();

      vi.setSystemTime(new Date('2026-11-30T23:30:00Z'));
      instalar({ lerConfigLoja: vi.fn(async () => configLoja()) });
      await abrirPdv();
      const fora = await within(carrinho()).findByText('Varejo · atacado volta às 8h');
      expect(fora.classList.contains('vale')).toBe(false);
      cleanup();

      instalar();
      await abrirPdv();
      expect(await within(carrinho()).findByText('Atacado')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('F4 Finalizar', () => {
  it('abre o fechamento numa janela (mesmo com o foco na busca); ao pagar e fechar, o carrinho zera e a próxima venda é outra', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    expect(document.activeElement).toBe(busca());
    await user.keyboard('{F4}');
    const janela = await screen.findByRole('dialog', { name: 'Finalizar venda' });
    expect(within(janela).getByRole('heading', { name: 'Fechamento' })).toBeTruthy();
    await user.click(within(janela).getByRole('radio', { name: 'Pix' }));
    await user.click(within(janela).getByRole('button', { name: 'Receber' }));
    const fechar = await within(janela).findByRole('button', { name: 'Fechar comanda' });
    await waitFor(() => expect((fechar as HTMLButtonElement).disabled).toBe(false));
    await user.click(fechar);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Finalizar venda' })).toBeNull());
    expect(await within(carrinho()).findByText('Venda concluída · Total R$ 10,00')).toBeTruthy();
    expect(within(carrinho()).getByText('0 itens')).toBeTruthy();
    expect(within(carrinho()).getByText('Selecione produtos para adicionar à venda.')).toBeTruthy();
    const primeira = cmds(api)[0]!['comandaId'];
    expect(cmds(api).map((c) => c['tipo'])).toEqual(['abrir', 'lancar', 'pagar', 'fechar']);

    await bipar(user, '111');
    await within(carrinho()).findByText('Água');
    const novas = cmds(api).slice(4);
    expect(novas.map((c) => c['tipo'])).toEqual(['abrir', 'lancar']);
    expect(novas[0]!['comandaId']).not.toBe(primeira);
    expect(within(carrinho()).queryByText(/Venda concluída/)).toBeNull();
  });

  it('com o carrinho vazio, F4 não abre nada', async () => {
    instalar();
    const user = await abrirPdv();
    await user.keyboard('{F4}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('F7 Cancelar venda', () => {
  it('pede motivo e PIN de gerente, cancela a comanda inteira e o carrinho recomeça', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    expect(document.activeElement).toBe(busca()); // F7 vale com o foco na busca
    await user.keyboard('{F7}');
    const janela = await screen.findByRole('dialog', { name: 'Cancelar venda' });
    const confirmar = within(janela).getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement;
    await user.type(within(janela).getByLabelText('Motivo'), 'desistiu');
    expect(confirmar.disabled).toBe(true); // o PIN do gerente é obrigatório
    await user.type(within(janela).getByLabelText('PIN do gerente'), '1234');
    await user.click(confirmar);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.executarComando).toHaveBeenLastCalledWith({ tipo: 'cancelar_comanda', comandaId: cmds(api)[0]!['comandaId'], motivo: 'desistiu' }, '1234', expect.any(String));
    expect(await within(carrinho()).findByText('Venda cancelada')).toBeTruthy();
    expect(within(carrinho()).getByText('0 itens')).toBeTruthy();
  });
});

describe('* Mudar quantidade', () => {
  it('na busca, * vira texto (não abre nada)', async () => {
    instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    await user.type(busca(), '12*');
    expect(busca().value).toBe('12*');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('fora da busca, aumenta lançando as unidades que faltam e diminui cancelando lançamentos inteiros (com motivo)', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    sairDoCampo();
    await user.keyboard('*');
    let janela = await screen.findByRole('dialog', { name: 'Mudar quantidade' });
    const campo = within(janela).getByLabelText('Quantidade');
    expect((campo as HTMLInputElement).value).toBe('1');
    await user.clear(campo);
    await user.type(campo, '3{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cmds(api)[2]).toMatchObject({ tipo: 'lancar', itens: [{ produtoId: 'chopp', quantidade: 2, escolhas: {} }] });
    await waitFor(() => expect(within(carrinho()).getByText('3 itens')).toBeTruthy());
    expect(within(carrinho()).getByText('3x')).toBeTruthy();

    // 1 + 2: para deixar 1, cancela o lançamento de 2
    sairDoCampo();
    await user.keyboard('*');
    janela = await screen.findByRole('dialog', { name: 'Mudar quantidade' });
    await user.clear(within(janela).getByLabelText('Quantidade'));
    await user.type(within(janela).getByLabelText('Quantidade'), '1{Enter}');
    expect(within(janela).getByText('Cancelar 2 unidades')).toBeTruthy();
    await user.type(within(janela).getByLabelText('Motivo'), 'pediu menos');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cmds(api)[3]).toMatchObject({ tipo: 'cancelar_item', itemId: (cmds(api)[2]!['itens'] as { id: string }[])[0]!.id, motivo: 'pediu menos' });
    await waitFor(() => expect(within(carrinho()).getByText('1 item')).toBeTruthy());
  });

  it('se as unidades foram lançadas juntas, não dá para diminuir e mostra o motivo', async () => {
    banco.set('b1', comanda('b1', [item('i1', 'chopp', 3)]));
    const api = instalar();
    const user = await abrirPdv();
    await within(carrinho()).findByText('Chopp');
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar quantidade' });
    await user.clear(within(janela).getByLabelText('Quantidade'));
    await user.type(within(janela).getByLabelText('Quantidade'), '2{Enter}');
    expect(within(janela).getByRole('alert').textContent).toMatch(/^Não dá para deixar 2: as unidades foram lançadas juntas/);
    expect(api.executarComando).not.toHaveBeenCalled();
  });

  it('paraCancelar escolhe lançamentos inteiros, dos mais recentes, sem os pagos', () => {
    const pago = { ...item('p', 'chopp', 1), pagas: [{ quantidade: 1, precoUnitarioCentavos: 1000, pagamentoId: 'x' }] };
    const [a, b, c] = [item('a', 'chopp', 1), item('b', 'chopp', 2), item('c', 'chopp', 1)];
    expect(paraCancelar([a, b, c], 1)!.map((i) => i.id)).toEqual(['c']);
    expect(paraCancelar([a, b, c], 3)!.map((i) => i.id)).toEqual(['c', 'b']);
    expect(paraCancelar([item('x', 'chopp', 3)], 1)).toBeNull();
    expect(paraCancelar([a, pago], 1)!.map((i) => i.id)).toEqual(['a']);
    expect(paraCancelar([pago], 1)).toBeNull();
    // [2, 1] tirando 2: o lançamento de 2 inteiro
    const [dois, um] = [item('d', 'chopp', 2), item('u', 'chopp', 1)];
    expect(paraCancelar([dois, um], 2)!.map((i) => i.id)).toEqual(['d']);
    // sem um do tamanho certo, procura uma combinação: [2, 2, 1] tirando 3 → 1 + 2
    expect(paraCancelar([item('x', 'chopp', 2), item('y', 'chopp', 2), item('z', 'chopp', 1)], 3)!.map((i) => i.id)).toEqual(['z', 'y']);
    expect(paraCancelar([item('x', 'chopp', 2), item('y', 'chopp', 2)], 3)).toBeNull();
  });
});

describe('retomar a venda aberta', () => {
  it('retoma a venda de balcão aberta mais antiga em vez de criar outra', async () => {
    banco.set('b2', comanda('b2', [item('i2', 'agua', 1)], '2026-01-02T10:00:00Z'));
    banco.set('b1', comanda('b1', [item('i1', 'chopp', 2)], '2026-01-01T10:00:00Z'));
    const api = instalar();
    const user = await abrirPdv();
    expect(await within(carrinho()).findByText('Chopp')).toBeTruthy();
    expect(within(carrinho()).queryByText('Água')).toBeNull();
    expect(window.api.lerComanda).toHaveBeenLastCalledWith('b1');
    await bipar(user, '111');
    await within(carrinho()).findByText('Água');
    expect(cmds(api).map((c) => [c['tipo'], c['comandaId']])).toEqual([['lancar', 'b1']]);
  });

  it('um bipe antes de a procura da venda aberta terminar cai na venda retomada', async () => {
    banco.set('b1', comanda('b1', [item('i1', 'chopp', 1)]));
    let soltar: () => void = () => {};
    const espera = new Promise<void>((r) => { soltar = r; });
    const api = instalar({ comandasAbertas: vi.fn(async () => { await espera; return [...banco.values()]; }) });
    const user = await abrirPdv();
    await bipar(user, '111');
    expect(api.executarComando).not.toHaveBeenCalled();
    soltar();
    await within(carrinho()).findByText('Água');
    expect(cmds(api).map((c) => [c['tipo'], c['comandaId']])).toEqual([['lancar', 'b1']]);
    expect(within(carrinho()).getByText('Chopp')).toBeTruthy();
  });

  it('sair do PDV com o fechamento aberto e voltar mantém o carrinho', async () => {
    instalar();
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Acessar caixa' }));
    await screen.findByText('Bipe um produto para adicionar ao carrinho');
    await waitFor(() => expect(window.api.listarProdutos).toHaveBeenCalled());
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    await user.keyboard('{F4}');
    await screen.findByRole('dialog', { name: 'Finalizar venda' });
    await user.click(screen.getByRole('button', { name: 'Sair do PDV' }));
    await user.click(await screen.findByRole('button', { name: 'Acessar caixa' }));
    expect(await within(carrinho()).findByText('Chopp')).toBeTruthy();
    expect(within(carrinho()).getByText('1 item')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('barra', () => {
  it('Orçamentos e Consignado abrem a faixa com Em construção; Esc volta para a venda', async () => {
    instalar();
    const user = await abrirPdv();
    await user.click(screen.getByRole('button', { name: 'Orçamentos' }));
    expect(screen.getByRole('heading', { name: 'Orçamentos' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Consignado' }));
    expect(screen.getByRole('heading', { name: 'Consignado' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.getByText('Bipe um produto para adicionar ao carrinho')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Consignado' })).toBeNull();
  });
});

describe('teclas com uma janela aberta', () => {
  it('com Finalizar venda aberto, F7, F10 e * não abrem outra janela por cima; Esc fecha', async () => {
    instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    await user.keyboard('{F4}');
    await screen.findByRole('dialog', { name: 'Finalizar venda' });
    sairDoCampo();
    await user.keyboard('{F7}');
    await user.keyboard('{F10}');
    await user.keyboard('*');
    expect(screen.getAllByRole('dialog').map((d) => d.getAttribute('aria-label'))).toEqual(['Finalizar venda']);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{F7}');
    expect(await screen.findByRole('dialog', { name: 'Cancelar venda' })).toBeTruthy(); // sem janela, o F7 volta a valer
  });
});

/** segura o primeiro `lancar` até `soltar()` (um lançamento "em andamento") */
function segurarPrimeiroLancar() {
  let soltar!: () => void;
  const segura = new Promise<void>((r) => { soltar = r; });
  let primeiro = true;
  const executarComando = vi.fn(async (cmd: Record<string, unknown>, pin?: string) => {
    if (cmd['tipo'] === 'lancar' && primeiro) { primeiro = false; await segura; }
    return aplicar(cmd, pin);
  });
  return { executarComando, soltar: () => soltar() };
}
const produtosLancados = (api: ReturnType<typeof instalar>) => cmds(api).filter((c) => c['tipo'] === 'lancar')
  .map((c) => (c['itens'] as { produtoId: string }[]).map((i) => i.produtoId).join('+'));

describe('foco na busca e leitor de código de barras', () => {
  it('depois de pagar no F4, o foco volta à busca: um código e Enter lançam', async () => {
    instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    await user.keyboard('{F4}');
    const janela = await screen.findByRole('dialog', { name: 'Finalizar venda' });
    await user.click(within(janela).getByRole('radio', { name: 'Pix' }));
    await user.click(within(janela).getByRole('button', { name: 'Receber' }));
    const fechar = await within(janela).findByRole('button', { name: 'Fechar comanda' });
    await waitFor(() => expect((fechar as HTMLButtonElement).disabled).toBe(false));
    await user.click(fechar);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(busca())); // a janela some antes de o PDV fechá-la (um render)
    await user.keyboard('111{Enter}');
    expect(await within(carrinho()).findByText('Água')).toBeTruthy();
  });

  it('fechar uma janela (×, Esc) devolve o foco à busca', async () => {
    instalar();
    const user = await abrirPdv();
    await user.keyboard('{F6}');
    const janela = await screen.findByRole('dialog', { name: 'Consultar preço' });
    await user.click(within(janela).getByRole('button', { name: 'Fechar' }));
    expect(document.activeElement).toBe(busca());
    await user.keyboard('{F1}');
    await screen.findByRole('dialog', { name: 'Atalhos do caixa' });
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(busca());
  });

  it('com o foco num botão, o que o leitor digita e o Enter vão para a busca (não clicam o botão)', async () => {
    const api = instalar();
    const user = await abrirPdv();
    screen.getByRole('button', { name: 'Modo Bipe' }).focus();
    await user.keyboard('789{Enter}');
    expect(await within(carrinho()).findByText('Chopp')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modo Bipe' })).toBeTruthy(); // o Enter não trocou o modo
    expect(produtosLancados(api)).toEqual(['chopp']);
    expect(document.activeElement).toBe(busca());
  });

  it('no Catálogo, depois de tocar num produto, um código bipado lança o produto bipado (não o tocado)', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await user.click(screen.getByRole('button', { name: 'Chopp' }));
    await within(carrinho()).findByText('Chopp');
    await user.keyboard('111{Enter}');
    expect(await within(carrinho()).findByText('Água')).toBeTruthy();
    expect(produtosLancados(api)).toEqual(['chopp', 'agua']);
  });

  it('dois bipes seguidos: o segundo espera o primeiro (nada se perde nem gruda)', async () => {
    const { executarComando, soltar } = segurarPrimeiroLancar();
    const api = instalar({ executarComando });
    const user = await abrirPdv();
    await bipar(user, '789');
    await waitFor(() => expect(produtosLancados(api)).toEqual(['chopp']));
    await user.keyboard('111{Enter}');
    expect(busca().value).toBe('');
    soltar();
    await within(carrinho()).findByText('Água');
    expect(within(carrinho()).getByText('Chopp')).toBeTruthy();
    expect(cmds(api).map((c) => c['tipo'])).toEqual(['abrir', 'lancar', 'lancar']);
    expect(produtosLancados(api)).toEqual(['chopp', 'agua']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('no Catálogo, toques e bipes com um lançamento em andamento entram na fila (sem "Aguarde a ação anterior terminar")', async () => {
    const { executarComando, soltar } = segurarPrimeiroLancar();
    const api = instalar({ executarComando });
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await user.click(screen.getByRole('button', { name: 'Chopp' }));
    await waitFor(() => expect(produtosLancados(api)).toEqual(['chopp']));
    await user.click(screen.getByRole('button', { name: 'Água' }));
    await user.keyboard('789{Enter}');
    soltar();
    await waitFor(() => expect(produtosLancados(api)).toEqual(['chopp', 'agua', 'chopp']));
    expect(await within(carrinho()).findByText('3 itens')).toBeTruthy();
    expect(screen.queryByText('Aguarde a ação anterior terminar')).toBeNull();
  });

  it('com a janela F1 aberta, o foco vai para a janela e um bipe não lança', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await user.keyboard('{F1}');
    const janela = await screen.findByRole('dialog', { name: 'Atalhos do caixa' });
    expect(janela.contains(document.activeElement)).toBe(true);
    await user.keyboard('789{Enter}');
    busca().focus(); // nem com o foco forçado na busca
    await user.keyboard('789{Enter}');
    expect(api.executarComando).not.toHaveBeenCalled();
    expect(within(carrinho()).getByText('0 itens')).toBeTruthy();
  });

  it('a janela com campo põe o foco no campo (F6)', async () => {
    instalar();
    const user = await abrirPdv();
    await user.keyboard('{F6}');
    expect(document.activeElement).toBe(await screen.findByRole('searchbox', { name: 'Produto ou código' }));
  });
});

describe('teclas com uma faixa aberta e Esc', () => {
  it('com uma faixa aberta, F4, F7 e * não valem (a venda do balcão está escondida); de volta à venda, valem', async () => {
    instalar();
    const user = await abrirPdv();
    await bipar(user, '789');
    await within(carrinho()).findByText('Chopp');
    await user.click(screen.getByRole('button', { name: 'Orçamentos' }));
    sairDoCampo();
    await user.keyboard('{F4}');
    await user.keyboard('{F7}');
    await user.keyboard('*');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{Escape}');
    await user.keyboard('{F4}');
    expect(await screen.findByRole('dialog', { name: 'Finalizar venda' })).toBeTruthy();
  });

  it('Esc no PDV sem janela nem faixa é tomado (não tira da tela cheia)', async () => {
    instalar();
    await abrirPdv();
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(false);
  });
});

describe('Enter no Catálogo', () => {
  it('lança se só um produto aparece; com vários ou nenhum, não faz nada (sem "Produto não encontrado")', async () => {
    const api = instalar();
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await user.type(busca(), 'zzzz{Enter}');
    expect(screen.queryByRole('alert')).toBeNull();
    await user.clear(busca());
    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('button', { name: /^(Chopp|Água|Caipirinha)$/ }).length).toBe(3);
    expect(api.executarComando).not.toHaveBeenCalled();
    await user.type(busca(), 'água{Enter}');
    expect(await within(carrinho()).findByText('Água')).toBeTruthy();
    expect(busca().value).toBe('');
    expect(produtosLancados(api)).toEqual(['agua']);
  });
});

describe('combo e regras no PDV', () => {
  const comboCaipi = produto('combo', 'Combo Caipi', 2500, { codigo: '333', categoria: 'Combos',
    combo: { componentes: [{ produtoId: 'caipi', quantidade: 2 }], utensilios: [] } });
  const kit = produto('kit', 'Kit Água', 700, { codigo: '444', categoria: 'Combos',
    combo: { componentes: [{ produtoId: 'agua', quantidade: 2 }], utensilios: [] } });
  const comCombos = () => instalar({ listarProdutos: vi.fn(async () => [...PRODUTOS, comboCaipi, kit]) });

  it('bipar um combo com escolhas dentro abre a escolha por unidade; sem escolhas, lança direto', async () => {
    const api = comCombos();
    const user = await abrirPdv();
    await bipar(user, '444');
    await waitFor(() => expect(cmds(api).filter((c) => c['tipo'] === 'lancar')).toHaveLength(1));
    expect(cmds(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'kit', quantidade: 1,
      escolhasCombo: [{ produtoId: 'agua', escolhas: {} }, { produtoId: 'agua', escolhas: {} }] }] });
    await bipar(user, '333');
    await user.click(within(await screen.findByRole('group', { name: 'Caipirinha 1' })).getByRole('radio', { name: 'Limão' }));
    expect((screen.getByRole('button', { name: 'Adicionar' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(within(screen.getByRole('group', { name: 'Caipirinha 2' })).getByRole('radio', { name: 'Morango' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(cmds(api).filter((c) => c['tipo'] === 'lancar')).toHaveLength(2));
    expect(cmds(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'combo', quantidade: 1, escolhasCombo: [
      { produtoId: 'caipi', escolhas: { fruta: ['lim'] } }, { produtoId: 'caipi', escolhas: { fruta: ['mor'] } }] }] });
  });

  it('componente inativo (vendido só no combo): bipar abre a escolha dele e lança com ela', async () => {
    const api = instalar({ listarProdutos: vi.fn(async () => [chopp, agua, { ...caipi, ativo: false }, comboCaipi]) });
    const user = await abrirPdv();
    await bipar(user, '333');
    for (const [nome, fruta] of [['Caipirinha 1', 'Limão'], ['Caipirinha 2', 'Limão']] as const) {
      await user.click(within(await screen.findByRole('group', { name: nome })).getByRole('radio', { name: fruta }));
    }
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await waitFor(() => expect(cmds(api).filter((c) => c['tipo'] === 'lancar')).toHaveLength(1));
    expect(cmds(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'combo', escolhasCombo: [
      { produtoId: 'caipi', escolhas: { fruta: ['lim'] } }, { produtoId: 'caipi', escolhas: { fruta: ['lim'] } }] }] });
  });

  it('no Catálogo, tocar num combo com escolhas abre a escolha (não lança)', async () => {
    const api = comCombos();
    const user = await abrirPdv();
    await user.keyboard('{F2}');
    await user.click(screen.getByRole('button', { name: 'Combo Caipi' }));
    expect(screen.getByRole('group', { name: 'Caipirinha 2' })).toBeTruthy();
    expect(cmds(api).filter((c) => c['tipo'] === 'lancar')).toHaveLength(0);
  });

  it('o carrinho mostra a regra da linha e as linhas de desconto', async () => {
    const c = comanda('b1', [
      { ...item('i1', 'chopp', 2), reducoes: [[], [{ descontoId: 'D1', centavos: 150 }]] },
      item('i2', 'agua', 1),
    ]);
    banco.set('b1', { ...c, descontos: [{ id: 'D1', alvo: 'conta', itemId: null, motivo: 'aniversário' }] });
    instalar({ contaDe: vi.fn(async () => ({
      linhas: [
        { itemId: 'i1', quantidadeAberta: 2, precoUnitarioCentavos: 800, totalAbertoCentavos: 1450, totalPagoPorItemCentavos: 0,
          unidades: [{ precoCentavos: 800, reducaoCentavos: 0, regra: 'Promoção' }, { precoCentavos: 800, reducaoCentavos: 150, regra: 'Promoção' }] },
        { itemId: 'i2', quantidadeAberta: 1, precoUnitarioCentavos: 400, totalAbertoCentavos: 400, totalPagoPorItemCentavos: 0,
          unidades: [{ precoCentavos: 400, reducaoCentavos: 0, regra: 'Normal' }] },
      ],
      totalCentavos: 1850, pagoCentavos: 0, restanteCentavos: 1850, creditoCentavos: 0, descontoCentavos: 150, grupos: [],
    }) as Conta) });
    await abrirPdv();
    await within(carrinho()).findByText('Chopp');
    const linhas = within(within(carrinho()).getByRole('list', { name: 'Itens do carrinho' })).getAllByRole('listitem');
    // a linha mostra o bruto (2 × 8,00); o desconto subtrai
    expect(linhas.map((l) => l.textContent)).toEqual(['2xChoppPromoçãoR$ 16,00', '1xÁguaR$ 4,00']);
    const descontos = within(carrinho()).getByRole('list', { name: 'Descontos' });
    expect(descontos.textContent).toBe('Desconto: aniversário−R$ 1,50');
    // Σ linhas − Σ descontos = TOTAL
    const centavos = (t: string | null) => Number((t ?? '').replace(/[^\d]/g, ''));
    const somaLinhas = linhas.reduce((t, l) => t + centavos(l.querySelector('.pdv-item-preco')!.textContent), 0);
    const somaDescontos = [...descontos.querySelectorAll('.pdv-item-preco')].reduce((t, e) => t + centavos(e.textContent), 0);
    expect(somaLinhas - somaDescontos).toBe(1850);
    expect(within(carrinho()).getByText('TOTAL').parentElement!.textContent).toBe('TOTALR$ 18,50');
  });

  it('com as regras da loja, a linha do grupo Leve N mostra "Leve 3 por R$ 25"', async () => {
    banco.set('b1', comanda('b1', [item('i1', 'chopp', 3)]));
    const regra = { id: 'r1', lojaId: 'origem', nome: 'Chopps', categorias: [], produtos: ['chopp'], n: 3, precoGrupoCentavos: 2500,
      acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z' };
    instalar({
      listarRegrasLeveN: vi.fn(async () => [regra]),
      contaDe: vi.fn(async () => ({
        linhas: [{ itemId: 'i1', quantidadeAberta: 3, precoUnitarioCentavos: 834, totalAbertoCentavos: 2500, totalPagoPorItemCentavos: 0,
          unidades: [834, 833, 833].map((p) => ({ precoCentavos: p, reducaoCentavos: 0, regra: 'Leve N: Chopps', regraId: 'r1', grupoId: 'g1' })) }],
        totalCentavos: 2500, pagoCentavos: 0, restanteCentavos: 2500, creditoCentavos: 0, descontoCentavos: 0, grupos: [{ regraId: 'r1', grupoId: 'g1' }],
      }) as unknown as Conta),
    });
    await abrirPdv();
    expect(await within(carrinho()).findByText('Leve 3 por R$ 25')).toBeTruthy();
  });
});

describe('venda no PDV: por quilo', () => {
  const picanha = produto('picanha', 'Picanha', 5990, { codigo: '444', categoria: 'Açougue',
    ficha: { fixos: [{ insumoId: 'pic-g', quantidade: 1000 }], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } });
  const balanca = (id: string, tipo: Balanca['tipo'], prefixo: string, digitos: 4 | 5 | 6): Balanca => ({
    id, lojaId: 'origem', nome: id, marca: 'Toledo', modelo: 'Prix 4 Uno', tipo, prefixo, digitos, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' });
  const comBalancas = () => {
    preco.set('picanha', 5990);
    const listarBalancas = vi.fn(async () => [balanca('peso', 'peso', '2', 6), balanca('preco', 'preco', '21', 5)]);
    return Object.assign(instalar({ listarProdutos: vi.fn(async () => [...PRODUTOS, picanha]), listarBalancas }), { listarBalancas });
  };
  const lancamentos = (api: ReturnType<typeof instalar>) => cmds(api).filter((c) => c['tipo'] === 'lancar');
  const linhas = () => within(within(carrinho()).getByRole('list', { name: 'Itens do carrinho' })).getAllByRole('listitem').map((l) => l.textContent);

  it('bipar a etiqueta de peso lança direto com o peso; duas pesagens ficam em duas linhas', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Picanha');
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'picanha', quantidade: 1, pesoGramas: 679 }] });
    expect((lancamentos(api).at(-1)!['itens'] as Record<string, unknown>[])[0]).not.toHaveProperty('valorEtiquetaCentavos');
    expect(busca().value).toBe('');
    await bipar(user, '2000109006796');
    await waitFor(() => expect(linhas()).toHaveLength(2));
    expect(linhas()).toEqual(['1xPicanha0,679 kg × R$ 59,90/kgR$ 40,67', '1xPicanha0,679 kg × R$ 59,90/kgR$ 40,67']);
  });

  it('etiqueta de preço: lança com o valor da etiqueta e o peso derivado', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, montarEtiqueta({ prefixo: '21', digitos: 5 }, 109, 4067));
    await within(carrinho()).findByText('Picanha');
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'picanha', quantidade: 1, valorEtiquetaCentavos: 4067, pesoGramas: 679 }] });
  });

  it('etiqueta com dígito errado ou de produto que não existe mostra o motivo e não lança', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006797');
    expect((await screen.findByRole('alert')).textContent).toBe('Etiqueta com dígito verificador errado');
    await user.clear(busca());
    await bipar(user, montarEtiqueta({ prefixo: '2', digitos: 6 }, 555, 100));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Nenhum produto da balança com o código 555'));
    expect(lancamentos(api)).toEqual([]);
  });

  it('um produto com código de 13 dígitos começando com 2 continua sendo vendido pelo código', async () => {
    const api = comBalancas();
    const pao = produto('pao', 'Pão', 100, { codigo: '2000109006797' });
    api.listarProdutos.mockResolvedValue([...PRODUTOS, picanha, pao]);
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006797');
    await within(carrinho()).findByText('Pão');
  });

  it('bipar o código do produto ou tocar nele no Catálogo abre "Quanto pesou?"', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await bipar(user, '444');
    expect(await screen.findByRole('group', { name: 'Quanto pesou?' })).toBeTruthy();
    expect(lancamentos(api)).toEqual([]);
    await user.type(screen.getByRole('textbox', { name: 'Peso' }), '0,5');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 29,95');
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await within(carrinho()).findByText('Picanha');
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'picanha', quantidade: 1, pesoGramas: 500 }] });
    await user.keyboard('{F2}');
    await user.click(screen.getByRole('button', { name: 'Picanha' }));
    expect(screen.getByRole('group', { name: 'Quanto pesou?' })).toBeTruthy();
    expect(lancamentos(api)).toHaveLength(1);
  });

  it('* num item por quilo muda o peso: cancela a pesagem e lança a nova', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Picanha');
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar o peso' });
    const campo = within(janela).getByRole('textbox', { name: 'Peso' }) as HTMLInputElement;
    expect(campo.value).toBe('0,679');
    await user.clear(campo);
    await user.type(campo, '0,7{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const antigo = (lancamentos(api)[0]!['itens'] as { id: string }[])[0]!.id;
    expect(cmds(api).filter((c) => c['tipo'] === 'cancelar_item')).toEqual([expect.objectContaining({ itemId: antigo, motivo: 'Peso mudou' })]);
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'picanha', quantidade: 1, pesoGramas: 700 }] });
    await waitFor(() => expect(linhas()).toEqual(['1xPicanha0,700 kg × R$ 59,90/kgR$ 41,93']));
  });

  it('* num item de etiqueta de preço não muda o peso', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, montarEtiqueta({ prefixo: '21', digitos: 5 }, 109, 4067));
    await within(carrinho()).findByText('Picanha');
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar o peso' });
    expect(within(janela).getByText('Item de etiqueta de preço não muda o peso')).toBeTruthy();
    expect(within(janela).queryByRole('textbox', { name: 'Peso' })).toBeNull();
  });

  it('revisão: um produto cujo código é exatamente a etiqueta legível ganha dela', async () => {
    const api = comBalancas();
    const kit = produto('kit', 'Kit churrasco', 9000, { codigo: '2000109006796' });
    api.listarProdutos.mockResolvedValue([...PRODUTOS, picanha, kit]);
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Kit churrasco');
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'kit', quantidade: 1 }] });
    expect((lancamentos(api).at(-1)!['itens'] as Record<string, unknown>[])[0]).not.toHaveProperty('pesoGramas');
  });

  it('revisão: no Catálogo, a etiqueta ilegível também mostra o motivo; a legível lança', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await user.keyboard('{F2}');
    await bipar(user, '2000109006797');
    expect((await screen.findByRole('alert')).textContent).toBe('Etiqueta com dígito verificador errado');
    await user.clear(busca());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Picanha');
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ produtoId: 'picanha', pesoGramas: 679 }] });
  });

  it('revisão: * Mudar o peso lança a nova pesagem antes de cancelar; se o lançamento falha, o erro fica na janela e nada é cancelado', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Picanha');
    const normal = api.executarComando.getMockImplementation()!;
    api.executarComando.mockImplementation(async (cmd: Record<string, unknown>, pin?: string) => {
      if (cmd['tipo'] === 'lancar') throw new Error('Sem conexão com o banco');
      return normal(cmd, pin);
    });
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar o peso' });
    const campo = within(janela).getByRole('textbox', { name: 'Peso' });
    await user.clear(campo);
    await user.type(campo, '0,7{Enter}');
    expect(await within(janela).findByText('Sem conexão com o banco')).toBeTruthy();
    expect(cmds(api).filter((c) => c['tipo'] === 'cancelar_item')).toEqual([]);
    expect(screen.getByRole('dialog', { name: 'Mudar o peso' })).toBe(janela);
  });

  it('revisão: * Mudar o peso de uma pesagem já impressa: o cancelamento pede o PIN e tentar de novo não lança outra vez', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Picanha');
    const antigo = (lancamentos(api)[0]!['itens'] as { id: string }[])[0]!.id;
    impressos.add(antigo);
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar o peso' });
    const campo = within(janela).getByRole('textbox', { name: 'Peso' });
    await user.clear(campo);
    await user.type(campo, '0,7{Enter}');
    expect(await within(janela).findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(lancamentos(api)).toHaveLength(2);
    await user.type(within(janela).getByLabelText('PIN do gerente (se o item já saiu na cozinha)'), '1234');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lancamentos(api)).toHaveLength(2);
    // a 1ª tentativa sem PIN foi recusada; a 2ª leva o PIN
    const cancelamentos = api.executarComando.mock.calls.filter((c) => (c[0] as Record<string, unknown>)['tipo'] === 'cancelar_item');
    expect(cancelamentos.map((c) => [(c[0] as Record<string, unknown>)['itemId'], (c[0] as Record<string, unknown>)['motivo'], c[1]]))
      .toEqual([[antigo, 'Peso mudou', undefined], [antigo, 'Peso mudou', '1234']]);
    await waitFor(() => expect(linhas()).toEqual(['1xPicanha0,700 kg × R$ 59,90/kgR$ 41,93']));
  });

  it('revisão: * Mudar o peso acima de 50 kg pede "Confirmar 60 kg?"', async () => {
    const api = comBalancas();
    const user = await abrirPdv();
    await waitFor(() => expect(api.listarBalancas).toHaveBeenCalled());
    await bipar(user, '2000109006796');
    await within(carrinho()).findByText('Picanha');
    sairDoCampo();
    await user.keyboard('*');
    const janela = await screen.findByRole('dialog', { name: 'Mudar o peso' });
    const campo = within(janela).getByRole('textbox', { name: 'Peso' });
    await user.clear(campo);
    await user.type(campo, '60{Enter}');
    expect(lancamentos(api)).toHaveLength(1);
    await user.click(within(janela).getByRole('button', { name: 'Confirmar 60 kg?' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lancamentos(api).at(-1)).toMatchObject({ itens: [{ pesoGramas: 60000 }] });
  });
});

describe('produtoDoCodigo: UPC-A com e sem o 0 na frente', () => {
  const monster12 = produto('m12', 'Monster 12', 1000, { codigo: '070847022305' });
  const monster13 = produto('m13', 'Monster 13', 1000, { codigo: '0070847022305' });

  it('o leitor manda 12 dígitos e o produto tem 13 com 0 na frente (e o contrário): acha o produto', () => {
    expect(produtoDoCodigo([monster13], '070847022305')?.id).toBe('m13');
    expect(produtoDoCodigo([monster12], '0070847022305')?.id).toBe('m12');
  });

  it('o código exato ganha; texto que não é código de barras válido só vale exato', () => {
    expect(produtoDoCodigo([monster13, monster12], '070847022305')?.id).toBe('m12');
    expect(produtoDoCodigo([produto('x', 'X', 100, { codigo: '0789' })], '789')).toBeNull();
    expect(produtoDoCodigo([monster13], '070847022306')).toBeNull();
    expect(produtoDoCodigo([{ ...monster13, ativo: false }], '070847022305')).toBeNull();
  });

  it('código interno que não é código de barras válido só vale exato', () => {
    // "00000000" é um EAN-8 válido, mas o "00" interno não é código de barras
    expect(produtoDoCodigo([produto('i2', 'Interno', 100, { codigo: '00' })], '00000000')).toBeNull();
    // EAN-8 que começa com 0 não pega o código interno de 7 dígitos
    expect(produtoDoCodigo([produto('i7', 'Interno 7', 100, { codigo: '1234565' })], '01234565')).toBeNull();
    expect(produtoDoCodigo([produto('i7', 'Interno 7', 100, { codigo: '1234565' })], '1234565')?.id).toBe('i7');
  });
});
