// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ResumoSessao } from '@origem/core';
import { App } from '../src/renderer/src/App';
import { saudacao } from '../src/renderer/src/telas/pdv/PaginaCaixa';
import { useAtalhos } from '../src/renderer/src/telas/pdv/Atalhos';
import { dataDoTopo } from '../src/renderer/src/telas/pdv/TopoPdv';
import { numerosDoCaixa, tempoAberto } from '../src/renderer/src/telas/Caixa';
import { ICONES } from '../src/renderer/src/casca/Menu';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana Paula', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } });
afterEach(() => cleanup());

const resumo = (extra: Partial<ResumoSessao> = {}): ResumoSessao => ({
  sessaoId: 's1', abertaEm: new Date(Date.now() - (2 * 60 + 5) * 60_000 - 20_000).toISOString(), operadorId: 'g1', trocoCentavos: 5000,
  porForma: { dinheiro: 2000, pix: 3000, debito: 1500, credito: 0, fiado: 4000 },
  recebimentosFiadoPorForma: { dinheiro: 1000, pix: 500, debito: 0, credito: 0 }, sangriasCentavos: 200, suprimentosCentavos: 300,
  esperadoDinheiroCentavos: 8100, contadoDinheiroCentavos: null, diferencaCentavos: null, fechada: false, ...extra,
});

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), entrarOperador: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => resumo()),
    executarComandoCaixa: vi.fn(async () => ({ eventos: [], resumo: resumo(), jaExecutado: false })),
    devedores: vi.fn(async () => []), comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
    listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), listarPessoas: vi.fn(async () => [ana]),
    listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []),
    aparelhosPendentes: vi.fn(async () => []), aparelhosAprovados: vi.fn(async () => []),
    enderecoServidor: vi.fn(async () => ({ endereco: 'http://192.168.0.10:3777', qrDataUrl: 'data:image/png;base64,AAAA' })),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', descontoMaximoPercentual: 0, atacado: null, atacadoParaTodos: false, atualizadoEm: null })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

async function entrarNoPdv(user: ReturnType<typeof userEvent.setup>) {
  render(<App />);
  await user.click(await screen.findByRole('button', { name: 'Acessar caixa' }));
  await screen.findByRole('button', { name: 'Sair do PDV' });
}

async function abrirJanela(user: ReturnType<typeof userEvent.setup>) {
  await entrarNoPdv(user);
  await user.click(screen.getByRole('button', { name: 'Caixa' }));
  return screen.findByRole('dialog', { name: 'Caixa aberto' });
}

describe('saudação, tempo aberto e números', () => {
  it('Bom dia antes das 12h, Boa tarde até 17h59, Boa noite a partir das 18h, com o primeiro nome', () => {
    expect(saudacao(0, 'Ana Paula')).toBe('Bom dia, Ana!');
    expect(saudacao(11, 'Ana Paula')).toBe('Bom dia, Ana!');
    expect(saudacao(12, 'Ana Paula')).toBe('Boa tarde, Ana!');
    expect(saudacao(17, 'Ana Paula')).toBe('Boa tarde, Ana!');
    expect(saudacao(18, 'Ana Paula')).toBe('Boa noite, Ana!');
    expect(saudacao(23, null)).toBe('Boa noite!');
  });

  it('tempo aberto em XhYY e a data do topo com maiúsculas', () => {
    const t0 = Date.parse('2026-11-28T10:00:00Z');
    expect(tempoAberto('2026-11-28T10:00:00Z', t0 + (21 * 60 + 32) * 60_000)).toBe('21h32');
    expect(tempoAberto('2026-11-28T10:00:00Z', t0 + 5 * 60_000)).toBe('0h05');
    expect(dataDoTopo(new Date(2026, 10, 29, 7, 56))).toBe('Domingo, 29 De Novembro');
  });

  it('VENDAS soma as formas (fiado junto), SALDO é o esperado, ENTRADAS são suprimentos e recebimentos, SAÍDAS são sangrias', () => {
    expect(numerosDoCaixa(resumo())).toEqual({ vendas: 10500, saldo: 8100, entradas: 1800, saidas: 200 });
  });
});

