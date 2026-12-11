// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, createEvent, fireEvent, render, screen, within } from '@testing-library/react';
import { FLUXO_PADRAO, type FluxoPedidos } from '@origem/core';
import type { PedidoDoQuadro } from '@origem/db';
import { App } from '../src/renderer/src/App';
import { AO_VIVO_MS, Pedidos } from '../src/renderer/src/telas/pedidos/Pedidos';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '' };
const bia = { id: 'g2', lojaId: 'origem', nome: 'Bia', gerente: true, ativo: true, atualizadoEm: '' };
const haMin = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
const pedido = (numero: number, over: Partial<PedidoDoQuadro> = {}): PedidoDoQuadro => ({
  numero, loteId: `lote${numero}`, comandaId: `c${numero}`, tipo: 'mesa', label: 'Mesa 4', criadoEm: haMin(5),
  itens: [{ itemId: `i${numero}`, produto: 'Batata frita', quantidade: 1, escolhas: [], observacao: '' }],
  status: 'novo', statusEm: haMin(5), ...over,
});

function instalar(pedidos: PedidoDoQuadro[], over: Record<string, unknown> = {}, fluxo: FluxoPedidos = FLUXO_PADRAO) {
  const api = {
    listarPedidos: vi.fn(async () => pedidos),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', fluxoPedidos: fluxo })),
    avancarPedido: vi.fn(async () => ({ pedido: pedidos[0], de: 'novo', para: 'em_preparo', jaExecutado: false })),
    mudarStatusPedido: vi.fn(async () => undefined),
    reimprimirPedido: vi.fn(async () => undefined),
    reimprimirVia: vi.fn(async () => undefined),
    salvarFluxoPedidos: vi.fn(async () => undefined),
    operadorAtual: vi.fn(async () => ana),
    listarPessoas: vi.fn(async () => [ana, bia]),
    entrarOperador: vi.fn(async () => bia),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('Pedidos & Delivery: pedido do QR', () => {
  it('o pedido do QR leva a etiqueta QR e o balcão do QR mostra Balcão · nome; os outros não', async () => {
    instalar([
      pedido(1, { tipo: 'balcao', label: 'Balcão · João', qr: 'balcao' }),
      pedido(2, { tipo: 'mesa', label: 'Mesa 7', qr: 'mesa' }),
      pedido(3, { tipo: 'mesa', label: 'Mesa 4' }),
    ]);
    render(<Pedidos />);
    const c1 = await screen.findByRole('listitem', { name: 'Pedido 1' });
    expect(within(c1).getByText('Balcão · João')).toBeTruthy();
    expect(within(c1).getByText('QR')).toBeTruthy();
    expect(within(screen.getByRole('listitem', { name: 'Pedido 2' })).getByText('QR')).toBeTruthy();
    expect(within(screen.getByRole('listitem', { name: 'Pedido 3' })).queryByText('QR')).toBeNull();
  });
});

describe('Pedidos & Delivery: pedido em foco (vindo dos Pedidos online)', () => {
  it('com a comanda em foco, abre o detalhe daquele pedido na vista Colunas, uma vez só', async () => {
    instalar([pedido(1), pedido(2, { tipo: 'entrega', label: 'Entrega · Marina' })]);
    const u = userEvent.setup();
    render(<Pedidos comandaEmFoco="c2" />);
    const janela = await screen.findByRole('dialog', { name: 'Pedido 2' });
    await u.click(within(janela).getByRole('button', { name: /Fechar/ }));
    expect(screen.queryByRole('dialog')).toBeNull(); // não reabre sozinho na próxima leitura
  });

  it('comanda que não está no quadro: não abre nada e avisa', async () => {
    instalar([pedido(1)]);
    render(<Pedidos comandaEmFoco="c99" />);
    await screen.findByRole('listitem', { name: 'Pedido 1' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await screen.findByRole('status')).textContent).toBe('Este pedido já saiu do quadro de hoje');
  });
});

describe('quadro Pedidos & Delivery: textos do print', () => {
  it('sem pedidos: título, resumo, ao vivo, botões, filtro e a Lista na aba Novos', async () => {
    instalar([]);
    render(<Pedidos />);
    expect(await screen.findByText('Nada na fila agora: nenhum pedido esperando aceite, preparo ou entregador.')).toBeTruthy();
    // o título visível não é um segundo h2 (o da tela vem da casca)
    expect(screen.getByText('Pedidos & Delivery')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Pedidos & Delivery' })).toBeNull();
    expect(screen.getByText('ao vivo · 0 pedidos')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Configurar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Modo leitor status' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recolher resumo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lista', pressed: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Colunas', pressed: false })).toBeTruthy();
    expect(screen.getByText('Mostrando:')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Todas 0', pressed: true })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Loja online 0' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('tab', { name: 'Novos 0', selected: true })).toBeTruthy();
    for (const aba of ['Todos 0', 'Preparo 0', 'Entrega 0', 'Concluídos 0', 'Cancelados 0']) expect(screen.getByRole('tab', { name: aba })).toBeTruthy();
    expect(screen.getByText('Nenhum pedido novo agora. Quando chegar, ele entra aqui.')).toBeTruthy();
    expect(screen.getByText('Escolha um pedido na lista.')).toBeTruthy();
  });

  it('Colunas: Novos, Em preparo, Em entrega e Finalizados com "Sem pedidos"; a vista fica guardada', async () => {
    instalar([]);
    const user = userEvent.setup();
    const { unmount } = render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Colunas' }));
    for (const c of ['Novos', 'Em preparo', 'Em entrega', 'Finalizados']) {
      const col = screen.getByRole('region', { name: c });
      expect(within(col).getByRole('heading', { name: c })).toBeTruthy();
      expect(within(col).getByText('Sem pedidos')).toBeTruthy();
      expect(within(col).getByText('0')).toBeTruthy();
    }
    unmount();
    render(<Pedidos />);
    expect(await screen.findByRole('region', { name: 'Em preparo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Colunas', pressed: true })).toBeTruthy();
  });

  it('Recolher resumo esconde o resumo e fica guardado', async () => {
    instalar([]);
    const user = userEvent.setup();
    const { unmount } = render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Recolher resumo' }));
    expect(screen.queryByText(/Nada na fila agora/)).toBeNull();
    unmount();
    render(<Pedidos />);
    expect(await screen.findByRole('button', { name: 'Mostrar resumo' })).toBeTruthy();
    expect(screen.queryByText(/Nada na fila agora/)).toBeNull();
  });
});

describe('Lista, filtros e detalhe', () => {
  const PEDIDOS = [
    pedido(1),
    pedido(2, { tipo: 'comanda', label: 'C: 24 Walter', status: 'em_preparo' }),
    pedido(3, { tipo: 'balcao', label: 'Balcão', status: 'em_preparo' }),
    pedido(4, { status: 'finalizado' }),
    pedido(5, { tipo: 'comanda', label: 'Cartão 12', status: 'cancelado' }),
  ];

  it('resumo com a contagem; filtros e abas contam; o filtro restringe as abas', async () => {
    instalar(PEDIDOS);
    const user = userEvent.setup();
    render(<Pedidos />);
    expect(await screen.findByText('Na fila agora: 1 novo e 2 em preparo.')).toBeTruthy();
    expect(screen.getByText('ao vivo · 5 pedidos')).toBeTruthy();
    for (const f of ['Todas 5', 'Mesa 2', 'Comanda 2', 'Balcão 1']) expect(screen.getByRole('button', { name: f })).toBeTruthy();
    for (const a of ['Todos 5', 'Novos 1', 'Preparo 2', 'Entrega 0', 'Concluídos 1', 'Cancelados 1']) expect(screen.getByRole('tab', { name: a })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Comanda 2' }));
    for (const a of ['Todos 2', 'Novos 0', 'Preparo 1', 'Cancelados 1']) expect(screen.getByRole('tab', { name: a })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Preparo 1' }));
    const lista = screen.getByRole('list', { name: 'Pedidos' });
    expect(within(lista).getAllByRole('listitem').map((l) => l.getAttribute('aria-label'))).toEqual(['Pedido 2']);
    expect(within(lista).getByText('C: 24 Walter')).toBeTruthy();
    expect(within(lista).getByText('há 5 min')).toBeTruthy();
    expect(within(lista).getByText('1x Batata frita')).toBeTruthy();
  });

  it('o detalhe mostra itens com escolhas, sabores, peso e "sem X"; Avançar mostra o próximo status e avança', async () => {
    const p = pedido(7, { itens: [
      { itemId: 'a', produto: 'Pizza', quantidade: 1, escolhas: ['Borda recheada'], sabores: ['½ Calabresa + ½ Frango'], removidos: ['Cebola'], observacao: 'bem assada' },
      { itemId: 'b', produto: 'Picanha', quantidade: 1, escolhas: [], peso: '0,350 kg', observacao: '' },
    ] });
    const api = instalar([p]);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: /Pedido 7/ }));
    const det = screen.getByRole('region', { name: 'Detalhe do pedido' });
    expect(within(det).getByRole('heading', { name: 'Pedido 7' })).toBeTruthy();
    expect(within(det).getByText('Novo')).toBeTruthy();
    expect(within(det).getByText('Mesa 4')).toBeTruthy();
    expect(within(det).getByText('Borda recheada · ½ Calabresa + ½ Frango · sem Cebola · Obs: bem assada')).toBeTruthy();
    expect(within(det).getByText('0,350 kg')).toBeTruthy();
    await user.click(within(det).getByRole('button', { name: 'Avançar para Em preparo' }));
    expect(api.avancarPedido).toHaveBeenCalledWith({ loteId: 'lote7', comandoId: expect.any(String) });
    expect(await screen.findByText('Pedido 7 → Em preparo')).toBeTruthy();
    await user.click(within(det).getByRole('button', { name: 'Imprimir de novo' }));
    expect(api.reimprimirPedido).toHaveBeenCalledWith('lote7');
  });

  it('Avançar respeita o caminho do tipo: Balcão em preparo vai para Finalizado; finalizado e cancelado não avançam', async () => {
    instalar([pedido(3, { tipo: 'balcao', label: 'Balcão', status: 'em_preparo' }), pedido(4, { status: 'finalizado' }), pedido(5, { status: 'cancelado' })]);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('tab', { name: 'Todos 3' }));
    await user.click(screen.getByRole('button', { name: /Pedido 3/ }));
    expect(screen.getByRole('button', { name: 'Avançar para Finalizado' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Pedido 4/ }));
    expect(screen.queryByRole('button', { name: /^Avançar/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Pedido 5/ }));
    expect(screen.getByText('Cancelado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Avançar/ })).toBeNull();
  });

  it('o "hoje" dos finalizados é do main: a tela não manda `desde`', async () => {
    const api = instalar([]);
    render(<Pedidos />);
    await screen.findByText(/Nada na fila agora/);
    expect(api.listarPedidos).toHaveBeenCalledWith();
  });

  it('duplo clique em Avançar avança uma vez só', async () => {
    let soltar: () => void = () => {};
    const api = instalar([pedido(1)], {
      avancarPedido: vi.fn(() => new Promise((r) => { soltar = () => r({ pedido: pedido(1), de: 'novo', para: 'em_preparo', jaExecutado: false }); })),
    });
    render(<Pedidos />);
    fireEvent.click(await screen.findByRole('button', { name: /Pedido 1/ }));
    const botao = screen.getByRole('button', { name: 'Avançar para Em preparo' });
    fireEvent.click(botao);
    fireEvent.click(botao);
    expect(api.avancarPedido).toHaveBeenCalledTimes(1);
    await act(async () => { soltar(); });
  });
});

describe('Pedidos da loja online: Entrega e Retirada', () => {
  const ONLINE = [
    pedido(1, { tipo: 'entrega', label: 'Entrega · Ana', online: true }),
    pedido(2, { tipo: 'retirada', label: 'Retirada · João', online: true }),
    pedido(3, { tipo: 'entrega', label: 'Entrega · Caio', online: true, status: 'em_entrega' }),
    pedido(4, { tipo: 'retirada', label: 'Retirada · Dora', online: true, status: 'em_entrega' }),
    pedido(5),
  ];

  it('o quadro mostra "Entrega · Ana" e "Retirada · João" com a etiqueta Online; os outros não a levam', async () => {
    instalar(ONLINE);
    render(<Pedidos />);
    const ana = await screen.findByRole('listitem', { name: 'Pedido 1' });
    expect(within(ana).getByText('Entrega · Ana')).toBeTruthy();
    expect(within(ana).getByText('Online')).toBeTruthy();
    const joao = screen.getByRole('listitem', { name: 'Pedido 2' });
    expect(within(joao).getByText('Retirada · João')).toBeTruthy();
    expect(within(joao).getByText('Online')).toBeTruthy();
    expect(within(screen.getByRole('listitem', { name: 'Pedido 5' })).queryByText('Online')).toBeNull();
  });

  it('o filtro tem Entrega e Retirada com a contagem', async () => {
    instalar(ONLINE);
    const user = userEvent.setup();
    render(<Pedidos />);
    expect(await screen.findByRole('button', { name: 'Entrega 2' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retirada 2' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Retirada 2' }));
    await user.click(screen.getByRole('tab', { name: /^Todos/ }));
    expect(within(screen.getByRole('list', { name: 'Pedidos' })).getAllByRole('listitem').map((l) => l.getAttribute('aria-label'))).toEqual(['Pedido 2', 'Pedido 4']);
  });

  it('em entrega: "Saiu para entrega" na Entrega e "Pronto: retire na loja" na Retirada', async () => {
    instalar(ONLINE);
    localStorage.setItem('origem.caixa.pedidos.vista', 'colunas');
    render(<Pedidos />);
    const coluna = await screen.findByRole('region', { name: 'Em entrega' });
    expect(within(within(coluna).getByRole('listitem', { name: 'Pedido 3' })).getByText('Saiu para entrega')).toBeTruthy();
    expect(within(within(coluna).getByRole('listitem', { name: 'Pedido 4' })).getByText('Pronto: retire na loja')).toBeTruthy();
  });

  it('o detalhe usa o rótulo do tipo no status e no Avançar', async () => {
    instalar([pedido(2, { tipo: 'retirada', label: 'Retirada · João', online: true, status: 'em_preparo' })]);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('tab', { name: /^Preparo/ }));
    await user.click(await screen.findByRole('button', { name: /Pedido 2/ }));
    const detalhe = screen.getByRole('region', { name: 'Detalhe do pedido' });
    expect(within(detalhe).getByRole('button', { name: 'Avançar para Pronto: retire na loja' })).toBeTruthy();
    expect(within(detalhe).queryByRole('button', { name: 'Reimprimir via' })).toBeNull();
  });

  it('só a Entrega tem "Reimprimir via"; ele manda a comanda para a via do entregador', async () => {
    const api = instalar(ONLINE);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: /Pedido 1/ }));
    await user.click(screen.getByRole('button', { name: 'Reimprimir via' }));
    expect(api.reimprimirVia).toHaveBeenCalledWith('c1');
    expect(await screen.findByText('A via do pedido 1 foi para a impressão de novo')).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: /^Todos/ }));
    await user.click(screen.getByRole('button', { name: /Pedido 2/ }));
    expect(screen.queryByRole('button', { name: 'Reimprimir via' })).toBeNull();
  });
});

