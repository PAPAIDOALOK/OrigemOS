// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Cliente, Conta, EstadoComanda, Pessoa, Produto } from '@origem/core';
import { ATACADO_PADRAO } from '@origem/core';
import { Fechamento } from '../src/renderer/src/telas/Fechamento';
import { Pdv } from '../src/renderer/src/telas/pdv/Pdv';
import { Cadastros } from '../src/renderer/src/telas/Cadastros';
import { ClienteDaComanda } from '../src/renderer/src/telas/clientes/ParaQuemFicaAConta';

afterEach(() => cleanup());

const base = { lojaId: 'origem', atualizadoEm: '2026-01-01T00:00:00Z' };
const pic: Produto = {
  ...base, id: 'pic', nome: 'Picanha', categoria: 'Bar', precoCentavos: 10000, codigo: null, faixasPreco: [], combo: null, promocao: null,
  ficha: { fixos: [], grupos: [] }, ativo: true,
};
const produtos = new Map([['pic', pic]]);
const pessoa = (id: string, nome: string, extra: Partial<Pessoa> = {}): Pessoa => ({ ...base, id, nome, gerente: false, ativo: true, ...extra });
const cliente = (id: string, nome: string, extra: Partial<Cliente> = {}): Cliente => ({
  ...base, id, nome, telefone: '11987654321', email: null, aniversarioDia: null, aniversarioMes: null, tipoDocumento: null, documento: null,
  razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '', atacadoLiberado: false, arquivado: false, anonimizado: false, ...extra,
});
const maria = cliente('c1', 'Maria Souza', { documento: '52998224725', tipoDocumento: 'cpf' });
const joao = cliente('c2', 'João Lima', { telefone: '1134567890', email: 'joao@ex.com' });

