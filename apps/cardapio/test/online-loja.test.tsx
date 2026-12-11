// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { EntregaConfig, ProdutoCardapio } from '@origem/core';
import { AppOnline } from '../src/online/AppOnline';
import type { DadosOnline } from '../src/online/apiOnline';

// o jsdom não tem layout: o Leaflet vira um falso que só guarda o pino
const mapa = vi.hoisted(() => ({ pino: null as null | { lat: number; lng: number }, arrastar: null as null | (() => void) }));
vi.mock('leaflet', () => {
  const m = { on: () => m, remove: () => {}, setView: () => m };
  const marcador = {
    on: (e: string, f: () => void) => { if (e === 'dragend') mapa.arrastar = f; return marcador; },
    addTo: () => marcador, remove: () => {},
    setLatLng: (p: [number, number]) => { mapa.pino = { lat: p[0], lng: p[1] }; return marcador; }, getLatLng: () => mapa.pino,
  };
  const tiles = { on: () => tiles, addTo: () => tiles };
  return {
    default: {
      map: () => m, tileLayer: () => tiles, divIcon: () => ({}),
      marker: (p: [number, number]) => { mapa.pino = { lat: p[0], lng: p[1] }; return marcador; },
    },
  };
});

const prod = (p: Partial<ProdutoCardapio> & { id: string; nome: string; categoria: string; precoCentavos: number }): ProdutoCardapio => ({
  promocao: null, leveN: null, esgotado: false, temFoto: false, escolhas: null, ...p,
});
const cola = prod({ id: 'cola', nome: 'Coca-Cola', categoria: 'Refrigerantes', precoCentavos: 800, promocao: { precoCentavos: 600 }, temFoto: true });
const batata = prod({ id: 'batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 2000 });
const caldo = prod({
  id: 'caldo', nome: 'Caldo', categoria: 'Porções', precoCentavos: 1500,
  escolhas: {
    grupos: [{ id: 'g1', nome: 'Tamanho', min: 1, max: 1, opcoes: [{ id: 'p', nome: 'Pequeno', acrescimoCentavos: 0 }, { id: 'g', nome: 'Grande', acrescimoCentavos: 500 }] }],
    removiveis: [], combo: null, combinacao: null,
  },
});

const PINO_LOJA = { lat: -23.5, lng: -46.6 };
const entrega: EntregaConfig = {
  modo: 'faixa', faixas: [{ ateKm: 3, taxaCentavos: 500 }, { ateKm: 5, taxaCentavos: 800 }], fixaCentavos: 0, porKmCentavos: 0,
  mostrarNaLojaOnline: true, raioKm: 5, pino: PINO_LOJA, taxaDefinida: true,
};
const dados: DadosOnline = {
  loja: { nome: 'Origem Porções', endereco: 'Rua das Flores, 10' },
  cardapio: { departamentos: [{ nome: 'Cardápio', categorias: [{ nome: 'Refrigerantes', produtos: [cola] }, { nome: 'Porções', produtos: [batata, caldo] }] }], componentes: [] },
  precos: { cola: 600, batata: 2000, caldo: 1500 }, esgotados: [], pedidoMinimoCentavos: 0, entrega, retirada: true, tema: null,
  horarioTexto: 'Todos os dias, 18h às 02h', fotos: { cola: 'https://x.supabase.co/storage/v1/object/public/fotos-loja/cola.jpg' }, aberto: true,
};

const URL_NUVEM = 'https://x.supabase.co';
const CODIGO = 'ab'.repeat(16);
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

interface Rotas {
  cardapio?: () => unknown; pedido?: () => Response; status?: () => unknown;
  viacep?: () => unknown; nominatim?: () => unknown; visita?: () => Response;
}
function montarFetch(r: Rotas = {}) {
  const chamadas: { url: string; headers: Record<string, string>; corpo: any }[] = [];
  const buscar = vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, headers: { ...(init?.headers as Record<string, string> | undefined) }, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith('config.json')) return json(200, { url: URL_NUVEM, anon: 'chave-anon', loja: 'loja-1' });
    if (url === `${URL_NUVEM}/rest/v1/rpc/cardapio_online`) {
      const c = r.cardapio ? r.cardapio() : dados;
      return c instanceof Response ? c : json(200, c);
    }
    if (url === `${URL_NUVEM}/rest/v1/rpc/fazer_pedido`) return r.pedido ? r.pedido() : json(200, { numero: 7, codigo: CODIGO });
    if (url === `${URL_NUVEM}/rest/v1/rpc/status_pedido`) {
      return json(200, r.status ? r.status() : {
        numero: 7, status: 'novo', tipo: 'entrega', motivo: null, itens: [{ produtoId: 'cola', quantidade: 1, precoVistoCentavos: 600 }],
        totalVistoCentavos: 600, taxaCentavos: 500, pagamento: { forma: 'dinheiro', trocoParaCentavos: 5000 },
      });
    }
    if (url === `${URL_NUVEM}/rest/v1/rpc/contar_visita`) return r.visita ? r.visita() : new Response(null, { status: 204 });
    if (url.startsWith('https://viacep.com.br/ws/')) return json(200, r.viacep ? r.viacep() : { logradouro: 'Rua A', bairro: 'Centro', localidade: 'São Paulo', uf: 'SP' });
    if (url.startsWith('https://nominatim.openstreetmap.org/search')) return json(200, r.nominatim ? r.nominatim() : [{ lat: '-23.51', lon: '-46.6' }]);
    return json(404, { message: 'Não encontrado' });
  });
  const de = (fn: string) => chamadas.filter((c) => c.url.endsWith(`/rpc/${fn}`));
  return { buscar, chamadas, de };
}

