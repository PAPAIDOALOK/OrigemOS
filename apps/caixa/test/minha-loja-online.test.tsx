// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { configPadrao, type ConfigMinhaLoja } from '@origem/core';
import type { ItemCatalogoBalcao, MinhaLojaDados } from '../src/shared/api';
import { MinhaLoja } from '../src/renderer/src/telas/minhaLoja/MinhaLoja';
import { comTopo } from './topo-de-teste';

// o jsdom não tem layout: o Leaflet vira um falso que só guarda o que a tela pediu
const mapa = vi.hoisted(() => ({
  criados: 0, removidos: 0, tile: {} as Record<string, () => void>, clique: null as null | ((e: { latlng: { lat: number; lng: number } }) => void),
  pino: null as null | { lat: number; lng: number }, raioM: 0,
}));
vi.mock('leaflet', () => {
  const m = {
    on: (e: string, f: never) => { if (e === 'click') mapa.clique = f; return m; },
    remove: () => { mapa.removidos += 1; },
    fitBounds: () => m,
  };
  const marcador = {
    on: () => marcador, addTo: () => marcador, remove: () => { mapa.pino = null; },
    setLatLng: (p: [number, number]) => { mapa.pino = { lat: p[0], lng: p[1] }; return marcador; }, getLatLng: () => mapa.pino,
  };
  const circulo = {
    addTo: () => circulo, remove: () => {}, setLatLng: () => circulo, setRadius: (r: number) => { mapa.raioM = r; return circulo; }, getBounds: () => ({}),
  };
  const tiles = { on: (e: string, f: () => void) => { mapa.tile[e] = f; return tiles; }, addTo: () => tiles };
  return {
    default: {
      map: () => { mapa.criados += 1; return m; },
      tileLayer: () => tiles,
      divIcon: () => ({}),
      marker: (p: [number, number]) => { mapa.pino = { lat: p[0], lng: p[1] }; return marcador; },
      circle: (_p: unknown, o: { radius: number }) => { mapa.raioM = o.radius; return circulo; },
    },
  };
});

const definirOnline = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });
beforeEach(() => { mapa.criados = 0; mapa.removidos = 0; mapa.tile = {}; mapa.clique = null; mapa.pino = null; mapa.raioM = 0; definirOnline(true); });
afterEach(() => cleanup());

const ligada = (parcial: Partial<ConfigMinhaLoja['online']> = {}): ConfigMinhaLoja => {
  const c = configPadrao();
  c.lojaOnlineLigada = true;
  c.online = { ...c.online, ...parcial };
  return c;
};
const dadosBase = (config: ConfigMinhaLoja = ligada()): MinhaLojaDados => ({
  config, status: { aberto: true, texto: 'Balcão aberto · hoje 24 horas' }, endereco: 'http://192.168.0.10:5000', urlBalcao: 'http://192.168.0.10:5000/cardapio/',
  qrBalcao: 'data:image/png;base64,BALCAO', qrWifi: null, enderecoMudou: false,
});
const item = (over: Partial<ItemCatalogoBalcao>): ItemCatalogoBalcao => ({
  produtoId: 'p1', nome: 'Batata Frita', categoria: 'PORÇÕES', precoCentavos: 4500, codigo: '789', porPeso: false, esgotado: false, noBalcao: true, noOnline: true, temFoto: false, ...over,
});

