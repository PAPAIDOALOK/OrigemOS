// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Licenca } from '@origem/core';
import type { EstadoDaLicenca } from '../../../../shared/api';
import { App } from '../../App';
import { MeuPlano } from './MeuPlano';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };

const licenca = (extra: Partial<Licenca> = {}): Licenca => ({
  lojaId: 'l1', nomeLoja: 'Porções da Ana', plano: 'giro', situacao: 'teste', validaAte: '2026-12-20', emitidaEm: '2026-12-15T12:00:00.000Z',
  planos: [
    { id: 'giro', nome: 'Giro', ordem: 1, precoMensal: 9900, precoSemestral: 50000, precoAnual: 90000, frase: 'Para girar o balcão', itens: ['PDV', 'Relatórios'], maisEscolhido: false },
    { id: 'pro', nome: 'Pro', ordem: 2, precoMensal: 19900, precoSemestral: 100000, precoAnual: 180000, frase: 'Para crescer', itens: ['Loja online'], maisEscolhido: true },
  ],
  whatsappVendas: '+55 (11) 91234-5678',
  implementacao: { titulo: 'Implementação feita por nós', texto: 'Cadastramos tudo para você', precoCentavos: 49000 },
  pagamentos: [{ pagoEm: '2026-11-20', valorCentavos: 9900, periodo: 'mensal' }],
  ...extra,
});
const base = { conferidaEm: '2026-12-15T12:00:00.000Z', relogioAtrasado: false, semLicenca: false, tokenIlegivel: false };
const liberado = (l = licenca(), selo = 'Plano trial · 5 dias', aviso: string | null = null): EstadoDaLicenca => ({ ...base, tipo: 'liberado', selo, aviso, licenca: l });
const bloqueado = (motivo: 'vencida' | 'bloqueada' | 'sem-conferencia' | 'sem-ativacao', l: Licenca | null): EstadoDaLicenca => ({ ...base, tipo: 'bloqueado', motivo, licenca: l });