async function abrir(r: Rotas = {}) {
  const f = montarFetch(r);
  render(<AppOnline buscar={f.buscar} />);
  await screen.findByRole('heading', { level: 1, name: 'Origem Porções' });
  return { ...f, user: userEvent.setup() };
}

/** põe a Coca na sacola e abre o Finalizar */
async function finalizar(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Adicionar Coca-Cola' }));
  await user.click(screen.getByRole('button', { name: 'Finalizar pedido' }));
  await screen.findByRole('heading', { name: 'Finalizar pedido' });
}

async function preencherEntrega(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('radio', { name: 'Receber em casa' }));
  await user.type(screen.getByLabelText('Seu nome'), 'Ana');
  await user.type(screen.getByLabelText('Celular'), '11912345678');
  await user.type(screen.getByLabelText('CEP'), '01310100');
  await waitFor(() => expect((screen.getByLabelText('Rua') as HTMLInputElement).value).toBe('Rua A'));
  await user.type(screen.getByLabelText('Número'), '10');
  await user.tab();
}

beforeEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
  mapa.pino = null; mapa.arrastar = null;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('site da loja online', () => {
  it('lê o config.json e chama rpc/cardapio_online com a chave anon', async () => {
    const { chamadas, de } = await abrir();
    expect(chamadas[0]!.url).toMatch(/config\.json$/);
    const c = de('cardapio_online')[0]!;
    expect(c.headers).toMatchObject({ apikey: 'chave-anon', Authorization: 'Bearer chave-anon', 'Content-Type': 'application/json' });
    expect(c.corpo).toEqual({ p_loja: 'loja-1' });
    expect(screen.getByText('Aberto agora')).toBeTruthy();
    expect(screen.getByText('Todos os dias, 18h às 02h')).toBeTruthy();
    expect(document.querySelector('img.foto')?.getAttribute('src')).toBe(dados.fotos['cola']);
  });

  it('mostra o pedido mínimo no topo quando há', async () => {
    await abrir({ cardapio: () => ({ ...dados, pedidoMinimoCentavos: 3000 }) });
    expect(screen.getByText('Pedido mínimo R$ 30,00')).toBeTruthy();
  });

  it('o pedido mínimo conta como a nuvem: preço publicado × quantidade, sem os acréscimos', async () => {
    const caro = { ...caldo, precoCentavos: 2500, escolhas: { ...caldo.escolhas!, grupos: [{ ...caldo.escolhas!.grupos[0]!, opcoes: [{ id: 'p', nome: 'Pequeno', acrescimoCentavos: 0 }, { id: 'g', nome: 'Grande', acrescimoCentavos: 600 }] }] } };
    const { user } = await abrir({
      cardapio: () => ({
        ...dados, pedidoMinimoCentavos: 3000, precos: { ...dados.precos, caldo: 2500 },
        cardapio: { departamentos: [{ nome: 'Cardápio', categorias: [{ nome: 'Porções', produtos: [caro] }] }], componentes: [] },
      }),
    });
    await user.click(screen.getByRole('button', { name: 'Adicionar Caldo' }));
    await user.click(screen.getByLabelText('Grande'));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await user.click(screen.getByRole('button', { name: 'Finalizar pedido' }));
    const tela = within(await screen.findByRole('region', { name: 'Finalizar pedido' }));
    // R$ 25,00 + R$ 6,00 de acréscimo = R$ 31,00 na sacola, mas a nuvem soma só os R$ 25,00 publicados
    expect(tela.getByText('R$ 31,00', { selector: '.resumo-subtotal' })).toBeTruthy();
    expect(tela.getByText('Pedido mínimo R$ 30,00', { selector: '[role="status"]' })).toBeTruthy();
    expect((tela.getByRole('button', { name: 'Fazer pedido' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('com a página aberta, busca o cardápio de novo a cada 60 s (o topo muda quando a loja fecha)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let vez = 0;
    const f = montarFetch({ cardapio: () => (vez++ === 0 ? { ...dados, fechaAs: '23:00' } : { ...dados, aberto: false, fechaAs: null, abreEm: 'amanhã às 18:00' }) });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText('Aberto agora · fecha às 23:00')).toBeTruthy();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(f.de('cardapio_online')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await screen.findByText('Loja fechada agora · abre amanhã às 18:00')).toBeTruthy();
    expect(f.de('cardapio_online')).toHaveLength(2);
  });

  it('com a loja fechada mostra "Loja fechada agora" e não deixa pedir', async () => {
    const { user } = await abrir({ cardapio: () => ({ ...dados, aberto: false }) });
    expect(screen.getByRole('banner').textContent).toContain('Loja fechada agora');
    await user.click(screen.getByRole('button', { name: 'Adicionar Coca-Cola' }));
    const sacola = within(screen.getByRole('region', { name: 'Sacola' }));
    expect(sacola.getByText('Loja fechada agora')).toBeTruthy();
    expect((sacola.getByRole('button', { name: 'Finalizar pedido' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem nome ou com celular inválido não envia e mostra o erro no campo', async () => {
    const { user, de } = await abrir();
    await finalizar(user);
    await user.type(screen.getByLabelText('Celular'), '1191234');
    expect((screen.getByLabelText('Celular') as HTMLInputElement).value).toBe('(11) 9123-4');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(screen.getByLabelText('Seu nome').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Informe seu nome')).toBeTruthy();
    expect(screen.getByLabelText('Celular').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Celular com DDD, como (11) 91234-5678')).toBeTruthy();
    expect(de('fazer_pedido')).toHaveLength(0);
  });

  it('Receber em casa só aparece com a taxa definida; a retirada mostra o endereço da loja', async () => {
    const { user } = await abrir({ cardapio: () => ({ ...dados, entrega: { ...entrega, taxaDefinida: false } }) });
    await finalizar(user);
    expect(screen.queryByRole('radio', { name: 'Receber em casa' })).toBeNull();
    expect(screen.getByText('Rua das Flores, 10')).toBeTruthy();
  });

  it('entrega fora do raio: "Fora da área de entrega" e o botão desabilitado', async () => {
    const { user } = await abrir({ nominatim: () => [{ lat: '-22.9', lon: '-43.2' }] });
    await finalizar(user);
    await preencherEntrega(user);
    expect(await screen.findByText('Fora da área de entrega')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Fazer pedido' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sem achar o endereço no mapa pede para arrastar o pino, e o pino arrastado vale', async () => {
    const { user, de } = await abrir({ nominatim: () => [] });
    await finalizar(user);
    await preencherEntrega(user);
    expect(await screen.findByText('Arraste o pino até a sua casa')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Cartão (na maquininha)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(de('fazer_pedido')).toHaveLength(0);
    mapa.pino = { lat: -23.52, lng: -46.61 };
    mapa.arrastar!();
    expect(await screen.findByText('R$ 5,00', { selector: '.resumo-taxa' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    await waitFor(() => expect(de('fazer_pedido')).toHaveLength(1));
    expect(de('fazer_pedido')[0]!.corpo.p.endereco).toMatchObject({ lat: -23.52, lng: -46.61 });
  });

  it('envia o pedido de entrega, vai para #p=<codigo> e mostra "Pedido 7 recebido"', async () => {
    const { user, de } = await abrir();
    await finalizar(user);
    await preencherEntrega(user);
    expect((screen.getByLabelText('Celular') as HTMLInputElement).value).toBe('(11) 91234-5678');
    expect(await screen.findByText('R$ 5,00', { selector: '.resumo-taxa' })).toBeTruthy();
    expect(screen.getByText('Usamos seus dados só para entregar este pedido')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'Dinheiro' }));
    await user.type(screen.getByLabelText('Precisa de troco para quanto?'), '5');
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(screen.getByText('O troco precisa ser de pelo menos R$ 11,00')).toBeTruthy();
    expect(de('fazer_pedido')).toHaveLength(0);
    await user.type(screen.getByLabelText('Precisa de troco para quanto?'), '0');
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));

    expect(await screen.findByText('Pedido 7 recebido', { selector: '[role="status"]' })).toBeTruthy();
    const c = de('fazer_pedido')[0]!;
    expect(c.headers).toMatchObject({ apikey: 'chave-anon', Authorization: 'Bearer chave-anon' });
    expect(c.corpo).toEqual({
      p_loja: 'loja-1',
      p: {
        tipo: 'entrega', nome: 'Ana', telefone: '11912345678',
        endereco: { cep: '01310100', rua: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', referencia: '', lat: -23.51, lng: -46.6 },
        pagamento: { forma: 'dinheiro', trocoParaCentavos: 5000 },
        itens: [{ produtoId: 'cola', quantidade: 1, precoVistoCentavos: 600, escolhas: {} }],
        totalVistoCentavos: 600, de: 'direto', chave: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
      },
    });
    expect(location.hash).toBe(`#p=${CODIGO}`);
    expect(de('status_pedido')[0]!.corpo).toEqual({ p_codigo: CODIGO });
    expect(screen.getByText('Pagamento: Dinheiro (troco para R$ 50,00)')).toBeTruthy();
  });

  it('a retirada manda endereco null e sem troco', async () => {
    const { user, de } = await abrir();
    await finalizar(user);
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '1134567890');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    await waitFor(() => expect(de('fazer_pedido')).toHaveLength(1));
    expect(de('fazer_pedido')[0]!.corpo.p).toMatchObject({
      tipo: 'retirada', telefone: '1134567890', endereco: null, pagamento: { forma: 'pix', trocoParaCentavos: null },
    });
  });

  it('"Um item não está mais disponível" busca o cardápio de novo e ajusta a sacola', async () => {
    let vez = 0;
    const { user, de } = await abrir({
      cardapio: () => (vez++ === 0 ? dados : {
        ...dados, precos: { ...dados.precos, cola: 700 },
        cardapio: { ...dados.cardapio, departamentos: [{ nome: 'Cardápio', categorias: [{ nome: 'Refrigerantes', produtos: [{ ...cola, promocao: { precoCentavos: 700 } }] }] }] },
      }),
      pedido: () => json(400, { code: 'P0001', message: 'Um item não está mais disponível', details: null, hint: null }),
    });
    await finalizar(user);
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '11912345678');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(await screen.findByText('Um item não está mais disponível. Sacola atualizada: confira e envie de novo')).toBeTruthy();
    expect(de('cardapio_online')).toHaveLength(2);
    expect(screen.getByText('R$ 7,00', { selector: '.resumo-subtotal' })).toBeTruthy();
  });

  it('outros erros do banco aparecem com a mensagem que veio', async () => {
    const { user } = await abrir({ pedido: () => json(400, { code: 'P0001', message: 'Muitos pedidos deste celular. Tente mais tarde' }) });
    await finalizar(user);
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '11912345678');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(await screen.findByText('Muitos pedidos deste celular. Tente mais tarde')).toBeTruthy();
  });

  it('o topo diz quando fecha, e fechado, quando abre', async () => {
    await abrir({ cardapio: () => ({ ...dados, fechaAs: '23:30', abreEm: null }) });
    expect(screen.getByText('Aberto agora · fecha às 23:30')).toBeTruthy();
    cleanup();
    await abrir({ cardapio: () => ({ ...dados, aberto: false, fechaAs: null, abreEm: 'amanhã às 18:00' }) });
    expect(screen.getByText('Loja fechada agora · abre amanhã às 18:00')).toBeTruthy();
  });

  it('item com acréscimo pago manda o preço visto com o acréscimo, e a nuvem aceita', async () => {
    const { user, de } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Adicionar Caldo' }));
    await user.click(screen.getByLabelText('Grande'));
    await user.click(screen.getByRole('button', { name: 'Adicionar' }));
    await user.click(screen.getByRole('button', { name: 'Finalizar pedido' }));
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '11912345678');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(await screen.findByText('Pedido 7 recebido', { selector: '[role="status"]' })).toBeTruthy();
    expect(de('fazer_pedido')[0]!.corpo.p).toMatchObject({
      itens: [{ produtoId: 'caldo', quantidade: 1, precoVistoCentavos: 2000, escolhas: { g1: ['g'] } }], totalVistoCentavos: 2000,
    });
  });

  it('a tentativa repetida da mesma sacola leva a mesma chave; sacola nova, chave nova', async () => {
    let vez = 0;
    const { user, de } = await abrir({
      pedido: () => { if (vez++ === 0) throw new TypeError('Failed to fetch'); return json(500, { code: 'XX000' }); },
    });
    await finalizar(user);
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '11912345678');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    expect(await screen.findByText('Sem conexão com a internet. Confira e tente de novo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    // resposta de erro sem a mensagem do banco
    expect(await screen.findByText('Não foi possível falar com a loja')).toBeTruthy();
    const [a, b] = de('fazer_pedido').map((c) => c.corpo.p.chave);
    expect(a).toBe(b);
    await user.click(screen.getByRole('button', { name: 'Voltar ao cardápio' }));
    await user.click(screen.getByRole('button', { name: 'Mais Coca-Cola' }));
    await user.click(screen.getByRole('button', { name: 'Finalizar pedido' }));
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '11912345678');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    await waitFor(() => expect(de('fazer_pedido')).toHaveLength(3));
    expect(de('fazer_pedido')[2]!.corpo.p.chave).not.toBe(a);
  });

  it('"Loja fechada agora" do banco busca o cardápio de novo e o topo muda', async () => {
    let vez = 0;
    const { user, de } = await abrir({
      cardapio: () => (vez++ === 0 ? dados : { ...dados, aberto: false }),
      pedido: () => json(400, { code: 'P0001', message: 'Loja fechada agora' }),
    });
    await finalizar(user);
    await user.type(screen.getByLabelText('Seu nome'), 'Ana');
    await user.type(screen.getByLabelText('Celular'), '11912345678');
    await user.click(screen.getByRole('radio', { name: 'Pix (na retirada)' }));
    await user.click(screen.getByRole('button', { name: 'Fazer pedido' }));
    await waitFor(() => expect(de('cardapio_online')).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('banner').textContent).toContain('Loja fechada agora'));
    expect(screen.getByRole('alert').textContent).toBe('Loja fechada agora');
  });
});

describe('acompanhar o pedido online', () => {
  const status = (parcial: Record<string, unknown>) => () => ({
    numero: 7, status: 'novo', tipo: 'entrega', motivo: null, itens: [{ produtoId: 'cola', quantidade: 2, precoVistoCentavos: 600 }],
    totalVistoCentavos: 1200, taxaCentavos: 500, pagamento: { forma: 'cartao', trocoParaCentavos: null }, ...parcial,
  });

  it('a URL #p=<codigo> abre o acompanhamento e consulta a cada 10 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    location.hash = `#p=${CODIGO}`;
    let atual = 'em_preparo';
    const f = montarFetch({ status: () => status({ status: atual })() });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText('Em preparo', { selector: '[role="status"]' })).toBeTruthy();
    expect(screen.getByText('2x Coca-Cola')).toBeTruthy();
    expect(screen.getByText('Pagamento: Cartão (na maquininha)')).toBeTruthy();
    atual = 'em_entrega';
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await screen.findByText('Saiu para entrega', { selector: '[role="status"]' })).toBeTruthy();
    expect(f.de('status_pedido')).toHaveLength(2);
  });

  it.each([
    ['novo', 'entrega', 'Pedido 7 recebido'], ['recebido', 'retirada', 'Pedido 7 recebido'],
    ['em_entrega', 'retirada', 'Pronto: retire na loja'], ['finalizado', 'entrega', 'Entregue'], ['finalizado', 'retirada', 'Retirado'],
    ['cancelado', 'entrega', 'Cancelado'],
  ])('status %s na %s: "%s"', async (s, tipo, texto) => {
    location.hash = `#p=${CODIGO}`;
    const f = montarFetch({ status: status({ status: s, tipo }) });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText(texto, { selector: '[role="status"]' })).toBeTruthy();
  });

  it('acompanhando o pedido, não busca o cardápio de novo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    location.hash = `#p=${CODIGO}`;
    const f = montarFetch({ status: status({ status: 'em_preparo' }) });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText('Em preparo', { selector: '[role="status"]' })).toBeTruthy();
    const antes = f.de('cardapio_online').length;
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(f.de('cardapio_online')).toHaveLength(antes);
  });

  it('recusado: "A loja não conseguiu aceitar: <motivo>"', async () => {
    location.hash = `#p=${CODIGO}`;
    const f = montarFetch({ status: status({ status: 'recusado', motivo: 'Batata acabou' }) });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText('A loja não conseguiu aceitar: Batata acabou', { selector: '[role="status"]' })).toBeTruthy();
  });

  it('acompanha mesmo sem o cardápio (os itens ficam "Item")', async () => {
    location.hash = `#p=${CODIGO}`;
    const f = montarFetch({ cardapio: () => json(500, {}), status: status({ status: 'em_preparo' }) });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText('Em preparo', { selector: '[role="status"]' })).toBeTruthy();
    expect(screen.getByText('2x Item')).toBeTruthy();
  });

  it('código estragado no # abre o cardápio, sem acompanhamento', async () => {
    location.hash = '#p=%E0%A4%A';
    const f = await abrir();
    expect(screen.getByRole('button', { name: 'Adicionar Coca-Cola' })).toBeTruthy();
    expect(f.de('status_pedido')).toHaveLength(0);
  });

  it('código que não existe: "Pedido não encontrado"', async () => {
    location.hash = '#p=errado';
    const f = montarFetch({ status: () => null });
    render(<AppOnline buscar={f.buscar} />);
    expect(await screen.findByText('Pedido não encontrado')).toBeTruthy();
  });
});

