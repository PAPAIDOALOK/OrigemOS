// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { temaPadrao, variaveisDoTema } from '@origem/core';
import type { TemaDaLoja } from '../../../../shared/api';
import { CascaContexto } from '../../casca/contexto';
import { Temas } from './Temas';
import { pontosDe } from './canvasLogo';
import { AbaLogos } from './AbaLogos';
import { AbaLogin } from './AbaLogin';
import { EVENTO_OPERADOR } from '../comum';

vi.mock('../minhaLoja/reduzirFoto', async (original) => ({
  ...(await original<typeof import('../minhaLoja/reduzirFoto')>()),
  reduzirImagem: vi.fn().mockResolvedValue(new Uint8Array([137, 80, 78, 71])),
}));

vi.mock('./canvasLogo', () => ({
  pontosDe: vi.fn(),
  pontosDaOrigem: vi.fn(() => ({ rgba: new Uint8ClampedArray([0, 0, 0, 255]), largura: 1, altura: 1 })),
}));

const URL_A = 'data:image/png;base64,AAAA';
const URL_B = 'data:image/png;base64,BBBB';
const escolha = { ...temaPadrao(), versao: 'v1', versaoModo: null };
const vars = { claro: variaveisDoTema(escolha, 'claro'), escuro: variaveisDoTema(escolha, 'escuro') };
function criarTema(extra: Partial<TemaDaLoja> = {}): TemaDaLoja {
  return { escolha, aviso: null, logos: { claro: null, escuro: null }, historico: [], cupom: null, variaveis: vars, ...extra };
}

