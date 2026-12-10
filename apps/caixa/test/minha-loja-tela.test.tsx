// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { configPadrao, type ConfigMinhaLoja, type DesempenhoBalcao, type PeriodoEscolhido, type PeriodoRelatorio } from '@origem/core';
import type { ItemCatalogoBalcao, MinhaLojaDados, QrMesa } from '../src/shared/api';
import { MinhaLoja } from '../src/renderer/src/telas/minhaLoja/MinhaLoja';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const ULTIMOS_7: PeriodoRelatorio = { chave: 'ultimos_7', de: '2026-12-03T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z', diaDe: '2026-12-03', diaAte: '2026-12-09' };
const periodoDe = (p: PeriodoEscolhido): PeriodoRelatorio => (p === 'ultimos_7' ? ULTIMOS_7 : { ...ULTIMOS_7, chave: 'hoje' });
const DIAS = ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09'];
const SEM_PEDIDOS: DesempenhoBalcao = {
  pedidos: 0, retirados: 0, faturamentoCentavos: 0, ticketCentavos: null, porDia: DIAS.map((dia) => ({ dia, pedidos: 0, centavos: 0 })),
  mesas: { pedidos: 0, centavos: 0 },
};
const COM_PEDIDOS: DesempenhoBalcao = {
  pedidos: 3, retirados: 2, faturamentoCentavos: 9000, ticketCentavos: 4500,
  porDia: DIAS.map((dia, k) => ({ dia, pedidos: k === 6 ? 3 : 0, centavos: k === 6 ? 9000 : 0 })), mesas: { pedidos: 2, centavos: 5000 },
};

const URL = 'http://192.168.0.10:5000/cardapio/';
const dadosBase = (config: ConfigMinhaLoja = configPadrao(), over: Partial<MinhaLojaDados> = {}): MinhaLojaDados => ({
  config, status: { aberto: true, texto: 'Balcão aberto · hoje 24 horas' }, endereco: 'http://192.168.0.10:5000', urlBalcao: URL,
  qrBalcao: 'data:image/png;base64,BALCAO', qrWifi: config.balcao.wifi ? 'data:image/png;base64,WIFI' : null, enderecoMudou: false, ...over,
});
const MESAS: QrMesa[] = [1, 2].map((n) => ({ mesaId: `m${n}`, nome: `Mesa ${n}`, url: `${URL}?m=tok${n}`, qrDataUrl: `data:image/png;base64,M${n}` }));
const item = (over: Partial<ItemCatalogoBalcao>): ItemCatalogoBalcao => ({
  produtoId: 'p1', nome: 'Batata Frita', categoria: 'PORÇÕES', precoCentavos: 4500, codigo: '789', porPeso: false, esgotado: false, noBalcao: true, noOnline: true, temFoto: false, ...over,
});

