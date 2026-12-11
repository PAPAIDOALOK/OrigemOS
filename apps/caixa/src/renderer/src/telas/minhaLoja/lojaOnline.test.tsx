// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { configPadrao, type PeriodoEscolhido, type PeriodoRelatorio } from '@origem/core';
import type { EstadoDaLojaOnline, MinhaLojaDados } from '../../../../shared/api';
import { NavegacaoProvider } from '../../casca/navegacao';
import { MinhaLoja } from './MinhaLoja';

afterEach(() => cleanup());

const ULTIMOS_7: PeriodoRelatorio = { chave: 'ultimos_7', de: '2026-12-03T03:00:00.000Z', ate: '2026-12-10T03:00:00.000Z', diaDe: '2026-12-03', diaAte: '2026-12-09' };
const SITE = 'https://origem-porcoes.pages.dev';
const SEM_NUVEM: EstadoDaLojaOnline = { conectado: false, publicadoEm: null, ultimoPedidoEm: null, erro: null, site: null, siteDesatualizado: false };
const NO_AR: EstadoDaLojaOnline = {
  conectado: true, publicadoEm: '2026-12-10T17:05:00.000Z', ultimoPedidoEm: '2026-12-10T17:20:00.000Z', erro: null, site: SITE, siteDesatualizado: false,
};
const dados = (): MinhaLojaDados => ({
  config: configPadrao(), status: { aberto: true, texto: 'Balcão aberto · hoje 24 horas' }, endereco: 'http://192.168.0.10:5000', urlBalcao: 'http://192.168.0.10:5000/cardapio/',
  qrBalcao: 'data:image/png;base64,BALCAO', qrWifi: null, enderecoMudou: false,
});
const PEDIDO = { comandaId: 'c1', pedidoNuvemId: 'n1', numero: 7, criadoEm: '2026-12-10T17:30:00.000Z', nome: 'Marina', tipo: 'entrega' as const, totalCentavos: 5200, status: 'em_preparo' as const };

