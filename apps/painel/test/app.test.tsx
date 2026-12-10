// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';
import { criarCliente, type ResumoPainel } from '../src/cliente';

const resumo: ResumoPainel = {
  geradoEm: '2026-11-29T15:00:00.000Z',
  caixa: {
    aberto: true, abertaEm: '2026-11-29T11:00:00.000Z', operador: 'Bia', trocoCentavos: 10000,
    porForma: { dinheiro: 5000, pix: 12000, debito: 0, credito: 3000, fiado: 2500 }, recebidoCentavos: 22500,
    recebimentosFiadoPorForma: { dinheiro: 1000, pix: 700, debito: 0, credito: 0 },
    sangriasCentavos: 0, suprimentosCentavos: 0, esperadoDinheiroCentavos: 16000,
  },
  comandas: [{ id: 'c1', nome: 'Mesa 2', abertaEm: '2026-11-29T14:00:00.000Z', itens: 3, totalCentavos: 2400, restanteCentavos: 2400 }],
  abertoCentavos: 2400,
  mesas: { total: 10, ocupadas: 1 },
  estoqueBaixo: [{ id: 'gelo', nome: 'Gelo', unidade: 'kg', saldo: 2, minimo: 10 }],
  produtosAtivos: 50,
  vendas: {
    totalCentavos: 20000, comandas: 4, ticketMedioCentavos: 5000, porHora: Array.from({ length: 24 }, (_, h) => (h === 12 ? 20000 : 0)),
    ultimos: [{ id: 'p1', em: '2026-11-29T14:30:00.000Z', comanda: 'Cartão 9', forma: 'pix', valorCentavos: 4500 }],
  },
};

const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('painel do dono', () => {
  it('pede acesso, espera aprovação, entra com PIN de gerente e mostra o resumo', async () => {
    let aprovado = false;
    let logado = false;
    const buscar = vi.fn(async (url: string, init?: RequestInit) => {
      const caminho = new URL(url).pathname;
      const cab = (init?.headers ?? {}) as Record<string, string>;
      if (caminho === '/api/aparelho') return resposta(200, { aparelhoId: 'a1', token: 't1' });
      if (caminho === '/api/entrar') {
        logado = true;
        return resposta(200, { sessaoToken: 's1', pessoa: { id: 'bia', nome: 'Bia', gerente: true } });
      }
      if (caminho === '/api/painel') {
        if (!aprovado) return resposta(403, { erro: 'Aparelho aguardando aprovação no caixa' });
        if (!logado || cab['authorization'] !== 'Bearer s1') return resposta(401, { erro: 'Entre com seu PIN' });
        return resposta(200, resumo);
      }
      return resposta(404, { erro: 'Não encontrado' });
    });
    const u = userEvent.setup();
    render(<App cliente={criarCliente('http://loja', localStorage, buscar as unknown as typeof fetch)} />);

    await u.type(await screen.findByLabelText('Nome do aparelho'), 'PC do escritório');
    await u.click(screen.getByRole('button', { name: 'Pedir acesso' }));
    await screen.findByText(/Aprove este aparelho/);

    aprovado = true;
    await u.click(screen.getByRole('button', { name: 'Já aprovei' }));
    await u.type(await screen.findByLabelText('PIN'), '9999');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Comandas abertas')).toBeTruthy();
    expect(screen.getByText('Mesa 2')).toBeTruthy();
    expect(screen.getByText('1 de 10')).toBeTruthy();
    expect(screen.getByText('Gelo')).toBeTruthy();
    expect(screen.getByText(/Aberto às .* por Bia/)).toBeTruthy();
    expect(screen.getByText('Ticket médio')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Vendas por hora' })).toBeTruthy();
    expect(screen.getByText('Cartão 9')).toBeTruthy();
    const caixa = screen.getByRole('heading', { name: 'Caixa' }).closest('section')!;
    expect([...caixa.querySelectorAll('tr')].map((tr) => [...tr.cells].map((td) => td.textContent!.replace(/\s+/g, ' ')).join(' '))).toEqual([
      'Dinheiro R$ 50,00', 'Pix R$ 120,00', 'Débito R$ 0,00', 'Crédito R$ 30,00', 'Fiado (a prazo) R$ 25,00',
      'Recebimento de fiado', 'Dinheiro R$ 10,00', 'Pix R$ 7,00',
      'Troco inicial R$ 100,00', 'Suprimentos R$ 0,00', 'Sangrias R$ 0,00', 'Dinheiro esperado na gaveta R$ 160,00',
    ]);
  });

  it('PIN de garçom não entra no painel', async () => {
    localStorage.setItem('origem.aparelho', JSON.stringify({ aparelhoId: 'a1', token: 't1' }));
    const buscar = vi.fn(async (url: string) => {
      const caminho = new URL(url).pathname;
      if (caminho === '/api/entrar') return resposta(200, { sessaoToken: 's1', pessoa: { id: 'ana', nome: 'Ana', gerente: false } });
      return resposta(401, { erro: 'Entre com seu PIN' });
    });
    const u = userEvent.setup();
    render(<App cliente={criarCliente('http://loja', localStorage, buscar as unknown as typeof fetch)} />);
    await u.type(await screen.findByLabelText('PIN'), '1234');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Precisa do PIN de um gerente');
    expect(localStorage.getItem('origem.painel.sessao')).toBeNull();
  });

  describe('tema da loja', () => {
    const temaBandana = {
      versao: 'v1', versaoModo: 'm1', modo: 'claro', logos: { claro: null, escuro: null }, logoMenu: { claro: 100, escuro: 100 },
      login: { mostrarLogo: false, mensagem: '' },
      variaveis: { claro: { '--cor': '#2f5fd0' }, escuro: { '--cor': '#2f5fd0' } },
    };
    const abrir = async (buscar: ReturnType<typeof vi.fn>) => {
      render(<App cliente={criarCliente('http://loja', localStorage, buscar as unknown as typeof fetch)} />);
      await screen.findByLabelText('Nome do aparelho');
    };

    it('aplica as variáveis do tema da loja ao abrir', async () => {
      document.documentElement.style.removeProperty('--cor');
      const buscar = vi.fn(async (url: string) => (new URL(url).pathname === '/api/tema' ? resposta(200, temaBandana) : resposta(403, { erro: 'Aparelho não cadastrado: peça acesso de novo' })));
      await abrir(buscar);
      await waitFor(() => expect(document.documentElement.style.getPropertyValue('--cor')).toBe('#2f5fd0'));
      expect(document.documentElement.dataset['theme']).toBe('light');
    });

    it('com o caixa fora do ar não aplica nada e não dá erro', async () => {
      document.documentElement.style.removeProperty('--cor');
      const buscar = vi.fn(async (url: string) => {
        if (new URL(url).pathname === '/api/tema') throw new TypeError('Failed to fetch');
        return resposta(403, { erro: 'Aparelho não cadastrado: peça acesso de novo' });
      });
      await abrir(buscar);
      await new Promise((r) => setTimeout(r, 20));
      expect(document.documentElement.style.getPropertyValue('--cor')).toBe('');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