function instalar(over: Record<string, unknown> = {}, dados: MinhaLojaDados = dadosBase()) {
  const api = {
    minhaLoja: vi.fn(async () => dados),
    configurarMinhaLoja: vi.fn(async (_c: { configId: string; parcial: unknown }, _pin?: string) => dados.config),
    qrsDasMesas: vi.fn(async () => MESAS),
    trocarQrsDasMesas: vi.fn(async (_id: string, _pin: string) => {}),
    catalogoBalcao: vi.fn(async () => [item({}), item({ produtoId: 'p2', nome: 'Picanha', porPeso: true, codigo: null })]),
    definirVisibilidade: vi.fn(async (_v: Record<string, unknown>) => {}),
    desempenhoBalcao: vi.fn(async (_p: PeriodoEscolhido) => SEM_PEDIDOS),
    relatorioPeriodo: vi.fn(async (p: PeriodoEscolhido) => periodoDe(p)),
    pedidosBalcaoAbertos: vi.fn(async () => 0),
    abrirCardapioBalcao: vi.fn(async () => {}),
    imprimirCartaz: vi.fn(async () => 'C:/cartaz.pdf'),
    imprimirQrsDasMesas: vi.fn(async () => 'C:/mesas.pdf'),
    baixarCartaz: vi.fn(async () => 'C:/cartaz.png'),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const abrir = async () => { render(comTopo(<MinhaLoja />)); await screen.findByText('SEU QR DO BALCÃO'); };
const dialogo = () => screen.getByRole('dialog');

describe('Minha loja: textos literais do print', () => {
  it('pílulas, interruptor, bloco do QR, status, botões, desempenho e rodapé', async () => {
    instalar();
    await abrir();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Balcão', 'Categorias', 'Galeria de imagens']);
    expect(screen.getByRole('tab', { name: 'Balcão' }).getAttribute('aria-selected')).toBe('true');
    const ativar = screen.getByRole('switch', { name: 'Ativar loja online' });
    expect(ativar.getAttribute('aria-checked')).toBe('false');
    for (const t of ['SEU QR DO BALCÃO', 'Mostre este QR e o cliente pede do celular',
      'Imprima e deixe no balcão, na mesa ou na vitrine. Quem aponta a câmera vê o seu catálogo com preço de balcão e retira na hora.',
      URL, 'Balcão aberto · hoje 24 horas', 'horário do balcão ›', 'Aponte a câmera e peça aqui no balcão',
      'Desempenho do balcão', 'quem escaneou o cartaz e pediu', 'Catálogo do balcão', 'QR das mesas']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    for (const b of ['Imprimir o cartaz', 'WhatsApp', 'Baixar', 'Personalizar', 'copiar', 'abrir', 'Imprimir os QRs das mesas', 'Trocar os QRs']) {
      expect(screen.getByRole('button', { name: b })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Últimos 7 dias' })).toBeTruthy();
    expect(screen.getByText('Quantas pessoas escanearam o cartaz sem pedir ainda não é contado. Pedido com entrega aparece em Pedidos & Delivery › Loja online.')).toBeTruthy();
    expect(screen.queryByText('O endereço do caixa mudou. Imprima o cartaz e os QRs das mesas de novo.')).toBeNull();
  });

  it('copiar põe o endereço na área de transferência e abrir chama o navegador', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'copiar' }));
    expect(await navigator.clipboard.readText()).toBe(URL);
    expect(await screen.findByText('Endereço copiado')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'abrir' }));
    expect(api.abrirCardapioBalcao).toHaveBeenCalledTimes(1);
  });

  it('o endereço que mudou mostra o aviso', async () => {
    instalar({}, dadosBase(configPadrao(), { enderecoMudou: true }));
    await abrir();
    expect((await screen.findByRole('alert')).textContent).toContain('O endereço do caixa mudou. Imprima o cartaz e os QRs das mesas de novo.');
  });

  it('o balcão fechado mostra o texto do horário', async () => {
    instalar({}, dadosBase(configPadrao(), { status: { aberto: false, texto: 'Balcão fechado agora' } }));
    await abrir();
    expect(screen.getByText('Balcão fechado agora')).toBeTruthy();
  });
});