function comanda(extra: Partial<EstadoComanda> = {}): EstadoComanda {
  return {
    id: 'k1', mesaId: null, cartao: null, balcao: true, situacao: 'aberta', abertaEm: '2026-01-01T10:00:00Z', abertaPor: 'ana',
    fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, pagamentos: [], final: null, descontos: [],
    itens: [{
      id: 'i1', produtoId: 'pic', quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null,
      retrato: { precoBaseCentavos: 10000, promocao: null, combo: null, acrescimoCentavos: 0 }, reducoes: [[]], pessoaId: 'ana',
      lancadoEm: '2026-01-01T10:00:00Z', cancelado: false, origemIds: [], pagas: [],
    }],
    ...extra,
  };
}
const conta = (pago = 0): Conta => ({
  linhas: [{ itemId: 'i1', quantidadeAberta: 1, precoUnitarioCentavos: 10000, totalAbertoCentavos: 10000, totalPagoPorItemCentavos: 0,
    unidades: [{ precoCentavos: 10000, reducaoCentavos: 0, regra: 'Normal' }] }],
  totalCentavos: 10000, pagoCentavos: pago, restanteCentavos: 10000 - pago, creditoCentavos: 0, descontoCentavos: 0, grupos: [],
});

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    executarComando: vi.fn(async () => ({ eventos: [], avisos: [], jaExecutado: false, comandasAlteradas: ['k1'] })),
    listarImpressoras: vi.fn(async () => []),
    listarClientes: vi.fn(async () => [maria, joao]),
    devedores: vi.fn(async () => [{ clienteId: 'c1', devidoCentavos: 3000 }]),
    salvarCliente: vi.fn(async () => {}),
    listarPessoas: vi.fn(async () => [pessoa('ana', 'Ana'), pessoa('bia', 'Bia', { gerente: true }), pessoa('caio', 'Caio', { ativo: false })]),
    entrarOperador: vi.fn(async () => pessoa('bia', 'Bia', { gerente: true })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const cmds = (api: ReturnType<typeof instalar>) => api.executarComando.mock.calls.map((c) => c as unknown[]);

async function abrirFiado(over: Record<string, unknown> = {}, valor?: string) {
  const user = userEvent.setup();
  const api = instalar(over);
  render(<Fechamento estado={comanda()} conta={conta()} produtos={produtos} recarregar={async () => {}} />);
  if (valor) await user.type(screen.getByLabelText('Valor'), valor);
  await user.click(screen.getByRole('radio', { name: 'Fiado' }));
  const janela = await screen.findByRole('dialog', { name: 'Vincular cliente à compra' });
  return { user, api, janela };
}

describe('Fiado no fechamento: "Para quem fica a conta?"', () => {
  it('escolher Fiado abre a janela com as três abas e a busca de clientes', async () => {
    const { janela } = await abrirFiado();
    expect(within(janela).getByText('Para quem fica a conta?')).toBeTruthy();
    expect(within(janela).getByRole('tab', { name: 'Cliente' }).getAttribute('aria-selected')).toBe('true');
    expect(within(janela).getByRole('tab', { name: 'Equipe' })).toBeTruthy();
    expect(within(janela).getByRole('tab', { name: 'Consumo da loja' })).toBeTruthy();
    expect(within(janela).getByPlaceholderText('Buscar por nome, telefone, CPF/CNPJ ou e-mail')).toBeTruthy();
    expect(within(janela).getByRole('button', { name: 'Cadastrar novo cliente' })).toBeTruthy();
    const linhaMaria = (await within(janela).findByText('Maria Souza')).closest('li')!;
    expect(within(linhaMaria).getByText('Deve R$ 30,00')).toBeTruthy();
    expect(within(linhaMaria).getByText('(11) 98765-4321')).toBeTruthy();
  });

  it('escolher o cliente manda pagar a prazo do restante com o devedor e fecha a janela', async () => {
    const { user, api, janela } = await abrirFiado();
    await user.click(await within(janela).findByRole('button', { name: /^Maria Souza/ }));
    expect(cmds(api)).toEqual([[
      expect.objectContaining({
        tipo: 'pagar', comandaId: 'k1', forma: 'fiado', valorCentavos: 10000, recebidoCentavos: null, itens: [],
        devedor: { tipo: 'cliente', id: 'c1' },
      }),
      undefined, expect.any(String),
    ]]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByRole('radio', { name: 'Dinheiro' }) as HTMLInputElement).checked).toBe(true);
  });

  it('valor digitado antes vira fiado só de parte da conta', async () => {
    const { user, api, janela } = await abrirFiado({}, '30,00');
    await user.click(await within(janela).findByRole('button', { name: /^João Lima/ }));
    expect(cmds(api)[0]![0]).toMatchObject({ forma: 'fiado', valorCentavos: 3000, devedor: { tipo: 'cliente', id: 'c2' } });
  });

  it('a busca acha por nome sem acento, telefone, CPF e e-mail', async () => {
    const { user, janela } = await abrirFiado();
    const busca = within(janela).getByPlaceholderText('Buscar por nome, telefone, CPF/CNPJ ou e-mail');
    await within(janela).findByText('Maria Souza');
    const nomes = () => within(janela).queryAllByRole('button', { name: /Souza|Lima/ }).map((b) => b.textContent);
    await user.type(busca, 'joao');
    expect(nomes()).toEqual([expect.stringContaining('João Lima')]);
    await user.clear(busca);
    await user.type(busca, '529982');
    expect(nomes()).toEqual([expect.stringContaining('Maria Souza')]);
    await user.clear(busca);
    await user.type(busca, 'joao@ex');
    expect(nomes()).toEqual([expect.stringContaining('João Lima')]);
    await user.clear(busca);
    await user.type(busca, 'ninguém');
    expect(within(janela).getByText('Nenhum cliente encontrado.')).toBeTruthy();
  });

  it('Cadastrar novo cliente: formulário curto, Salvar e selecionar grava e pendura no novo cliente', async () => {
    const { user, api, janela } = await abrirFiado();
    await user.click(within(janela).getByRole('button', { name: 'Cadastrar novo cliente' }));
    expect(within(janela).getByText('Após salvar, o cliente é vinculado à venda a prazo.')).toBeTruthy();
    await user.type(within(janela).getByLabelText('Nome'), 'Rita Alves');
    await user.type(within(janela).getByLabelText('Telefone'), '(11) 91234-5678');
    await user.click(within(janela).getByRole('button', { name: 'Salvar e selecionar' }));
    expect(api.salvarCliente).toHaveBeenCalledWith(expect.objectContaining({
      nome: 'Rita Alves', telefone: '11912345678', documento: null, tipoDocumento: null, arquivado: false,
    }));
    const salvo = (api.salvarCliente.mock.calls[0] as unknown as [Cliente])[0];
    expect(cmds(api)[0]![0]).toMatchObject({ forma: 'fiado', devedor: { tipo: 'cliente', id: salvo.id } });
  });

  it('se o pagamento falha depois de salvar, salvar de novo atualiza o mesmo cliente', async () => {
    let falhar = true;
    const { user, api, janela } = await abrirFiado({
      executarComando: vi.fn(async () => {
        if (falhar) { falhar = false; throw new Error('Caixa fechado'); }
        return { eventos: [], avisos: [], jaExecutado: false, comandasAlteradas: ['k1'] };
      }),
    });
    await user.click(within(janela).getByRole('button', { name: 'Cadastrar novo cliente' }));
    await user.type(within(janela).getByLabelText('Nome'), 'Rita Alves');
    await user.type(within(janela).getByLabelText('Telefone'), '11912345678');
    await user.click(within(janela).getByRole('button', { name: 'Salvar e selecionar' }));
    expect(await within(janela).findByText('Caixa fechado')).toBeTruthy();
    await user.click(within(janela).getByRole('button', { name: 'Salvar e selecionar' }));
    const ids = api.salvarCliente.mock.calls.map((c) => (c as unknown as [Cliente])[0].id);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
    expect(cmds(api).at(-1)![0]).toMatchObject({ devedor: { tipo: 'cliente', id: ids[0] } });
  });

  it('Voltar do formulário curto relê a lista de clientes', async () => {
    const { user, api, janela } = await abrirFiado();
    await within(janela).findByText('Maria Souza');
    const leituras = api.listarClientes.mock.calls.length;
    await user.click(within(janela).getByRole('button', { name: 'Cadastrar novo cliente' }));
    await user.click(within(janela).getByRole('button', { name: 'Voltar' }));
    await within(janela).findByText('Maria Souza');
    expect(api.listarClientes.mock.calls.length).toBeGreaterThan(leituras);
  });

  it('formulário curto: CPF opcional é conferido e os erros aparecem sem gravar', async () => {
    const { user, api, janela } = await abrirFiado();
    await user.click(within(janela).getByRole('button', { name: 'Cadastrar novo cliente' }));
    await user.click(within(janela).getByRole('button', { name: 'Salvar e selecionar' }));
    expect(within(janela).getByText('Nome é obrigatório')).toBeTruthy();
    await user.type(within(janela).getByLabelText('Nome'), 'Rita');
    await user.type(within(janela).getByLabelText('Telefone'), '11912345678');
    await user.type(within(janela).getByLabelText('CPF'), '11111111111');
    await user.click(within(janela).getByRole('button', { name: 'Salvar e selecionar' }));
    expect(within(janela).getByText('CPF inválido')).toBeTruthy();
    expect(api.salvarCliente).not.toHaveBeenCalled();
    expect(api.executarComando).not.toHaveBeenCalled();
  });

  it('Equipe: busca nas pessoas ativas e manda o devedor da equipe', async () => {
    const { user, api, janela } = await abrirFiado();
    await user.click(within(janela).getByRole('tab', { name: 'Equipe' }));
    expect(within(janela).getByPlaceholderText('Buscar na equipe')).toBeTruthy();
    expect(await within(janela).findByRole('button', { name: 'Ana' })).toBeTruthy();
    expect(within(janela).queryByRole('button', { name: 'Caio' })).toBeNull();
    await user.type(within(janela).getByPlaceholderText('Buscar na equipe'), 'bi');
    expect(within(janela).queryByRole('button', { name: 'Ana' })).toBeNull();
    await user.click(within(janela).getByRole('button', { name: 'Bia' }));
    expect(cmds(api)[0]![0]).toMatchObject({ forma: 'fiado', valorCentavos: 10000, devedor: { tipo: 'equipe', id: 'bia' } });
  });

  it('Equipe vazia avisa para cadastrar em Equipe', async () => {
    const { user, janela } = await abrirFiado({ listarPessoas: vi.fn(async () => [pessoa('caio', 'Caio', { ativo: false })]) });
    await user.click(within(janela).getByRole('tab', { name: 'Equipe' }));
    expect(await within(janela).findByText('Nenhum funcionário ativo cadastrado em Equipe.')).toBeTruthy();
  });

  it('Consumo da loja pede o PIN do gerente e manda gerentePin com o devedor loja', async () => {
    const { user, api, janela } = await abrirFiado();
    await user.click(within(janela).getByRole('tab', { name: 'Consumo da loja' }));
    expect(within(janela).getByText('Não é de ninguém: a loja usa. Pede a senha do administrador.')).toBeTruthy();
    const confirmar = within(janela).getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    await user.type(within(janela).getByLabelText('PIN do gerente'), '9999');
    await user.click(confirmar);
    expect(cmds(api)).toEqual([[
      expect.objectContaining({ tipo: 'pagar', forma: 'fiado', valorCentavos: 10000, devedor: { tipo: 'loja', id: null } }),
      '9999', expect.any(String),
    ]]);
  });

  it('erro do caixa aparece na janela, que fica aberta; Cancelar fecha sem lançar', async () => {
    const { user, janela } = await abrirFiado({
      executarComando: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }),
    });
    await user.click(within(janela).getByRole('tab', { name: 'Consumo da loja' }));
    await user.type(within(janela).getByLabelText('PIN do gerente'), '1234');
    await user.click(within(janela).getByRole('button', { name: 'Confirmar' }));
    expect(await within(janela).findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(within(janela).getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
    await user.click(within(janela).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByRole('radio', { name: 'Dinheiro' }) as HTMLInputElement).checked).toBe(true);
  });

  it('o pagamento a prazo aparece na lista como Fiado', () => {
    instalar();
    const estado = comanda({ pagamentos: [{ id: 'pg1', forma: 'fiado', valorCentavos: 3000, recebidoCentavos: null, estornado: false, sessaoId: 's1' }] });
    render(<Fechamento estado={estado} conta={conta(3000)} produtos={produtos} recarregar={async () => {}} />);
    expect(within(screen.getByRole('list', { name: 'Pagamentos' })).getByText(/Fiado R\$ 30,00/)).toBeTruthy();
  });
});

