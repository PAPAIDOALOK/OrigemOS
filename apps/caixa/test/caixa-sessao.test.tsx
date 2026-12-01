// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ResumoSessao } from '@origem/core';
import { App, TELAS } from '../src/renderer/src/App';
import { Cozinha } from '../src/renderer/src/telas/Cozinha';
import type { ItemFila } from '../src/shared/api';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
afterEach(() => cleanup());

const resumo = (extra: Partial<ResumoSessao> = {}): ResumoSessao => ({
  sessaoId: 's1', abertaEm: '2026-11-28T18:00:00Z', operadorId: 'g1', trocoCentavos: 5000,
  porForma: { dinheiro: 2000, pix: 3000, debito: 1500, credito: 0, fiado: 0 },
  recebimentosFiadoPorForma: { dinheiro: 0, pix: 0, debito: 0, credito: 0 }, sangriasCentavos: 0, suprimentosCentavos: 0,
  esperadoDinheiroCentavos: 7000, contadoDinheiroCentavos: null, diferencaCentavos: null, fechada: false, ...extra,
});

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana),
    entrarOperador: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => null),
    executarComandoCaixa: vi.fn(async () => ({ eventos: [], resumo: resumo(), jaExecutado: false })),
    enderecoServidor: vi.fn(async () => ({ endereco: 'http://192.168.0.10:3777', qrDataUrl: 'data:image/png;base64,AAAA' })),
    comandasAbertas: vi.fn(async () => []), listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []),
    listarPessoas: vi.fn(async () => []), listarImpressoras: vi.fn(async () => []),
    aparelhosPendentes: vi.fn(async () => []), aparelhosAprovados: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

/** Página Caixa → Acessar caixa → botão Caixa do topo do PDV: a janela Caixa aberto. */
async function janelaCaixa(user: ReturnType<typeof userEvent.setup>) {
  render(<App />);
  await user.click(await screen.findByRole('button', { name: 'Acessar caixa' }));
  await user.click(screen.getByRole('button', { name: 'Caixa' }));
  return screen.findByRole('dialog', { name: 'Caixa aberto' });
}
/** ... e Fechar o meu caixa: o resumo por forma e o dinheiro contado. */
async function fechamento(user: ReturnType<typeof userEvent.setup>) {
  const janela = await janelaCaixa(user);
  await user.click(within(janela).getByRole('button', { name: 'Fechar o meu caixa' }));
  return janela;
}