describe('página Caixa', () => {
  it('com o caixa aberto mostra a saudação, o selo com o tempo e a gaveta, e Acessar caixa', async () => {
    instalar();
    render(<App />);
    expect(await screen.findByRole('heading', { name: /^(Bom dia|Boa tarde|Boa noite), Ana!$/ })).toBeTruthy();
    const selo = await screen.findByText(/Seu caixa está aberto há/);
    expect(selo.textContent).toBe('Seu caixa está aberto há 2h05 · R$ 81,00 na gaveta');
    expect(screen.getByRole('button', { name: 'Acessar caixa' })).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull(); // sem as abas antigas Caixa/Balcão/Comandas/Cozinha
  });

  it('com o caixa fechado mostra Caixa fechado, abre com o troco e depois mostra Acessar caixa', async () => {
    const user = userEvent.setup();
    let aberto = false;
    const api = instalar({
      sessaoAberta: vi.fn(async () => (aberto ? resumo() : null)),
      executarComandoCaixa: vi.fn(async () => { aberto = true; return { eventos: [], resumo: resumo(), jaExecutado: false }; }),
    });
    render(<App />);
    expect(await screen.findByText('Caixa fechado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acessar caixa' })).toBeNull();
    await user.type(screen.getByLabelText('Troco inicial (R$)'), '50');
    await user.click(screen.getByRole('button', { name: 'Abrir caixa' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({ tipo: 'abrir_caixa', sessaoId: expect.any(String), trocoCentavos: 5000 }, expect.any(String));
    expect(await screen.findByRole('button', { name: 'Acessar caixa' })).toBeTruthy();
    expect(screen.queryByText('Caixa fechado')).toBeNull();
  });

  it('sem operador pede o PIN antes da página', async () => {
    instalar({ operadorAtual: vi.fn(async () => null) });
    render(<App />);
    expect(await screen.findByText('Entre com seu PIN')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acessar caixa' })).toBeNull();
  });
});

describe('PDV em tela cheia', () => {
  it('Acessar caixa esconde o menu e o topo da casca e mostra o topo do PDV com o operador; sair volta para a página', async () => {
    const user = userEvent.setup();
    instalar();
    await entrarNoPdv(user);
    expect(screen.queryByRole('navigation', { name: 'Módulos' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Notificações' })).toBeNull();
    const topo = screen.getByRole('banner');
    expect(within(topo).getByText('Ana Paula')).toBeTruthy();
    expect(within(topo).getByText('Tudo sincronizado')).toBeTruthy();
    expect(within(topo).getByText(/\d{2}:\d{2}:\d{2}/)).toBeTruthy();
    expect(screen.getByText('Pressione F11 para tela cheia (recomendado)')).toBeTruthy();
    const rodape = screen.getByRole('contentinfo', { name: 'Atalhos' });
    expect(within(rodape).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'F1Ajuda', 'F2Catálogo/Bipe', 'F3Buscar', 'F4Finalizar', 'Shift+F4Orçamento', 'F6Consultar preço', 'F7Cancelar venda',
      'F8Contas a receber', '*Mudar quantidade', 'F9Devolução e troca', 'F10Fechar caixa', 'F11Tela cheia',
    ]);
    await user.click(screen.getByRole('button', { name: 'Sair do PDV' }));
    expect(screen.getByRole('navigation', { name: 'Módulos' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Acessar caixa' })).toBeTruthy();
  });

  it('o erro de sincronização aparece em vermelho no selo', async () => {
    const user = userEvent.setup();
    instalar({ estadoSync: vi.fn(async () => ({ ativo: true, ultimo: null, erro: 'sem rede', restaurando: false })) });
    await entrarNoPdv(user);
    const selo = await screen.findByText('Sincronização: erro: sem rede');
    expect(selo.classList.contains('erro')).toBe(true);
  });

  it('o ícone de ajustes sai do PDV e abre Administração, com o QR do garçom em Aparelhos', async () => {
    const user = userEvent.setup();
    instalar();
    await entrarNoPdv(user);
    await user.click(screen.getByRole('button', { name: 'Ajustes' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Administração' })).toBeTruthy();
    const qr = await screen.findByAltText('QR code para o garçom');
    expect(qr.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(screen.getByText('http://192.168.0.10:3777')).toBeTruthy();
  });
  // Pedidos e Mesas (as faixas) e o aviso de impressão dentro do PDV: pdv-faixas.test.tsx
});

describe('janela Caixa aberto', () => {
  it('mostra o tempo, a data, o operador e os 4 números', async () => {
    const user = userEvent.setup();
    instalar();
    const janela = await abrirJanela(user);
    expect(within(janela).getByText(/^há 2h05 • \d{2}\/\d{2}\/\d{4}$/)).toBeTruthy();
    expect(within(janela).getByText('Operador:').textContent).toBe('Operador: Ana Paula');
    const numero = (rotulo: string) => within(janela).getByText(rotulo).nextElementSibling?.textContent;
    expect(numero('VENDAS')).toBe('R$ 105,00');
    expect(numero('SALDO')).toBe('R$ 81,00');
    expect(numero('ENTRADAS')).toBe('R$ 18,00');
    expect(numero('SAÍDAS')).toBe('R$ 2,00');
  });

  it('Reforço lança suprimento e Sangria lança sangria', async () => {
    const user = userEvent.setup();
    const api = instalar();
    const janela = await abrirJanela(user);
    await user.click(within(janela).getByRole('button', { name: 'Reforço' }));
    await user.type(within(janela).getByLabelText('Valor (R$)'), '20');
    await user.type(within(janela).getByLabelText('Motivo'), 'troco');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({ tipo: 'suprimento', valorCentavos: 2000, motivo: 'troco' }, expect.any(String));
    await user.click(await within(janela).findByRole('button', { name: 'Sangria' }));
    await user.type(within(janela).getByLabelText('Valor (R$)'), '10');
    await user.type(within(janela).getByLabelText('Motivo'), 'banco');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({ tipo: 'sangria', valorCentavos: 1000, motivo: 'banco' }, expect.any(String));
  });

  it('Pausar mostra Em construção', async () => {
    const user = userEvent.setup();
    instalar();
    const janela = await abrirJanela(user);
    await user.click(within(janela).getByRole('button', { name: 'Pausar' }));
    expect(within(janela).getByText('Pausar: Em construção')).toBeTruthy();
  });

  it('Fechar o meu caixa leva ao fechamento; ao fechar volta para a página com Caixa fechado e sem Acessar caixa', async () => {
    const user = userEvent.setup();
    let fechado = false;
    const api = instalar({ sessaoAberta: vi.fn(async () => (fechado ? null : resumo())) });
    const janela = await abrirJanela(user);
    await user.click(within(janela).getByRole('button', { name: 'Fechar o meu caixa' }));
    expect(within(janela).getByText('Dinheiro esperado').parentElement?.textContent).toContain('R$ 81,00');
    await user.type(within(janela).getByLabelText('Dinheiro contado (R$)'), '80');
    expect(within(janela).getByText(/Diferença/).textContent).toContain('−R$ 1,00');
    fechado = true;
    await user.click(within(janela).getByRole('button', { name: 'Fechar caixa' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({ tipo: 'fechar_caixa', contadoDinheiroCentavos: 8000 }, expect.any(String));
    expect(await screen.findByText('Caixa fechado')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Módulos' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acessar caixa' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Abrir caixa' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Caixa fechado e conferido · Diferença: −R$ 1,00 (esperado R$ 81,00, contado R$ 80,00)');
    // a linha aparece uma vez só: trocar de módulo e voltar não mostra de novo
    await user.click(screen.getByRole('button', { name: 'Clientes' }));
    await user.click(screen.getByRole('button', { name: 'Caixa' }));
    await screen.findByRole('button', { name: 'Abrir caixa' });
    expect(screen.queryByText(/Caixa fechado e conferido/)).toBeNull();
  });

  it('com o caixa já fechado, a janela mostra Caixa fechado e Abrir caixa leva para a página', async () => {
    const user = userEvent.setup();
    let fechado = false;
    instalar({ sessaoAberta: vi.fn(async () => (fechado ? null : resumo())) });
    await entrarNoPdv(user);
    fechado = true; // fechado por outro caminho enquanto o PDV estava aberto
    await user.click(screen.getByRole('button', { name: 'Caixa' }));
    const janela = await screen.findByRole('dialog', { name: 'Caixa fechado' });
    expect(within(janela).queryByText('VENDAS')).toBeNull();
    await user.click(within(janela).getByRole('button', { name: 'Abrir caixa' }));
    expect(screen.getByRole('navigation', { name: 'Módulos' })).toBeTruthy();
    expect(await screen.findByLabelText('Troco inicial (R$)')).toBeTruthy();
    expect(screen.queryByText(/Caixa fechado e conferido/)).toBeNull();
  });

  it('fechar com comanda aberta continua recusando: mostra o motivo e fica no PDV', async () => {
    const user = userEvent.setup();
    const api = instalar({ executarComandoCaixa: vi.fn(async () => { throw new Error('Há comandas abertas: feche ou transfira antes de fechar o caixa'); }) });
    const janela = await abrirJanela(user);
    await user.click(within(janela).getByRole('button', { name: 'Fechar o meu caixa' }));
    await user.type(within(janela).getByLabelText('Dinheiro contado (R$)'), '81');
    await user.click(within(janela).getByRole('button', { name: 'Fechar caixa' }));
    expect(api.executarComandoCaixa).toHaveBeenCalled();
    expect((await within(janela).findByRole('alert')).textContent).toBe('Há comandas abertas: feche ou transfira antes de fechar o caixa');
    expect(screen.getByRole('button', { name: 'Sair do PDV' })).toBeTruthy();
  });

  it('F10 abre a janela e Esc fecha', async () => {
    const user = userEvent.setup();
    instalar();
    await entrarNoPdv(user);
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.keyboard('{F10}');
    expect(await screen.findByRole('dialog', { name: 'Caixa aberto' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('F11 chama a tela cheia', async () => {
    const user = userEvent.setup();
    const pedir = vi.fn(async () => {});
    document.documentElement.requestFullscreen = pedir;
    try {
      instalar();
      await entrarNoPdv(user);
      // a busca do Bipe começa com o foco, e o F11 vale assim mesmo
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Buscar produto ou código de barras');
      await user.keyboard('{F11}');
      expect(pedir).toHaveBeenCalledTimes(1);
    } finally {
      delete (document.documentElement as { requestFullscreen?: unknown }).requestFullscreen;
    }
  });
});

describe('useAtalhos', () => {
  function Teste({ mapa }: { mapa: Parameters<typeof useAtalhos>[0] }) {
    useAtalhos(mapa);
    return <input aria-label="Busca" />;
  }

  it('fora de um campo todas valem; dentro de um campo todas menos o *; Shift+F4 é o Orçamento', () => {
    const mapa = { F2: vi.fn(), F4: vi.fn(), 'Shift+F4': vi.fn(), F10: vi.fn(), '*': vi.fn(), Esc: vi.fn() };
    render(<Teste mapa={mapa} />);
    fireEvent.keyDown(document.body, { key: 'F2' });
    fireEvent.keyDown(document.body, { key: '*' });
    fireEvent.keyDown(document.body, { key: 'F4', shiftKey: true });
    expect(mapa.F2).toHaveBeenCalledTimes(1);
    expect(mapa['*']).toHaveBeenCalledTimes(1);
    expect(mapa['Shift+F4']).toHaveBeenCalledTimes(1);
    expect(mapa.F4).not.toHaveBeenCalled();
    const campo = screen.getByLabelText('Busca');
    fireEvent.keyDown(campo, { key: 'F2' });
    fireEvent.keyDown(campo, { key: '*' });
    fireEvent.keyDown(campo, { key: 'F4' });
    fireEvent.keyDown(campo, { key: 'F10' });
    fireEvent.keyDown(campo, { key: 'Escape' });
    fireEvent.keyDown(campo, { key: 'F4', shiftKey: true });
    expect(mapa.F2).toHaveBeenCalledTimes(2);
    expect(mapa['Shift+F4']).toHaveBeenCalledTimes(2);
    expect(mapa['*']).toHaveBeenCalledTimes(1);
    expect(mapa.F4).toHaveBeenCalledTimes(1);
    expect(mapa.F10).toHaveBeenCalledTimes(1);
    expect(mapa.Esc).toHaveBeenCalledTimes(1);
  });

  it('teclas F com Ctrl, Alt ou Meta apertado não valem (Alt+F4 é do sistema); Shift+F4 vale', () => {
    const mapa = { F4: vi.fn(), 'Shift+F4': vi.fn(), F10: vi.fn() };
    render(<Teste mapa={mapa} />);
    expect(fireEvent.keyDown(document.body, { key: 'F4', altKey: true })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'F4', ctrlKey: true })).toBe(true);
    fireEvent.keyDown(document.body, { key: 'F10', metaKey: true });
    fireEvent.keyDown(document.body, { key: 'F4', shiftKey: true, altKey: true });
    expect(mapa.F4).not.toHaveBeenCalled();
    expect(mapa.F10).not.toHaveBeenCalled();
    expect(mapa['Shift+F4']).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'F4', shiftKey: true });
    expect(mapa['Shift+F4']).toHaveBeenCalledTimes(1);
  });
});

describe('janela Caixa: clique fora e selo', () => {
  it('com Reforço, Sangria ou Fechar aberto, o clique fora não fecha a janela; no início, fecha', async () => {
    const user = userEvent.setup();
    instalar();
    const janela = await abrirJanela(user);
    const fundo = janela.parentElement!;
    for (const botao of ['Reforço', 'Sangria', 'Fechar o meu caixa']) {
      await user.click(within(janela).getByRole('button', { name: botao }));
      fireEvent.mouseDown(fundo);
      expect(screen.getByRole('dialog', { name: 'Caixa aberto' })).toBeTruthy();
      await user.click(within(janela).getAllByRole('button', { name: 'Voltar' })[0]!);
    }
    fireEvent.mouseDown(fundo);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('o ícone do selo de sincronização só é o "ok" quando está tudo sincronizado', async () => {
    const user = userEvent.setup();
    instalar({ estadoSync: vi.fn(async () => ({ ativo: true, ultimo: null, erro: 'sem rede', restaurando: false })) });
    await entrarNoPdv(user);
    const selo = await screen.findByText('Sincronização: erro: sem rede');
    expect(selo.querySelector('path')?.getAttribute('d')).not.toBe(ICONES.ok);
    cleanup();
    instalar();
    await entrarNoPdv(user);
    expect(screen.getByText('Tudo sincronizado').querySelector('path')?.getAttribute('d')).toBe(ICONES.ok);
  });
});