function instalar(over: Record<string, unknown> = {}) {
  const d = dados();
  const api = {
    minhaLoja: vi.fn(async () => d),
    configurarMinhaLoja: vi.fn(async (_c: { configId: string; parcial: unknown }, _pin?: string) => d.config),
    catalogoBalcao: vi.fn(async () => []),
    definirVisibilidade: vi.fn(async () => {}),
    desempenhoBalcao: vi.fn(async () => ({ pedidos: 0, retirados: 0, faturamentoCentavos: 0, ticketCentavos: null, porDia: [], mesas: { pedidos: 0, centavos: 0 } })),
    qrsDasMesas: vi.fn(async () => []),
    relatorioPeriodo: vi.fn(async (_p: PeriodoEscolhido) => ULTIMOS_7),
    pedidosBalcaoAbertos: vi.fn(async () => 0),
    nuvemEstado: vi.fn(async () => SEM_NUVEM),
    conectarNuvem: vi.fn(async (_c: { url: string; anon: string; servico: string }, _pin: string) => 'sem_tabelas' as const),
    conferirNuvem: vi.fn(async () => 'ok' as const),
    sqlDaLojaOnline: vi.fn(async () => 'create table loja_online ();'),
    prepararSite: vi.fn(async (_pin: string) => 'C:/Users/dono/Desktop/site-loja-online' as string | null),
    definirEnderecoSite: vi.fn(async (_u: string, _pin: string) => {}),
    visitasOnline: vi.fn(async (_p: PeriodoEscolhido) => ({ total: 0, porOrigem: [] as { de: string; visitas: number }[] })),
    desempenhoOnline: vi.fn(async (_p: PeriodoEscolhido) => ({ pedidos: 0, faturamentoCentavos: 0, ticketMedioCentavos: 0, porDia: [] as { dia: string; centavos: number }[], maisVendidos: [] as { nome: string; quantidade: number }[], clientesQueVoltaram: 0 })),
    pedidosOnline: vi.fn(async () => [] as (typeof PEDIDO)[]),
    qrDoLink: vi.fn(async (_u: string) => 'data:image/png;base64,QRLOJA'),
    abrirLinkExterno: vi.fn(async (_u: string) => {}),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
async function abrir(aoAbrirPedido = vi.fn()) {
  render(<NavegacaoProvider><MinhaLoja aoAbrirPedido={aoAbrirPedido} /></NavegacaoProvider>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('tab', { name: 'Loja online' }));
  await screen.findByText('Mande este QR e o cliente recebe em casa');
  return { user, aoAbrirPedido };
}
const dialogo = () => screen.getByRole('dialog');
const campo = (nome: string) => within(dialogo()).getByLabelText(nome);

describe('Loja online: ligar e conectar', () => {
  it('sem conexão, o interruptor fica desabilitado e o botão Conectar à nuvem aparece', async () => {
    instalar();
    await abrir();
    expect((screen.getByRole('switch', { name: 'Ligar loja online' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Conecte à nuvem para pôr a loja no ar')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Conectar à nuvem' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copiar link' })).toBeNull();
  });

  it('conectada com o endereço: mostra o link e o QR; Copiar link põe o link no clipboard', async () => {
    const api = instalar({ nuvemEstado: vi.fn(async () => NO_AR) });
    const { user } = await abrir();
    expect(await screen.findByText(SITE)).toBeTruthy();
    expect((await screen.findByAltText('QR da loja online')).getAttribute('src')).toBe('data:image/png;base64,QRLOJA');
    expect(api.qrDoLink).toHaveBeenCalledWith(`${SITE}/?de=qr`);
    expect((screen.getByRole('switch', { name: 'Ligar loja online' }) as HTMLButtonElement).disabled).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(await navigator.clipboard.readText()).toBe(SITE);
    expect(await screen.findByText('Link copiado')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Baixar QR' })).toBeTruthy();
  });

  it('Mandar no WhatsApp abre wa.me com o link, sem número', async () => {
    const api = instalar({ nuvemEstado: vi.fn(async () => NO_AR) });
    const { user } = await abrir();
    await user.click(await screen.findByRole('button', { name: 'Mandar no WhatsApp' }));
    expect(api.abrirLinkExterno).toHaveBeenCalledWith(`https://wa.me/?text=${encodeURIComponent(`${SITE}/?de=whatsapp`)}`);
  });

  it('o estado mostra a hora da publicação e do último pedido, ou o erro em linguagem simples', async () => {
    instalar({ nuvemEstado: vi.fn(async () => NO_AR) });
    await abrir();
    expect(await screen.findByText('Conectado · cardápio publicado às 14:05 · último pedido às 14:20')).toBeTruthy();
    cleanup();
    for (const [erro, texto] of [['sem_internet', 'Sem internet: os pedidos esperam na nuvem'], ['sem_tabelas', 'Falta preparar o banco (passo 3)'],
      ['chave_invalida', 'Chave inválida: confira o passo 2']] as const) {
      instalar({ nuvemEstado: vi.fn(async () => ({ ...NO_AR, erro })) });
      await abrir();
      expect(await screen.findByText(texto)).toBeTruthy();
      cleanup();
    }
  });
});

describe('Conectar à nuvem: o assistente de 4 passos', () => {
  it('passo 2 com uma url inválida mostra o erro da API e fica no passo', async () => {
    const api = instalar({ conectarNuvem: vi.fn(async () => { throw new Error('A Project URL deve ser https://….supabase.co'); }) });
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Conectar à nuvem' }));
    expect(within(dialogo()).getByText(/Passo 1 de 4/)).toBeTruthy();
    await user.click(within(dialogo()).getByRole('button', { name: 'Próximo' }));
    await user.type(campo('Project URL'), 'banana');
    await user.type(campo('anon key'), 'anon');
    await user.type(campo('service_role key'), 'servico');
    expect((campo('service_role key') as HTMLInputElement).type).toBe('password');
    await user.type(campo('PIN do gerente'), '1234');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar chaves' }));
    expect((await within(dialogo()).findByRole('alert')).textContent).toBe('A Project URL deve ser https://….supabase.co');
    expect(api.conectarNuvem).toHaveBeenCalledWith({ url: 'banana', anon: 'anon', servico: 'servico' }, '1234');
    expect(within(dialogo()).getByText(/Passo 2 de 4/)).toBeTruthy();
  });

  it('salvar as chaves leva ao passo 3: o SQL é só leitura, Copiar o SQL copia e Conferir chama a API', async () => {
    const api = instalar();
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Conectar à nuvem' }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Próximo' }));
    await user.type(campo('Project URL'), 'https://abc.supabase.co');
    await user.type(campo('anon key'), 'anon');
    await user.type(campo('service_role key'), 'servico');
    await user.type(campo('PIN do gerente'), '1234');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar chaves' }));
    const sql = await within(dialogo()).findByLabelText('SQL do banco da loja online');
    expect(within(dialogo()).getByText(/Passo 3 de 4/)).toBeTruthy();
    await waitFor(() => expect((sql as HTMLTextAreaElement).value).toBe('create table loja_online ();'));
    expect((sql as HTMLTextAreaElement).readOnly).toBe(true);
    await user.click(within(dialogo()).getByRole('button', { name: 'Copiar o SQL' }));
    expect(await navigator.clipboard.readText()).toBe('create table loja_online ();');
    await user.click(within(dialogo()).getByRole('button', { name: 'Conferir' }));
    expect(api.conferirNuvem).toHaveBeenCalledTimes(1);
    expect(await within(dialogo()).findByText('Tudo certo: a nuvem respondeu e o banco está pronto.')).toBeTruthy();
  });

  it('passo 3: o Próximo só libera com o Conferir ok', async () => {
    const conferirNuvem = vi.fn(async (): Promise<'ok' | 'sem_tabelas'> => 'sem_tabelas');
    instalar({ conferirNuvem });
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Conectar à nuvem' }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Próximo' }));
    await user.type(campo('Project URL'), 'https://abc.supabase.co');
    await user.type(campo('anon key'), 'anon');
    await user.type(campo('service_role key'), 'servico');
    await user.type(campo('PIN do gerente'), '1234');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar chaves' }));
    await within(dialogo()).findByText(/Passo 3 de 4/);
    const proximo = () => within(dialogo()).getByRole('button', { name: 'Próximo' }) as HTMLButtonElement;
    // salvou com "Falta preparar o banco": ainda não
    expect(proximo().disabled).toBe(true);
    await user.click(within(dialogo()).getByRole('button', { name: 'Conferir' }));
    expect(await within(dialogo()).findByText('Falta preparar o banco (passo 3)')).toBeTruthy();
    expect(proximo().disabled).toBe(true);
    conferirNuvem.mockResolvedValue('ok');
    await user.click(within(dialogo()).getByRole('button', { name: 'Conferir' }));
    await waitFor(() => expect(proximo().disabled).toBe(false));
    await user.click(proximo());
    expect(within(dialogo()).getByText(/Passo 4 de 4/)).toBeTruthy();
  });

  it('passo 4: escolher a pasta pede o gerente, depois salva o endereço do site com o gerente', async () => {
    const api = instalar({ nuvemEstado: vi.fn(async () => ({ ...NO_AR, site: null })) });
    const { user } = await abrir();
    await user.click(await screen.findByRole('button', { name: 'Conectar à nuvem' }));
    expect(within(dialogo()).getByText(/Passo 4 de 4/)).toBeTruthy(); // conectada: abre onde o dono parou
    await user.type(campo('PIN do gerente'), '4321');
    await user.click(within(dialogo()).getByRole('button', { name: 'Escolher pasta e preparar o site' }));
    expect(api.prepararSite).toHaveBeenCalledWith('4321');
    expect(await within(dialogo()).findByText(/Upload assets/)).toBeTruthy();
    await user.type(campo('Endereço do site'), SITE);
    await user.type(campo('PIN do gerente'), '4321');
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(api.definirEnderecoSite).toHaveBeenCalledWith(SITE, '4321'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('Loja online: Atualize o site', () => {
  it('site preparado por uma versão anterior: o aviso abre o assistente no passo 4', async () => {
    const api = instalar({ nuvemEstado: vi.fn(async () => ({ ...NO_AR, siteDesatualizado: true })) });
    const { user } = await abrir();
    expect(await screen.findByText('Atualize o site')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Atualizar o site' }));
    expect(within(dialogo()).getByText(/Passo 4 de 4/)).toBeTruthy();
    await user.type(campo('PIN do gerente'), '4321');
    await user.click(within(dialogo()).getByRole('button', { name: 'Escolher pasta e preparar o site' }));
    expect(api.prepararSite).toHaveBeenCalledWith('4321');
  });

  it('site em dia: sem aviso', async () => {
    instalar({ nuvemEstado: vi.fn(async () => NO_AR) });
    await abrir();
    await screen.findByText(SITE);
    expect(screen.queryByText('Atualize o site')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Atualizar o site' })).toBeNull();
  });
});

describe('Loja online: desempenho e pedidos reais', () => {
  it('2 pedidos que somam R$ 90,00 dão ticket médio de R$ 45,00; 2 pedidos em 20 visitas dão 10% de conversão', async () => {
    instalar({
      visitasOnline: vi.fn(async () => ({ total: 20, porOrigem: [{ de: 'whatsapp', visitas: 15 }, { de: 'qr', visitas: 5 }] })),
      desempenhoOnline: vi.fn(async () => ({
        pedidos: 2, faturamentoCentavos: 9000, ticketMedioCentavos: 4500, porDia: [{ dia: '2026-12-09', centavos: 9000 }],
        maisVendidos: [{ nome: 'Batata Frita', quantidade: 3 }], clientesQueVoltaram: 1,
      })),
    });
    await abrir();
    const cartao = (rotulo: string) => screen.getByText(rotulo).closest('.mloja-card') as HTMLElement;
    await waitFor(() => expect(within(cartao('TICKET MÉDIO')).getByText('R$ 45,00')).toBeTruthy());
    expect(within(cartao('CONVERSÃO')).getByText('10%')).toBeTruthy();
    expect(within(cartao('VISITAS')).getByText('20')).toBeTruthy();
    expect(within(cartao('PEDIDOS')).getByText('2')).toBeTruthy();
    expect(within(cartao('FATURAMENTO ONLINE')).getByText('R$ 90,00')).toBeTruthy();
    expect(within(cartao('CLIENTES QUE VOLTARAM')).getByText('1')).toBeTruthy();
    const vendidos = screen.getByRole('region', { name: 'Mais vendidos online' });
    expect(within(vendidos).getByText('Batata Frita')).toBeTruthy();
    const origem = screen.getByRole('region', { name: 'De onde vieram' });
    expect(within(origem).getByText('WhatsApp')).toBeTruthy();
    expect(within(origem).getByText('75%')).toBeTruthy();
    const vistos = screen.getByRole('region', { name: 'Vistos, mas não comprados' });
    expect(within(vistos).getByText('em breve')).toBeTruthy();
    expect(within(vistos).getByText('Nenhum clique sem compra no período.')).toBeTruthy();
  });

  it('sem visitas a conversão fica em travessão', async () => {
    instalar();
    await abrir();
    await waitFor(() => expect(within(screen.getByText('CONVERSÃO').closest('.mloja-card') as HTMLElement).getByText('—')).toBeTruthy());
  });

  it('em Pedidos online, clicar no pedido navega para Pedidos com o id da comanda', async () => {
    instalar({ pedidosOnline: vi.fn(async () => [PEDIDO]) });
    const { user, aoAbrirPedido } = await abrir();
    const linha = await screen.findByRole('button', { name: 'Abrir o pedido 7' });
    for (const t of ['#7', 'Marina', 'Entrega', 'R$ 52,00', 'Em preparo']) expect(within(linha).getByText(t)).toBeTruthy();
    expect(within(linha).getByText('10/12 14:30')).toBeTruthy();
    expect(linha.className).not.toContain('antigo');
    await user.click(linha);
    expect(aoAbrirPedido).toHaveBeenCalledWith('c1');
  });
});

describe('Conectar à nuvem: a service_role key', () => {
  async function ate2(api: ReturnType<typeof instalar>) {
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Conectar à nuvem' }));
    await user.click(within(dialogo()).getByRole('button', { name: 'Próximo' }));
    await user.type(campo('Project URL'), 'https://abc.supabase.co');
    await user.type(campo('anon key'), 'anon');
    await user.type(campo('service_role key'), 'servico');
    await user.type(campo('PIN do gerente'), '1234');
    void api;
    return user;
  }
  it('as chaves foram salvas (mesmo sem internet): o campo da service_role é limpo', async () => {
    const api = instalar({ conectarNuvem: vi.fn(async () => 'sem_internet' as const) });
    const user = await ate2(api);
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar chaves' }));
    expect((await within(dialogo()).findByRole('alert')).textContent).toBe('Sem internet: os pedidos esperam na nuvem');
    expect((campo('service_role key') as HTMLInputElement).value).toBe('');
  });
  it('a chamada lançou: as chaves não foram salvas e o campo fica como está', async () => {
    const api = instalar({ conectarNuvem: vi.fn(async () => { throw new Error('PIN errado'); }) });
    const user = await ate2(api);
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar chaves' }));
    await within(dialogo()).findByRole('alert');
    expect((campo('service_role key') as HTMLInputElement).value).toBe('servico');
  });
});

describe('Loja online: link com a barra do fim', () => {
  it('o QR e o WhatsApp não levam barra dupla', async () => {
    const api = instalar({ nuvemEstado: vi.fn(async () => ({ ...NO_AR, site: `${SITE}/` })) });
    await abrir();
    await waitFor(() => expect(api.qrDoLink).toHaveBeenCalledWith(`${SITE}/?de=qr`));
  });
});

describe('Loja online: falha passageira ao reler o estado da nuvem', () => {
  it('fica o último estado bom (o link e o interruptor continuam)', async () => {
    const nuvemEstado = vi.fn(async () => NO_AR);
    const api = instalar({ nuvemEstado });
    const { user } = await abrir();
    await screen.findByText(SITE);
    nuvemEstado.mockImplementation(async () => { throw new Error('rede'); });
    await user.click(screen.getByRole('button', { name: /ajustar a conexão/ }));
    await user.type(campo('PIN do gerente'), '1234');
    await user.clear(campo('Endereço do site'));
    await user.type(campo('Endereço do site'), `${SITE}/novo`);
    await user.click(within(dialogo()).getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(api.definirEnderecoSite).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(nuvemEstado.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(SITE)).toBeTruthy();
    expect((screen.getByRole('switch', { name: 'Ligar loja online' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('Loja online: pedido antigo', () => {
  it('finalizado ou cancelado em dia anterior fica esmaecido; em preparo ou de hoje, não', async () => {
    const antigo = { ...PEDIDO, comandaId: 'c2', numero: 8, criadoEm: '2020-01-02T15:00:00.000Z', status: 'finalizado' as const };
    instalar({ pedidosOnline: vi.fn(async () => [PEDIDO, antigo, { ...antigo, comandaId: 'c3', numero: 9, status: 'em_preparo' as const }]) });
    await abrir();
    expect((await screen.findByRole('button', { name: 'Abrir o pedido 8' })).className).toContain('antigo');
    expect(screen.getByRole('button', { name: 'Abrir o pedido 9' }).className).not.toContain('antigo');
    expect((screen.getByRole('button', { name: 'Abrir o pedido 7' })).className).not.toContain('antigo');
  });
  it('a busca diz "nome ou nº"', async () => {
    instalar();
    await abrir();
    expect(screen.getByPlaceholderText('nome ou nº')).toBeTruthy();
  });
});

describe('Loja online: endereço para retirada', () => {
  it('o operador edita e salva sem PIN de gerente, só o campo online.enderecoRetirada', async () => {
    const api = instalar();
    const { user } = await abrir();
    const entrada = screen.getByLabelText('Endereço para retirada') as HTMLInputElement;
    expect(entrada.maxLength).toBe(200);
    expect((screen.getByRole('button', { name: 'Salvar endereço' }) as HTMLButtonElement).disabled).toBe(true);
    await user.type(entrada, 'Rua das Flores, 10 · Centro');
    await user.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    await waitFor(() => expect(api.configurarMinhaLoja).toHaveBeenCalledTimes(1));
    expect(api.configurarMinhaLoja.mock.calls[0]![0].parcial).toEqual({ online: { enderecoRetirada: 'Rua das Flores, 10 · Centro' } });
    expect(api.configurarMinhaLoja.mock.calls[0]![1]).toBeUndefined();
    expect(await screen.findByText('Endereço para retirada salvo')).toBeTruthy();
  });
});