describe('Caixa (sessão)', () => {
  it('Caixa é a primeira tela', () => {
    expect(TELAS[0]).toBe('Caixa');
  });

  it('sem operador pede o PIN; sem caixa aberto pede o troco e abre com comandoId', async () => {
    const user = userEvent.setup();
    const api = instalar({ operadorAtual: vi.fn(async () => null) });
    render(<App />);
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    await user.type(screen.getByLabelText('PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await user.type(await screen.findByLabelText('Troco inicial (R$)'), '50');
    await user.click(screen.getByRole('button', { name: 'Abrir caixa' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledTimes(1);
    const [cmd, id] = api.executarComandoCaixa.mock.calls[0] as unknown as [Record<string, unknown>, string];
    expect(cmd).toEqual({ tipo: 'abrir_caixa', sessaoId: expect.any(String), trocoCentavos: 5000 });
    expect(id).toEqual(expect.any(String));
  });

  it('com caixa aberto o fechamento mostra o esperado por forma, e o QR do garçom fica em Administração', async () => {
    const user = userEvent.setup();
    instalar({ sessaoAberta: vi.fn(async () => resumo()) });
    await fechamento(user);
    const dinheiro = await screen.findByText('Dinheiro esperado');
    expect(dinheiro.parentElement?.textContent).toContain('R$ 70,00');
    expect(screen.getByText('Pix').parentElement?.textContent).toContain('R$ 30,00');
    expect(screen.getByText('Débito').parentElement?.textContent).toContain('R$ 15,00');
    expect(screen.getByText('Crédito').parentElement?.textContent).toContain('R$ 0,00');
    expect(screen.queryByAltText('QR code para o garçom')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Sair do PDV' }));
    await user.click(screen.getByRole('button', { name: 'Administração' }));
    expect((await screen.findByAltText('QR code para o garçom')).getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(screen.getByText('http://192.168.0.10:3777')).toBeTruthy();
  });

  it('mostra o fiado a prazo entre as vendas e o recebimento de fiado por forma, só as que têm valor', async () => {
    const user = userEvent.setup();
    instalar({ sessaoAberta: vi.fn(async () => resumo({
      porForma: { dinheiro: 2000, pix: 3000, debito: 1500, credito: 0, fiado: 4000 },
      recebimentosFiadoPorForma: { dinheiro: 1000, pix: 500, debito: 0, credito: 0 },
      suprimentosCentavos: 300, sangriasCentavos: 200, esperadoDinheiroCentavos: 8100,
    })) });
    await fechamento(user);
    await screen.findByText('Dinheiro esperado');
    const linhas = [...document.querySelectorAll('.resumo-caixa li')].map((li) => li.textContent!.replace(/\s+/g, ' '));
    expect(linhas).toEqual([
      'Troco inicial R$ 50,00', 'Pix R$ 30,00', 'Débito R$ 15,00', 'Crédito R$ 0,00', 'Dinheiro recebido R$ 20,00',
      'Fiado (a prazo) R$ 40,00',
      'Recebimento de fiado', 'Dinheiro R$ 10,00', 'Pix R$ 5,00',
      'Suprimentos R$ 3,00', 'Sangrias R$ 2,00', 'Dinheiro esperado R$ 81,00',
    ]);
  });

  it('sem recebimento de fiado na sessão não mostra o bloco', async () => {
    const user = userEvent.setup();
    instalar({ sessaoAberta: vi.fn(async () => resumo()) });
    await fechamento(user);
    await screen.findByText('Dinheiro esperado');
    expect(screen.getByText('Fiado (a prazo)').parentElement?.textContent).toContain('R$ 0,00');
    expect(screen.queryByText('Recebimento de fiado')).toBeNull();
  });

  it('fechar pede o dinheiro contado e mostra a diferença em vermelho', async () => {
    const user = userEvent.setup();
    const api = instalar({ sessaoAberta: vi.fn(async () => resumo()) });
    await fechamento(user);
    await user.type(await screen.findByLabelText('Dinheiro contado (R$)'), '69');
    const dif = screen.getByText(/Diferença/);
    expect(dif.textContent).toContain('−R$ 1,00');
    expect(dif.className).toContain('falta');
    await user.click(screen.getByRole('button', { name: 'Fechar caixa' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 6900 }, expect.any(String));
  });

  it('troco inválido e sangria incompleta mostram mensagem', async () => {
    const user = userEvent.setup();
    const api = instalar({ sessaoAberta: vi.fn(async () => null) });
    render(<App />);
    await user.type(await screen.findByLabelText('Troco inicial (R$)'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Abrir caixa' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Troco inválido');
    expect(api.executarComandoCaixa).not.toHaveBeenCalled();
  });

  it('sangria sem motivo ou com valor inválido mostra mensagem', async () => {
    const user = userEvent.setup();
    const api = instalar({ sessaoAberta: vi.fn(async () => resumo()) });
    await janelaCaixa(user);
    await user.click(await screen.findByRole('button', { name: 'Sangria' }));
    await user.type(screen.getByLabelText('Valor (R$)'), '10');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Informe o motivo');
    await user.clear(screen.getByLabelText('Valor (R$)'));
    await user.type(screen.getByLabelText('Motivo'), 'banco');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Informe um valor maior que zero');
    expect(api.executarComandoCaixa).not.toHaveBeenCalled();
  });

  it('depois de fechar mostra "Caixa fechado" uma vez só', async () => {
    const user = userEvent.setup();
    let fechado = false; // o menu lateral também pergunta pela sessão (situação do cartão Caixa)
    const sessaoAberta = vi.fn(async () => (fechado ? null : resumo()));
    instalar({ sessaoAberta });
    await fechamento(user);
    await user.type(await screen.findByLabelText('Dinheiro contado (R$)'), '69');
    fechado = true;
    await user.click(screen.getByRole('button', { name: 'Fechar caixa' }));
    // volta para a página Caixa, já fechada
    await screen.findByRole('button', { name: 'Abrir caixa' });
    expect(screen.getAllByText('Caixa fechado')).toHaveLength(1); // o selo
    expect(screen.getAllByText(/^Caixa fechado e conferido/)).toHaveLength(1); // e a linha do que se conferiu
  });

  it('cancelar a sangria limpa a mensagem de erro', async () => {
    const user = userEvent.setup();
    instalar({ sessaoAberta: vi.fn(async () => resumo()) });
    await janelaCaixa(user);
    await user.click(await screen.findByRole('button', { name: 'Sangria' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Informe um valor maior que zero');
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sangria pede valor e motivo', async () => {
    const user = userEvent.setup();
    const api = instalar({ sessaoAberta: vi.fn(async () => resumo()) });
    await janelaCaixa(user);
    await user.click(await screen.findByRole('button', { name: 'Sangria' }));
    await user.type(screen.getByLabelText('Valor (R$)'), '10');
    await user.type(screen.getByLabelText('Motivo'), 'banco');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({ tipo: 'sangria', valorCentavos: 1000, motivo: 'banco' }, expect.any(String));
  });
});

describe('Cozinha', () => {
  it('atualiza a fila a cada 5 segundos', async () => {
    vi.useFakeTimers();
    try {
      const filaImpressao = vi.fn(async () => []);
      (window as unknown as { api: unknown }).api = { filaImpressao };
      render(<Cozinha />);
      await vi.advanceTimersByTimeAsync(0);
      const antes = filaImpressao.mock.calls.length;
      await vi.advanceTimersByTimeAsync(5100);
      expect(filaImpressao.mock.calls.length).toBeGreaterThan(antes);
    } finally {
      vi.useRealTimers();
    }
  });

  const linha = (id: string, extra: Partial<ItemFila>): ItemFila => ({
    id, papel: 'cozinha', estado: 'pendente', visto: false, jaImpresso: false, tentativas: 0, erro: null, impressoraId: null,
    criadoEm: '2026-11-28T20:00:00Z',
    conteudo: { tipo: 'pedido', comanda: 'Mesa 3', garcom: 'Ana', hora: '20:00', itens: [{ produto: 'Picanha', quantidade: 1, escolhas: [], observacao: '' }] },
    ...extra,
  });

  it('lista a fila não vista com estado e erro; Reimprimir e Visto chamam a API', async () => {
    const user = userEvent.setup();
    const api = {
      filaImpressao: vi.fn(async () => [
        linha('f1', { estado: 'erro', erro: 'Impressora sem papel', tentativas: 2 }),
        linha('f2', { estado: 'impresso' }),
        linha('f3', { visto: true }),
      ]),
      reimprimir: vi.fn(async () => {}), marcarVisto: vi.fn(async () => {}),
    };
    (window as unknown as { api: unknown }).api = api;
    render(<Cozinha />);
    const itens = await screen.findAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]!.textContent).toContain('Mesa 3');
    expect(itens[0]!.textContent).toContain('Erro');
    expect(itens[0]!.textContent).toContain('Impressora sem papel');
    expect(itens[0]!.textContent).toContain('2 tentativas');
    expect(itens[1]!.textContent).toContain('Impresso');
    await user.click(within(itens[0]!).getByRole('button', { name: 'Reimprimir' }));
    expect(api.reimprimir).toHaveBeenCalledWith('f1');
    await user.click(within(itens[0]!).getByRole('button', { name: 'Visto' }));
    expect(api.marcarVisto).toHaveBeenCalledWith('f1');
  });
});
