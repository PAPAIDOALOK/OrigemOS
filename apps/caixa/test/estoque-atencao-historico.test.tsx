// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Movimento, Saldo } from '@origem/core';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', unidade: 'un' as const, tipo: 'simples' as const, volumeMl: null, embalagens: [] };
const insumo = (id: string, nome: string, estoqueMinimo: number, over: Partial<Insumo> = {}): Insumo => ({ ...base, id, nome, estoqueMinimo, ...over });
const sal = (insumoId: string, principal: number): Saldo => ({ insumoId, principal, abertaMl: 0 });

// zerado: Gelo (sem linha de saldo, mín 10) e Limão (saldo −2, mín 5); abaixo: Cerveja (3 de 12); no mínimo: Suco (4 de 4);
// fora: Água (sem mínimo, saldo 0), Soda (acima do mínimo), Velho (inativo, zerado)
const insumos = [
  insumo('suco', 'Suco', 4), insumo('cerveja', 'Cerveja', 12), insumo('agua', 'Água', 0), insumo('gelo', 'Gelo', 10),
  insumo('limao', 'Limão', 5), insumo('soda', 'Soda', 3), insumo('velho', 'Velho', 8, { ativo: false }),
];
const saldos = [sal('suco', 4), sal('cerveja', 3), sal('agua', 0), sal('limao', -2), sal('soda', 9), sal('velho', 0)];

const mov = (id: string, tipo: Movimento['tipo'], referencia: string | null, quantidade = -1): Movimento => ({
  id, lojaId: 'origem', insumoId: 'cerveja', parte: 'principal', quantidade, tipo, custoUnitarioCentavos: null, custoTotalCentavos: null,
  referencia, aparelho: 'caixa', criadoEm: '2026-11-10T15:00:00.000Z',
});

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => []),
    listarInsumos: vi.fn(async () => insumos),
    saldos: vi.fn(async () => saldos),
    custosBase: vi.fn(async () => ({})),
    listarMovimentos: vi.fn(async (_f?: Record<string, unknown>): Promise<Movimento[]> => []),
    registrarPerda: vi.fn(async () => ({})),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

afterEach(() => cleanup());

const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
async function abrirAba(user: ReturnType<typeof userEvent.setup>, aba: string, restaurando = false) {
  render(comTopo(<Estoque restaurando={restaurando} />));
  await user.click(await screen.findByRole('tab', { name: aba }));
}
const numeroDo = (rotulo: string) => within(screen.getByRole('group', { name: rotulo })).getByText(/^\d+$/).textContent;

describe('Precisa de atenção', () => {
  it('conta Zerado, Abaixo do mínimo e No mínimo, ignorando quem não tem mínimo (e os inativos)', async () => {
    fakeApi();
    await abrirAba(userEvent.setup(), 'Precisa de atenção');
    await screen.findByText('Gelo');
    expect(numeroDo('Zerado')).toBe('2');
    expect(numeroDo('Abaixo do mínimo')).toBe('1');
    expect(numeroDo('No mínimo')).toBe('1');
    expect(screen.queryByText('Água')).toBeNull();
    expect(screen.queryByText('Soda')).toBeNull();
    expect(screen.queryByText('Velho')).toBeNull();
  });

  it('lista na ordem: zerados, depois abaixo do mínimo, depois no mínimo', async () => {
    fakeApi();
    await abrirAba(userEvent.setup(), 'Precisa de atenção');
    await screen.findByText('Gelo');
    const nomes = Array.from(document.querySelectorAll('.est-atencao-nome')).map((e) => e.textContent);
    expect(nomes).toEqual(['Gelo', 'Limão', 'Cerveja', 'Suco']);
  });

  it('mostra os textos literais e as sub-abas na ordem', async () => {
    fakeApi();
    await abrirAba(userEvent.setup(), 'Precisa de atenção');
    await screen.findByText('Gelo');
    expect(screen.getByText('O que atingiu o mínimo definido no cadastro, na ordem em que pede ação.')).toBeTruthy();
    expect(screen.getByText('Item sem mínimo definido não entra pelo mínimo. Use o corte por quantidade acima para vê-lo, ou defina o mínimo na edição do item.')).toBeTruthy();
    const subs = within(screen.getByRole('group', { name: 'Itens' })).getAllByRole('button').map((b) => b.textContent);
    expect(subs).toEqual(['Tudo', 'Produtos', 'Insumos', 'Fabricação própria', 'Balança']);
    const corte = screen.getByLabelText('Corte') as HTMLSelectElement;
    expect(Array.from(corte.options).map((o) => o.textContent)).toEqual(['Mínimo do cadastro']);
  });

  it('sem nada no piso, mostra o texto vazio literal', async () => {
    fakeApi({ listarInsumos: vi.fn(async () => [insumo('agua', 'Água', 0), insumo('soda', 'Soda', 3)]), saldos: vi.fn(async () => [sal('soda', 9)]) });
    await abrirAba(userEvent.setup(), 'Precisa de atenção');
    expect(await screen.findByText('Nada precisa de atenção agora: nenhum item no piso.')).toBeTruthy();
    expect(numeroDo('Zerado')).toBe('0');
  });

  it('Produtos não tem mínimo: sub-aba vazia; Insumos mantém a lista', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirAba(user, 'Precisa de atenção');
    await screen.findByText('Gelo');
    await user.click(screen.getByRole('button', { name: 'Produtos' }));
    expect(screen.getByText('Nada precisa de atenção agora: nenhum item no piso.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Insumos' }));
    expect(screen.getByText('Gelo')).toBeTruthy();
  });
});