function instalar(over: Record<string, unknown> = {}, dados: MinhaLojaDados = dadosBase()) {
  const api = {
    minhaLoja: vi.fn(async () => dados),
    configurarMinhaLoja: vi.fn(async (_c: { configId: string; parcial: unknown }, _pin?: string) => dados.config),
    catalogoBalcao: vi.fn(async () => [item({}), item({ produtoId: 'p2', nome: 'Picanha', porPeso: true, codigo: null }), item({ produtoId: 'p3', nome: 'Chopp', categoria: 'BEBIDAS', noOnline: false })]),
    definirVisibilidade: vi.fn(async (_v: Record<string, unknown>) => {}),
    desempenhoBalcao: vi.fn(async () => ({ pedidos: 0, retirados: 0, faturamentoCentavos: 0, ticketCentavos: null, porDia: [], mesas: { pedidos: 0, centavos: 0 } })),
    qrsDasMesas: vi.fn(async () => []),
    relatorioPeriodo: vi.fn(async () => ({ chave: 'ultimos_7', de: '2026-12-03T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z', diaDe: '2026-12-03', diaAte: '2026-12-09' })),
    pedidosBalcaoAbertos: vi.fn(async () => 0),
    localizarEndereco: vi.fn(async (_t: string) => ({ lat: -23.5, lng: -46.6, rotulo: 'Rua A, São Paulo' })),
    nuvemEstado: vi.fn(async () => ({ conectado: false, publicadoEm: null, ultimoPedidoEm: null, erro: null, site: null, siteDesatualizado: false })),
    visitasOnline: vi.fn(async () => ({ total: 0, porOrigem: [] })),
    desempenhoOnline: vi.fn(async () => ({ pedidos: 0, faturamentoCentavos: 0, ticketMedioCentavos: 0, porDia: [], maisVendidos: [], clientesQueVoltaram: 0 })),
    pedidosOnline: vi.fn(async () => []),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const abrirOnline = async (aoAbrirModulo = vi.fn()) => {
  render(comTopo(<MinhaLoja aoAbrirModulo={aoAbrirModulo} />));
  const user = userEvent.setup();
  await user.click(await screen.findByRole('tab', { name: 'Loja online' }));
  await screen.findByText('Mande este QR e o cliente recebe em casa');
  return { user, aoAbrirModulo };
};
const abrirTaxa = async (aoAbrirModulo = vi.fn()) => {
  const r = await abrirOnline(aoAbrirModulo);
  await r.user.click(screen.getByRole('button', { name: /Taxa e área de entrega/ }));
  await screen.findByText('Quanto o cliente paga pela entrega');
  return r;
};
const dialogo = () => screen.getByRole('dialog');

describe('Loja online: textos e vazios literais do print', () => {
  it('topo, cartões, desempenho, quadros vazios e catálogo', async () => {
    instalar();
    await abrirOnline();
    for (const t of ['LOJA ONLINE · ORIGEM PORÇÕES', 'Mande este QR e o cliente recebe em casa',
      'Na sacola, no cartão que vai junto do pedido, na porta e no story. Quem aponta a câmera vê o seu catálogo com preço online e pede com entrega.',
      'Conecte à nuvem para pôr a loja no ar', 'Cadastrar entregadores', 'Mostrar esgotados', 'Pedido mínimo', 'Sem mínimo · qualquer valor entra',
      'Taxa e área de entrega', 'Taxa ainda não definida',
      'Desempenho online', 'quem entrou, quem comprou, quanto deixou', 'VISITAS', 'PEDIDOS', 'FATURAMENTO ONLINE', 'TICKET MÉDIO', 'CONVERSÃO', 'CLIENTES QUE VOLTARAM',
      'sessões no período', 'sem os cancelados', 'em breve', 'por pedido online', 'pedidos por visita', 'compraram 2 vezes ou mais',
      'Pedido feito pelo cartaz do balcão não entra nestes números: ele aparece em Catálogo › Catálogo do balcão.',
      'Mais vendidos online', 'Vistos, mas não comprados', 'oportunidade de promoção', 'De onde vieram', 'sessões, sem identificar ninguém',
      'Nenhuma venda online no período.', 'Nenhum clique sem compra no período.', 'Sem visitas no período. Mande o link.',
      'Pedidos online', 'todo o histórico da vitrine', 'Nenhum pedido online ainda. Quando alguém comprar pela vitrine, aparece aqui.',
      'Catálogo da loja online']) {
      expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    }
    expect(await screen.findByText('1 de 3 produto(s) · espelho do balcão: tire do ar o que não quer mostrar')).toBeTruthy();
    for (const b of ['Últimos 7 dias', 'Criar promoção', 'Agrupar unidade e pacote', 'Todos']) expect(screen.getAllByText(b).length).toBeGreaterThan(0);
    expect(screen.getByPlaceholderText('Buscar por nome ou código de barras...')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Mostrar esgotados' }).getAttribute('aria-checked')).toBe('true');
  });

  it('Cadastrar entregadores abre a Equipe e Criar promoção abre Promoções', async () => {
    instalar();
    const { user, aoAbrirModulo } = await abrirOnline();
    await user.click(screen.getByRole('button', { name: /Cadastrar entregadores/ }));
    expect(aoAbrirModulo).toHaveBeenLastCalledWith('equipe');
    await user.click(screen.getByRole('button', { name: /Criar promoção/ }));
    expect(aoAbrirModulo).toHaveBeenLastCalledWith('promocoes');
  });

  it('Mostrar esgotados grava só o campo do online', async () => {
    const api = instalar();
    const { user } = await abrirOnline();
    await user.click(screen.getByRole('switch', { name: 'Mostrar esgotados' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect(api.configurarMinhaLoja.mock.calls[0]![0].parcial).toEqual({ online: { mostrarEsgotados: false } });
  });
});

describe('Loja online: pedido mínimo', () => {
  it('abre o modal do print, grava em centavos e fecha', async () => {
    const api = instalar();
    const { user } = await abrirOnline();
    await user.click(screen.getByRole('button', { name: /Pedido mínimo/ }));
    const d = within(dialogo());
    expect(d.getByText('O valor mínimo em produtos para a loja online aceitar um pedido com entrega. A taxa de entrega não conta, e retirada na loja não tem mínimo.')).toBeTruthy();
    expect(d.getByText('Valor mínimo em produtos')).toBeTruthy();
    expect(d.getByText('Zerado: qualquer valor entra.')).toBeTruthy();
    const campo = d.getByLabelText('Valor mínimo em produtos') as HTMLInputElement;
    expect(campo.value).toBe('0,00');
    await user.clear(campo);
    await user.type(campo, '12,50');
    await user.click(d.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect(api.configurarMinhaLoja.mock.calls[0]![0].parcial).toEqual({ online: { pedidoMinimoCentavos: 1250 } });
    expect(api.configurarMinhaLoja.mock.calls[0]![1]).toBeUndefined(); // o operador basta
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('Fechar não grava e valor inválido avisa', async () => {
    const api = instalar();
    const { user } = await abrirOnline();
    await user.click(screen.getByRole('button', { name: /Pedido mínimo/ }));
    const campo = within(dialogo()).getByLabelText('Valor mínimo em produtos');
    await user.clear(campo);
    await user.type(campo, 'abc');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Informe um valor válido')).toBeTruthy();
    await user.click(within(dialogo()).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.configurarMinhaLoja).not.toHaveBeenCalled();
  });

  it('mostra o mínimo gravado no cartão', async () => {
    instalar({}, dadosBase(ligada({ pedidoMinimoCentavos: 2500 })));
    await abrirOnline();
    expect(screen.getByText('Mínimo R$ 25,00 em produtos')).toBeTruthy();
  });
});

describe('Loja online: catálogo "no ar"', () => {
  it('o interruptor grava `online`, sem tocar no balcão', async () => {
    const api = instalar();
    const { user } = await abrirOnline();
    const botao = await screen.findByRole('switch', { name: 'No ar: Batata Frita' });
    expect(botao.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'No ar: Chopp' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('Vendido por peso: só no caixa')).toBeTruthy();
    await user.click(botao);
    await waitFor(() => expect(api.definirVisibilidade).toHaveBeenCalledTimes(1));
    const v = api.definirVisibilidade.mock.calls[0]![0];
    expect(v).toMatchObject({ produtoId: 'p1', online: false });
    expect(v).not.toHaveProperty('balcao');
    await user.click(screen.getByRole('switch', { name: 'No ar: Chopp' }));
    await waitFor(() => expect(api.definirVisibilidade).toHaveBeenCalledTimes(2));
    expect(api.definirVisibilidade.mock.calls[1]![0]).toMatchObject({ produtoId: 'p3', online: true });
  });

  it('a busca e o filtro de categoria; sem produto mostra o vazio do print', async () => {
    instalar();
    const { user } = await abrirOnline();
    await screen.findByText('Batata Frita');
    await user.type(screen.getByPlaceholderText('Buscar por nome ou código de barras...'), 'xyz');
    expect(screen.getByText('Nenhum produto nessa categoria.')).toBeTruthy();
  });
});

describe('Loja online: Agrupar unidade e pacote', () => {
  const lista = [
    item({ produtoId: 'a', nome: 'Batata (1kg)' }), item({ produtoId: 'b', nome: 'Cerveja Lata' }), item({ produtoId: 'c', nome: 'Batata (caixa)' }),
    item({ produtoId: 'd', nome: 'Suco (copo)' }), item({ produtoId: 'e', nome: 'Suco (jarra)' }), item({ produtoId: 'f', nome: 'Água' }),
  ];
  const linhas = () => screen.getAllByRole('listitem').filter((l) => l.className.includes('mloja-produto'));
  const nomes = () => linhas().map((l) => l.querySelector('strong')!.textContent);

  it('desligado (o padrão) mantém a ordem do balcão e não marca grupos', async () => {
    instalar({ catalogoBalcao: vi.fn(async () => lista) });
    await abrirOnline();
    await screen.findByText('Batata (1kg)');
    expect(screen.getByRole('switch', { name: 'Agrupar unidade e pacote' }).getAttribute('aria-checked')).toBe('false');
    expect(nomes()).toEqual(['Batata (1kg)', 'Cerveja Lata', 'Batata (caixa)', 'Suco (copo)', 'Suco (jarra)', 'Água']);
    expect(linhas().some((l) => l.hasAttribute('data-variacao'))).toBe(false);
  });

  it('ligado agrupa só os vizinhos de mesmo nome-base e não muda a ordem', async () => {
    instalar({ catalogoBalcao: vi.fn(async () => lista) });
    const { user } = await abrirOnline();
    await screen.findByText('Batata (1kg)');
    await user.click(screen.getByRole('switch', { name: 'Agrupar unidade e pacote' }));
    expect(nomes()).toEqual(['Batata (1kg)', 'Cerveja Lata', 'Batata (caixa)', 'Suco (copo)', 'Suco (jarra)', 'Água']);
    expect(linhas().map((l) => l.hasAttribute('data-variacao'))).toEqual([false, false, false, false, true, false]);
  });
});

describe('Taxa e área de entrega', () => {
  it('abre como página (sem as pílulas), com os textos do print e o aviso amarelo', async () => {
    instalar();
    await abrirTaxa();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Taxa e área de entrega');
    expect(screen.queryByRole('tab')).toBeNull();
    for (const t of ['Quanto o cliente paga pela entrega', 'Até onde a loja entrega', 'Raio de entrega', 'Pino da loja', 'Centro da cobertura',
      'É dele que sai a distância de cada pedido: a taxa, o limite e a previsão de chegada.',
      'Mostrar as taxas e o mapa na loja online', 'O cliente vê a tabela e os círculos antes de pedir.',
      'Zerado: a loja online entrega de graça dentro da área.',
      'Nenhum centro definido ainda. Use o endereço da loja, ou toque em Mover o pino.', 'Tudo salvo']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    const aviso = screen.getByRole('alert');
    expect(aviso.textContent).toContain('Você ainda não definiu a taxa de entrega.');
    expect(aviso.textContent).toContain('Hoje o cliente da loja online vê frete grátis. Diga quanto cobrar logo abaixo, por faixa de km ou fixa + por km.');
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(false); // a taxa ainda não foi definida: dá para definir zerada
    expect(mapa.criados).toBe(1);
  });

  it('troca Por faixa de km e Fixa + por km; Alterações não salvas aparece e some ao voltar ao salvo', async () => {
    instalar();
    const { user } = await abrirTaxa();
    expect(screen.getByRole('button', { name: 'Por faixa de km', pressed: true })).toBeTruthy();
    expect(screen.queryByLabelText('Taxa fixa')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Fixa + por km' }));
    expect(screen.getByRole('button', { name: 'Fixa + por km', pressed: true })).toBeTruthy();
    expect(screen.getByLabelText('Taxa fixa')).toBeTruthy();
    expect(screen.getByLabelText('Por km')).toBeTruthy();
    expect(screen.getByText('Alterações não salvas')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Por faixa de km' }));
    expect(screen.getByText('Tudo salvo')).toBeTruthy();
  });

  it('o raio muda pelo número e pela barra e vai para o círculo do mapa', async () => {
    instalar();
    const { user } = await abrirTaxa();
    expect(screen.getByText('5 km')).toBeTruthy();
    expect(mapa.raioM).toBe(0); // sem pino não há círculo
    const numero = screen.getByLabelText('Raio de entrega em km');
    await user.clear(numero);
    await user.type(numero, '3');
    expect(screen.getByText('3 km')).toBeTruthy();
    expect(screen.getByText('Alterações não salvas')).toBeTruthy();
    const barra = screen.getByLabelText('Raio de entrega (barra)') as HTMLInputElement;
    expect(barra.value).toBe('3');
    await user.click(screen.getByRole('button', { name: 'Usar o endereço' })); // sem texto: pede o endereço
    expect(await screen.findByText('Informe o endereço ou o CEP da loja')).toBeTruthy();
    await user.type(screen.getByLabelText('Endereço ou CEP da loja'), 'Rua A, 10');
    await user.click(screen.getByRole('button', { name: 'Usar o endereço' }));
    await waitFor(() => expect(mapa.raioM).toBe(3000));
  });

  it('Salvar pede o PIN do gerente e grava a entrega inteira, com a taxa definida', async () => {
    const api = instalar();
    const { user } = await abrirTaxa();
    await user.click(screen.getByRole('button', { name: 'Fixa + por km' }));
    await user.clear(screen.getByLabelText('Taxa fixa'));
    await user.type(screen.getByLabelText('Taxa fixa'), '5');
    await user.clear(screen.getByLabelText('Por km'));
    await user.type(screen.getByLabelText('Por km'), '1,50');
    await user.click(screen.getByRole('switch', { name: 'Mostrar as taxas e o mapa na loja online' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(within(dialogo()).getByText('PIN do gerente')).toBeTruthy();
    expect(api.configurarMinhaLoja).not.toHaveBeenCalled();
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '9999');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    const [c, pin] = api.configurarMinhaLoja.mock.calls[0]!;
    expect(pin).toBe('9999');
    expect(c.parcial).toEqual({ online: { entrega: {
      modo: 'fixa_km', faixas: [], fixaCentavos: 500, porKmCentavos: 150, mostrarNaLojaOnline: true, raioKm: 5, pino: null, taxaDefinida: true,
    } } });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Tudo salvo')).toBeTruthy();
    expect(screen.queryByText(/Você ainda não definiu a taxa de entrega/)).toBeNull(); // o aviso amarelo some
    expect(screen.getByRole('button', { name: 'Salvar' }).hasAttribute('disabled')).toBe(true);
  });

  it('PIN errado mostra o erro e não marca como salvo', async () => {
    const api = instalar({ configurarMinhaLoja: vi.fn(async () => { throw new Error('PIN inválido'); }) });
    const { user } = await abrirTaxa();
    await user.click(screen.getByRole('button', { name: 'Fixa + por km' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '1');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialogo()).findByText('PIN inválido')).toBeTruthy();
    expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Alterações não salvas')).toBeTruthy();
  });

  it('as faixas: adiciona, confere a ordem e grava a lista', async () => {
    const api = instalar();
    const { user } = await abrirTaxa();
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa' }));
    const ate1 = screen.getByLabelText('Faixa 1: até quantos km');
    await user.clear(ate1); await user.type(ate1, '3');
    await user.type(screen.getByLabelText('Faixa 1: valor'), '4');
    await user.clear(screen.getByLabelText('Faixa 2: até quantos km')); await user.type(screen.getByLabelText('Faixa 2: até quantos km'), '2');
    await user.type(screen.getByLabelText('Faixa 2: valor'), '6');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Confira as faixas: cada uma vai até um km maior que a anterior')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.clear(screen.getByLabelText('Faixa 2: até quantos km')); await user.type(screen.getByLabelText('Faixa 2: até quantos km'), '5,5');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '1234');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect((api.configurarMinhaLoja.mock.calls[0]![0].parcial as { online: { entrega: { faixas: unknown } } }).online.entrega.faixas)
      .toEqual([{ ateKm: 3, taxaCentavos: 400 }, { ateKm: 5.5, taxaCentavos: 600 }]);
  });

  it('o endereço vira pino pelo serviço e vai junto ao salvar; sem achar, avisa', async () => {
    const api = instalar();
    const { user } = await abrirTaxa();
    await user.type(screen.getByLabelText('Endereço ou CEP da loja'), '01310-100');
    await user.click(screen.getByRole('button', { name: 'Usar o endereço' }));
    await waitFor(() => expect(api.localizarEndereco).toHaveBeenCalledWith('01310-100'));
    expect(await screen.findByText('Centro em -23.50000, -46.60000')).toBeTruthy();
    expect(mapa.pino).toEqual({ lat: -23.5, lng: -46.6 });
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '1');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect((api.configurarMinhaLoja.mock.calls[0]![0].parcial as { online: { entrega: { pino: unknown } } }).online.entrega.pino).toEqual({ lat: -23.5, lng: -46.6 });
  });

  it('endereço que não existe pede para mover o pino; falha de rede mostra o erro', async () => {
    const api = instalar({ localizarEndereco: vi.fn(async () => null) });
    const { user } = await abrirTaxa();
    await user.type(screen.getByLabelText('Endereço ou CEP da loja'), 'Lugar nenhum');
    await user.click(screen.getByRole('button', { name: 'Usar o endereço' }));
    expect(await screen.findByText(/Não achei esse endereço/)).toBeTruthy();
    api.localizarEndereco.mockRejectedValueOnce(new Error('Sem internet: preencha o endereço à mão'));
    await user.click(screen.getByRole('button', { name: 'Usar o endereço' }));
    expect(await screen.findByText('Sem internet: preencha o endereço à mão')).toBeTruthy();
  });

  it('Mover o pino: o próximo toque no mapa põe o pino ali', async () => {
    instalar();
    const { user } = await abrirTaxa();
    await user.click(screen.getByRole('button', { name: 'Mover o pino' }));
    expect(screen.getByText('Toque no mapa onde fica a loja (ou arraste o pino).')).toBeTruthy();
    mapa.clique!({ latlng: { lat: -22.9, lng: -43.2 } });
    expect(await screen.findByText('Centro em -22.90000, -43.20000')).toBeTruthy();
    expect(screen.getByText('Alterações não salvas')).toBeTruthy();
  });

  it('sem internet, ou com os mapas falhando, mostra "O mapa precisa de internet"', async () => {
    definirOnline(false);
    instalar();
    const a = await abrirTaxa();
    expect(screen.getByText('O mapa precisa de internet')).toBeTruthy();
    cleanup();
    definirOnline(true);
    instalar();
    await abrirTaxa();
    expect(screen.queryByText('O mapa precisa de internet')).toBeNull();
    const { act } = await import('@testing-library/react');
    act(() => { mapa.tile.tileerror!(); });
    expect(screen.getByText('O mapa precisa de internet')).toBeTruthy();
    act(() => { mapa.tile.tileload!(); });
    expect(screen.queryByText('O mapa precisa de internet')).toBeNull();
    void a;
  });

  it('o "‹" do topo e o Voltar do rodapé levam de volta à aba Loja online', async () => {
    instalar();
    const { user } = await abrirTaxa();
    const [topo, rodape] = screen.getAllByRole('button', { name: 'Voltar' });
    expect(topo!.textContent).toBe('‹');
    await user.click(topo!);
    await screen.findByText('Mande este QR e o cliente recebe em casa');
    expect(screen.getByRole('tab', { name: 'Loja online' }).getAttribute('aria-selected')).toBe('true');
    await user.click(screen.getByRole('button', { name: /Taxa e área de entrega/ }));
    await screen.findByText('Quanto o cliente paga pela entrega');
    await user.click(screen.getAllByRole('button', { name: 'Voltar' })[1]!);
    await screen.findByText('Mande este QR e o cliente recebe em casa');
    void rodape;
  });
});
