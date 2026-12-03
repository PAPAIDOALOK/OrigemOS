// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Cliente } from '@origem/core';
import type { PerfilCliente } from '../src/shared/api';
import { App } from '../src/renderer/src/App';
import { Clientes } from '../src/renderer/src/telas/clientes/ListaClientes';
import { FormCliente } from '../src/renderer/src/telas/clientes/FormCliente';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const cliente = (id: string, nome: string, extra: Partial<Cliente> = {}): Cliente => ({
  id, lojaId: 'origem', nome, telefone: '11987654321', email: null, aniversarioDia: null, aniversarioMes: null,
  tipoDocumento: null, documento: null, razaoSocial: null, inscricaoEstadual: null, endereco: null, observacoes: '',
  atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});

const maria = cliente('c1', 'Maria Souza', {
  endereco: { cep: '01001000', rua: 'Praça da Sé', numero: '10', complemento: '', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP', referencia: '' },
});
const joao = cliente('c2', 'João Lima', { telefone: '1134567890' });

const perfilMaria: PerfilCliente = {
  cliente: maria,
  numeros: {
    totalGastoCentavos: 8000, ticketMedioCentavos: 4000, ultimaCompra: '2026-11-20T20:00:00Z', frequenciaDias: 7,
    topProdutos: [{ produtoId: 'p1', nome: 'Chopp', quantidade: 6 }], itemFavorito: 'Chopp',
  },
  compras: [
    { comandaId: 'k1', em: '2026-11-13T20:00:00Z', totalCentavos: 5000, aPrazo: false, onde: 'Mesa 3 · Cartão 12', formas: ['pix', 'dinheiro'], itens: [{ produtoId: 'p1', nome: 'Chopp', quantidade: 4 }] },
    { comandaId: 'k2', em: '2026-11-20T20:00:00Z', totalCentavos: 3000, aPrazo: true, onde: 'Balcão', formas: ['fiado'], itens: [{ produtoId: 'p1', nome: 'Chopp', quantidade: 2 }] },
  ],
  fiado: {
    devidoCentavos: 3000, recebidoCentavos: 1500, comprasAPrazo: [],
    recebimentos: [
      { recebimentoId: 'r0', em: '2026-11-15T20:00:00Z', valorCentavos: 500, forma: 'dinheiro', observacao: '', estornado: true },
      { recebimentoId: 'r1', em: '2026-11-21T20:00:00Z', valorCentavos: 1500, forma: 'debito', observacao: 'parte', estornado: false },
    ],
  },
  aReceber: [],
};

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarClientes: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? [] : [maria, joao])),
    devedores: vi.fn(async () => [{ clienteId: 'c1', devidoCentavos: 3000 }]),
    salvarCliente: vi.fn(async () => {}),
    arquivarCliente: vi.fn(async () => {}),
    reativarCliente: vi.fn(async () => {}),
    anonimizarCliente: vi.fn(async () => {}),
    exportarCliente: vi.fn(async () => '{}'),
    perfilCliente: vi.fn(async () => perfilMaria),
    buscarCep: vi.fn(async () => ({ cep: '01001000', rua: 'Praça da Sé', numero: '', complemento: 'lado ímpar', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP', referencia: '' })),
    abrirWhatsApp: vi.fn(async () => {}),
    imprimirComprovanteFiado: vi.fn(async () => {}),
    executarComandoCaixa: vi.fn(async () => ({})),
    entrarOperador: vi.fn(async () => ({ id: 'g', lojaId: 'origem', nome: 'Gil', gerente: true, ativo: true, atualizadoEm: '' })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('Clientes: lista', () => {
  it('lista vazia convida a cadastrar no +', async () => {
    instalar({ listarClientes: vi.fn(async () => []), devedores: vi.fn(async () => []) });
    render(<Clientes />);
    expect(await screen.findByText('Cadastre seu primeiro cliente no +.')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Todos · 0' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Aniversariantes' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Nome, telefone ou e-mail')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novo cliente' })).toBeTruthy();
  });

  it('mostra os cartões com telefone, endereço e o selo de quem deve; a busca vira Resultado · N', async () => {
    const user = userEvent.setup();
    instalar();
    render(<Clientes />);
    const cartaoMaria = (await screen.findByText('Maria Souza')).closest('li')!;
    expect(within(cartaoMaria).getByText('(11) 98765-4321')).toBeTruthy();
    expect(within(cartaoMaria).getByText('Praça da Sé, 10 - Sé')).toBeTruthy();
    expect(within(cartaoMaria).getByText('Deve R$ 30,00')).toBeTruthy();
    const cartaoJoao = screen.getByText('João Lima').closest('li')!;
    expect(within(cartaoJoao).getByText('(11) 3456-7890')).toBeTruthy();
    expect(within(cartaoJoao).getByText('Sem endereço.')).toBeTruthy();
    expect(within(cartaoJoao).queryByText(/Deve/)).toBeNull();
    expect(screen.getByRole('tab', { name: 'Todos · 2' }).getAttribute('aria-selected')).toBe('true');

    await user.type(screen.getByPlaceholderText('Nome, telefone ou e-mail'), 'joao');
    const aba = screen.getByRole('tab', { name: 'Resultado · 1' });
    expect(aba.getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByText('Maria Souza')).toBeNull();
    expect(screen.getByText('João Lima')).toBeTruthy();

    await user.clear(screen.getByPlaceholderText('Nome, telefone ou e-mail'));
    await user.type(screen.getByPlaceholderText('Nome, telefone ou e-mail'), 'zzz');
    expect(screen.getByText('Nenhum cliente encontrado.')).toBeTruthy();
  });

  it('arquivar pelo menu ⋯ pede confirmação e chama arquivarCliente', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Clientes />);
    await user.click(await screen.findByRole('button', { name: 'Mais opções de João Lima' }));
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toBeTruthy();
    await user.click(screen.getByRole('menuitem', { name: 'Arquivar' }));
    expect(screen.getByText('O cliente "João Lima" será arquivado.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Arquivar' }));
    expect(api.arquivarCliente).toHaveBeenCalledWith('c2');
  });

  it('quem deve não arquiva: a mensagem do caixa aparece', async () => {
    const user = userEvent.setup();
    instalar({ arquivarCliente: vi.fn(async () => { throw new Error('Este cliente ainda deve R$ 30,00. Receba antes de arquivar.'); }) });
    render(<Clientes />);
    await user.click(await screen.findByRole('button', { name: 'Mais opções de Maria Souza' }));
    await user.click(screen.getByRole('menuitem', { name: 'Arquivar' }));
    await user.click(screen.getByRole('button', { name: 'Arquivar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Este cliente ainda deve R$ 30,00. Receba antes de arquivar.');
  });

  it('sem arquivados não mostra a aba Arquivados', async () => {
    instalar();
    render(<Clientes />);
    await screen.findByText('Maria Souza');
    expect(screen.queryByRole('tab', { name: /Arquivados/ })).toBeNull();
  });

  it('Arquivados · N lista os arquivados e Reativar chama reativarCliente', async () => {
    const user = userEvent.setup();
    const ze = cliente('c3', 'Zé Arquivado', { arquivado: true, telefone: '11911112222' });
    let arquivados = [ze];
    const api = instalar({
      listarClientes: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? arquivados : [maria, joao])),
      reativarCliente: vi.fn(async () => { arquivados = []; }),
    });
    render(<Clientes />);
    await user.click(await screen.findByRole('tab', { name: 'Arquivados · 1' }));
    expect(screen.getByText('Zé Arquivado')).toBeTruthy();
    expect(screen.queryByText('Maria Souza')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reativar Zé Arquivado' }));
    expect(api.reativarCliente).toHaveBeenCalledWith('c3');
    expect(await screen.findByRole('tab', { name: 'Todos · 2' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /Arquivados/ })).toBeNull();
  });

  it('erro ao reativar (telefone em uso) aparece na lista', async () => {
    const user = userEvent.setup();
    const ze = cliente('c3', 'Zé Arquivado', { arquivado: true });
    instalar({
      listarClientes: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? [ze] : [maria, joao])),
      reativarCliente: vi.fn(async () => { throw new Error('Já existe um cliente com esse telefone: Maria Souza'); }),
    });
    render(<Clientes />);
    await user.click(await screen.findByRole('tab', { name: 'Arquivados · 1' }));
    await user.click(screen.getByRole('button', { name: 'Reativar Zé Arquivado' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Já existe um cliente com esse telefone: Maria Souza');
  });

  it('o + abre Novo cliente, com o título e o "‹" no topo', async () => {
    const user = userEvent.setup();
    instalar();
    render(comTopo(<Clientes />));
    await user.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Novo cliente' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cadastrar' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Página principal' })).toBeTruthy();
  });

  it('perfil põe o nome no topo; Editar cliente volta para o perfil e o perfil volta para a lista', async () => {
    const user = userEvent.setup();
    instalar();
    render(comTopo(<Clientes />));
    await user.click(await screen.findByRole('button', { name: /^Maria Souza/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Maria Souza' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Editar cliente' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Maria Souza' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByRole('button', { name: /^Maria Souza/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
  });
});

describe('Clientes: novo/editar', () => {
  it('mostra as quatro seções com títulos, subtítulos, ajudas e rodapé do print', () => {
    instalar();
    render(<FormCliente aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    for (const t of ['Quem é', 'Nota fiscal', 'Endereço', 'Observações']) expect(screen.getByRole('heading', { name: t })).toBeTruthy();
    for (const t of [
      'nome e como falar com a pessoa', 'documento para a nota; empresa com CNPJ e inscrição estadual',
      'para entregar; pode deixar em branco', 'o que vale lembrar sobre a pessoa',
      'É por ele que o WhatsApp e o pedido chegam.', 'Para a mensagem de parabéns e a lista de aniversariantes.',
      'Digite o CEP e o resto vem sozinho.', 'Apartamento, bloco, casa dos fundos, sala.',
      'O que o entregador procura: portão, cor da casa, esquina.', 'próximo campo', 'salvar',
    ]) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByPlaceholderText('Como a pessoa gosta de ser chamada')).toBeTruthy();
    expect(screen.getByPlaceholderText('opcional')).toBeTruthy();
    expect(screen.getByPlaceholderText('só os números')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ex.: prefere pagar no pix, pede sempre gelo, não atende número desconhecido')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pessoa física' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
  });

  it('Ctrl+Enter salva com o cadastro completo', async () => {
    const user = userEvent.setup();
    const api = instalar();
    const aoSalvar = vi.fn();
    render(<FormCliente aoSalvar={aoSalvar} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    await user.type(screen.getByLabelText('Nome'), ' Ana Paula ');
    await user.type(screen.getByLabelText('Telefone'), '(11) 99876-5432');
    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.selectOptions(screen.getByLabelText('Dia'), '12');
    await user.selectOptions(screen.getByLabelText('Mês'), '3');
    await user.type(screen.getByLabelText('CPF'), '529.982.247-25');
    await user.type(screen.getByLabelText('Número'), '45');
    await user.type(screen.getByLabelText('Rua'), 'Rua das Flores');
    await user.type(screen.getByLabelText('Observações'), 'pede gelo');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(api.salvarCliente).toHaveBeenCalledTimes(1);
    const salvo = (api.salvarCliente.mock.calls[0] as unknown as [Cliente])[0];
    expect(salvo).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Ana Paula', telefone: '11998765432', email: 'ana@exemplo.com',
      aniversarioDia: 12, aniversarioMes: 3, tipoDocumento: 'cpf', documento: '52998224725', razaoSocial: null, inscricaoEstadual: null,
      endereco: { cep: '', rua: 'Rua das Flores', numero: '45', complemento: '', bairro: '', cidade: '', uf: '', referencia: '' },
      observacoes: 'pede gelo', atacadoLiberado: false, arquivado: false, anonimizado: false, atualizadoEm: expect.any(String),
    });
    expect(aoSalvar).toHaveBeenCalledWith(salvo);
  }, 15_000); // muito texto digitado pelo userEvent: passa de 5 s com a suíte inteira rodando em paralelo

  it('Empresa troca o CPF por CNPJ, Inscrição estadual e Razão social; endereço vazio vai como null', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<FormCliente aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Empresa' }));
    expect(screen.queryByLabelText('CPF')).toBeNull();
    await user.type(screen.getByLabelText('Nome'), 'Bar do Zé');
    await user.type(screen.getByLabelText('Telefone'), '1134567890');
    await user.type(screen.getByLabelText('CNPJ'), '11.222.333/0001-81');
    await user.type(screen.getByLabelText('Inscrição estadual'), '123');
    await user.type(screen.getByLabelText('Razão social'), 'Zé Ltda');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect(api.salvarCliente).toHaveBeenCalledWith(expect.objectContaining({
      tipoDocumento: 'cnpj', documento: '11222333000181', inscricaoEstadual: '123', razaoSocial: 'Zé Ltda', endereco: null, email: null,
      aniversarioDia: null, aniversarioMes: null,
    }));
  }, 15_000); // muito texto digitado pelo userEvent: passa de 5 s com a suíte inteira rodando em paralelo

  it('erros de validação aparecem sem chamar o caixa', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<FormCliente aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Nome é obrigatório');
    await user.type(screen.getByLabelText('Nome'), 'Ana');
    await user.type(screen.getByLabelText('Telefone'), '1234');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Telefone inválido');
    await user.clear(screen.getByLabelText('Telefone'));
    await user.type(screen.getByLabelText('Telefone'), '11998765432');
    await user.type(screen.getByLabelText('CPF'), '12345678900');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('CPF inválido');
    expect(api.salvarCliente).not.toHaveBeenCalled();
  }, 15_000); // muito texto digitado pelo userEvent: passa de 5 s com a suíte inteira rodando em paralelo

  it('CEP preenche rua, bairro, cidade e UF', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<FormCliente aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    await user.type(screen.getByLabelText('CEP'), '01001000');
    expect(api.buscarCep).toHaveBeenCalledWith('01001000');
    expect(await screen.findByDisplayValue('Praça da Sé')).toBeTruthy();
    expect((screen.getByLabelText('CEP') as HTMLInputElement).value).toBe('01001-000');
    expect((screen.getByLabelText('Bairro') as HTMLInputElement).value).toBe('Sé');
    expect((screen.getByLabelText('Cidade') as HTMLInputElement).value).toBe('São Paulo');
    expect((screen.getByLabelText('UF') as HTMLInputElement).value).toBe('SP');
  });

  it('CEP sem internet avisa para preencher à mão', async () => {
    const user = userEvent.setup();
    instalar({ buscarCep: vi.fn(async () => { throw new Error('Sem internet: preencha o endereço à mão'); }) });
    render(<FormCliente aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    await user.type(screen.getByLabelText('CEP'), '01001000');
    expect(await screen.findByText('Sem internet: preencha o endereço à mão')).toBeTruthy();
  });

  it('telefone de outro cliente: mostra o erro com o nome e oferece abrir', async () => {
    const user = userEvent.setup();
    instalar({ salvarCliente: vi.fn(async () => { throw new Error('Já existe um cliente com esse telefone: Maria Souza'); }) });
    const aoAbrir = vi.fn();
    render(<FormCliente aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={aoAbrir} />);
    await user.type(screen.getByLabelText('Nome'), 'Ana');
    await user.type(screen.getByLabelText('Telefone'), '11987654321');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Já existe um cliente com esse telefone: Maria Souza');
    await user.click(await screen.findByRole('button', { name: 'Abrir Maria Souza' }));
    expect(aoAbrir).toHaveBeenCalledWith('c1');
  });

  it('editar traz os dados e salva alterações mantendo id', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<FormCliente cliente={maria} aoSalvar={() => {}} aoCancelar={() => {}} aoAbrirCliente={() => {}} />);
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Maria Souza');
    expect((screen.getByLabelText('Telefone') as HTMLInputElement).value).toBe('(11) 98765-4321');
    expect((screen.getByLabelText('CEP') as HTMLInputElement).value).toBe('01001-000');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    expect(api.salvarCliente).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', lojaId: 'origem', nome: 'Maria Souza', telefone: '11987654321' }));
  });
});

