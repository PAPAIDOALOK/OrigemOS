// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Comando, Conta, EstadoComanda, ItemComanda, Mesa, Pessoa, Produto, RegraLeveN } from '@origem/core';
import { App } from '../src/App';
import { criarCliente } from '../src/cliente';
import { criarFila, type Fila } from '../src/fila';

const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-11-28T00:00:00Z' };
const lata: Produto = { ...base, id: 'lata', nome: 'Lata', categoria: 'Bar', precoCentavos: 500, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] }, combo: null, promocao: null };
const mesa = (id: string, numero: number): Mesa => ({ ...base, id, numero, nome: null });
const ana: Pessoa = { ...base, id: 'p1', nome: 'Ana', gerente: false };
const bia: Pessoa = { ...base, id: 'p2', nome: 'Bia', gerente: true };
const AGUARDANDO = 'Aparelho aguardando aprovação no caixa';
const GERENTE = 'Precisa do PIN de um gerente';

interface CorpoComando { comando: Comando; gerentePin?: string; comandoId?: string }

/** Servidor da loja de mentira, com o mesmo formato de fio de apps/caixa/src/main/servidor.ts. */
function servidorFalso() {
  const s = {
    aprovado: false,
    comandas: new Map<string, EstadoComanda>(),
    impressos: new Set<string>(),
    conferencias: [] as string[],
    comandos: [] as CorpoComando[],
    produtos: [lata],
    regras: [] as RegraLeveN[],
    /** os nomes dos insumos removíveis (um caixa antigo não manda) */
    nomesRemoviveis: undefined as Record<string, string> | undefined,
    /** quando definida, as unidades abertas entram no grupo Leve N desta regra (como o motor marca) */
    grupoDe: null as RegraLeveN | null,
  };
  const conta = (c: EstadoComanda): Conta => {
    const ativos = c.itens.filter((i) => !i.cancelado);
    const total = ativos.reduce((t, i) => t + i.quantidade * 500, 0);
    return {
      linhas: ativos.map((i) => ({ itemId: i.id, quantidadeAberta: i.quantidade, precoUnitarioCentavos: 500, unidades: Array.from({ length: i.quantidade }, () => (s.grupoDe
        ? { precoCentavos: 500, reducaoCentavos: 0, regra: `Leve N: ${s.grupoDe.nome}`, regraId: s.grupoDe.id, grupoId: 'g1' }
        : { precoCentavos: 500, reducaoCentavos: 0, regra: 'Normal' })), totalAbertoCentavos: i.quantidade * 500, totalPagoPorItemCentavos: 0 })),
      totalCentavos: total, pagoCentavos: 0, restanteCentavos: total, creditoCentavos: 0, descontoCentavos: 0, grupos: [],
    };
  };
  const resp = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
  const fetch = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    const caminho = new URL(url).pathname;
    const h = new Headers(init.headers);
    const corpo = init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    if (caminho === '/api/aparelho') return resp(200, { aparelhoId: 'ap1', token: 'tk' });
    if (h.get('x-aparelho') !== 'ap1:tk') return resp(403, { erro: 'Aparelho não cadastrado: peça acesso de novo' });
    if (!s.aprovado) return resp(403, { erro: AGUARDANDO });
    if (caminho === '/api/entrar') {
      const p = corpo['pin'] === '1234' ? ana : corpo['pin'] === '9999' ? bia : null;
      return p ? resp(200, { sessaoToken: `s-${p.id}`, pessoa: p }) : resp(401, { erro: 'PIN inválido' });
    }
    if (!/^Bearer s-/.test(h.get('authorization') ?? '')) return resp(401, { erro: 'Entre com seu PIN' });
    const quem = h.get('authorization') === 'Bearer s-p2' ? bia : ana;
    if (caminho === '/api/dados') return resp(200, { mesas: [mesa('m4', 4), mesa('m5', 5)], produtos: s.produtos, categorias: ['Bar'], pessoas: [ana, bia], regras: s.regras,
      ...(s.nomesRemoviveis ? { nomesRemoviveis: s.nomesRemoviveis } : {}) });
    if (caminho === '/api/comandas') return resp(200, [...s.comandas.values()].filter((c) => c.situacao === 'aberta').map((c) => ({ estado: c, conta: conta(c) })));
    const m = /^\/api\/comandas\/(.+)$/.exec(caminho);
    if (m) {
      const c = s.comandas.get(m[1]!);
      return c ? resp(200, { estado: c, conta: conta(c) }) : resp(404, { erro: 'Comanda não encontrada' });
    }
    const conf = /^\/api\/conferencia\/(.+)$/.exec(caminho);
    if (conf && init.method === 'POST') {
      s.conferencias.push(conf[1]!);
      return resp(200, { ok: true });
    }
    if (caminho === '/api/comando' && init.method === 'POST') {
      const cmd = corpo['comando'] as Comando;
      s.comandos.push(corpo as unknown as CorpoComando);
      if (cmd.tipo === 'abrir') {
        s.comandas.set(cmd.comandaId, {
          id: cmd.comandaId, mesaId: cmd.mesaId, cartao: cmd.cartao, balcao: false, situacao: 'aberta',
          abertaEm: new Date().toISOString(), abertaPor: quem.id, fechadaNaSessao: null, clienteId: null, itens: [], pagamentos: [], final: null, descontos: [],
          nome: cmd.nome ?? null, numeroNome: cmd.nome ? s.comandas.size + 1 : null, contaPedidaEm: null,
        });
      } else if (cmd.tipo === 'renomear') {
        const c = s.comandas.get(cmd.comandaId);
        if (!c) return resp(422, { erro: 'Comanda não encontrada' });
        c.nome = cmd.nome;
      } else if (cmd.tipo === 'lancar') {
        const c = s.comandas.get(cmd.comandaId);
        if (!c) return resp(422, { erro: 'Comanda não encontrada' });
        c.itens.push(...cmd.itens.map((i): ItemComanda => ({ ...i, pessoaId: quem.id, lancadoEm: new Date().toISOString(), cancelado: false, origemIds: [], pagas: [], reducoes: Array.from({ length: i.quantidade }, () => []), retrato: { precoBaseCentavos: 500, promocao: null, combo: null, acrescimoCentavos: 0 } })));
      } else if (cmd.tipo === 'cancelar_item') {
        const c = s.comandas.get(cmd.comandaId)!;
        if (s.impressos.has(cmd.itemId)) {
          if (corpo['gerentePin'] === undefined) return resp(422, { erro: GERENTE });
          if (corpo['gerentePin'] !== '9999') return resp(403, { erro: GERENTE });
        }
        c.itens = c.itens.map((i) => (i.id === cmd.itemId ? { ...i, cancelado: true } : i));
      } else {
        return resp(422, { erro: 'não suportado no teste' });
      }
      return resp(200, { avisos: [], jaExecutado: false, comandasAlteradas: [cmd.comandaId] });
    }
    return resp(404, { erro: 'Não encontrado' });
  });
  return { s, fetch };
}