describe('Colunas: arrastar', () => {
  function arrastar(cartao: HTMLElement, coluna: HTMLElement) {
    fireEvent.dragStart(cartao);
    fireEvent.dragOver(coluna);
    const drop = createEvent.drop(coluna);
    fireEvent(coluna, drop);
  }

  it('cancelados não aparecem; arrastar para outra coluna muda o status (avança ou volta); Avançar no cartão', async () => {
    const api = instalar([pedido(1), pedido(2, { status: 'em_entrega' }), pedido(5, { status: 'cancelado' })]);
    localStorage.setItem('origem.caixa.pedidos.vista', 'colunas');
    const user = userEvent.setup();
    render(<Pedidos />);
    const novos = await screen.findByRole('region', { name: 'Novos' });
    expect(await within(novos).findByRole('listitem', { name: 'Pedido 1' })).toBeTruthy();
    expect(screen.queryByRole('listitem', { name: 'Pedido 5' })).toBeNull();
    arrastar(within(novos).getByRole('listitem', { name: 'Pedido 1' }), screen.getByRole('region', { name: 'Em entrega' }));
    await vi.waitFor(() => expect(api.mudarStatusPedido).toHaveBeenCalledWith({ comandaId: 'c1', loteId: 'lote1', status: 'em_entrega', comandoId: expect.any(String) }));
    expect(await screen.findByText('Pedido 1 → Em entrega')).toBeTruthy();
    arrastar(screen.getByRole('listitem', { name: 'Pedido 2' }), novos);
    await vi.waitFor(() => expect(api.mudarStatusPedido).toHaveBeenLastCalledWith(expect.objectContaining({ loteId: 'lote2', status: 'novo' })));
    expect(await screen.findByText('Pedido 2 → Novo')).toBeTruthy();
    await user.click(within(within(novos).getByRole('listitem', { name: 'Pedido 1' })).getByRole('button', { name: 'Avançar' }));
    expect(api.avancarPedido).toHaveBeenCalledWith({ loteId: 'lote1', comandoId: expect.any(String) });
  });

  it('clicar no cartão abre o detalhe: Avançar e Mover para pelo teclado', async () => {
    const api = instalar([pedido(1)]);
    localStorage.setItem('origem.caixa.pedidos.vista', 'colunas');
    const user = userEvent.setup();
    render(<Pedidos />);
    const cartao = await screen.findByRole('listitem', { name: 'Pedido 1' });
    within(cartao).getByRole('button', { name: /Pedido 1/ }).focus();
    await user.keyboard('{Enter}');
    const janela = screen.getByRole('dialog', { name: 'Pedido 1' });
    expect(within(janela).getByRole('button', { name: 'Avançar para Em preparo' })).toBeTruthy();
    const mover = within(janela).getByRole('group', { name: 'Mover para' });
    expect(within(mover).getAllByRole('button').map((b) => b.textContent)).toEqual(['Em preparo', 'Em entrega', 'Finalizado']);
    await user.click(within(mover).getByRole('button', { name: 'Em entrega' }));
    await vi.waitFor(() => expect(api.mudarStatusPedido).toHaveBeenCalledWith(expect.objectContaining({ loteId: 'lote1', status: 'em_entrega' })));
    await user.click(within(janela).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('soltar numa coluna fora do caminho do tipo não muda e avisa', async () => {
    const api = instalar([pedido(3, { tipo: 'balcao', label: 'Balcão' })]);
    localStorage.setItem('origem.caixa.pedidos.vista', 'colunas');
    render(<Pedidos />);
    const cartao = await screen.findByRole('listitem', { name: 'Pedido 3' });
    arrastar(cartao, screen.getByRole('region', { name: 'Em entrega' }));
    expect(await screen.findByText('Este pedido não passa por Em entrega')).toBeTruthy();
    expect(api.mudarStatusPedido).not.toHaveBeenCalled();
    arrastar(screen.getByRole('listitem', { name: 'Pedido 3' }), screen.getByRole('region', { name: 'Novos' })); // a mesma coluna: nada
    expect(api.mudarStatusPedido).not.toHaveBeenCalled();
  });
});

describe('Configurar', () => {
  it('mostra Mesa, Comanda e Balcão com Em preparo e Em entrega; salvar pede o PIN do gerente', async () => {
    const api = instalar([]);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Configurar' }));
    const janela = screen.getByRole('dialog', { name: 'Configurar' });
    expect((within(janela).getByRole('switch', { name: 'Balcão: Em preparo' }) as HTMLInputElement).checked).toBe(true);
    expect((within(janela).getByRole('switch', { name: 'Balcão: Em entrega' }) as HTMLInputElement).checked).toBe(false);
    expect((within(janela).getByRole('switch', { name: 'Mesa: Em entrega' }) as HTMLInputElement).checked).toBe(true);
    await user.click(within(janela).getByRole('switch', { name: 'Mesa: Em entrega' }));
    await user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(api.salvarFluxoPedidos).not.toHaveBeenCalled(); // Ana não é gerente
    expect(within(janela).getByText('Salvar precisa do PIN de um gerente.')).toBeTruthy();
    await user.type(within(janela).getByLabelText('PIN do gerente'), '9999');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    expect(api.entrarOperador).toHaveBeenCalledWith('9999', { exigirGerente: true });
    expect(api.salvarFluxoPedidos).toHaveBeenCalledWith({ ...FLUXO_PADRAO, mesa: { preparo: true, entrega: false } });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('Caminho dos pedidos salvo')).toBeTruthy();
  });

  it('mostra Entrega e Retirada com os interruptores (Em preparo e Em entrega ligados); salvar pede o gerente como hoje', async () => {
    const api = instalar([]);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Configurar' }));
    const janela = screen.getByRole('dialog', { name: 'Configurar' });
    for (const tipo of ['Entrega', 'Retirada']) {
      expect((within(janela).getByRole('switch', { name: `${tipo}: Em preparo` }) as HTMLInputElement).checked).toBe(true);
      expect((within(janela).getByRole('switch', { name: `${tipo}: Em entrega` }) as HTMLInputElement).checked).toBe(true);
    }
    await user.click(within(janela).getByRole('switch', { name: 'Retirada: Em entrega' }));
    await user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(api.salvarFluxoPedidos).not.toHaveBeenCalled(); // Ana não é gerente
    expect(within(janela).getByText('Salvar precisa do PIN de um gerente.')).toBeTruthy();
    await user.type(within(janela).getByLabelText('PIN do gerente'), '9999');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    expect(api.salvarFluxoPedidos).toHaveBeenCalledWith({ ...FLUXO_PADRAO, retirada: { preparo: true, entrega: false } });
  });

  it('com o operador gerente, salva direto; PIN errado mostra o erro', async () => {
    const api = instalar([], { operadorAtual: vi.fn(async () => bia) });
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Configurar' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(api.salvarFluxoPedidos).toHaveBeenCalledWith(FLUXO_PADRAO);

    const api2 = instalar([], { entrarOperador: vi.fn(async () => { throw new Error('Este PIN não é de gerente'); }) });
    await user.click(screen.getByRole('button', { name: 'Configurar' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await user.type(screen.getByLabelText('PIN do gerente'), '1234');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Este PIN não é de gerente')).toBeTruthy();
    expect(api2.salvarFluxoPedidos).not.toHaveBeenCalled();
  });

  it('o botão do leitor abre o Modo leitor status', async () => {
    instalar([]);
    const user = userEvent.setup();
    render(<Pedidos />);
    await user.click(await screen.findByRole('button', { name: 'Modo leitor status' }));
    expect(screen.getByRole('dialog', { name: 'Modo leitor status' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'CANCELAR' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('ao vivo', () => {
  it('lê de novo a cada 3 s e mostra o pedido novo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let lista: PedidoDoQuadro[] = [];
    const api = instalar([], { listarPedidos: vi.fn(async () => lista) });
    render(<Pedidos />);
    await screen.findByText('ao vivo · 0 pedidos');
    lista = [pedido(9)];
    await act(async () => { await vi.advanceTimersByTimeAsync(AO_VIVO_MS); });
    expect(await screen.findByText('ao vivo · 1 pedido')).toBeTruthy();
    expect(screen.getByRole('listitem', { name: 'Pedido 9' })).toBeTruthy();
    expect(api.listarPedidos.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});

describe('no menu', () => {
  it('Pedidos & Delivery deixa de estar em construção: pede o PIN e depois mostra o quadro', async () => {
    const api = instalar([], {
      operadorAtual: vi.fn(async () => null), entrarOperador: vi.fn(async () => ana),
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      filaImpressao: vi.fn(async () => []), sessaoAberta: vi.fn(async () => null),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Pedidos & Delivery' }));
    expect(screen.queryByText('Este módulo está sendo construído. Em breve ele aparece aqui.')).toBeNull();
    await user.type(await screen.findByLabelText('PIN'), '1234{Enter}');
    expect(await screen.findByText('Nada na fila agora: nenhum pedido esperando aceite, preparo ou entregador.')).toBeTruthy();
    expect(api.listarPedidos).toHaveBeenCalled();
  });
});