describe('abas Logos e Login', () => {
  const api = {
    variaveisDaPrevia: vi.fn().mockResolvedValue({ claro: vars.claro, escuro: vars.escuro, aviso: null }),
    enviarLogo: vi.fn().mockResolvedValue('logo-novo'),
    enviarLogoCupom: vi.fn(),
    salvarTema: vi.fn().mockResolvedValue(undefined),
    entrarOperador: vi.fn(),
  };
  beforeEach(() => { Object.values(api).forEach((f) => f.mockClear()); (window as unknown as { api: unknown }).api = api; });
  afterEach(() => cleanup());

  function montar(tema: TemaDaLoja, aba: 'logos' | 'login' = 'logos') {
    render(
      <CascaContexto.Provider value={{ operador: null, sync: null, escuro: true, trocarTema: () => {}, tema, recarregarTema: () => {} }}>
        <Temas abas={[{ id: 'logos', rotulo: 'Logos', conteudo: <AbaLogos /> }, { id: 'login', rotulo: 'Login', conteudo: <AbaLogin /> }]} />
      </CascaContexto.Provider>,
    );
    return userEvent.setup().click(screen.getByRole('tab', { name: aba === 'login' ? 'Login' : 'Logos' })); // o Temas abre em Paletas
  }

  it('sem logo: tudo no Origem, histórico vazio e "em breve" nos recursos de IA e WhatsApp', async () => {
    await montar(criarTema());
    expect(screen.getByText('Nenhum logo guardado ainda. O próximo que você gerar ou enviar aparece aqui.')).toBeTruthy();
    expect(screen.getByText('Em breve: quando a loja online estiver no ar.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Criar logo com IA/ })).toHaveProperty('disabled', true);
    expect(screen.getByText('55%')).toBeTruthy();
    expect(screen.getAllByText('100% · ~36px')).toHaveLength(2);
  });

  it('enviar uma imagem grava o arquivo na hora, mas só muda o rascunho (nada é salvo)', async () => {
    const u = userEvent.setup();
    await montar(criarTema());
    await u.upload(screen.getByLabelText('Arquivo do logo (modo claro)'), new File(['x'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(api.enviarLogo).toHaveBeenCalledTimes(1));
    expect((await screen.findAllByRole('img', { name: 'Logo da loja' })).length).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement).disabled).toBe(false);
    expect(api.salvarTema).not.toHaveBeenCalled();
  });

  it('recusa arquivo que não é PNG ou JPG, ou que passa de 2 MB', async () => {
    const u = userEvent.setup({ applyAccept: false });
    await montar(criarTema());
    await u.upload(screen.getByLabelText('Arquivo do logo (modo claro)'), new File(['x'], 'logo.gif', { type: 'image/gif' }));
    expect((await screen.findByRole('alert')).textContent).toBe('O logo precisa ser PNG ou JPG');
    const grande = new File(['x'], 'logo.png', { type: 'image/png' });
    Object.defineProperty(grande, 'size', { value: 2 * 1024 * 1024 + 1 });
    await u.upload(screen.getByLabelText('Arquivo do logo (modo claro)'), grande);
    expect((await screen.findByRole('alert')).textContent).toBe('O logo passa de 2 MB');
    expect(api.enviarLogo).not.toHaveBeenCalled();
  });

  it('o × põe o logo em null (volta ao Origem)', async () => {
    const u = userEvent.setup();
    const e = { ...escolha, logos: { claro: 'a1', escuro: null, cupom: null } };
    await montar(criarTema({ escolha: e, logos: { claro: URL_A, escuro: null }, historico: [{ id: 'a1', imagem: URL_A }] }));
    await u.click(screen.getByRole('button', { name: 'Remover logo do modo claro' }));
    expect(screen.queryByRole('button', { name: 'Remover logo do modo claro' })).toBeNull();
    await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await u.type(screen.getByLabelText('PIN do gerente'), '1234');
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.salvarTema).toHaveBeenCalledWith({ configId: expect.any(String), parcial: { logos: { claro: null, escuro: null, cupom: null } } }, '1234'));
  });

  it('clicar num logo do histórico pergunta o modo e muda o rascunho', async () => {
    const u = userEvent.setup();
    await montar(criarTema({ historico: [{ id: 'a1', imagem: URL_A }, { id: 'b2', imagem: URL_B }] }));
    await u.click(screen.getByRole('button', { name: 'Logo guardado 1' }));
    await u.click(screen.getByRole('button', { name: 'Usar no modo escuro' }));
    await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await u.type(screen.getByLabelText('PIN do gerente'), '1234');
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(api.salvarTema).toHaveBeenCalledWith({ configId: expect.any(String), parcial: { logos: { claro: null, escuro: 'b2', cupom: null } } }, '1234'));
  });

  it('as réguas do cupom (20 a 100, padrão 55) e do menu (50 a 150, padrão 100) têm Restaurar', async () => {
    const u = userEvent.setup();
    await montar(criarTema());
    const cupom = screen.getByLabelText('Tamanho do logo do cupom') as HTMLInputElement;
    expect([cupom.min, cupom.max, cupom.value]).toEqual(['20', '100', '55']);
    await u.click(screen.getByRole('button', { name: 'Restaurar' }));
    const menu = screen.getByLabelText('Tamanho do logo (modo claro)') as HTMLInputElement;
    expect([menu.min, menu.max, menu.value]).toEqual(['50', '150', '100']);
    const cartao = screen.getByText('Modo claro').closest('.logos-menu-cartao') as HTMLElement;
    await u.click(within(cartao).getByRole('button', { name: 'Restaurar 100%' }));
    expect(menu.value).toBe('100');
  });

  it('Regenerar logo do cupom manda o logo claro em 1 bit e põe o id no rascunho', async () => {
    const u = userEvent.setup();
    const e = { ...escolha, logos: { claro: 'a1', escuro: null, cupom: null } };
    api.enviarLogoCupom.mockResolvedValue('cupom-novo');
    vi.mocked(pontosDe).mockResolvedValue({ rgba: new Uint8ClampedArray([0, 0, 0, 255]), largura: 1, altura: 1 });
    await montar(criarTema({ escolha: e, logos: { claro: URL_A, escuro: null }, historico: [{ id: 'a1', imagem: URL_A }] }));
    await u.click(screen.getByRole('button', { name: 'Regenerar logo do cupom' }));
    await waitFor(() => expect(api.enviarLogoCupom).toHaveBeenCalledTimes(1));
    expect(pontosDe).toHaveBeenCalledWith(URL_A);
    expect(api.enviarLogoCupom.mock.calls[0]![0]).toMatchObject({ largura: 576 });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Salvar alterações' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('sem operador, o envio do cupom mostra o erro no próprio bloco e oferece entrar com o PIN', async () => {
    const u = userEvent.setup();
    api.enviarLogoCupom.mockRejectedValueOnce(new Error('Entre com seu PIN'));
    api.entrarOperador.mockResolvedValue({ id: 'p1', nome: 'Ana' });
    const ouvir = vi.fn();
    window.addEventListener(EVENTO_OPERADOR, ouvir);
    await montar(criarTema());
    await u.click(screen.getByRole('button', { name: 'Regenerar logo do cupom' }));
    const cupom = screen.getByRole('region', { name: 'Cupom impresso' });
    expect((await within(cupom).findByRole('alert')).textContent).toBe('Entre com seu PIN');
    expect(within(screen.getByRole('region', { name: 'Logos do sistema' })).queryByRole('alert')).toBeNull();
    await u.click(within(cupom).getByRole('button', { name: 'Entrar com seu PIN' }));
    await u.type(within(cupom).getByLabelText('PIN'), '1234');
    await u.click(within(cupom).getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(api.entrarOperador).toHaveBeenCalledWith('1234'));
    expect(ouvir).toHaveBeenCalledTimes(1);
    window.removeEventListener(EVENTO_OPERADOR, ouvir);
  });

  it('o logo enviado continua na prévia depois de trocar de sub-aba', async () => {
    const u = userEvent.setup();
    await montar(criarTema());
    await u.upload(screen.getByLabelText('Arquivo do logo (modo escuro)'), new File(['x'], 'logo.png', { type: 'image/png' }));
    await waitFor(() => expect(api.enviarLogo).toHaveBeenCalled());
    await u.click(screen.getByRole('tab', { name: 'Login' }));
    const dentro = () => document.querySelector('.login-previa img[alt="Logo da loja"]');
    expect(dentro()).toBeTruthy(); // a prévia de PIN (escuro, como o teste) usa o logo recém-enviado
    await u.click(screen.getByRole('tab', { name: 'Logos' }));
    expect(document.querySelector('.logos-moldura img[alt="Logo da loja"]')).toBeTruthy();
  });

  it('o histórico mostra no máximo 12, do mais novo ao mais antigo', async () => {
    const h = Array.from({ length: 14 }, (_, i) => ({ id: `l${i}`, imagem: `data:image/png;base64,${i}` }));
    await montar(criarTema({ historico: h }));
    const itens = screen.getAllByRole('button', { name: /^Logo guardado/ });
    expect(itens).toHaveLength(12);
    expect(itens[0]!.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,13');
  });

  it('Login: interruptor, mensagem com contador n/60 e a prévia da tela de PIN', async () => {
    const u = userEvent.setup();
    await montar(criarTema(), 'login');
    const campo = screen.getByLabelText('Mensagem de boas-vindas') as HTMLInputElement;
    expect(campo.maxLength).toBe(60);
    expect(screen.getByText('0/60')).toBeTruthy();
    await u.type(campo, 'Bem-vindo!');
    expect(screen.getByText('10/60')).toBeTruthy();
    expect(screen.getAllByText('Bem-vindo!').length).toBeGreaterThan(0); // também na prévia
    const interruptor = screen.getByRole('switch', { name: 'Logo na entrada' });
    expect(interruptor.getAttribute('aria-checked')).toBe('true');
    await u.click(interruptor);
    expect(interruptor.getAttribute('aria-checked')).toBe('false');
  });
});