describe('o cartaz', () => {
  const qrsDaPrevia = () => within(screen.getByRole('group', { name: 'Prévia do cartaz' })).getAllByRole('img').filter((i) => i.tagName === 'IMG');
  it('a prévia tem um QR sem Wi-Fi e dois com Wi-Fi', async () => {
    instalar();
    await abrir();
    expect(qrsDaPrevia().map((i) => i.getAttribute('alt'))).toEqual(['QR do cardápio do balcão']);
    cleanup();
    const config = { ...configPadrao(), balcao: { ...configPadrao().balcao, wifi: { rede: 'Casa', senha: 'abc' } } };
    instalar({}, dadosBase(config));
    await abrir();
    expect(qrsDaPrevia().map((i) => i.getAttribute('alt'))).toEqual(['QR do Wi-Fi', 'QR do cardápio do balcão']);
    expect(screen.getByText('1. Conecte no Wi-Fi')).toBeTruthy();
    expect(screen.getByText('2. Peça aqui')).toBeTruthy();
  });

  it('Imprimir o cartaz e Baixar chamam o main e mostram onde salvou; a aba é lida de novo', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'Imprimir o cartaz' }));
    expect(await screen.findByText('Cartaz salvo em C:/cartaz.pdf')).toBeTruthy();
    expect(api.imprimirCartaz).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.minhaLoja.mock.calls.length).toBeGreaterThanOrEqual(2));
    await user.click(screen.getByRole('button', { name: 'Baixar' }));
    expect(await screen.findByText('Imagem salva em C:/cartaz.png')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Imprimir os QRs das mesas' }));
    expect(await screen.findByText('QRs das mesas salvos em C:/mesas.pdf')).toBeTruthy();
  });

  it('o WhatsApp mostra o aviso da spec', async () => {
    instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'WhatsApp' }));
    expect(within(dialogo()).getByText('O link só abre no Wi-Fi da loja. Para mandar pelo WhatsApp, ligue a loja online (próxima etapa).')).toBeTruthy();
    await user.click(within(dialogo()).getByRole('button', { name: 'Entendi' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('gerente: horário, Wi-Fi e Trocar os QRs', () => {
  it('Personalizar: título e subtítulo gravam sem PIN', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'Personalizar' }));
    const titulo = within(dialogo()).getByLabelText('Título do cartaz');
    await user.clear(titulo);
    await user.type(titulo, 'Peça aqui');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    const [c, pin] = api.configurarMinhaLoja.mock.calls[0]!;
    expect(c.parcial).toEqual({ balcao: { cartaz: { titulo: 'Peça aqui', subtitulo: 'Aponte a câmera e peça aqui no balcão' } } });
    expect(pin).toBeUndefined();
  });

  it('o Wi-Fi pede o PIN de gerente e manda o PIN junto', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'Personalizar' }));
    await user.type(within(dialogo()).getByLabelText('Nome do Wi-Fi'), 'Casa');
    await user.type(within(dialogo()).getByLabelText('Senha do Wi-Fi'), 'abc123');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    expect(api.configurarMinhaLoja).not.toHaveBeenCalled();
    expect(within(dialogo()).getByText('PIN do gerente')).toBeTruthy();
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '9999');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    const [c, pin] = api.configurarMinhaLoja.mock.calls[0]!;
    expect((c.parcial as { balcao: { wifi: unknown } }).balcao.wifi).toEqual({ rede: 'Casa', senha: 'abc123' });
    expect(pin).toBe('9999');
  });

  it('o horário do balcão pede o PIN de gerente', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'horário do balcão ›' }));
    expect(within(dialogo()).getAllByRole('combobox')).toHaveLength(7);
    await user.selectOptions(within(dialogo()).getByLabelText('Domingo: situação'), 'fechado');
    await user.selectOptions(within(dialogo()).getByLabelText('Sábado: situação'), 'horario');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    expect(api.configurarMinhaLoja).not.toHaveBeenCalled();
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '9999');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    const [c, pin] = api.configurarMinhaLoja.mock.calls[0]!;
    const horario = (c.parcial as { balcao: { horario: Record<string, { modo: string }> } }).balcao.horario;
    expect(horario['0']!.modo).toBe('fechado');
    expect(horario['6']!.modo).toBe('horario');
    expect(pin).toBe('9999');
  });

  it('Trocar os QRs pede o PIN e só troca depois dele; mostra os QRs das mesas', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    expect(await screen.findByAltText('QR da Mesa 2')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Trocar os QRs' }));
    expect(api.trocarQrsDasMesas).not.toHaveBeenCalled();
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '9999');
    await user.click(within(dialogo()).getByRole('button', { name: 'Trocar os QRs' }));
    await waitFor(() => expect(api.trocarQrsDasMesas).toHaveBeenCalledTimes(1));
    expect(api.trocarQrsDasMesas.mock.calls[0]![1]).toBe('9999');
    expect(await screen.findByText('QRs trocados. Imprima os QRs das mesas de novo.')).toBeTruthy();
    expect(api.qrsDasMesas.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('um PIN que não é de gerente mostra o erro e mantém o diálogo', async () => {
    instalar({ trocarQrsDasMesas: vi.fn(async () => { throw new Error('Este PIN não é de gerente'); }) });
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('button', { name: 'Trocar os QRs' }));
    await user.type(within(dialogo()).getByLabelText('PIN do gerente'), '1234');
    await user.click(within(dialogo()).getByRole('button', { name: 'Trocar os QRs' }));
    expect((await within(dialogo()).findByRole('alert')).textContent).toBe('Este PIN não é de gerente');
  });
});

