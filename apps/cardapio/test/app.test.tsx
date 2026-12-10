// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProdutoCardapio } from '@origem/core';
import { App } from '../src/App';
import type { RespostaCardapio } from '../src/api';

const prod = (p: Partial<ProdutoCardapio> & { id: string; nome: string; categoria: string; precoCentavos: number }): ProdutoCardapio => ({
  promocao: null, leveN: null, esgotado: false, temFoto: false, escolhas: null, ...p,
});

const cola = prod({ id: 'cola', nome: 'Coca-Cola', categoria: 'Refrigerantes', precoCentavos: 800, promocao: { precoCentavos: 600 }, temFoto: true });
const guarana = prod({ id: 'guarana', nome: 'Guaraná', categoria: 'Refrigerantes', precoCentavos: 700, esgotado: true });
const batata = prod({ id: 'batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 2000, leveN: 'Leve 3 por R$ 50,00' });
const tamanho = prod({
  id: 'caldo', nome: 'Caldo', categoria: 'Porções', precoCentavos: 1500,
  escolhas: {
    grupos: [{ id: 'g1', nome: 'Tamanho', min: 1, max: 1, opcoes: [{ id: 'p', nome: 'Pequeno', acrescimoCentavos: 0 }, { id: 'g', nome: 'Grande', acrescimoCentavos: 500 }] }],
    removiveis: [], combo: null, combinacao: null,
  },
});
const pizza = prod({
  id: 'pizza', nome: 'Pizza meio a meio', categoria: 'Pizzas', precoCentavos: 0,
  escolhas: { grupos: [], removiveis: [], combo: null, combinacao: { categorias: ['Sabores'], partes: 2, preco: 'mais_cara' } },
});
const calabresa = prod({ id: 'calabresa', nome: 'Calabresa', categoria: 'Sabores', precoCentavos: 1800 });
const mussarela = prod({ id: 'mussarela', nome: 'Mussarela', categoria: 'Sabores', precoCentavos: 2000 });
const margherita = prod({ id: 'margherita', nome: 'Margherita', categoria: 'Sabores', precoCentavos: 2200, esgotado: true });

const cardapio: RespostaCardapio = {
  loja: { nome: 'Origem' },
  alvo: { tipo: 'balcao' },
  aberto: true,
  textoStatus: 'Aberto agora',
  aceitaPedidos: true,
  cardapio: {
    departamentos: [
      { nome: 'Bebidas', categorias: [{ nome: 'Refrigerantes', produtos: [cola, guarana] }] },
      { nome: 'Comidas', categorias: [{ nome: 'Porções', produtos: [batata, tamanho] }, { nome: 'Pizzas', produtos: [pizza] }, { nome: 'Sabores', produtos: [calabresa, mussarela, margherita] }] },
    ],
    componentes: [],
  },
};

const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

interface Rotas { cardapio?: Partial<RespostaCardapio> | Response; pedido?: () => Response; status?: () => Response }
function montarFetch(r: Rotas = {}) {
  const chamadas: { url: string; metodo: string; corpo: any }[] = [];
  const buscar = vi.fn(async (url: string, init?: RequestInit) => {
    const caminho = new URL(url, 'http://loja').pathname;
    chamadas.push({ url, metodo: init?.method ?? 'GET', corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (caminho === '/api/cliente/cardapio') return r.cardapio instanceof Response ? r.cardapio : json(200, { ...cardapio, ...r.cardapio });
    if (caminho === '/api/cliente/pedido') return r.pedido ? r.pedido() : json(200, { pedidoId: 'x', numero: 7 });
    if (caminho.startsWith('/api/cliente/pedido/')) return r.status ? r.status() : json(200, { numero: 7, status: 'recebido', itens: [] });
    return json(404, { erro: 'Não encontrado' });
  });
  return { buscar, chamadas };
}

async function abrir(r: Rotas = {}, token: string | null = null) {
  const f = montarFetch(r);
  render(<App buscar={f.buscar} token={token} />);
  await screen.findByRole('heading', { level: 1 });
  return { ...f, user: userEvent.setup() };
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('cardápio no celular', () => {
  it('mostra departamentos e categorias em pílulas, e a busca filtra', async () => {
    const { user } = await abrir();
    const deps = within(screen.getByRole('group', { name: 'Departamentos' }));
    expect(deps.getByRole('button', { name: 'Bebidas' })).toBeTruthy();
    expect(deps.getByRole('button', { name: 'Comidas' })).toBeTruthy();
    await user.click(deps.getByRole('button', { name: 'Bebidas' }));
    const cats = within(screen.getByRole('group', { name: 'Categorias' }));
    expect(cats.getByRole('button', { name: 'Refrigerantes' })).toBeTruthy();
    expect(cats.queryByRole('button', { name: 'Porções' })).toBeNull();
    expect(screen.queryByText('Batata frita')).toBeNull();
    await user.click(deps.getByRole('button', { name: 'Todos' }));
    await user.type(screen.getByLabelText('Buscar no cardápio'), 'batáta');
    expect(screen.getByText('Batata frita')).toBeTruthy();
    expect(screen.queryByText('Coca-Cola')).toBeNull();
  });

  it('mostra o preço riscado na promoção, o rótulo Leve N e a foto', async () => {
    await abrir();
    const cartao = screen.getByText('Coca-Cola').closest('li')!;
    expect(cartao.querySelector('s')?.textContent).toBe('R$ 8,00');
    expect(within(cartao).getByText('R$ 6,00')).toBeTruthy();
    expect(cartao.querySelector('img')?.getAttribute('src')).toBe('/cardapio/fotos/cola.jpg');
    expect(screen.getByText('Leve 3 por R$ 50,00')).toBeTruthy();
  });

  it('o esgotado não deixa pôr na sacola', async () => {
    await abrir();
    const cartao = screen.getByText('Guaraná').closest('li')!;
    expect(within(cartao).getByText('Esgotado')).toBeTruthy();
    expect(within(cartao).queryByRole('button')).toBeNull();
  });

  it('produto com escolhas abre o LancarItem; sabor esgotado não aparece', async () => {
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Adicionar Caldo' }));
    expect(screen.getByText(/Tamanho \(escolha 1\)/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Trocar produto' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Voltar ao cardápio' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar Pizza meio a meio' }));
    expect(screen.getAllByLabelText('Calabresa').length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('Margherita')).toBeNull();
  });

  it('balcão: exige o nome, telefone opcional, envia o total visto e os preços unitários', async () => {
    const { user, chamadas } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Adicionar Coca-Cola' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar Caldo' }));
    await user.click(screen.getByLabelText('Grande'));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    const sacola = within(screen.getByRole('region', { name: 'Sacola' }));
    expect(sacola.getByText('R$ 26,00')).toBeTruthy(); // 6,00 + (15,00 + 5,00)
    await user.click(sacola.getByRole('button', { name: 'Enviar pedido' }));
    expect(screen.getByText('O nome deve ter de 1 a 40 letras')).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false);
    await user.type(sacola.getByLabelText('Seu nome'), 'Maria');
    await user.click(sacola.getByRole('button', { name: 'Enviar pedido' }));
    await screen.findByText('Pedido 7 recebido');
    const pedido = chamadas.find((c) => c.metodo === 'POST')!.corpo;
    expect(pedido.totalVistoCentavos).toBe(2600);
    expect(pedido.nome).toBe('Maria');
    expect(pedido.telefone).toBeUndefined();
    expect(pedido.pedidoId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(pedido.itens).toMatchObject([
      { produtoId: 'cola', quantidade: 1, precoVistoCentavos: 600 },
      { produtoId: 'caldo', quantidade: 1, precoVistoCentavos: 2000, escolhas: { g1: ['g'] } },
    ]);
  });

  it('na mesa não pede nome e mostra o aviso da cozinha', async () => {
    const { user, chamadas } = await abrir({ cardapio: { alvo: { tipo: 'mesa', numero: 4 }, textoStatus: 'Mesa 4 · aberta' } }, 'tok_mesa');
    await user.click(screen.getByRole('button', { name: 'Adicionar Batata frita' }));
    expect(screen.queryByLabelText('Seu nome')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await screen.findByText('Pedido enviado para a cozinha. Mesa 4');
    expect(chamadas.find((c) => c.url.includes('/api/cliente/cardapio'))!.url).toContain('m=tok_mesa');
    expect(chamadas.find((c) => c.metodo === 'POST')!.url).toContain('m=tok_mesa');
    expect(chamadas.find((c) => c.metodo === 'POST')!.corpo.nome).toBeUndefined();
  });

  it('o erro 422 busca o cardápio de novo, refaz os preços, tira o esgotado e o segundo envio leva o preço novo', async () => {
    const colaNova = { ...cola, promocao: null, precoCentavos: 900 };
    const batataEsgotada = { ...batata, esgotado: true };
    const novo: RespostaCardapio = {
      ...cardapio,
      cardapio: { ...cardapio.cardapio, departamentos: [
        { nome: 'Bebidas', categorias: [{ nome: 'Refrigerantes', produtos: [colaNova, guarana] }] },
        { nome: 'Comidas', categorias: [{ nome: 'Porções', produtos: [batataEsgotada] }] },
      ] },
    };
    let cardapios = 0;
    let envios = 0;
    const chamadas: any[] = [];
    const buscar = vi.fn(async (url: string, init?: RequestInit) => {
      const caminho = new URL(url, 'http://loja').pathname;
      if (caminho === '/api/cliente/cardapio') return json(200, cardapios++ === 0 ? cardapio : novo);
      if (caminho === '/api/cliente/pedido') {
        chamadas.push(JSON.parse(String(init!.body)));
        return envios++ === 0 ? json(422, { erro: 'O preço de Coca-Cola mudou: confira a sacola' }) : json(200, { pedidoId: 'x', numero: 7 });
      }
      return json(200, { numero: 7, status: 'recebido', itens: [] });
    });
    const user = userEvent.setup();
    render(<App buscar={buscar} token={null} />);
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: 'Adicionar Coca-Cola' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar Batata frita' }));
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    expect((await screen.findByRole('alert')).textContent).toBe('O preço de Coca-Cola mudou: confira a sacola. Sacola atualizada: confira e envie de novo');
    expect(screen.getByText('1x Coca-Cola')).toBeTruthy();
    expect(screen.queryByText('1x Batata frita')).toBeNull();
    expect(screen.getAllByText('R$ 9,00').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Enviar pedido' }));
    await screen.findByText('Pedido 7 recebido');
    expect(chamadas[0].itens.map((i: any) => i.precoVistoCentavos)).toEqual([600, 2000]);
    expect(chamadas[1].itens).toHaveLength(1);
    expect(chamadas[1].itens[0].precoVistoCentavos).toBe(900);
    expect(chamadas[1].totalVistoCentavos).toBe(900);
  });

  it('depois de enviar no balcão consulta o status a cada 5 s até Retirado e lembra o pedido por 12 h', async () => {
    let n = 0;
    const sequencia = ['recebido', 'em_preparo', 'pronto', 'retirado'];
    const f = montarFetch({ status: () => json(200, { numero: 7, status: sequencia[Math.min(n++, 3)], itens: [] }) });
    const user = userEvent.setup();
    render(<App buscar={f.buscar} token={null} />);
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('button', { name: 'Adicionar Batata frita' }));
    await user.type(screen.getByLabelText('Seu nome'), 'Zé');
    vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ['setInterval', 'clearInterval', 'Date'] });
    await act(async () => { screen.getByRole('button', { name: 'Enviar pedido' }).click(); });
    await screen.findByText('Pedido 7 recebido');
    expect(screen.getByText('Recebido')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText('Em preparo')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText('Pronto: retire no balcão')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText('Retirado')).toBeTruthy();
    const consultas = f.chamadas.filter((c) => c.url.startsWith('/api/cliente/pedido/')).length;
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(f.chamadas.filter((c) => c.url.startsWith('/api/cliente/pedido/')).length).toBe(consultas); // parou

    // recarregar: o pedido volta
    cleanup();
    render(<App buscar={f.buscar} token={null} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(await screen.findByText('Pedido 7 recebido')).toBeTruthy();
    // 12 h depois: esquecido
    cleanup();
    vi.setSystemTime(Date.now() + 12 * 3600_000 + 1000);
    render(<App buscar={f.buscar} token={null} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(await screen.findByRole('button', { name: 'Adicionar Batata frita' })).toBeTruthy();
    expect(screen.queryByText('Pedido 7 recebido')).toBeNull();
  });

  it('cancelado aparece como Cancelado', async () => {
    localStorage.setItem('origem.cardapio.pedido', JSON.stringify({ pedidoId: 'pedido-123456', numero: 3, token: null, em: Date.now() }));
    await abrir({ status: () => json(200, { numero: 3, status: 'cancelado', itens: [] }) });
    expect(await screen.findByText('Cancelado')).toBeTruthy();
  });

  it('fechado mostra o texto e não tem botão de enviar', async () => {
    await abrir({ cardapio: { aberto: false, textoStatus: 'Balcão fechado agora' } });
    expect(screen.getByText('Balcão fechado agora')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Adicionar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar pedido' })).toBeNull();
  });

  it('o 403 do token mostra o texto da recusa', async () => {
    const f = montarFetch({ cardapio: json(403, { erro: 'Este QR não vale mais. Chame o garçom' }) });
    render(<App buscar={f.buscar} token="velho" />);
    expect((await screen.findByRole('alert')).textContent).toBe('Este QR não vale mais. Chame o garçom');
    await waitFor(() => expect(screen.queryByText('Coca-Cola')).toBeNull());
  });

  describe('tema da loja', () => {
    const tema = {
      versao: 'v1', versaoModo: 'm1', modo: 'escuro', logos: { claro: null, escuro: null }, logoMenu: { claro: 100, escuro: 100 },
      login: { mostrarLogo: false, mensagem: '' },
      variaveis: { claro: { '--cor': '#2f5fd0' }, escuro: { '--cor': '#2f5fd0' } },
    };
    const comTema = (resposta: () => Response | Promise<Response>) => vi.fn(async (url: string, init?: RequestInit) => {
      if (new URL(url, 'http://loja').pathname === '/api/tema') return resposta();
      return montarFetch().buscar(url, init);
    });

    it('aplica as variáveis do tema da loja ao abrir e segue o modo salvo', async () => {
      document.documentElement.style.removeProperty('--cor');
      const buscar = comTema(() => json(200, tema));
      render(<App buscar={buscar} token={null} />);
      await screen.findByRole('heading', { name: 'Balcão' });
      await waitFor(() => expect(document.documentElement.style.getPropertyValue('--cor')).toBe('#2f5fd0'));
      expect(document.documentElement.dataset['theme']).toBe('dark');
    });

    it("modo 'sistema': acompanha o celular trocando claro/escuro no meio do uso", async () => {
      let escuro = false;
      const ouvintes = new Set<() => void>();
      vi.stubGlobal('matchMedia', () => ({
        get matches() { return escuro; },
        addEventListener: (_t: string, f: () => void) => { ouvintes.add(f); },
        removeEventListener: (_t: string, f: () => void) => { ouvintes.delete(f); },
      }));
      try {
        const buscar = comTema(() => json(200, { ...tema, modo: 'sistema', variaveis: { claro: { '--cor': '#111111' }, escuro: { '--cor': '#eeeeee' } } }));
        render(<App buscar={buscar} token={null} />);
        await screen.findByRole('heading', { name: 'Balcão' });
        await waitFor(() => expect(document.documentElement.style.getPropertyValue('--cor')).toBe('#111111'));
        act(() => { escuro = true; for (const f of ouvintes) f(); });
        expect(document.documentElement.dataset['theme']).toBe('dark');
        expect(document.documentElement.style.getPropertyValue('--cor')).toBe('#eeeeee');
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('com o caixa fora do ar não aplica nada e não dá erro', async () => {
      document.documentElement.style.removeProperty('--cor');
      const buscar = comTema(() => { throw new TypeError('Failed to fetch'); });
      render(<App buscar={buscar} token={null} />);
      await screen.findByRole('heading', { name: 'Balcão' });
      expect(document.documentElement.style.getPropertyValue('--cor')).toBe('');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