function instalar(estado: EstadoDaLicenca, over: Record<string, unknown> = {}) {
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), sessaoAberta: vi.fn(async () => null), comandasAbertas: vi.fn(async () => []), listarInsumos: vi.fn(async () => []),
    saldos: vi.fn(async () => []), devedores: vi.fn(async () => []), aPagarPorFornecedor: vi.fn(async () => []), pedidosBalcaoAbertos: vi.fn(async () => 0),
    licencaEstado: vi.fn(async () => estado),
    ativarLicenca: vi.fn(async (_c: string) => estado),
    conferirLicencaAgora: vi.fn(async () => estado),
    abrirLinkExterno: vi.fn(async (_u: string) => {}),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('Ativar o Origem', () => {
  it('sem-ativacao mostra só a tela de ativação; ativar chama a API com a máscara e abre o programa', async () => {
    const sem = bloqueado('sem-ativacao', null);
    const api = instalar(sem);
    api.ativarLicenca.mockImplementation(async () => { api.licencaEstado.mockImplementation(async () => liberado()); return liberado(); });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Ativar o Origem' })).toBeTruthy();
    expect(screen.getByText('Peça o código para quem te vendeu o Origem')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Caixa' })).toBeNull();
    const campo = screen.getByLabelText('Código de ativação') as HTMLInputElement;
    const botao = screen.getByRole('button', { name: 'Ativar' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    await user.type(campo, 'abcd2345');
    expect(campo.value).toBe('ORIG-ABCD-2345');
    await user.click(botao);
    expect(api.ativarLicenca).toHaveBeenCalledWith('ORIG-ABCD-2345');
    expect(await screen.findByText('Plano trial · 5 dias')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Ativar o Origem' })).toBeNull();
  });

  it('o erro da central aparece e a tela continua', async () => {
    const api = instalar(bloqueado('sem-ativacao', null), { ativarLicenca: vi.fn(async () => { throw new Error('Código inválido'); }) });
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByLabelText('Código de ativação'), 'ABCD2345');
    await user.click(screen.getByRole('button', { name: 'Ativar' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Código inválido');
    expect(api.ativarLicenca).toHaveBeenCalledTimes(1);
  });

  it('no desenvolvimento (semLicenca) nunca mostra a ativação nem selo', async () => {
    instalar({ ...bloqueado('sem-ativacao', null), semLicenca: true });
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Pedidos & Delivery' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('heading', { name: 'Ativar o Origem' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Plano / })).toBeNull();
  });
});

describe('selo e faixas', () => {
  it('o selo "Plano trial · 5 dias" aparece no topo e o clique abre Meu plano', async () => {
    instalar(liberado());
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Plano trial · 5 dias' }));
    expect(await screen.findByText('Escolha o plano da sua loja')).toBeTruthy();
  });

  it('vencida: selo "Plano vencido" e a faixa vermelha com o texto exato', async () => {
    instalar(bloqueado('vencida', licenca({ situacao: 'vencida', validaAte: '2026-12-10' })));
    const user = userEvent.setup();
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    expect(within(faixa).getByText('Plano vencido em 10/12. Vender está bloqueado; seus dados estão guardados.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Plano vencido' })).toBeTruthy();
    await user.click(within(faixa).getByRole('button', { name: 'Meu plano' }));
    expect(await screen.findByText('Escolha o plano da sua loja')).toBeTruthy();
  });

  it('bloqueada: o texto de suporte', async () => {
    instalar(bloqueado('bloqueada', licenca({ situacao: 'bloqueada' })));
    render(<App />);
    expect(await screen.findByText('Sua licença foi bloqueada. Fale com o suporte.')).toBeTruthy();
  });

  it('sem conferência: pede internet e Tentar de novo confere agora', async () => {
    const api = instalar(bloqueado('sem-conferencia', licenca()));
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText('Conecte à internet para conferir a licença')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(api.conferirLicencaAgora).toHaveBeenCalledTimes(1);
  });

  it('prazo de ativação: faixa amarela com o dia e Ativar agora abre a ativação', async () => {
    instalar({ ...base, tipo: 'prazo-ativacao', ate: '2026-12-22' });
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText('Ative o Origem até 22/12')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ativar agora' }));
    expect(await screen.findByRole('heading', { name: 'Ativar o Origem' })).toBeTruthy();
  });

  it('liberado com aviso mostra "Vence em N dias" no selo', async () => {
    instalar(liberado(licenca({ situacao: 'ativa' }), 'Plano Giro', 'Vence em 3 dias'));
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Vence em 3 dias' })).toBeTruthy();
  });
});

describe('relógio, token ilegível e conferir agora', () => {
  it('relógio atrasado: pede para acertar o relógio, não internet, e mantém Tentar de novo', async () => {
    instalar({ ...bloqueado('sem-conferencia', licenca()), relogioAtrasado: true });
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    expect(within(faixa).getByText('Acerte o relógio do computador')).toBeTruthy();
    expect(within(faixa).queryByText('Conecte à internet para conferir a licença')).toBeNull();
    expect(within(faixa).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
  });

  it('token ilegível com o caixa liberado: faixa pede ativar de novo e o botão abre a ativação, com Voltar', async () => {
    const api = instalar({ ...liberado(), tokenIlegivel: true });
    const user = userEvent.setup();
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    expect(within(faixa).getByText('Este computador precisa ser ativado de novo.')).toBeTruthy();
    await user.click(within(faixa).getByRole('button', { name: 'Ativar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Ativar o Origem' })).toBeTruthy();
    await user.type(screen.getByLabelText('Código de ativação'), 'ABCD2345');
    api.ativarLicenca.mockImplementation(async () => { api.licencaEstado.mockImplementation(async () => liberado()); return liberado(); });
    await user.click(screen.getByRole('button', { name: 'Ativar' }));
    expect(api.ativarLicenca).toHaveBeenCalledWith('ORIG-ABCD-2345');
    expect(await screen.findByRole('button', { name: 'Plano trial · 5 dias' })).toBeTruthy();
    expect(screen.queryByText('Este computador precisa ser ativado de novo.')).toBeNull();
  });

  it('token ilegível com a licença sem conferência: o pedido de ativar vence o "Tentar de novo"', async () => {
    const user = userEvent.setup();
    instalar({ ...bloqueado('sem-conferencia', licenca()), tokenIlegivel: true });
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    expect(within(faixa).getByText('Este computador precisa ser ativado de novo.')).toBeTruthy();
    expect(within(faixa).queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    await user.click(within(faixa).getByRole('button', { name: 'Ativar de novo' }));
    expect(await screen.findByRole('heading', { name: 'Ativar o Origem' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('region', { name: 'Aviso da licença' })).toBeTruthy();
  });

  it('vencida: Conferir agora confere na central e relê o estado', async () => {
    const api = instalar(bloqueado('vencida', licenca({ situacao: 'vencida', validaAte: '2026-12-10' })));
    api.conferirLicencaAgora.mockImplementation(async () => { api.licencaEstado.mockImplementation(async () => liberado()); return liberado(); });
    const user = userEvent.setup();
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    await user.click(within(faixa).getByRole('button', { name: 'Conferir agora' }));
    expect(api.conferirLicencaAgora).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Plano trial · 5 dias' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Aviso da licença' })).toBeNull();
  });

  it('bloqueada: Conferir agora também aparece, ao lado de Meu plano', async () => {
    const api = instalar(bloqueado('bloqueada', licenca({ situacao: 'bloqueada' })));
    const user = userEvent.setup();
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    expect(within(faixa).getByRole('button', { name: 'Meu plano' })).toBeTruthy();
    await user.click(within(faixa).getByRole('button', { name: 'Conferir agora' }));
    expect(api.conferirLicencaAgora).toHaveBeenCalledTimes(1);
  });

  it('Conferir agora com erro mostra a mensagem', async () => {
    instalar(bloqueado('vencida', licenca({ situacao: 'vencida', validaAte: '2026-12-10' })),
      { conferirLicencaAgora: vi.fn(async () => { throw new Error('Sem internet: confira a conexão'); }) });
    const user = userEvent.setup();
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    await user.click(within(faixa).getByRole('button', { name: 'Conferir agora' }));
    expect((await within(faixa).findByRole('alert')).textContent).toBe('Sem internet: confira a conexão');
  });
});

describe('sem ativação com o caixa ou comandas abertos', () => {
  it('caixa aberto: não toma a tela; faixa vermelha com Ativar, que abre a ativação com Voltar', async () => {
    instalar(bloqueado('sem-ativacao', null), { sessaoAberta: vi.fn(async () => ({ id: 's1', abertaEm: '2026-12-15T12:00:00.000Z' })) });
    const user = userEvent.setup();
    render(<App />);
    const faixa = await screen.findByRole('region', { name: 'Aviso da licença' });
    expect(within(faixa).getByText('Ative o Origem para voltar a vender.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Ativar o Origem' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Pedidos & Delivery' })).toBeTruthy();
    await user.click(within(faixa).getByRole('button', { name: 'Ativar' }));
    expect(await screen.findByRole('heading', { name: 'Ativar o Origem' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('region', { name: 'Aviso da licença' })).toBeTruthy();
  });

  it('comandas abertas com o caixa fechado: também não toma a tela', async () => {
    instalar(bloqueado('sem-ativacao', null), { comandasAbertas: vi.fn(async () => [{ id: 'c1' }]) });
    render(<App />);
    expect(await screen.findByText('Ative o Origem para voltar a vender.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Ativar o Origem' })).toBeNull();
  });
});

describe('Meu plano', () => {
  it('mostra a situação, os planos ordenados, o selo Mais escolhido e o "tudo do anterior"', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T15:00:00.000Z') });
    instalar(liberado());
    render(<MeuPlano />);
    expect(await screen.findByText('Escolha o plano da sua loja')).toBeTruthy();
    expect(screen.getByText('Cada plano leva tudo do anterior, e soma o dele.')).toBeTruthy();
    const cartoes = screen.getAllByRole('article');
    expect(cartoes.map((c) => within(c).getByRole('heading').textContent)).toEqual(['Giro', 'Pro']);
    expect(within(cartoes[0]!).queryByText('Mais escolhido')).toBeNull();
    expect(within(cartoes[1]!).getByText('Mais escolhido')).toBeTruthy();
    expect(within(cartoes[1]!).getByText('+ Tudo do plano Giro')).toBeTruthy();
    expect(within(cartoes[0]!).getByText('A partir de R$ 75,00 /mês')).toBeTruthy();
    expect(within(cartoes[1]!).getByText('Loja online')).toBeTruthy();
    expect(screen.getByText('5 dias')).toBeTruthy();
  });

  it('Assinar semestral abre o WhatsApp de vendas com a mensagem exata, codificada', async () => {
    const api = instalar(liberado());
    const user = userEvent.setup();
    render(<MeuPlano />);
    const pro = (await screen.findAllByRole('article'))[1]!;
    await user.click(within(pro).getByRole('button', { name: 'Assinar semestral' }));
    const msg = 'Quero assinar o plano Pro semestral para a loja Porções da Ana';
    expect(api.abrirLinkExterno).toHaveBeenCalledWith(`https://wa.me/5511912345678?text=${encodeURIComponent(msg)}`);
  });

  it('mostra a implementação e o histórico de pagamentos', async () => {
    instalar(liberado());
    render(<MeuPlano />);
    expect(await screen.findByText('Implementação feita por nós')).toBeTruthy();
    expect(screen.getByText('Cadastramos tudo para você')).toBeTruthy();
    const historico = screen.getByRole('region', { name: 'Histórico de pagamentos' });
    expect(within(historico).getByText('20/11/2026')).toBeTruthy();
    expect(within(historico).getByText('R$ 99,00')).toBeTruthy();
    expect(within(historico).getByText('Mensal')).toBeTruthy();
  });

  it('sem implementação nem pagamentos', async () => {
    instalar(liberado(licenca({ implementacao: null, pagamentos: [] })));
    render(<MeuPlano />);
    expect(await screen.findByText('Nenhuma cobrança registrada ainda.')).toBeTruthy();
    expect(screen.queryByText('Implementação feita por nós')).toBeNull();
  });

  it('Conferir agora relê a situação na tela e no programa', async () => {
    const api = instalar(bloqueado('vencida', licenca({ situacao: 'vencida', validaAte: '2026-12-10' })));
    api.conferirLicencaAgora.mockImplementation(async () => {
      api.licencaEstado.mockImplementation(async () => liberado(licenca({ situacao: 'ativa', validaAte: '2027-01-10' }), 'Plano Giro'));
      return liberado();
    });
    const aoConferir = vi.fn();
    const user = userEvent.setup();
    render(<MeuPlano aoConferir={aoConferir} />);
    expect(await screen.findByText('Plano vencido · Giro')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Conferir agora' }));
    expect(api.conferirLicencaAgora).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Plano ativo · Giro')).toBeTruthy();
    expect(aoConferir).toHaveBeenCalled();
  });

  it('Conferir agora com erro mostra a mensagem', async () => {
    instalar(liberado(), { conferirLicencaAgora: vi.fn(async () => { throw new Error('Sem internet: confira a conexão'); }) });
    const user = userEvent.setup();
    render(<MeuPlano />);
    await user.click(await screen.findByRole('button', { name: 'Conferir agora' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Sem internet: confira a conexão');
  });

  it('sem WhatsApp de vendas (sem dígitos) não mostra Assinar e avisa', async () => {
    const api = instalar(liberado(licenca({ whatsappVendas: ' - ' })));
    render(<MeuPlano />);
    expect(await screen.findByText('Escolha o plano da sua loja')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Assinar/ })).toBeNull();
    expect(screen.getAllByText('WhatsApp de vendas não configurado').length).toBeGreaterThan(0);
    expect(api.abrirLinkExterno).not.toHaveBeenCalled();
  });
});