describe('desempenho do balcão', () => {
  it('sem pedido: Últimos 7 dias, 0 retirados, R$ 0,00, — no ticket médio e as datas do gráfico', async () => {
    const api = instalar();
    await abrir();
    expect(await screen.findByText('0 retirados')).toBeTruthy();
    expect(api.desempenhoBalcao).toHaveBeenCalledWith('ultimos_7');
    const cartao = (rotulo: string) => screen.getByText(rotulo).closest('.mloja-card') as HTMLElement;
    expect(within(cartao('PEDIDOS')).getByText('0')).toBeTruthy();
    expect(within(cartao('FATURAMENTO')).getByText('R$ 0,00')).toBeTruthy();
    expect(within(cartao('FATURAMENTO')).getByText('nos últimos 7 dias')).toBeTruthy();
    expect(within(cartao('TICKET MÉDIO')).getByText('—')).toBeTruthy();
    expect(within(cartao('TICKET MÉDIO')).getByText('por pedido do cartaz')).toBeTruthy();
    expect(within(cartao('PEDIDOS NAS MESAS')).getByText('R$ 0,00')).toBeTruthy();
    for (const d of ['03/12', '06/12', '09/12']) expect(screen.getByText(d)).toBeTruthy();
  });

  it('com pedidos: os números e o ticket médio', async () => {
    instalar({ desempenhoBalcao: vi.fn(async () => COM_PEDIDOS) });
    await abrir();
    expect(await screen.findByText('2 retirados')).toBeTruthy();
    const cartao = (rotulo: string) => screen.getByText(rotulo).closest('.mloja-card') as HTMLElement;
    expect(within(cartao('PEDIDOS')).getByText('3')).toBeTruthy();
    expect(within(cartao('FATURAMENTO')).getByText('R$ 90,00')).toBeTruthy();
    expect(within(cartao('TICKET MÉDIO')).getByText('R$ 45,00')).toBeTruthy();
    expect(within(cartao('PEDIDOS NAS MESAS')).getByText('2')).toBeTruthy();
    expect(within(cartao('PEDIDOS NAS MESAS')).getByText('R$ 50,00')).toBeTruthy();
  });
});