describe('Cliente na comanda', () => {
  it('sem cliente: botão Cliente abre só a busca de clientes e vincula', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<ClienteDaComanda estado={comanda()} recarregar={async () => {}} />);
    await user.click(screen.getByRole('button', { name: 'Cliente' }));
    const janela = await screen.findByRole('dialog', { name: 'Vincular cliente à compra' });
    expect(within(janela).queryByRole('tab', { name: 'Equipe' })).toBeNull();
    expect(within(janela).queryByText('Após salvar, o cliente é vinculado à venda a prazo.')).toBeNull();
    await user.click(await within(janela).findByRole('button', { name: /^João Lima/ }));
    expect(cmds(api)[0]![0]).toEqual({ tipo: 'vincular_cliente', comandaId: 'k1', clienteId: 'c2' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('com cliente: mostra o nome e o que deve; Desvincular tira o cliente', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<ClienteDaComanda estado={comanda({ clienteId: 'c1' })} recarregar={async () => {}} />);
    expect(await screen.findByText('Maria Souza')).toBeTruthy();
    expect(screen.getByText('Deve R$ 30,00')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Desvincular' }));
    expect(cmds(api)[0]![0]).toEqual({ tipo: 'vincular_cliente', comandaId: 'k1', clienteId: null });
  });

  it('relê o que ele deve quando os pagamentos da comanda mudam', async () => {
    let deve = 3000;
    const api = instalar({ devedores: vi.fn(async () => [{ clienteId: 'c1', devidoCentavos: deve }]) });
    const { rerender } = render(<ClienteDaComanda estado={comanda({ clienteId: 'c1' })} recarregar={async () => {}} />);
    expect(await screen.findByText('Deve R$ 30,00')).toBeTruthy();
    deve = 5000;
    const pagamento = { id: 'pg', forma: 'fiado', valorCentavos: 2000 } as unknown as EstadoComanda['pagamentos'][number];
    rerender(<ClienteDaComanda estado={comanda({ clienteId: 'c1', pagamentos: [pagamento] })} recarregar={async () => {}} />);
    expect(await screen.findByText('Deve R$ 50,00')).toBeTruthy();
    expect(api.devedores).toHaveBeenCalledTimes(2);
  });

  it('cliente sem dívida: só o nome; comanda fechada não deixa trocar', async () => {
    instalar({ devedores: vi.fn(async () => []) });
    render(<ClienteDaComanda estado={comanda({ clienteId: 'c2', situacao: 'fechada' })} recarregar={async () => {}} />);
    expect(await screen.findByText('João Lima')).toBeTruthy();
    expect(screen.queryByText(/Deve/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cliente' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desvincular' })).toBeNull();
  });

  it('no carrinho do PDV a venda aberta mostra o botão Cliente e vincula', async () => {
    const user = userEvent.setup();
    const api = instalar({
      comandasAbertas: vi.fn(async () => [comanda()]),
      lerComanda: vi.fn(async () => comanda()),
      contaDe: vi.fn(async () => conta()),
      listarProdutos: vi.fn(async () => [pic]),
    });
    render(<Pdv restaurando={false} aoSair={() => {}} aoAbrirModulo={() => {}} />);
    const carrinho = screen.getByRole('complementary', { name: 'Carrinho' });
    await user.click(await within(carrinho).findByRole('button', { name: 'Cliente' }));
    const janela = await screen.findByRole('dialog', { name: 'Vincular cliente à compra' });
    await user.click(await within(janela).findByRole('button', { name: /^Maria Souza/ }));
    expect(cmds(api).map((c) => c[0])).toContainEqual({ tipo: 'vincular_cliente', comandaId: 'k1', clienteId: 'c1' });
  });
});