describe('Trocas e devoluções', () => {
  it('mostra as sub-abas, os botões e os textos do print', async () => {
    fakeApi();
    await abrirAba(userEvent.setup(), 'Trocas e devoluções');
    expect(within(screen.getByRole('group', { name: 'Trocas' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Cliente', 'Fornecedor']);
    expect(screen.getByText('AGUARDANDO DECISÃO')).toBeTruthy();
    expect(screen.getByText('Nada esperando decisão. Tudo que voltou do balcão já foi resolvido.')).toBeTruthy();
    expect(screen.getByText('HISTÓRICO DO BALCÃO')).toBeTruthy();
    expect(screen.getByText('Nenhuma troca ou devolução registrada no balcão ainda.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buscar venda' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Devolver ao fornecedor' })).toBeTruthy();
  });

  it('Buscar venda e Devolver ao fornecedor avisam em construção', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirAba(user, 'Trocas e devoluções');
    await user.click(screen.getByRole('button', { name: 'Buscar venda' }));
    expect(screen.getByRole('status').textContent).toBe('Buscar venda: em construção.');
    await user.click(screen.getByRole('button', { name: 'Devolver ao fornecedor' }));
    expect(screen.getByRole('status').textContent).toBe('Devolver ao fornecedor: em construção.');
  });

  it('Registrar perda abre a subpágina (título no topo, sem abas), registra como hoje e "‹" volta à aba', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirAba(user, 'Trocas e devoluções');
    await user.click(screen.getByRole('button', { name: 'Registrar perda' }));
    expect(titulo()).toBe('Registrar perda');
    expect(screen.queryAllByRole('tab')).toEqual([]);
    await user.selectOptions(await screen.findByLabelText('Insumo'), 'cerveja');
    await user.type(screen.getByLabelText('Quantidade'), '2');
    await user.type(screen.getByLabelText('Motivo'), 'quebrou');
    await user.click(screen.getByRole('button', { name: 'Registrar perda' }));
    expect(api.registrarPerda).toHaveBeenCalledWith({ insumoId: 'cerveja', parte: 'principal', quantidade: 2, motivo: 'quebrou' });
    expect(await screen.findByText('Perda registrada')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('tab', { name: 'Trocas e devoluções' }).getAttribute('aria-selected')).toBe('true');
  });

  it('restaurando bloqueia o registrar da perda', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirAba(user, 'Trocas e devoluções', true);
    await user.click(screen.getByRole('button', { name: 'Registrar perda' }));
    const botao = await screen.findByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(api.registrarPerda).not.toHaveBeenCalled();
  });
});

describe('Histórico', () => {
  it('mostra a busca, o módulo Insumos, o período Este mês e uma linha por movimento', async () => {
    fakeApi({ listarMovimentos: vi.fn(async () => [mov('a', 'venda', 'v1'), mov('b', 'perda', 'perda:quebrou', -2)]) });
    await abrirAba(userEvent.setup(), 'Histórico');
    expect(screen.getByPlaceholderText('Buscar pelo nome do produto')).toBeTruthy();
    expect((screen.getByLabelText('Módulo') as HTMLSelectElement).value).toBe('insumos');
    expect(screen.getByText('Este mês')).toBeTruthy();
    await screen.findByText('quebrou');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(3); // cabeçalho + 2
  });

  it('Este mês não tem limite superior: o que é lançado com a aba aberta continua aparecendo', async () => {
    const api = fakeApi();
    await abrirAba(userEvent.setup(), 'Histórico');
    await waitFor(() => expect(api.listarMovimentos).toHaveBeenCalled());
    const f = api.listarMovimentos.mock.calls[0]![0] as Record<string, unknown>;
    expect(f.de).toBe(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());
    expect(f).not.toHaveProperty('ate');
  });

  it('os rótulos do filtro Tipo estão na ordem do print', async () => {
    fakeApi();
    await abrirAba(userEvent.setup(), 'Histórico');
    const tipo = screen.getByLabelText('Tipo') as HTMLSelectElement;
    expect(Array.from(tipo.options).map((o) => o.textContent)).toEqual(['Todos', 'Entrada', 'Venda', 'Perda', 'Ajuste de contagem', 'Abertura de garrafa']);
  });

  it('filtra por Tipo (envia o tipo) e mostra o vazio literal quando nada bate', async () => {
    const api = fakeApi({
      listarMovimentos: vi.fn(async (f?: { tipo?: string }) => (f?.tipo === 'perda' ? [] : [mov('a', 'venda', 'v1')])),
    });
    const user = userEvent.setup();
    await abrirAba(user, 'Histórico');
    await screen.findByRole('cell', { name: 'Venda' });
    await user.selectOptions(screen.getByLabelText('Tipo'), 'perda');
    expect(await screen.findByText('Nenhuma movimentação com estes filtros. Amplie o período ou troque o módulo.')).toBeTruthy();
    expect(api.listarMovimentos).toHaveBeenLastCalledWith(expect.objectContaining({ tipo: 'perda' }));
  });

  it('a busca pelo nome filtra as linhas', async () => {
    fakeApi({ listarMovimentos: vi.fn(async () => [mov('a', 'venda', 'v1')]) });
    const user = userEvent.setup();
    await abrirAba(user, 'Histórico');
    await screen.findByRole('cell', { name: 'Venda' });
    const busca = screen.getByPlaceholderText('Buscar pelo nome do produto');
    await user.type(busca, 'gelo');
    expect(screen.getByText('Nenhuma movimentação com estes filtros. Amplie o período ou troque o módulo.')).toBeTruthy();
    await user.clear(busca);
    await user.type(busca, 'cerv');
    await waitFor(() => expect(screen.getByRole('cell', { name: 'Venda' })).toBeTruthy());
  });
});
