// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { FLUXO_PADRAO } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { App } from '../src/renderer/src/App';
import { Pedidos } from '../src/renderer/src/telas/pedidos/Pedidos';
import { FaixaLeitor } from '../src/renderer/src/casca/FaixaLeitor';
import { CHAVE_LEITOR, desativarLeitor, INTERVALO_LEITURA_MS, relerLeitor } from '../src/renderer/src/telas/pedidos/leitorKanban';
import { ENTER_EXTRA_MS } from '../src/renderer/src/telas/pedidos/useLeitorKanban';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '' };
const pedido = (numero: number): PedidoDoQuadro => ({
  numero, loteId: `lote${numero}`, comandaId: `c${numero}`, tipo: 'mesa', label: 'Mesa 4', criadoEm: new Date().toISOString(),
  itens: [{ itemId: `i${numero}`, produto: 'Batata frita', quantidade: 1, escolhas: [], observacao: '' }],
  status: 'novo', statusEm: new Date().toISOString(),
});

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarPedidos: vi.fn(async () => [] as PedidoDoQuadro[]),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', fluxoPedidos: FLUXO_PADRAO })),
    avancarPedido: vi.fn(async () => ({ pedido: pedido(123), de: 'novo', para: 'em_preparo', jaExecutado: false })),
    operadorAtual: vi.fn(async () => ana),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

/** O leitor "digita" o código: cada tecla 5 ms depois da anterior, e o Enter no fim. */
async function bipar(codigo: string, alvo: Element = document.body, passo = 5) {
  for (const k of [...codigo, 'Enter']) {
    fireEvent.keyDown(alvo, { key: k });
    await act(async () => { await vi.advanceTimersByTimeAsync(passo); });
  }
}
const faixa = () => screen.getByRole('region', { name: 'Leitor de pedidos' });

beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } desativarLeitor(); });
afterEach(() => { cleanup(); vi.useRealTimers(); desativarLeitor(); });