describe('Atacado para todos', () => {
  function instalarCadastros(paraTodos: boolean, over: Record<string, unknown> = {}) {
    const salvarConfigLoja = vi.fn(async (_mudancas: unknown) => {});
    const api = instalar({
      listarPessoas: vi.fn(async () => [pessoa('bia', 'Bia', { gerente: true })]),
      listarMesas: vi.fn(async () => []), aparelhosPendentes: vi.fn(async () => []), aparelhosAprovados: vi.fn(async () => []),
      listarProdutos: vi.fn(async () => []), categoriasCozinha: vi.fn(async () => []),
      lerConfigLoja: vi.fn(async () => ({
        lojaId: 'origem', descontoMaximoPercentual: 0, atacado: ATACADO_PADRAO, atacadoParaTodos: paraTodos, atualizadoEm: null,
      })),
      salvarConfigLoja,
      ...over,
    });
    return { ...api, salvarConfigLoja: (over['salvarConfigLoja'] as typeof salvarConfigLoja | undefined) ?? salvarConfigLoja };
  }

  it('a chave mostra o valor da loja e desligar salva a config', async () => {
    const user = userEvent.setup();
    const api = instalarCadastros(true);
    render(<Cadastros parte="administracao" />);
    const chave = await screen.findByRole('switch', { name: 'Atacado para todos' }) as HTMLInputElement;
    expect(chave.checked).toBe(true);
    await user.click(chave);
    expect(api.salvarConfigLoja).toHaveBeenCalledWith({ atacadoParaTodos: false });
  });

  it('ligar de novo salva ligado; sem gerente o caixa recusa e oferece entrar como gerente', async () => {
    const user = userEvent.setup();
    const api = instalarCadastros(false, { salvarConfigLoja: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }) });
    render(<Cadastros parte="administracao" />);
    const chave = await screen.findByRole('switch', { name: 'Atacado para todos' }) as HTMLInputElement;
    expect(chave.checked).toBe(false);
    await user.click(chave);
    expect(api.salvarConfigLoja).toHaveBeenCalledWith({ atacadoParaTodos: true });
    expect(await screen.findByText('Precisa do PIN de um gerente')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
  });
});