describe('catálogo do balcão', () => {
  it('lista os ativos, o interruptor grava a visibilidade e o produto por peso diz que é só no caixa', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    expect(await screen.findByText('Batata Frita')).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar por nome ou código de barras...')).toBeTruthy();
    expect(screen.getByText('Ativos (2)')).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Mostrar esgotados' })).toBeTruthy();
    expect(screen.getByText('Vendido por peso: só no caixa')).toBeTruthy();
    expect(screen.queryByRole('switch', { name: 'No cardápio: Picanha' })).toBeNull();
    const batata = screen.getByRole('switch', { name: 'No cardápio: Batata Frita' });
    expect(batata.getAttribute('aria-checked')).toBe('true');
    await user.click(batata);
    await waitFor(() => expect(api.definirVisibilidade).toHaveBeenCalledTimes(1));
    expect(api.definirVisibilidade.mock.calls[0]![0]).toMatchObject({ produtoId: 'p1', balcao: false });
    expect(screen.getByRole('switch', { name: 'No cardápio: Batata Frita' }).getAttribute('aria-checked')).toBe('false');
  });

  it('a busca acha pelo nome e pelo código de barras; Mostrar esgotados esconde os esgotados', async () => {
    instalar({ catalogoBalcao: vi.fn(async () => [item({}), item({ produtoId: 'p3', nome: 'Cerveja', codigo: '555', esgotado: true })]) });
    const user = userEvent.setup();
    await abrir();
    await screen.findByText('Cerveja');
    await user.type(screen.getByPlaceholderText('Buscar por nome ou código de barras...'), '555');
    expect(screen.queryByText('Batata Frita')).toBeNull();
    expect(screen.getByText('Cerveja')).toBeTruthy();
    await user.clear(screen.getByPlaceholderText('Buscar por nome ou código de barras...'));
    await user.click(screen.getByRole('switch', { name: 'Mostrar esgotados' }));
    expect(screen.queryByText('Cerveja')).toBeNull();
    expect(screen.getByText('Batata Frita')).toBeTruthy();
  });

  it('Mostrar esgotados do balcão grava só o campo do balcão', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    const chave = await screen.findByRole('switch', { name: 'Mostrar esgotados' });
    expect(chave.getAttribute('aria-checked')).toBe('true');
    await user.click(chave);
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect(api.configurarMinhaLoja.mock.calls[0]![0].parcial).toEqual({ balcao: { mostrarEsgotados: false } });
    expect(screen.getByRole('switch', { name: 'Mostrar esgotados' }).getAttribute('aria-checked')).toBe('false');
  });
});

describe('Ativar loja online', () => {
  it('ligar abre o aviso, grava e mostra a aba Loja online; desligar grava sem aviso', async () => {
    const api = instalar();
    const user = userEvent.setup();
    await abrir();
    await user.click(screen.getByRole('switch', { name: 'Ativar loja online' }));
    expect(within(dialogo()).getByText('A loja online precisa do Origem na internet. Deixe tudo pronto aqui; ela entra no ar na próxima etapa.')).toBeTruthy();
    expect(api.configurarMinhaLoja).not.toHaveBeenCalled();
    api.minhaLoja.mockImplementation(async () => dadosBase({ ...configPadrao(), lojaOnlineLigada: true }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Entendi' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect(api.configurarMinhaLoja.mock.calls[0]![0].parcial).toEqual({ lojaOnlineLigada: true });
    expect(await screen.findByRole('tab', { name: 'Loja online' })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Balcão', 'Loja online', 'Categorias', 'Galeria de imagens']);
    api.minhaLoja.mockImplementation(async () => dadosBase());
    await user.click(screen.getByRole('switch', { name: 'Ativar loja online' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('tab', { name: 'Loja online' })).toBeNull());
  });
});

describe('o menu lateral', () => {
  it('Minha loja mostra "N no balcão" (os pedidos do QR do balcão abertos) e abre a tela', async () => {
    const { App } = await import('../src/renderer/src/App');
    const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
    const api = instalar({
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })), operadorAtual: vi.fn(async () => ana),
      sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []), listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []),
      aPagarPorFornecedor: vi.fn(async () => []), comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
      listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), filaImpressao: vi.fn(async () => []),
      pedidosBalcaoAbertos: vi.fn(async () => 2),
    });
    const user = userEvent.setup();
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Minha loja' });
    await waitFor(() => expect(within(botao).getByText('2 no balcão')).toBeTruthy());
    await user.click(botao);
    expect(await screen.findByText('SEU QR DO BALCÃO')).toBeTruthy();
    expect(api.pedidosBalcaoAbertos).toHaveBeenCalled();
  });
});
