// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Produto } from '@origem/core';
import { App } from '../src/renderer/src/App';

const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana Paula', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const base = { lojaId: 'origem', ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const produto = (id: string, nome: string, precoCentavos: number, extra: Partial<Produto> = {}): Produto => ({
  ...base, id, nome, categoria: 'Bar', precoCentavos, codigo: null, faixasPreco: [], combo: null, promocao: null, ficha: { fixos: [], grupos: [] }, ...extra,
});
const umDia = 24 * 60 * 60_000;
const PRODUTOS = [
  produto('chopp', 'Chopp', 1000, { codigo: '789', faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 800 }] }),
  produto('agua', 'Água', 400, {
    codigo: '111',
    promocao: { precoCentavos: 300, inicio: new Date(Date.now() - umDia).toISOString(), fim: new Date(Date.now() + umDia).toISOString() },
  }),
];
const cliente = (id: string, nome: string) => ({ id, lojaId: 'origem', nome, telefone: '', email: null });

beforeEach(() => {
  try { localStorage.clear(); } catch { /* sem Storage */ }
  instalar();
});
afterEach(() => cleanup());

function instalar(over: Record<string, unknown> = {}) {
  const resumo = {
    sessaoId: 's1', abertaEm: new Date(Date.now() - 60 * 60_000).toISOString(), operadorId: 'g1', trocoCentavos: 0,
    porForma: { dinheiro: 0, pix: 0, debito: 0, credito: 0, fiado: 0 }, recebimentosFiadoPorForma: { dinheiro: 0, pix: 0, debito: 0, credito: 0 },
    sangriasCentavos: 0, suprimentosCentavos: 0, esperadoDinheiroCentavos: 0, contadoDinheiroCentavos: null, diferencaCentavos: null, fechada: false,
  };
  const api = {
    estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
    operadorAtual: vi.fn(async () => ana), entrarOperador: vi.fn(async () => ana),
    sessaoAberta: vi.fn(async () => resumo),
    executarComando: vi.fn(async () => { throw new Error('não devia lançar'); }),
    comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
    listarProdutos: vi.fn(async () => PRODUTOS), listarPessoas: vi.fn(async () => [ana]),
    listarMesas: vi.fn(async () => [{ id: 'm7', lojaId: 'origem', numero: 7, nome: null, ativo: true, atualizadoEm: '' }]),
    listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []),
    devedores: vi.fn(async () => [{ clienteId: 'c1', devidoCentavos: 4500 }, { clienteId: 'c2', devidoCentavos: 0 }, { clienteId: 'c3', devidoCentavos: 1250 }]),
    listarClientes: vi.fn(async () => [cliente('c1', 'Maria Souza'), cliente('c2', 'João em dia'), cliente('c3', 'Pedro Lima')]),
    perfilCliente: vi.fn(() => new Promise(() => {})),
    aparelhosPendentes: vi.fn(async () => []), aparelhosAprovados: vi.fn(async () => []),
    lerConfigLoja: vi.fn(async () => ({ lojaId: 'origem', descontoMaximoPercentual: 0, atacado: null, atacadoParaTodos: false, atualizadoEm: null })),
    listarPedidos: vi.fn(async () => []),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

async function entrarNoPdv() {
  const user = userEvent.setup();
  render(<App />);
  await user.click(await screen.findByRole('button', { name: 'Acessar caixa' }));
  await screen.findByRole('button', { name: 'Sair do PDV' });
  await screen.findByText('Bipe um produto para adicionar ao carrinho');
  return user;
}

const faixa = () => screen.getByRole('region', { name: /^Faixa / });
const vendaVisivel = () => screen.getByText('Bipe um produto para adicionar ao carrinho').closest('[hidden]') === null;

describe('faixas Mesas e Pedidos', () => {
  it('Mesas mostra a faixa (Voltar ao caixa Esc, título e subtítulo) e o mapa; a barra some; Esc volta', async () => {
    const user = await entrarNoPdv();
    await user.click(screen.getByRole('button', { name: 'Mesas' }));
    expect(within(faixa()).getByRole('heading', { name: 'Mesas' })).toBeTruthy();
    expect(within(faixa()).getByText('Comandas abertas · atualiza sozinho')).toBeTruthy();
    const voltar = within(faixa()).getByRole('button', { name: /Voltar ao caixa/ });
    expect(voltar.textContent).toContain('Esc');
    expect(await screen.findByRole('button', { name: /^Mesa 7/ })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Cartões' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Buscar produto ou código de barras' })).toBeNull(); // a barra dá lugar à faixa
    expect(vendaVisivel()).toBe(false);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: /^Faixa / })).toBeNull();
    expect(vendaVisivel()).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Buscar produto ou código de barras');
  });

  it('Pedidos sai do PDV e abre o quadro Pedidos & Delivery', async () => {
    const user = await entrarNoPdv();
    await user.click(screen.getByRole('button', { name: 'Pedidos' }));
    expect(screen.queryByRole('button', { name: 'Sair do PDV' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pedidos & Delivery');
    expect(await screen.findByText('Nada na fila agora: nenhum pedido esperando aceite, preparo ou entregador.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pedidos & Delivery' }).className).toContain('ativo'); // o item do menu
  });

  it('Orçamentos, Consignado e Shift+F4 abrem a faixa com Em construção', async () => {
    const user = await entrarNoPdv();
    await user.click(screen.getByRole('button', { name: 'Consignado' }));
    expect(within(faixa()).getByRole('heading', { name: 'Consignado' })).toBeTruthy();
    expect(within(faixa()).getByText('Em construção')).toBeTruthy();
    await user.keyboard('{Escape}');
    await user.keyboard('{Shift>}{F4}{/Shift}');
    expect(within(faixa()).getByRole('heading', { name: 'Orçamentos' })).toBeTruthy();
  });

  it('o aviso de impressão dentro do PDV abre a faixa com a fila de impressão (Review Focus 5); Voltar ao caixa volta', async () => {
    const haUmMinuto = new Date(Date.now() - 60_000).toISOString();
    instalar({ filaImpressao: vi.fn(async () => [{
      id: 'f1', papel: 'cozinha', estado: 'erro', visto: false, jaImpresso: false, tentativas: 1, erro: 'Sem papel', impressoraId: null,
      criadoEm: haUmMinuto,
      conteudo: { tipo: 'pedido', comanda: 'Mesa 3', garcom: 'Ana', hora: '', itens: [{ produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' }] },
    }]) });
    const user = await entrarNoPdv();
    await user.click(await screen.findByRole('button', { name: /Impressora com erro: Sem papel/ }));
    expect(within(faixa()).getByRole('heading', { name: 'Fila de impressão' })).toBeTruthy();
    expect(within(faixa()).getByText('Fila da cozinha · atualiza sozinho')).toBeTruthy();
    expect(await screen.findByText('Pedido: Mesa 3')).toBeTruthy();
    await user.click(within(faixa()).getByRole('button', { name: /Voltar ao caixa/ }));
    expect(vendaVisivel()).toBe(true);
  });
});

describe('F9 Devolução e troca', () => {
  it('abre a janela do print; 1 abre o número do cupom e 2 abre a troca; procurar e abrir mostram Em construção', async () => {
    const user = await entrarNoPdv();
    await user.keyboard('{F9}');
    const janela = screen.getByRole('dialog', { name: 'O cliente voltou com um produto. É devolução ou troca?' });
    expect(within(janela).getByText('Devolução: o dinheiro volta. Troca: ele leva outro produto.')).toBeTruthy();
    expect(within(janela).getByText('O item volta ao estoque ou vira perda, e o valor sai da gaveta.')).toBeTruthy();
    expect(within(janela).getByText('O item volta e outro sai. Igual, mais caro ou mais barato: só a diferença passa pelo caixa.')).toBeTruthy();
    expect(within(janela).getByRole('button', { name: /Devolução/ }).textContent).toContain('1');
    expect(within(janela).getByRole('button', { name: /Troca/ }).textContent).toContain('2');

    await user.keyboard('1');
    const cupom = screen.getByRole('dialog', { name: 'Qual é o número do cupom?' });
    expect(within(cupom).getByPlaceholderText('Número do cupom')).toBeTruthy();
    expect(within(cupom).getByRole('button', { name: 'Fechar Esc' })).toBeTruthy();
    await user.click(within(cupom).getByRole('button', { name: 'Procurar a venda' }));
    expect(within(cupom).getByText('Em construção: a troca e a devolução chegam com Trocas e devoluções.')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Devolução e troca' })); // o ↶ da barra
    await user.keyboard('2');
    const troca = screen.getByRole('dialog', { name: 'Troca: qual foi a venda?' });
    await user.click(within(troca).getByRole('button', { name: 'Abrir a venda' }));
    expect(within(troca).getByText('Em construção: a troca e a devolução chegam com Trocas e devoluções.')).toBeTruthy();
    await user.click(within(troca).getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('com uma janela aberta, as outras teclas não valem (só o Esc)', async () => {
    const user = await entrarNoPdv();
    await user.keyboard('{F9}');
    await user.keyboard('{F10}');
    await user.keyboard('{F1}');
    await user.keyboard('{Shift>}{F4}{/Shift}');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Caixa aberto' })).toBeNull();
    expect(screen.queryByRole('region', { name: /^Faixa / })).toBeNull();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('F9 com o foco na busca abre a janela (as teclas F valem dentro de um campo)', async () => {
    const user = await entrarNoPdv();
    const busca = screen.getByRole('textbox', { name: 'Buscar produto ou código de barras' });
    await user.click(busca);
    expect(document.activeElement).toBe(busca);
    await user.keyboard('{F9}');
    expect(screen.getByRole('dialog', { name: 'O cliente voltou com um produto. É devolução ou troca?' })).toBeTruthy();
  });

  it('1 e 2 com Ctrl, Alt ou Meta apertado não escolhem nada', async () => {
    const user = await entrarNoPdv();
    await user.keyboard('{F9}');
    await user.keyboard('{Control>}1{/Control}');
    await user.keyboard('{Alt>}2{/Alt}');
    await user.keyboard('{Meta>}1{/Meta}');
    expect(screen.getByRole('dialog', { name: 'O cliente voltou com um produto. É devolução ou troca?' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Qual é o número do cupom?' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Troca: qual foi a venda?' })).toBeNull();
  });

  it('com a faixa Mesas e a janela F1 abertas, o Esc fecha a janela e a faixa fica; outro Esc volta à venda', async () => {
    const user = await entrarNoPdv();
    await user.click(screen.getByRole('button', { name: 'Mesas' }));
    expect(faixa()).toBeTruthy();
    await user.keyboard('{F1}');
    expect(screen.getByRole('dialog', { name: 'Atalhos do caixa' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(faixa()).getByRole('heading', { name: 'Mesas' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: /^Faixa / })).toBeNull();
    expect(vendaVisivel()).toBe(true);
  });
});

describe('F6 Consultar preço', () => {
  it('mostra o preço, a faixa de atacado e a promoção, sem lançar nada', async () => {
    const api = instalar();
    const user = await entrarNoPdv();
    await user.keyboard('{F6}');
    const janela = screen.getByRole('dialog', { name: 'Consultar preço' });
    const campo = within(janela).getByRole('searchbox', { name: 'Produto ou código' });
    expect(document.activeElement).toBe(campo);
    await user.type(campo, 'chopp');
    const linha = within(janela).getByRole('listitem');
    expect(linha.textContent).toContain('Chopp');
    expect(linha.textContent).toContain('R$ 10,00');
    expect(linha.textContent).toContain('A partir de 6: R$ 8,00 cada');
    await user.clear(campo);
    await user.type(campo, '111');
    const aguaLinha = within(janela).getByRole('listitem');
    expect(aguaLinha.textContent).toContain('Água');
    expect(aguaLinha.textContent).toContain('Promoção: R$ 3,00');
    await user.click(aguaLinha);
    expect(api.executarComando).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('0 itens')).toBeTruthy();
  });
});

describe('F6 Consultar preço: combinação', () => {
  it('a combinação mostra "a partir de" pelos sabores mais baratos, nunca R$ 0,00', async () => {
    instalar({ listarProdutos: vi.fn(async () => [...PRODUTOS,
      produto('batata', 'Batata', 3000, { categoria: 'Porções' }), produto('calabresa', 'Calabresa', 3500, { categoria: 'Porções' }),
      produto('meio', 'Meio a meio', 0, { categoria: 'Combinações',
        promocao: { precoCentavos: 100, inicio: new Date(Date.now() - umDia).toISOString(), fim: new Date(Date.now() + umDia).toISOString() },
        ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Porções'], partes: 2, preco: 'media', utensilios: [] } } })]) });
    const user = await entrarNoPdv();
    await user.keyboard('{F6}');
    const janela = screen.getByRole('dialog', { name: 'Consultar preço' });
    await user.type(within(janela).getByRole('searchbox', { name: 'Produto ou código' }), 'meio a meio');
    const linha = within(janela).getByRole('listitem');
    expect(linha.textContent).toContain('a partir de R$ 32,50');
    expect(linha.textContent).not.toContain('R$ 0,00');
    expect(linha.textContent).not.toContain('Promoção');
    expect(linha.querySelector('.riscado')).toBeNull();
  });
});

describe('F6 Consultar preço: por quilo', () => {
  it('o produto por quilo mostra "R$ 59,90/kg"', async () => {
    instalar({ listarProdutos: vi.fn(async () => [...PRODUTOS, produto('picanha', 'Picanha', 5990, { categoria: 'Açougue',
      ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } })]) });
    const user = await entrarNoPdv();
    await user.keyboard('{F6}');
    const janela = screen.getByRole('dialog', { name: 'Consultar preço' });
    await user.type(within(janela).getByRole('searchbox', { name: 'Produto ou código' }), 'picanha');
    expect(within(janela).getByRole('listitem').textContent).toContain('R$ 59,90/kg');
  });
  it('a promoção do produto por quilo também diz "/kg"', async () => {
    instalar({ listarProdutos: vi.fn(async () => [...PRODUTOS, produto('picanha', 'Picanha', 5990, { categoria: 'Açougue',
      promocao: { precoCentavos: 4990, inicio: new Date(Date.now() - umDia).toISOString(), fim: new Date(Date.now() + umDia).toISOString() },
      ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 109, balancaId: null } } })]) });
    const user = await entrarNoPdv();
    await user.keyboard('{F6}');
    const janela = screen.getByRole('dialog', { name: 'Consultar preço' });
    await user.type(within(janela).getByRole('searchbox', { name: 'Produto ou código' }), 'picanha');
    expect(within(janela).getByRole('listitem').textContent).toContain('Promoção: R$ 49,90/kg até');
  });
});

describe('F8 Contas a receber', () => {
  it('lista quem deve (nome e valor); tocar sai do PDV e abre o perfil do cliente', async () => {
    const api = instalar();
    const user = await entrarNoPdv();
    await user.keyboard('{F8}');
    const janela = screen.getByRole('dialog', { name: 'Contas a receber' });
    const itens = await within(janela).findAllByRole('listitem');
    expect(itens.map((i) => i.textContent)).toEqual(['Maria SouzaR$ 45,00', 'Pedro LimaR$ 12,50']);
    await user.click(within(janela).getByRole('button', { name: /Maria Souza/ }));
    expect(screen.queryByRole('button', { name: 'Sair do PDV' })).toBeNull();
    expect(screen.getByRole('navigation', { name: 'Módulos' })).toBeTruthy();
    expect(api.perfilCliente).toHaveBeenCalledWith('c1');
  });

  it('quem deve mas não está na lista de clientes aparece como (sem cadastro) e não abre', async () => {
    const api = instalar({ devedores: vi.fn(async () => [{ clienteId: 'c1', devidoCentavos: 4500 }, { clienteId: 'c9', devidoCentavos: 800 }]) });
    const user = await entrarNoPdv();
    await user.keyboard('{F8}');
    const janela = screen.getByRole('dialog', { name: 'Contas a receber' });
    const itens = await within(janela).findAllByRole('listitem');
    expect(itens.map((i) => i.textContent)).toEqual(['Maria SouzaR$ 45,00', '(sem cadastro)R$ 8,00']);
    const orfao = within(janela).getByRole('button', { name: /\(sem cadastro\)/ });
    expect((orfao as HTMLButtonElement).disabled).toBe(true);
    await user.click(orfao);
    expect(screen.getByRole('dialog', { name: 'Contas a receber' })).toBeTruthy();
    expect(api.perfilCliente).not.toHaveBeenCalled();
  });

  it('o perfil aberto pelo F8: o "‹" volta para a lista de Clientes, e voltar de outro módulo também abre a lista', async () => {
    const api = instalar();
    const user = await entrarNoPdv();
    await user.keyboard('{F8}');
    await user.click(await screen.findByRole('button', { name: /Maria Souza/ }));
    expect(api.perfilCliente).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Voltar' })); // dentro do perfil
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    expect(api.perfilCliente).toHaveBeenCalledTimes(1);

    // de novo pelo F8, mas agora sai do perfil por outro módulo e volta pelo "‹" do topo
    await user.click(screen.getByRole('button', { name: 'Caixa' }));
    await user.click(await screen.findByRole('button', { name: 'Acessar caixa' }));
    await user.keyboard('{F8}');
    await user.click(await screen.findByRole('button', { name: /Maria Souza/ }));
    expect(api.perfilCliente).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: 'Caixa' }));
    await user.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    expect(api.perfilCliente).toHaveBeenCalledTimes(2);
  });

  it('ninguém devendo: avisa', async () => {
    instalar({ devedores: vi.fn(async () => []) });
    const user = await entrarNoPdv();
    await user.keyboard('{F8}');
    expect(await screen.findByText('Nenhum cliente devendo.')).toBeTruthy();
  });
});

describe('F1 Ajuda', () => {
  it('lista os atalhos', async () => {
    const user = await entrarNoPdv();
    await user.keyboard('{F1}');
    const janela = screen.getByRole('dialog', { name: 'Atalhos do caixa' });
    const itens = within(janela).getAllByRole('listitem').map((i) => i.textContent);
    expect(itens).toContain('F4Finalizar');
    expect(itens).toContain('F9Devolução e troca');
    expect(itens).toContain('EscFechar a janela ou voltar ao caixa');
    expect(itens).toHaveLength(13);
  });
});

const filaParada = () => vi.fn(async () => [{
  id: 'f1', papel: 'cozinha', estado: 'erro', visto: false, jaImpresso: false, tentativas: 1, erro: 'Sem papel', impressoraId: null,
  criadoEm: new Date(Date.now() - 60_000).toISOString(),
  conteudo: { tipo: 'pedido', comanda: 'Mesa 3', garcom: 'Ana', hora: '', itens: [{ produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' }] },
}]);

describe('PDV com o caixa fechado (só mesas e pedidos)', () => {
  it('Ver mesas e pedidos abre o PDV na faixa Mesas; o carrinho pede para abrir o caixa e a venda fica desligada', async () => {
    const api = instalar({ sessaoAberta: vi.fn(async () => null) });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('button', { name: 'Abrir caixa' });
    await user.click(screen.getByRole('button', { name: 'Ver mesas e pedidos' }));
    expect(within(faixa()).getByRole('heading', { name: 'Mesas' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: /^Mesa 7/ })).toBeTruthy();
    const carrinho = screen.getByRole('complementary', { name: 'Carrinho' });
    expect(within(carrinho).getByText('Abra o caixa para vender.')).toBeTruthy();
    expect(within(carrinho).queryByText('TOTAL')).toBeNull();

    await user.keyboard('{Escape}'); // de volta à área da venda, desligada
    const busca = screen.getByRole('textbox', { name: 'Buscar produto ou código de barras' }) as HTMLInputElement;
    expect(busca.disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Modo Bipe' }) as HTMLButtonElement).disabled).toBe(true);
    await user.keyboard('{F2}');
    expect(screen.getByRole('button', { name: 'Modo Bipe' })).toBeTruthy();
    await user.keyboard('{F4}');
    await user.keyboard('{F7}');
    await user.keyboard('*');
    await user.keyboard('789{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.executarComando).not.toHaveBeenCalled();

    expect((screen.getByRole('button', { name: 'Pedidos' }) as HTMLButtonElement).disabled).toBe(false); // o quadro abre com o caixa fechado
    await user.click(screen.getByRole('button', { name: 'Mesas' }));
    expect(within(faixa()).getByRole('heading', { name: 'Mesas' })).toBeTruthy();
    await user.keyboard('{F1}');
    expect(screen.getByRole('dialog', { name: 'Atalhos do caixa' })).toBeTruthy();
    await user.keyboard('{Escape}');
    await user.keyboard('{F10}');
    const janela = await screen.findByRole('dialog', { name: 'Caixa fechado' });
    await user.click(within(janela).getByRole('button', { name: 'Abrir caixa' }));
    expect(screen.getByRole('navigation', { name: 'Módulos' })).toBeTruthy();
    expect(await screen.findByLabelText('Troco inicial (R$)')).toBeTruthy();
  });

  it('fora do PDV, com o caixa fechado, o aviso de impressão abre o PDV na faixa Pedidos', async () => {
    instalar({ sessaoAberta: vi.fn(async () => null), filaImpressao: filaParada() });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('button', { name: 'Ver mesas e pedidos' });
    await user.click(await screen.findByRole('button', { name: /Impressora com erro: Sem papel/ }));
    expect(await screen.findByRole('button', { name: 'Sair do PDV' })).toBeTruthy();
    expect(within(faixa()).getByRole('heading', { name: 'Fila de impressão' })).toBeTruthy();
    expect(within(screen.getByRole('complementary', { name: 'Carrinho' })).getByText('Abra o caixa para vender.')).toBeTruthy();
  });

  it('fora do PDV, com o caixa aberto, o aviso continua levando à página Caixa', async () => {
    instalar({ filaImpressao: filaParada() });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: /Impressora com erro: Sem papel/ }));
    expect(await screen.findByRole('button', { name: 'Acessar caixa' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sair do PDV' })).toBeNull();
  });
});