describe('Clientes: perfil e fiado', () => {
  async function abrirPerfil(over: Record<string, unknown> = {}) {
    const user = userEvent.setup();
    const api = instalar(over);
    render(<Clientes />);
    await user.click(await screen.findByRole('button', { name: /^Maria Souza/ }));
    await screen.findByRole('heading', { name: 'Maria Souza' });
    return { user, api };
  }

  it('mostra números, fiado, histórico, top produtos e item favorito', async () => {
    const { user } = await abrirPerfil();
    expect(screen.getByText('Em aberto').closest('p')!.textContent).toBe('Em aberto R$ 30,00');
    expect(screen.getByText('Já pago').closest('p')!.textContent).toBe('Já pago R$ 15,00');
    expect(screen.getByText('Total gasto')).toBeTruthy();
    expect(screen.getByText('R$ 80,00')).toBeTruthy();
    expect(screen.getByText('Ticket médio')).toBeTruthy();
    expect(screen.getByText('Última compra')).toBeTruthy();
    expect(screen.getByText('Compra a cada 7 dias')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Histórico de compras' })).toBeTruthy();
    expect(screen.getByText('Toque na venda para ver os itens e o histórico.')).toBeTruthy();
    expect(screen.getByText('A prazo')).toBeTruthy();
    expect(screen.getByText('Mesa 3 · Cartão 12')).toBeTruthy();
    expect(screen.getByText('Pix + Dinheiro')).toBeTruthy();
    expect(screen.getByText('Balcão')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Top produtos' })).toBeTruthy();
    expect(screen.getByText('Item favorito')).toBeTruthy();
    expect(screen.getByLabelText('Atacado liberado para este cliente')).toBeTruthy();
    expect(screen.queryByText('2× Chopp')).toBeNull();
    await user.click(screen.getByRole('button', { name: /R\$ 30,00/ }));
    expect(screen.getByText('2× Chopp')).toBeTruthy();
  });

  it('sem fiado mostra Em dia; sem compras mostra o vazio', async () => {
    await abrirPerfil({
      perfilCliente: vi.fn(async () => ({
        ...perfilMaria, compras: [], fiado: { devidoCentavos: 0, recebidoCentavos: 0, comprasAPrazo: [], recebimentos: [] },
        numeros: { ...perfilMaria.numeros, frequenciaDias: null, ultimaCompra: null, topProdutos: [], itemFavorito: null },
      })),
    });
    expect(screen.getByText('Em dia')).toBeTruthy();
    expect(screen.getByText('Nenhuma compra registrada ainda.')).toBeTruthy();
    expect(screen.queryByText(/Compra a cada/)).toBeNull();
  });

  it('Receber chama executarComandoCaixa com receber_fiado', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(screen.getByRole('button', { name: 'Receber' }));
    const dialogo = screen.getByRole('dialog', { name: 'Receber fiado' });
    expect((within(dialogo).getByLabelText('Valor') as HTMLInputElement).value).toBe('30,00');
    await user.clear(within(dialogo).getByLabelText('Valor'));
    await user.type(within(dialogo).getByLabelText('Valor'), '10');
    await user.click(within(dialogo).getByRole('radio', { name: 'Pix' }));
    await user.type(within(dialogo).getByLabelText('Observação'), 'parte');
    await user.click(within(dialogo).getByRole('button', { name: 'Receber' }));
    expect(api.executarComandoCaixa).toHaveBeenCalledWith({
      tipo: 'receber_fiado', recebimentoId: expect.any(String), devedor: { tipo: 'cliente', id: 'c1' },
      valorCentavos: 1000, forma: 'pix', observacao: 'parte',
    }, expect.any(String));
    const [cmd, comandoId] = api.executarComandoCaixa.mock.calls[0] as unknown as [{ recebimentoId: string }, string];
    expect(cmd.recebimentoId).toBe(comandoId);
    expect(api.perfilCliente).toHaveBeenCalledTimes(2);
  });

  it('lista os recebimentos, o mais novo primeiro; o estornado aparece como Estornado, sem ação', async () => {
    await abrirPerfil();
    const itens = within(screen.getByRole('list', { name: 'Recebimentos' })).getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]!.textContent).toContain(new Date('2026-11-21T20:00:00Z').toLocaleDateString('pt-BR'));
    expect(itens[0]!.textContent).toContain('Débito');
    expect(itens[0]!.textContent).toContain('R$ 15,00');
    expect(itens[0]!.textContent).toContain('parte');
    expect(within(itens[0]!).getByRole('button', { name: 'Estornar' })).toBeTruthy();
    expect(itens[1]!.textContent).toContain('Dinheiro');
    expect(itens[1]!.textContent).toContain('Estornado');
    expect(within(itens[1]!).queryByRole('button', { name: 'Estornar' })).toBeNull();
  });

  it('Estornar pede motivo e PIN do gerente e manda o comando com o PIN', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(screen.getByRole('button', { name: 'Estornar' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    await user.type(screen.getByLabelText('Motivo'), 'lançado errado');
    expect(confirmar.disabled).toBe(true);
    await user.type(screen.getByLabelText('PIN do gerente'), '9999');
    await user.click(confirmar);
    expect(api.executarComandoCaixa).toHaveBeenCalledWith(
      { tipo: 'estornar_recebimento_fiado', recebimentoId: 'r1', motivo: 'lançado errado' }, expect.any(String), '9999',
    );
    expect(api.perfilCliente).toHaveBeenCalledTimes(2);
    expect(screen.queryByLabelText('PIN do gerente')).toBeNull();
  });

  it('erro do caixa no Estornar aparece e o pedido continua aberto', async () => {
    const { user } = await abrirPerfil({ executarComandoCaixa: vi.fn(async () => { throw new Error('Precisa do PIN de um gerente'); }) });
    await user.click(screen.getByRole('button', { name: 'Estornar' }));
    await user.type(screen.getByLabelText('Motivo'), 'errado');
    await user.type(screen.getByLabelText('PIN do gerente'), '1234');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Precisa do PIN de um gerente');
    expect(screen.getByLabelText('Motivo')).toBeTruthy();
  });

  it('erro do caixa no Receber aparece', async () => {
    const { user } = await abrirPerfil({ executarComandoCaixa: vi.fn(async () => { throw new Error('Abra o caixa primeiro'); }) });
    await user.click(screen.getByRole('button', { name: 'Receber' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Receber' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Abra o caixa primeiro');
  });

  it('Cobrar no WhatsApp e Comprovante da dívida chamam o caixa', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(screen.getByRole('button', { name: 'Cobrar no WhatsApp' }));
    expect(api.abrirWhatsApp).toHaveBeenCalledWith('c1');
    await user.click(screen.getByRole('button', { name: 'Comprovante da dívida' }));
    expect(api.imprimirComprovanteFiado).toHaveBeenCalledWith('c1');
  });

  it('chave de atacado salva o cliente', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(screen.getByLabelText('Atacado liberado para este cliente'));
    expect(api.salvarCliente).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', atacadoLiberado: true }));
  });

  it('Mais ações: anonimizar pede o PIN do gerente', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    expect(screen.getByRole('menuitem', { name: 'Exportar dados (LGPD)' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Arquivar' })).toBeTruthy();
    await user.click(screen.getByRole('menuitem', { name: 'Anonimizar (LGPD)' }));
    await user.type(screen.getByLabelText('PIN do gerente'), '9999');
    await user.click(screen.getByRole('button', { name: 'Anonimizar' }));
    expect(api.entrarOperador).toHaveBeenCalledWith('9999', { exigirGerente: true });
    expect(api.anonimizarCliente).toHaveBeenCalledWith('c1');
  });

  it('Mais ações: exportar chama exportarCliente, entrega o arquivo e só então avisa', async () => {
    const criar = vi.fn(() => 'blob:dados');
    const revogar = vi.fn();
    const originais = { criar: URL.createObjectURL, revogar: URL.revokeObjectURL };
    URL.createObjectURL = criar;
    URL.revokeObjectURL = revogar;
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      const { user, api } = await abrirPerfil();
      await user.click(screen.getByRole('button', { name: 'Mais ações' }));
      await user.click(screen.getByRole('menuitem', { name: 'Exportar dados (LGPD)' }));
      expect(api.exportarCliente).toHaveBeenCalledWith('c1');
      expect(criar).toHaveBeenCalledTimes(1);
      expect(clique).toHaveBeenCalledTimes(1);
      expect(revogar).toHaveBeenCalledWith('blob:dados');
      expect(await screen.findByText('Dados do cliente exportados.')).toBeTruthy();
    } finally {
      clique.mockRestore();
      URL.createObjectURL = originais.criar;
      URL.revokeObjectURL = originais.revogar;
    }
  });

  it('exportar sem como gerar o arquivo mostra o erro e não diz que exportou', async () => {
    const original = URL.createObjectURL;
    (URL as { createObjectURL?: unknown }).createObjectURL = undefined;
    try {
      const { user } = await abrirPerfil();
      await user.click(screen.getByRole('button', { name: 'Mais ações' }));
      await user.click(screen.getByRole('menuitem', { name: 'Exportar dados (LGPD)' }));
      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.queryByText('Dados do cliente exportados.')).toBeNull();
    } finally {
      URL.createObjectURL = original;
    }
  });

  it.each([
    [1, 'Compra todo dia'], [0, 'Compra todo dia'], [2, 'Compra a cada 2 dias'],
  ])('frequência de %i dia(s): %s', async (frequenciaDias, texto) => {
    await abrirPerfil({ perfilCliente: vi.fn(async () => ({ ...perfilMaria, numeros: { ...perfilMaria.numeros, frequenciaDias } })) });
    expect(screen.getByText(texto)).toBeTruthy();
  });

});

describe('Clientes no menu do caixa', () => {
  const ana = { id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
  it('o cartão mostra N devendo e abre a lista', async () => {
    const user = userEvent.setup();
    instalar({
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => ana), sessaoAberta: vi.fn(async () => null),
      comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
      listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), listarPessoas: vi.fn(async () => []),
      listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), enderecoServidor: vi.fn(async () => ({ endereco: '', qrDataUrl: '' })),
    });
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Clientes' });
    expect(await within(botao).findByText('1 devendo')).toBeTruthy();
    await user.click(botao);
    expect(await screen.findByText('Maria Souza')).toBeTruthy();
  });

  it('a situação do cartão aparece logo depois do PIN, sem esperar a releitura', async () => {
    const user = userEvent.setup();
    let logado = false;
    instalar({
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => null), sessaoAberta: vi.fn(async () => null),
      entrarOperador: vi.fn(async () => { logado = true; return ana; }),
      devedores: vi.fn(async () => { if (!logado) throw new Error('Entre com seu PIN'); return [{ clienteId: 'c1', devidoCentavos: 3000 }]; }),
      comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
      listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), listarPessoas: vi.fn(async () => []),
      listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), enderecoServidor: vi.fn(async () => ({ endereco: '', qrDataUrl: '' })),
    });
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Clientes' });
    await user.click(botao);
    await user.type(await screen.findByLabelText('PIN'), '1234');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await within(botao).findByText('1 devendo', {}, { timeout: 2000 })).toBeTruthy();
  });

  it('ninguém devendo: em dia', async () => {
    instalar({
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => ana), sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []),
      listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), enderecoServidor: vi.fn(async () => ({ endereco: '', qrDataUrl: '' })),
    });
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Clientes' });
    expect(await within(botao).findByText('em dia')).toBeTruthy();
  });
});