class WsMudo {
  static ultimo: WsMudo | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() { WsMudo.ultimo = this; }
  send() {}
  close() {}
  /** o caixa manda um recado pelo WebSocket */
  receber(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

const chamadas = (caminho: string) => srv.fetch.mock.calls.filter((c) => new URL(String(c[0])).pathname === caminho).length;

let srv: ReturnType<typeof servidorFalso>;
let fila: Fila | undefined;

function montar() {
  fila?.parar();
  const cliente = criarCliente('http://loja.test:5000', localStorage, {
    fetch: srv.fetch as unknown as typeof fetch, WebSocket: WsMudo as unknown as typeof WebSocket,
  });
  fila = criarFila((c, id) => cliente.enviar(c, undefined, id), localStorage);
  return render(<App cliente={cliente} fila={fila} />);
}

async function entrar(pin = '1234') {
  srv.s.aprovado = true;
  localStorage.setItem('origem.aparelho', JSON.stringify({ aparelhoId: 'ap1', token: 'tk' }));
  montar();
  await userEvent.type(await screen.findByLabelText('PIN'), pin);
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByRole('button', { name: /^Mesa 4/ });
}

function comandaImpressa() {
  srv.s.comandas.set('c5', {
    id: 'c5', mesaId: 'm5', cartao: null, balcao: false, situacao: 'aberta', abertaEm: new Date().toISOString(), abertaPor: 'p1',
    fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, pagamentos: [], final: null, descontos: [],
    itens: [{ id: 'i5', produtoId: 'lata', quantidade: 2, escolhas: {}, observacao: '', escolhasCombo: null, retrato: { precoBaseCentavos: 500, promocao: null, combo: null, acrescimoCentavos: 0 }, reducoes: [[], []], pessoaId: 'p1', lancadoEm: new Date().toISOString(), cancelado: false, origemIds: [], pagas: [] }],
  });
  srv.s.impressos.add('i5');
}

/** Faz só o POST /api/comando cair (ou responder `resposta`); o resto continua no servidor falso. */
function trocarComando(resposta: () => Promise<Response>) {
  const real = srv.fetch.getMockImplementation()!;
  srv.fetch.mockImplementation(async (url, init) => (String(url).endsWith('/api/comando') ? resposta() : real(url, init)));
}

beforeEach(() => {
  localStorage.clear();
  srv = servidorFalso();
  WsMudo.ultimo = null;
});
afterEach(() => {
  cleanup();
  fila?.parar();
  fila = undefined;
});

describe('app do garçom: "sem" ingrediente', () => {
  const suco: Produto = { ...lata, id: 'suco', nome: 'Suco', ficha: { fixos: [{ insumoId: 'gelo', quantidade: 1 }], grupos: [], removiveis: ['gelo'] } };

  it('"Sem Gelo" liga e desliga, o lançamento leva removidos e a comanda mostra "sem Gelo"', async () => {
    comandaImpressa();
    srv.s.produtos = [lata, suco];
    srv.s.nomesRemoviveis = { gelo: 'Gelo' };
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Suco' }));
    const sem = screen.getByRole('button', { name: 'Sem Gelo' });
    await userEvent.click(sem);
    expect(sem.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(srv.s.comandos.some((c) => c.comando.tipo === 'lancar')).toBe(true));
    const lancar = srv.s.comandos.find((c) => c.comando.tipo === 'lancar')!.comando;
    expect(lancar).toMatchObject({ itens: [{ produtoId: 'suco', removidos: ['gelo'] }] });
    expect(await screen.findByText(/1x Suco \(sem Gelo\)/)).toBeTruthy();
  });

  it('sem conexão: o pendente em "Aguardando envio" mostra "(sem Gelo)"', async () => {
    comandaImpressa();
    srv.s.produtos = [lata, suco];
    srv.s.nomesRemoviveis = { gelo: 'Gelo' };
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await screen.findByRole('heading', { name: 'Mesa 5' });
    trocarComando(() => Promise.reject(new TypeError('Failed to fetch')));
    await userEvent.click(screen.getByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Suco' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sem Gelo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const pendentes = await screen.findByRole('list', { name: 'Aguardando envio' });
    expect(pendentes.textContent).toBe('1x Suco (sem Gelo)');
  });

  it('caixa antigo (sem nomesRemoviveis em /api/dados): o celular continua lançando, sem tirar nada leva o item como antes', async () => {
    comandaImpressa();
    srv.s.produtos = [lata, suco];
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Suco' }));
    expect(screen.getByRole('button', { name: 'Sem gelo' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(srv.s.comandos.some((c) => c.comando.tipo === 'lancar')).toBe(true));
    const lancar = srv.s.comandos.find((c) => c.comando.tipo === 'lancar')!.comando;
    expect(lancar.tipo === 'lancar' && lancar.itens[0]).not.toHaveProperty('removidos');
    expect(await screen.findByText(/1x Suco/)).toBeTruthy();
  });
});

describe('app do garçom: combinação', () => {
  const porcao = (id: string, nome: string, precoCentavos: number): Produto => ({ ...lata, id, nome, categoria: 'Porções', precoCentavos });
  const meio: Produto = { ...lata, id: 'meio', nome: 'Meio a meio', categoria: 'Combinações', precoCentavos: 0,
    ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] } } };

  it('Parte 1 e Parte 2: o lançamento leva os sabores; sem conexão, o pendente mostra "½ Batata + ½ Calabresa"', async () => {
    comandaImpressa();
    srv.s.produtos = [lata, porcao('batata', 'Batata', 3000), porcao('calabresa', 'Calabresa', 3500), meio];
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await screen.findByRole('heading', { name: 'Mesa 5' });
    trocarComando(() => Promise.reject(new TypeError('Failed to fetch')));
    await userEvent.click(screen.getByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Meio a meio' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('a partir de R$ 35,00');
    await userEvent.click(within(screen.getByRole('group', { name: 'Parte 1' })).getByRole('radio', { name: 'Batata' }));
    await userEvent.click(within(screen.getByRole('group', { name: 'Parte 2' })).getByRole('radio', { name: 'Calabresa' }));
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 35,00');
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const pendentes = await screen.findByRole('list', { name: 'Aguardando envio' });
    expect(pendentes.textContent).toBe('1x Meio a meio (½ Batata + ½ Calabresa)');
  });
});

describe('app do garçom: por quilo', () => {
  const picanha: Produto = { ...lata, id: 'picanha', nome: 'Picanha', categoria: 'Açougue', precoCentavos: 5990,
    ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } };

  it('"Quanto pesou?": lança com pesoGramas; sem conexão, o pendente mostra "0,679 kg × R$ 59,90/kg"', async () => {
    comandaImpressa();
    srv.s.produtos = [lata, picanha];
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await screen.findByRole('heading', { name: 'Mesa 5' });
    trocarComando(() => Promise.reject(new TypeError('Failed to fetch')));
    await userEvent.click(screen.getByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Picanha' }));
    expect(screen.getByRole('group', { name: 'Quanto pesou?' })).toBeTruthy();
    await userEvent.type(screen.getByRole('textbox', { name: 'Peso' }), '0,679');
    expect(screen.getByLabelText('Preço').textContent).toBe('R$ 40,67');
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const pendentes = await screen.findByRole('list', { name: 'Aguardando envio' });
    expect(pendentes.textContent).toBe('1x Picanha (0,679 kg × R$ 59,90/kg)');
  });
});

describe('app do garçom', () => {
  it('com as regras de /api/dados, a linha do grupo mostra "Leve 2 por R$ 9"', async () => {
    const regra: RegraLeveN = { id: 'r1', lojaId: 'origem', nome: 'Latas', categorias: ['Bar'], produtos: [], n: 2, precoGrupoCentavos: 900,
      acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-11-28T00:00:00Z' };
    comandaImpressa();
    srv.s.grupoDe = regra;
    srv.s.regras = [regra];
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    expect(await screen.findByText('Leve 2 por R$ 9')).toBeTruthy();
  });

  it('sem acesso aprovado: pede acesso e mostra para pedir ao caixa', async () => {
    montar();
    await userEvent.type(await screen.findByLabelText('Nome deste celular'), 'Celular da Ana');
    await userEvent.click(screen.getByRole('button', { name: 'Pedir acesso' }));
    expect(await screen.findByText('Peça para o caixa aprovar este celular')).toBeTruthy();
    const pedido = srv.fetch.mock.calls.find((c) => String(c[0]).endsWith('/api/aparelho'))!;
    expect(pedido[0]).toBe('http://loja.test:5000/api/aparelho');
    expect(JSON.parse(String(pedido[1]!.body))).toEqual({ nome: 'Celular da Ana' });

    cleanup();
    montar(); // recarregou: continua aguardando
    expect(await screen.findByText('Peça para o caixa aprovar este celular')).toBeTruthy();
    expect(screen.queryByLabelText('PIN')).toBeNull();
  });

  it('PIN errado mostra a mensagem do servidor; PIN certo leva ao mapa', async () => {
    srv.s.aprovado = true;
    localStorage.setItem('origem.aparelho', JSON.stringify({ aparelhoId: 'ap1', token: 'tk' }));
    montar();
    await userEvent.type(await screen.findByLabelText('PIN'), '0000');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('PIN inválido')).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('PIN'));
    await userEvent.type(screen.getByLabelText('PIN'), '1234');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('button', { name: /^Mesa 4/ })).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
  });

  it('abrir mesa 4 → lançar → a comanda mostra o item; ids gerados no celular', async () => {
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByRole('heading', { name: 'Mesa 4' })).toBeTruthy();
    await waitFor(() => expect(within(screen.getByTestId('comanda')).getByText(/1x Lata/)).toBeTruthy());

    const [abrir, lancar] = srv.s.comandos;
    expect(abrir!.comando).toMatchObject({ tipo: 'abrir', mesaId: 'm4', cartao: null });
    expect(abrir!.comando).not.toHaveProperty('balcao');
    expect(lancar!.comando).toMatchObject({ tipo: 'lancar', comandaId: abrir!.comando.comandaId });
    expect(lancar!.comando.tipo === 'lancar' && lancar!.comando.loteId).toMatch(/^[0-9a-f-]{36}$/);
    expect(abrir!.comandoId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('combo com componente inativo: o copão não aparece no cardápio, mas o combo pede as escolhas dele', async () => {
    const opcao = (id: string, nome: string) => ({ id, nome, componentes: [], acrescimoCentavos: 0 });
    const copao: Produto = { ...lata, id: 'copao', nome: 'Copão', categoria: 'Drinks', ativo: false,
      ficha: { fixos: [], grupos: [{ id: 'g1', nome: 'Álcool', min: 1, max: 1, opcoes: [opcao('o1', 'Vodka'), opcao('o2', 'Gin')] }] } };
    const combo: Produto = { ...lata, id: 'combo', nome: 'Combo Copão', categoria: 'Combos',
      combo: { componentes: [{ produtoId: 'copao', quantidade: 1 }], utensilios: [] } };
    srv.s.produtos = [lata, copao, combo];
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    const botaoCombo = await screen.findByRole('button', { name: 'Combo Copão' });
    expect(screen.queryByRole('button', { name: 'Copão' })).toBeNull(); // inativo: fora do cardápio
    await userEvent.click(botaoCombo);
    await userEvent.click(within(screen.getByRole('group', { name: 'Copão' })).getByRole('radio', { name: 'Gin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(srv.s.comandos.some((c) => c.comando.tipo === 'lancar')).toBe(true));
    const lancar = srv.s.comandos.find((c) => c.comando.tipo === 'lancar')!.comando;
    expect(lancar).toMatchObject({ itens: [{ produtoId: 'combo', escolhasCombo: [{ produtoId: 'copao', escolhas: { g1: ['o2'] } }] }] });
  });

  it('cancelar item impresso pede o PIN de gerente e reenvia com ele', async () => {
    comandaImpressa();
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar item' }));
    await userEvent.type(screen.getByLabelText('Motivo'), 'cliente desistiu');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    const pin = await screen.findByLabelText('PIN do gerente');
    expect(screen.getByText(GERENTE)).toBeTruthy();
    await userEvent.type(pin, '9999');
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(srv.s.comandas.get('c5')!.itens[0]!.cancelado).toBe(true));
    const tentativas = srv.s.comandos.filter((c) => c.comando.tipo === 'cancelar_item');
    expect(tentativas).toHaveLength(2);
    expect(tentativas[0]!.gerentePin).toBeUndefined();
    expect(tentativas[1]).toMatchObject({ gerentePin: '9999', comando: { itemId: 'i5', motivo: 'cliente desistiu' } });
    expect(tentativas[1]!.comandoId).toBe(tentativas[0]!.comandoId);
    await waitFor(() => expect(screen.queryByLabelText('PIN do gerente')).toBeNull());
  });

  it('abre comanda pelo nome (sem mesa), lança e renomeia', async () => {
    await entrar();
    await userEvent.type(screen.getByPlaceholderText('Comanda'), 'walter');
    await userEvent.click(screen.getByRole('button', { name: 'Abrir comanda' }));
    expect(await screen.findByRole('heading', { name: 'walter' })).toBeTruthy();
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(within(screen.getByTestId('comanda')).getByText(/1x Lata/)).toBeTruthy());
    expect(srv.s.comandos[0]!.comando).toMatchObject({ tipo: 'abrir', mesaId: null, cartao: null, nome: 'walter' });

    await userEvent.click(screen.getByRole('button', { name: 'Renomear' }));
    const campo = screen.getByLabelText('Nome da comanda');
    expect((campo as HTMLInputElement).value).toBe('walter');
    await userEvent.clear(campo);
    await userEvent.type(campo, 'walter cavalo');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(srv.s.comandos.some((c) => c.comando.tipo === 'renomear')).toBe(true));
    expect(srv.s.comandos.find((c) => c.comando.tipo === 'renomear')!.comando).toEqual({ tipo: 'renomear', comandaId: srv.s.comandos[0]!.comando.comandaId, nome: 'walter cavalo' });
    expect(await screen.findByRole('heading', { name: /walter cavalo/ })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    const card = await screen.findByRole('button', { name: /walter cavalo/ });
    expect(card.textContent).toContain('(C: 1)');
    expect(card.className).toContain('status-em-consumo');
  });

  it('"Pedir conferência" chama /api/conferencia/:id', async () => {
    comandaImpressa();
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Pedir conferência' }));
    await waitFor(() => expect(srv.s.conferencias).toEqual(['c5']));
    expect(await screen.findByText('Conferência pedida')).toBeTruthy();
  });

  it('não existe botão de receber, fechar, estornar, reabrir, juntar ou cancelar comanda', async () => {
    comandaImpressa();
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    expect(await screen.findByRole('heading', { name: 'Mesa 5' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Transferir' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Trocar mesa' })).toBeTruthy();
    for (const b of screen.getAllByRole('button')) {
      expect(b.textContent ?? '').not.toMatch(/receber|pagar|fechar|estornar|reabrir|juntar|cancelar comanda/i);
    }
  });

  it('sem conexão: o lançamento fica na fila, a barra avisa e aparece na comanda', async () => {
    comandaImpressa();
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await screen.findByRole('heading', { name: 'Mesa 5' });
    trocarComando(() => Promise.reject(new TypeError('Failed to fetch')));
    await userEvent.click(screen.getByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const barra = await screen.findByText('Sem conexão — 1 pendente');
    const topo = barra.closest<HTMLElement>('[data-testid="topo"]');
    expect(topo).not.toBeNull();
    expect(topo!.style.position).toBe('sticky');
    expect(within(topo!).getByRole('button', { name: 'Sair' })).toBeTruthy();
    const pendentes = screen.getByRole('list', { name: 'Aguardando envio' });
    expect(within(pendentes).getByText(/1x Lata/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('origem.fila')!)).toHaveLength(1);
  });

  it('abrir recusado: uma mensagem só, os itens listados e de volta no carrinho ao abrir de novo', async () => {
    await entrar();
    // abrir sem resposta até o garçom lançar; aí o caixa recusa a abertura
    let liberar!: () => void;
    const segura = new Promise<void>((r) => { liberar = r; });
    trocarComando(async () => {
      await segura;
      return new Response(JSON.stringify({ erro: 'Mesa 4 já tem comanda aberta' }), { status: 422 });
    });
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mais' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    liberar();
    const alerta = await screen.findByText('Mesa 4 já tem comanda aberta. Os itens não foram enviados: abra a comanda de novo.');
    expect(alerta.closest('[role="alert"]')!.textContent).toContain('2x Lata');
    expect(screen.queryByText(/Comanda não encontrada/)).toBeNull();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(srv.s.comandos).toHaveLength(0);
    expect(localStorage.getItem('origem.fila')).toBeNull();

    // outra mesa: os itens não entram no carrinho dela
    srv.fetch.mockImplementation(servidorFalso().fetch.getMockImplementation()!);
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await screen.findByRole('button', { name: 'Lata' });
    expect(screen.queryByRole('list', { name: 'Carrinho' })).toBeNull();
    expect(screen.getByText('Itens: 2x Lata')).toBeTruthy();

    // abriu de novo a mesa 4: os itens voltam para o carrinho, e só uma vez
    await userEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Mesa 4/ }));
    const carrinho = await screen.findByRole('list', { name: 'Carrinho' });
    expect(within(carrinho).getByText(/2x Lata/)).toBeTruthy();
  });

  it('dispensar o alerta esquece os itens recuperados', async () => {
    await entrar();
    let liberar!: () => void;
    const segura = new Promise<void>((r) => { liberar = r; });
    trocarComando(async () => {
      await segura;
      return new Response(JSON.stringify({ erro: 'Mesa 4 já tem comanda aberta' }), { status: 422 });
    });
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    liberar();
    await screen.findByText('Itens: 1x Lata');
    await userEvent.click(screen.getByRole('button', { name: 'Ok' }));
    srv.fetch.mockImplementation(servidorFalso().fetch.getMockImplementation()!);
    await userEvent.click(await screen.findByRole('button', { name: /^Mesa 4/ }));
    await screen.findByRole('button', { name: 'Lata' });
    expect(screen.queryByRole('list', { name: 'Carrinho' })).toBeNull();
  });

  it('sessão expirada: 401 seguidos seguram a fila sem oferecer descartar', async () => {
    await entrar();
    trocarComando(() => Promise.reject(new TypeError('Failed to fetch')));
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    await screen.findByText('Sem conexão — 1 pendente');
    localStorage.removeItem('origem.sessao'); // caixa reiniciou: daqui em diante todo envio é 401 local
    for (let i = 0; i < 7; i++) await fila!.tentarAgora();
    expect(fila!.falha()).toMatchObject({ sessao: true, seguidas: 0 });
    expect(await screen.findByText('Entre com seu PIN — 1 pendente')).toBeTruthy();
    expect(screen.queryByText(/O caixa recusou/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Descartar este pedido' })).toBeNull();
  });

  it('confirmação de descarte não descarta outro pedido se o primeiro da fila mudou', async () => {
    await entrar();
    const real = srv.fetch.getMockImplementation()!;
    let abrirPassa = false;
    srv.fetch.mockImplementation(async (url, init) => {
      if (!String(url).endsWith('/api/comando')) return real(url, init);
      const tipo = (JSON.parse(String(init!.body)) as { comando: Comando }).comando.tipo;
      if (tipo === 'abrir' && abrirPassa) return real(url, init);
      return new Response(JSON.stringify({ erro: 'Erro no servidor da loja' }), { status: 500 });
    });
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    for (let i = 0; i < 5; i++) await fila!.tentarAgora();
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar este pedido' }));
    expect(screen.getByRole('button', { name: 'Sim, descartar' })).toBeTruthy();

    abrirPassa = true; // o abrir passa; agora quem trava é o lançamento
    for (let i = 0; i < 6; i++) await fila!.tentarAgora();
    await waitFor(() => expect(fila!.pendentes().map((c) => c.tipo)).toEqual(['lancar']));
    await screen.findByRole('button', { name: 'Descartar este pedido' });
    expect(screen.queryByRole('button', { name: 'Sim, descartar' })).toBeNull();
    expect(fila!.pendentes()).toHaveLength(1);
  });

  it('lançamento recusado pelo caixa: o aviso lista os itens e eles voltam ao carrinho dessa comanda', async () => {
    comandaImpressa();
    await entrar();
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 5/ }));
    await screen.findByRole('heading', { name: 'Mesa 5' });
    const real = srv.fetch.getMockImplementation()!;
    trocarComando(async () => new Response(JSON.stringify({ erro: 'Item repetido' }), { status: 422 }));
    await userEvent.click(screen.getByRole('button', { name: 'Lançar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lata' }));
    await userEvent.click(screen.getByRole('button', { name: 'Mais' }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    const alerta = await screen.findByText(/Item repetido/);
    expect(alerta.closest('[role="alert"]')!.textContent).toContain('Itens: 2x Lata');
    srv.fetch.mockImplementation(real);
    // abrir o carrinho de outra comanda não traz os itens
    await userEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Mesa 4/ }));
    await screen.findByRole('button', { name: 'Lata' });
    expect(screen.queryByRole('list', { name: 'Carrinho' })).toBeNull();
    // lançar de novo na mesma comanda: os itens voltam ao carrinho, uma vez só
    await userEvent.click(screen.getByRole('button', { name: 'Mapa' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Mesa 5/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lançar' }));
    const carrinho = await screen.findByRole('list', { name: 'Carrinho' });
    expect(within(carrinho).getByText(/2x Lata/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Voltar para a comanda' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lançar' }));
    await screen.findByRole('button', { name: 'Lata' });
    expect(screen.queryByRole('list', { name: 'Carrinho' })).toBeNull();
  });

  it('avisos do caixa recarregam só as comandas; o cardápio volta a ser lido ao reconectar', async () => {
    await entrar();
    await waitFor(() => expect(WsMudo.ultimo).not.toBeNull());
    const dados = chamadas('/api/dados');
    const comandas = chamadas('/api/comandas');
    WsMudo.ultimo!.receber({ tipo: 'mudou', comandaIds: ['c9'] });
    await waitFor(() => expect(chamadas('/api/comandas')).toBe(comandas + 1));
    // comando aceito também não relê o cardápio
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    await screen.findByRole('button', { name: 'Lata' });
    await waitFor(() => expect(chamadas('/api/comandas')).toBeGreaterThan(comandas + 1));
    expect(chamadas('/api/dados')).toBe(dados);
    // reconectou (o caixa manda "pronto"): lê tudo de novo
    WsMudo.ultimo!.receber({ tipo: 'pronto' });
    await waitFor(() => expect(chamadas('/api/dados')).toBe(dados + 1));
  });

  it('pedido do QR de uma mesa: mostra o aviso "Pedido do QR na Mesa N"', async () => {
    await entrar();
    await waitFor(() => expect(WsMudo.ultimo).not.toBeNull());
    WsMudo.ultimo!.receber({ tipo: 'pedido_qr', mesa: 7 });
    expect(await screen.findByText('Pedido do QR na Mesa 7')).toBeTruthy();
  });

  it('o caixa responde erro sem parar: a barra mostra a mensagem e depois de 5 vezes oferece descartar', async () => {
    await entrar();
    trocarComando(async () => new Response(JSON.stringify({ erro: 'Erro no servidor da loja' }), { status: 500 }));
    await userEvent.click(screen.getByRole('button', { name: /^Mesa 4/ }));
    expect(await screen.findByText('O caixa recusou: Erro no servidor da loja — 1 pendente')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Descartar este pedido' })).toBeNull();
    for (let i = 0; i < 4; i++) await fila!.tentarAgora();
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar este pedido' }));
    expect(fila!.pendentes()).toHaveLength(1); // ainda pergunta
    await userEvent.click(screen.getByRole('button', { name: 'Sim, descartar' }));
    await waitFor(() => expect(fila!.pendentes()).toHaveLength(0));
    await waitFor(() => expect(screen.queryByText(/O caixa recusou/)).toBeNull());
  });
});

describe('app do garçom: tema da loja', () => {
  const tema = (cor: string) => ({
    versao: 'v1', versaoModo: 'm1', modo: 'claro', logos: { claro: null, escuro: null }, logoMenu: { claro: 100, escuro: 100 },
    login: { mostrarLogo: false, mensagem: '' }, variaveis: { claro: { '--cor': cor }, escuro: { '--cor': cor } },
  });
  /** o caixa de mentira devolve `atual.tema` em GET /api/tema */
  function servirTema(atual: { tema: unknown }) {
    const real = srv.fetch.getMockImplementation()!;
    srv.fetch.mockImplementation(async (url, init) => (String(url).endsWith('/api/tema')
      ? new Response(JSON.stringify(atual.tema), { status: 200 }) : real(url, init)));
  }

  it('aplica o tema da loja, o aviso `tema` do WebSocket aplica de novo e o sol/lua troca o modo', async () => {
    document.documentElement.style.removeProperty('--cor');
    const atual = { tema: tema('#2f5fd0') };
    servirTema(atual);
    await entrar();
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--cor')).toBe('#2f5fd0'));

    atual.tema = tema('#aa3300');
    WsMudo.ultimo!.receber({ tipo: 'tema' });
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--cor')).toBe('#aa3300'));

    expect(document.documentElement.dataset['theme']).toBe('light');
    await userEvent.click(screen.getByRole('button', { name: 'Usar tema escuro' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(screen.getByRole('button', { name: 'Usar tema claro' })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('origem.garcom.tema')!)).toEqual({ escolha: 'escuro', versaoModo: 'm1' });
  });

  it('com o caixa sem tema salvo, não aplica variáveis por cima do estilo.css', async () => {
    document.documentElement.style.removeProperty('--cor');
    servirTema({ tema: { ...tema('#2f5fd0'), versao: null, modo: null, versaoModo: null } });
    await entrar();
    expect(document.documentElement.style.getPropertyValue('--cor')).toBe('');
  });
});