describe('Modo leitor status: textos do print', () => {
  it('LEITOR KANBAN: título, subtítulo, selo INATIVO, abas, Como funciona e os botões', async () => {
    instalar();
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Modo leitor status' }));
    const janela = screen.getByRole('dialog', { name: 'Modo leitor status' });
    const j = within(janela);
    expect(j.getByText('Leia o código de barras impresso no pedido e ele avança para o próximo status')).toBeTruthy();
    expect(j.getByText('INATIVO')).toBeTruthy();
    expect(j.getByRole('tab', { name: 'LEITOR KANBAN', selected: true })).toBeTruthy();
    expect(j.getByRole('tab', { name: 'LEITOR NO CELULAR', selected: false })).toBeTruthy();
    expect(j.getByText('Como funciona')).toBeTruthy();
    const itens = j.getAllByRole('listitem').map((li) => li.textContent);
    expect(itens).toEqual([
      'A ativação vale só para este computador. Cada terminal ativa o seu leitor.',
      'O leitor precisa ser USB ou Bluetooth no modo teclado (HID) — sem app dedicado.',
      'Qualquer ação manual no sistema pausa a escuta. Reative por aqui ou pela faixa verde.',
      'A leitura sempre avança o pedido para o próximo status configurado para o tipo de venda.',
    ]);
    expect(j.getByText('este computador').tagName).toBe('STRONG');
    expect(j.getByText('teclado (HID)').tagName).toBe('STRONG');
    expect(j.getByText('pausa').tagName).toBe('STRONG');
    expect(j.getByText('próximo status').tagName).toBe('STRONG');
    expect(j.getByRole('button', { name: 'ATIVAR NESTE COMPUTADOR' })).toBeTruthy();
    await user.click(j.getByRole('button', { name: 'CANCELAR' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem(CHAVE_LEITOR)).toBeNull();
  });

  // a aba LEITOR NO CELULAR tem os testes dela em leitor-celular-tela.test.tsx
});

describe('ativação por computador', () => {
  it('ATIVAR guarda neste computador, liga a faixa; reabrir mostra ATIVO e DESATIVAR desliga', async () => {
    instalar();
    const user = userEvent.setup();
    render(<><FaixaLeitor /><Pedidos /></>);
    expect(screen.queryByRole('region', { name: 'Leitor de pedidos' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Modo leitor status' }));
    await user.click(screen.getByRole('button', { name: 'ATIVAR NESTE COMPUTADOR' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem(CHAVE_LEITOR)).toBe('ativo');
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Modo leitor status' }));
    const j = within(screen.getByRole('dialog', { name: 'Modo leitor status' }));
    expect(j.getByText('ATIVO')).toBeTruthy();
    expect(j.queryByText('INATIVO')).toBeNull();
    await user.click(j.getByRole('button', { name: 'DESATIVAR NESTE COMPUTADOR' }));
    expect(localStorage.getItem(CHAVE_LEITOR)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Leitor de pedidos' })).toBeNull();
  });

  it('o × da faixa desativa neste computador', async () => {
    localStorage.setItem(CHAVE_LEITOR, 'ativo');
    relerLeitor();
    instalar();
    const user = userEvent.setup();
    render(<FaixaLeitor />);
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Desativar leitor' }));
    expect(localStorage.getItem(CHAVE_LEITOR)).toBeNull();
    expect(screen.queryByRole('region', { name: 'Leitor de pedidos' })).toBeNull();
  });

  it('com o leitor guardado como ativo, a casca já abre com a faixa (em qualquer tela)', async () => {
    localStorage.setItem(CHAVE_LEITOR, 'ativo');
    relerLeitor();
    instalar({
      operadorAtual: vi.fn(async () => null), estadoSync: vi.fn(async () => null), sessaoAberta: vi.fn(async () => null),
      listarInsumos: vi.fn(async () => []), saldos: vi.fn(async () => []), devedores: vi.fn(async () => []),
      aPagarPorFornecedor: vi.fn(async () => []), filaImpressao: vi.fn(async () => []),
    });
    render(<App />);
    expect(await screen.findByText('Leitor ativo')).toBeTruthy();
  });
});

describe('escuta (Review Focus 5)', () => {
  function ligar() {
    localStorage.setItem(CHAVE_LEITOR, 'ativo');
    relerLeitor();
    vi.useFakeTimers({ shouldAdvanceTime: false });
  }

  it('leitura rápida + Enter fora de campo avança o pedido e mostra o aviso', async () => {
    ligar();
    const api = instalar();
    render(<FaixaLeitor />);
    await bipar('000123');
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
    const arg = (api.avancarPedido.mock.calls[0] as unknown as [{ numero: string; comandoId: string }])[0];
    expect(arg.numero).toBe('000123');
    expect(typeof arg.comandoId).toBe('string');
    expect(screen.getByRole('status').textContent).toBe('Pedido 123 → Em preparo');
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();

    // uma segunda leitura manda outro comandoId
    await bipar('000123');
    const arg2 = (api.avancarPedido.mock.calls[1] as unknown as [{ comandoId: string }])[0];
    expect(arg2.comandoId).not.toBe(arg.comandoId);
  });

  it('o erro da leitura vira o aviso', async () => {
    ligar();
    instalar({ avancarPedido: vi.fn(async () => { throw new Error('Pedido 123 não encontrado'); }) });
    render(<FaixaLeitor />);
    await bipar('000123');
    expect(screen.getByRole('alert').textContent).toBe('Pedido 123 não encontrado');
  });

  it('o Enter da leitura não aperta o botão que estiver com o foco', async () => {
    ligar();
    const api = instalar();
    const apertou = vi.fn();
    render(<><FaixaLeitor /><button type="button" onKeyDown={(e) => { if (e.key === 'Enter') apertou(); }}>Outro</button></>);
    const botao = screen.getByRole('button', { name: 'Outro' });
    botao.focus();
    await bipar('000123', botao);
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
    expect(apertou).not.toHaveBeenCalled();
  });

  it('digitação manual (teclas lentas) pausa a escuta, e a leitura pausada não avança', async () => {
    ligar();
    const api = instalar();
    render(<FaixaLeitor />);
    await bipar('000123', document.body, INTERVALO_LEITURA_MS + 10);
    expect(api.avancarPedido).not.toHaveBeenCalled();
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
    await bipar('000124');
    expect(api.avancarPedido).not.toHaveBeenCalled();
  });

  it('uma tecla qualquer, poucos dígitos ou digitar num campo pausam', async () => {
    ligar();
    const api = instalar();
    render(<><FaixaLeitor /><input aria-label="Busca" /></>);
    // tecla de letra
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
    fireEvent.click(within(faixa()).getByRole('button', { name: 'Leitor pausado — clique para reativar' }));
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();

    // 3 dígitos rápidos + Enter: não é leitura
    await bipar('123');
    expect(api.avancarPedido).not.toHaveBeenCalled();
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
    fireEvent.click(within(faixa()).getByRole('button', { name: 'Leitor pausado — clique para reativar' }));

    // os dígitos rápidos num campo de texto são do campo, não do leitor
    await bipar('000123', screen.getByLabelText('Busca'));
    expect(api.avancarPedido).not.toHaveBeenCalled();
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
  });

  it('um clique fora da faixa pausa; o clique na faixa reativa e a leitura volta a avançar', async () => {
    ligar();
    const api = instalar();
    render(<><FaixaLeitor /><p>Outra coisa</p></>);
    fireEvent.mouseDown(screen.getByText('Outra coisa'));
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
    await bipar('000123');
    expect(api.avancarPedido).not.toHaveBeenCalled();

    const reativar = within(faixa()).getByRole('button', { name: 'Leitor pausado — clique para reativar' });
    fireEvent.mouseDown(reativar);
    fireEvent.click(reativar);
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();
    await bipar('000123');
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
  });

  it('leitor CR+LF: o segundo Enter logo depois da leitura não pausa nem aperta o botão com foco', async () => {
    ligar();
    const api = instalar();
    const apertou = vi.fn();
    render(<><FaixaLeitor /><button type="button" onKeyDown={(e) => { if (e.key === 'Enter') apertou(); }}>Outro</button></>);
    const botao = screen.getByRole('button', { name: 'Outro' });
    botao.focus();
    await bipar('000123', botao);
    const lf = fireEvent.keyDown(botao, { key: 'Enter' });
    expect(lf).toBe(false); // preventDefault
    expect(apertou).not.toHaveBeenCalled();
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
    expect((api.avancarPedido.mock.calls[0] as unknown as [{ leitura: boolean }])[0].leitura).toBe(true);
    // um Enter bem depois (e sem leitura) é ação manual: pausa
    await act(async () => { await vi.advanceTimersByTimeAsync(ENTER_EXTRA_MS + 50); });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
  });

  it('com uma janela modal aberta, o leitor não lê nem pausa', async () => {
    ligar();
    const api = instalar();
    render(<><FaixaLeitor /><div role="dialog" aria-modal="true"><button type="button">Dentro</button></div></>);
    await bipar('000123');
    fireEvent.keyDown(document.body, { key: 'a' });
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Dentro' }));
    expect(api.avancarPedido).not.toHaveBeenCalled();
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();
  });

  it('os intervalos vêm do e.timeStamp: teclas rápidas que o JS só processou depois ainda são leitura', async () => {
    ligar();
    const api = instalar();
    render(<FaixaLeitor />);
    // eventos com carimbos 5 ms um do outro, despachados todos só agora (o JS estava ocupado)
    const base = Date.now() - 1000;
    [...'000123', 'Enter'].forEach((k, i) => {
      const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'timeStamp', { value: base + i * 5 });
      document.body.dispatchEvent(ev);
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();
    // o contrário: despachadas juntas agora, mas com carimbos 60 ms um do outro = gente digitando
    const depois = Date.now() + 1000;
    act(() => {
      [...'000124', 'Enter'].forEach((k, i) => {
        const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'timeStamp', { value: depois + i * (INTERVALO_LEITURA_MS + 10) });
        document.body.dispatchEvent(ev);
      });
    });
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
  });

  it('um dígito sozinho não pausa por timer; a pausa vem na próxima tecla lenta', async () => {
    ligar();
    instalar();
    render(<FaixaLeitor />);
    fireEvent.keyDown(document.body, { key: '1' });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(within(faixa()).getByText('Leitor ativo')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: '2' });
    expect(within(faixa()).getByText('Leitor pausado — clique para reativar')).toBeTruthy();
  });
  it('depois de uma leitura, o quadro aberto lê os pedidos de novo', async () => {
    ligar();
    const api = instalar();
    render(<><FaixaLeitor /><Pedidos /></>);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const antes = api.listarPedidos.mock.calls.length;
    await bipar('000123');
    expect(api.listarPedidos.mock.calls.length).toBeGreaterThan(antes);
  });
});