describe('visitas', () => {
  it('conta uma vez por dia, com o id aleatório guardado e "direto" sem ?de=', async () => {
    const a = await abrir();
    await waitFor(() => expect(a.de('contar_visita')).toHaveLength(1));
    const c = a.de('contar_visita')[0]!.corpo;
    expect(c).toMatchObject({ p_loja: 'loja-1', p_de: 'direto' });
    expect(c.p_visitante).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    cleanup();
    const b = await abrir();
    await new Promise((r) => setTimeout(r, 20));
    expect(b.de('contar_visita')).toHaveLength(0);
  });

  it('o dia só fica marcado quando a nuvem contou', async () => {
    const a = await abrir({ visita: () => json(500, { message: 'erro' }) });
    await waitFor(() => expect(a.de('contar_visita')).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    cleanup();
    const b = await abrir();
    await waitFor(() => expect(b.de('contar_visita')).toHaveLength(1));
    expect(b.de('contar_visita')[0]!.corpo.p_visitante).toBe(a.de('contar_visita')[0]!.corpo.p_visitante);
  });

  it('?de=instagram manda "instagram"', async () => {
    history.replaceState(null, '', '/?de=instagram');
    const a = await abrir();
    await waitFor(() => expect(a.de('contar_visita')).toHaveLength(1));
    expect(a.de('contar_visita')[0]!.corpo.p_de).toBe('instagram');
  });
});
