// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ContaAPagar, CompraResumo, Fornecedor } from '@origem/core';
import type { PerfilFornecedor } from '@origem/db';
import { App } from '../src/renderer/src/App';
import { Fornecedores } from '../src/renderer/src/telas/fornecedores/ListaFornecedores';
import { FormFornecedor } from '../src/renderer/src/telas/fornecedores/FormFornecedor';
import { diaLocal } from '../src/renderer/src/telas/formato';
import { comTopo } from './topo-de-teste';

afterEach(() => cleanup());

const fornecedor = (id: string, nome: string, extra: Partial<Fornecedor> = {}): Fornecedor => ({
  id, lojaId: 'origem', nome, cnpj: null, telefone: '', celular: '', email: null, endereco: null, observacoes: '',
  arquivado: false, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});

const ambev = fornecedor('f1', 'Ambev Distribuidora', {
  cnpj: '11222333000181', telefone: '1134567890', celular: '11987654321', email: 'vendas@ambev.com',
  endereco: { cep: '01001000', rua: 'Praça da Sé', numero: '10', complemento: '', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP', referencia: '' },
});
const hortifruti = fornecedor('f2', 'Hortifruti do Zé', { telefone: '1133334444' });

const compraNota: CompraResumo = {
  compraId: 'k1', fornecedorId: 'f1', numeroPedido: null, nota: { chave: 'x', numero: '1234', serie: '1', emitidaEm: '2026-11-01' },
  dataEntrada: '2026-11-01', criadoEm: '2026-11-01T12:00:00Z', totalCentavos: 132000, situacao: 'a_prazo',
  itens: [{ insumoId: 'i1', embalagem: 'Fardo 12', quantidade: 10, custoTotalCentavos: 132000, descricao: 'Cerveja Brahma 350ml', codigoNota: '77', ean: null }],
};
const compraPaga: CompraResumo = {
  compraId: 'k2', fornecedorId: 'f1', numeroPedido: '55', nota: null, dataEntrada: '2026-10-10', criadoEm: '2026-10-10T12:00:00Z',
  totalCentavos: 5000, situacao: 'paga',
  itens: [{ insumoId: 'i2', embalagem: null, quantidade: 2, custoTotalCentavos: 5000, descricao: 'Gelo', codigoNota: null, ean: null }],
};
const contaAberta: ContaAPagar = {
  compraId: 'k1', fornecedorId: 'f1', parcela: 1, vencimento: '2020-01-01', valorCentavos: 132000, pagoCentavos: 0, saldoCentavos: 132000, pagamentos: [],
};
const contaPaga: ContaAPagar = {
  compraId: 'k2', fornecedorId: 'f1', parcela: 1, vencimento: '2026-10-10', valorCentavos: 5000, pagoCentavos: 5000, saldoCentavos: 0,
  pagamentos: [{ pagamentoId: 'p1', valorCentavos: 5000, forma: 'pix', pagoEm: '2026-10-10', estornado: false, criadoEm: '2026-10-10T12:00:00Z' }],
};
const perfilAmbev: PerfilFornecedor = {
  fornecedor: ambev,
  numeros: { totalCompradoCentavos: 137000, compras: 2, ultimaCompra: '2026-11-01' },
  contas: [contaAberta, contaPaga],
  compras: [compraNota, compraPaga],
  produtos: [{ insumoId: 'i1', nome: 'Cerveja Brahma 350ml', custoUnitarioCentavos: 1100, em: '2026-11-01' }],
};

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarFornecedores: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? [] : [ambev, hortifruti])),
    aPagarPorFornecedor: vi.fn(async () => [{ fornecedorId: 'f1', saldoCentavos: 132000, vencida: true }]),
    salvarFornecedor: vi.fn(async (_f: Fornecedor) => {}),
    arquivarFornecedor: vi.fn(async () => {}),
    reativarFornecedor: vi.fn(async () => {}),
    perfilFornecedor: vi.fn(async () => perfilAmbev),
    abrirWhatsAppFornecedor: vi.fn(async () => {}),
    pagarConta: vi.fn(async () => {}),
    estornarPagamentoConta: vi.fn(async () => {}),
    sessaoAberta: vi.fn(async () => ({ abertaEm: '2026-11-30T11:00:00Z' })),
    buscarCep: vi.fn(async () => ({ cep: '01001000', rua: 'Praça da Sé', numero: '', complemento: '', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP', referencia: '' })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

describe('Fornecedores: lista', () => {
  it('lista vazia convida a cadastrar no +', async () => {
    instalar({ listarFornecedores: vi.fn(async () => []), aPagarPorFornecedor: vi.fn(async () => []) });
    render(<Fornecedores />);
    expect(await screen.findByText('Cadastre seu primeiro fornecedor no +.')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Todos · 0' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Nome, CNPJ ou e-mail')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Novo fornecedor' })).toBeTruthy();
  });

  it('cartões com CNPJ, telefone, cidade e os selos A pagar e Vencida; a busca filtra', async () => {
    const user = userEvent.setup();
    instalar();
    render(<Fornecedores />);
    const cartao = (await screen.findByText('Ambev Distribuidora')).closest('li')!;
    expect(within(cartao).getByText('11.222.333/0001-81')).toBeTruthy();
    expect(within(cartao).getByText('(11) 3456-7890')).toBeTruthy();
    expect(within(cartao).getByText('São Paulo - SP')).toBeTruthy();
    expect(within(cartao).getByText('A pagar R$ 1.320,00')).toBeTruthy();
    expect(within(cartao).getByText('Vencida')).toBeTruthy();
    const outro = screen.getByText('Hortifruti do Zé').closest('li')!;
    expect(within(outro).queryByText(/A pagar/)).toBeNull();
    expect(within(outro).queryByText('Vencida')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Todos · 2' })).toBeTruthy();

    await user.type(screen.getByPlaceholderText('Nome, CNPJ ou e-mail'), '11222');
    expect(screen.getByRole('tab', { name: 'Resultado · 1' })).toBeTruthy();
    expect(screen.queryByText('Hortifruti do Zé')).toBeNull();
    await user.clear(screen.getByPlaceholderText('Nome, CNPJ ou e-mail'));
    await user.type(screen.getByPlaceholderText('Nome, CNPJ ou e-mail'), 'zzz');
    expect(screen.getByText('Nenhum fornecedor encontrado.')).toBeTruthy();
  });

  it('arquivar com conta aberta mostra o erro do caixa', async () => {
    const user = userEvent.setup();
    const api = instalar({
      arquivarFornecedor: vi.fn(async () => { throw new Error('Este fornecedor tem R$ 1.320,00 a pagar. Pague antes de arquivar.'); }),
    });
    render(<Fornecedores />);
    await user.click(await screen.findByRole('button', { name: 'Mais opções de Ambev Distribuidora' }));
    expect(screen.getByRole('menuitem', { name: 'Editar' })).toBeTruthy();
    await user.click(screen.getByRole('menuitem', { name: 'Arquivar' }));
    await user.click(screen.getByRole('button', { name: 'Arquivar' }));
    expect(api.arquivarFornecedor).toHaveBeenCalledWith('f1');
    expect((await screen.findByRole('alert')).textContent).toBe('Este fornecedor tem R$ 1.320,00 a pagar. Pague antes de arquivar.');
  });

  it('Arquivados · N lista os arquivados e Reativar chama reativarFornecedor', async () => {
    const user = userEvent.setup();
    let arquivados = [fornecedor('f3', 'Velho Fornecedor', { arquivado: true })];
    const api = instalar({
      listarFornecedores: vi.fn(async (o?: { arquivados?: boolean }) => (o?.arquivados ? arquivados : [ambev, hortifruti])),
      reativarFornecedor: vi.fn(async () => { arquivados = []; }),
    });
    render(<Fornecedores />);
    await user.click(await screen.findByRole('tab', { name: 'Arquivados · 1' }));
    await user.click(screen.getByRole('button', { name: 'Reativar Velho Fornecedor' }));
    expect(api.reativarFornecedor).toHaveBeenCalledWith('f3');
    expect(await screen.findByRole('tab', { name: 'Todos · 2' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /Arquivados/ })).toBeNull();
  });
});

describe('Fornecedores: novo / editar', () => {
  it('o + abre a janela Novo fornecedor com os textos do print; salva só com o nome e abre o perfil', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Fornecedores />);
    await user.click(await screen.findByRole('button', { name: 'Novo fornecedor' }));
    const janela = screen.getByRole('dialog', { name: 'Novo fornecedor' });
    for (const rotulo of ['Nome / Razão social', 'CNPJ', 'Telefone', 'Celular / WhatsApp', 'E-mail', 'CEP', 'Número', 'Rua', 'Complemento', 'Bairro', 'Cidade', 'UF', 'Observações']) {
      expect(within(janela).getByLabelText(rotulo)).toBeTruthy();
    }
    expect(within(janela).getByPlaceholderText('00.000.000/0000-00')).toBeTruthy();
    expect(within(janela).getByPlaceholderText('contato@fornecedor.com')).toBeTruthy();
    expect(within(janela).getAllByPlaceholderText('preenche pelo CEP')).toHaveLength(2);
    expect(within(janela).getByPlaceholderText('Condições, prazos, contato preferencial...')).toBeTruthy();
    expect(within(janela).getByText('Só o nome é obrigatório. O endereço é opcional e pode ser preenchido depois: digite o CEP e ele vem sozinho.')).toBeTruthy();

    await user.click(within(janela).getByRole('button', { name: 'Cadastrar' }));
    expect(within(janela).getByRole('alert').textContent).toBe('Nome é obrigatório');
    expect(api.salvarFornecedor).not.toHaveBeenCalled();

    await user.type(within(janela).getByLabelText('Nome / Razão social'), 'Padaria Pão Quente');
    await user.click(within(janela).getByRole('button', { name: 'Cadastrar' }));
    expect(api.salvarFornecedor).toHaveBeenCalledTimes(1);
    const salvo = api.salvarFornecedor.mock.calls[0]![0];
    expect(salvo).toMatchObject({ nome: 'Padaria Pão Quente', cnpj: null, telefone: '', celular: '', email: null, endereco: null, observacoes: '', arquivado: false });
    expect(await screen.findByRole('heading', { name: 'Ambev Distribuidora' })).toBeTruthy(); // perfil (o falso devolve sempre a Ambev)
    expect(api.perfilFornecedor).toHaveBeenCalledWith(salvo.id);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('CNPJ com máscara e dígito errado: CNPJ inválido', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<FormFornecedor aoSalvar={vi.fn()} aoFechar={vi.fn()} />);
    const cnpj = screen.getByLabelText('CNPJ') as HTMLInputElement;
    await user.type(cnpj, '11222333000182');
    expect(cnpj.value).toBe('11.222.333/0001-82');
    await user.type(screen.getByLabelText('Nome / Razão social'), 'Ambev');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect(screen.getByRole('alert').textContent).toBe('CNPJ inválido');
    expect(api.salvarFornecedor).not.toHaveBeenCalled();
  });

  it('CNPJ já cadastrado: mostra o nome e oferece abrir o cadastro', async () => {
    const user = userEvent.setup();
    instalar({ salvarFornecedor: vi.fn(async () => { throw new Error('Já existe um fornecedor com esse CNPJ: Ambev Distribuidora'); }) });
    const aoAbrir = vi.fn();
    render(<FormFornecedor aoSalvar={vi.fn()} aoFechar={vi.fn()} aoAbrirFornecedor={aoAbrir} />);
    await user.type(screen.getByLabelText('Nome / Razão social'), 'Outra Ambev');
    await user.type(screen.getByLabelText('CNPJ'), '11222333000181');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Já existe um fornecedor com esse CNPJ: Ambev Distribuidora');
    await user.click(await screen.findByRole('button', { name: 'Abrir Ambev Distribuidora' }));
    expect(aoAbrir).toHaveBeenCalledWith('f1');
  });

  it('CEP preenche rua, bairro, cidade e UF; aoSalvar recebe o fornecedor completo', async () => {
    const user = userEvent.setup();
    const api = instalar();
    const aoSalvar = vi.fn();
    render(<FormFornecedor aoSalvar={aoSalvar} aoFechar={vi.fn()} />);
    await user.type(screen.getByLabelText('Nome / Razão social'), 'Ambev');
    await user.type(screen.getByLabelText('Celular / WhatsApp'), '11987654321');
    await user.type(screen.getByLabelText('CEP'), '01001000');
    expect(api.buscarCep).toHaveBeenCalledWith('01001000');
    expect(await screen.findByDisplayValue('Praça da Sé')).toBeTruthy();
    await user.type(screen.getByLabelText('Número'), '10');
    await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect(aoSalvar).toHaveBeenCalledTimes(1);
    expect(aoSalvar.mock.calls[0]![0]).toMatchObject({
      nome: 'Ambev', celular: '11987654321',
      endereco: { cep: '01001000', rua: 'Praça da Sé', numero: '10', complemento: '', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP', referencia: '' },
    });
  });

  it('Editar usa a mesma janela com o título Editar fornecedor e os dados preenchidos', async () => {
    const user = userEvent.setup();
    const api = instalar();
    render(<Fornecedores />);
    await user.click(await screen.findByRole('button', { name: 'Mais opções de Ambev Distribuidora' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const janela = screen.getByRole('dialog', { name: 'Editar fornecedor' });
    expect((within(janela).getByLabelText('CNPJ') as HTMLInputElement).value).toBe('11.222.333/0001-81');
    expect((within(janela).getByLabelText('CEP') as HTMLInputElement).value).toBe('01001-000');
    await user.click(within(janela).getByRole('button', { name: 'Salvar alterações' }));
    expect(api.salvarFornecedor.mock.calls[0]![0]).toMatchObject({ id: 'f1', cnpj: '11222333000181', telefone: '1134567890' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Fornecedores: perfil e pagar', () => {
  async function abrirPerfil(over: Record<string, unknown> = {}) {
    const user = userEvent.setup();
    const api = instalar(over);
    render(<Fornecedores />);
    await user.click(await screen.findByText('Ambev Distribuidora'));
    await screen.findByRole('heading', { name: 'Ambev Distribuidora' });
    return { user, api };
  }

  it('o nome do fornecedor vai para o topo e o "‹" volta para a lista', async () => {
    const user = userEvent.setup();
    instalar();
    render(comTopo(<Fornecedores />));
    await user.click(await screen.findByText('Ambev Distribuidora'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ambev Distribuidora' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByText('Hortifruti do Zé')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Página principal' })).toBeTruthy();
  });

  it('mostra números, contas a pagar com Vencida, histórico e produtos', async () => {
    const { user, api } = await abrirPerfil();
    expect(screen.getByText('Total comprado').nextSibling?.textContent).toBe('R$ 1.370,00');
    expect(screen.getByText('Compras').nextSibling?.textContent).toBe('2');
    expect(screen.getByText('Última compra').nextSibling?.textContent).toBe('01/11/2026');
    const aPagar = screen.getByRole('region', { name: 'A pagar' });
    const parcela = within(aPagar).getByText('NF 1234').closest('li')!;
    expect(within(parcela).getByText('Vence 01/01/2020')).toBeTruthy();
    expect(within(parcela).getByText('R$ 1.320,00')).toBeTruthy();
    expect(within(parcela).getByText('Vencida')).toBeTruthy();
    expect(within(aPagar).getByText('Total em aberto').nextElementSibling?.textContent).toBe('R$ 1.320,00');

    const historico = screen.getByRole('region', { name: 'Histórico de compras' });
    expect(within(historico).getByText('Pedido 55')).toBeTruthy();
    expect(within(historico).getByText('Paga')).toBeTruthy();
    expect(within(historico).getByText('A prazo')).toBeTruthy();
    await user.click(within(historico).getByText('Pedido 55'));
    expect(within(historico).getByText('2× Gelo')).toBeTruthy();

    const produtos = screen.getByRole('region', { name: 'Produtos que compra dele' });
    expect(within(produtos).getByText('Cerveja Brahma 350ml')).toBeTruthy();
    expect(within(produtos).getByText('R$ 11,00')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'WhatsApp' }));
    expect(api.abrirWhatsAppFornecedor).toHaveBeenCalledWith('f1');
  });

  it('sem nada em aberto: Nada a pagar', async () => {
    await abrirPerfil({ perfilFornecedor: vi.fn(async () => ({ ...perfilAmbev, contas: [contaPaga] })) });
    const aPagar = screen.getByRole('region', { name: 'A pagar' });
    expect(within(aPagar).getByText('Nada a pagar')).toBeTruthy();
    expect(within(aPagar).queryByRole('button', { name: 'Pagar' })).toBeNull();
  });

  it('Pagar abre a janela com o saldo e chama pagarConta', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(within(screen.getByRole('region', { name: 'A pagar' })).getByRole('button', { name: 'Pagar' }));
    const janela = screen.getByRole('dialog', { name: 'Pagar conta' });
    expect((within(janela).getByLabelText('Valor') as HTMLInputElement).value).toBe('1.320,00');
    expect((within(janela).getByLabelText('Pago em') as HTMLInputElement).value).toBe(diaLocal());
    for (const f of ['Dinheiro', 'Pix', 'Débito', 'Crédito', 'Boleto', 'Cheque', 'Transferência']) {
      expect(within(janela).getByRole('radio', { name: f })).toBeTruthy();
    }
    expect(await within(janela).findByRole('radio', { name: 'Dinheiro do caixa' })).toBeTruthy();
    await user.click(within(janela).getByRole('radio', { name: 'Pix' }));
    await user.click(within(janela).getByRole('button', { name: 'Pagar' }));
    expect(api.pagarConta).toHaveBeenCalledWith({
      pagamentoId: expect.any(String), compraId: 'k1', parcela: 1, valorCentavos: 132000, forma: 'pix', pagoEm: diaLocal(),
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.perfilFornecedor).toHaveBeenCalledTimes(2);
  });

  it('Dinheiro do caixa some sem caixa aberto', async () => {
    const { user, api } = await abrirPerfil({ sessaoAberta: vi.fn(async () => null) });
    await user.click(within(screen.getByRole('region', { name: 'A pagar' })).getByRole('button', { name: 'Pagar' }));
    const janela = screen.getByRole('dialog', { name: 'Pagar conta' });
    await vi.waitFor(() => expect(api.sessaoAberta).toHaveBeenCalled());
    expect(within(janela).getByRole('radio', { name: 'Transferência' })).toBeTruthy();
    expect(within(janela).queryByRole('radio', { name: 'Dinheiro do caixa' })).toBeNull();
  });

  it('estornar um pagamento pede motivo e PIN de gerente', async () => {
    const { user, api } = await abrirPerfil();
    await user.click(screen.getByRole('button', { name: 'Pagamentos · 1' }));
    await user.click(screen.getByRole('button', { name: 'Estornar' }));
    await user.type(screen.getByLabelText('Motivo'), 'pago em duplicidade');
    await user.type(screen.getByLabelText('PIN do gerente'), '9999');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(api.estornarPagamentoConta).toHaveBeenCalledWith('p1', 'pago em duplicidade', '9999');
  });

  it('Mais ações › Arquivar com conta aberta mostra o erro', async () => {
    const { user } = await abrirPerfil({
      arquivarFornecedor: vi.fn(async () => { throw new Error('Este fornecedor tem R$ 1.320,00 a pagar. Pague antes de arquivar.'); }),
    });
    await user.click(screen.getByRole('button', { name: 'Mais ações' }));
    await user.click(screen.getByRole('menuitem', { name: 'Arquivar' }));
    await user.click(screen.getByRole('button', { name: 'Arquivar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Este fornecedor tem R$ 1.320,00 a pagar. Pague antes de arquivar.');
  });
});

describe('Fornecedores no menu do caixa', () => {
  it('fica no menu como os outros, mostra R$ X a pagar e abre a lista', async () => {
    const user = userEvent.setup();
    instalar({
      estadoSync: vi.fn(async () => ({ ativo: false, ultimo: null, erro: null, restaurando: false })),
      operadorAtual: vi.fn(async () => ({ id: 'g1', lojaId: 'origem', nome: 'Ana', gerente: false, ativo: true, atualizadoEm: '' })),
      sessaoAberta: vi.fn(async () => null), devedores: vi.fn(async () => []),
      comandasAbertas: vi.fn(async () => []), comandasFechadasDaSessao: vi.fn(async () => []),
      listarMesas: vi.fn(async () => []), listarProdutos: vi.fn(async () => []), listarPessoas: vi.fn(async () => []),
      listarImpressoras: vi.fn(async () => []), filaImpressao: vi.fn(async () => []), enderecoServidor: vi.fn(async () => ({ endereco: '', qrDataUrl: '' })),
    });
    render(<App />);
    const botao = await screen.findByRole('button', { name: 'Fornecedores' });
    expect(await within(botao).findByText('R$ 1.320,00 a pagar')).toBeTruthy();
    expect(screen.queryByText('Em breve')).toBeNull(); // sem a antiga seção "Em breve" no menu
    await user.click(botao);
    expect(await screen.findByText('Hortifruti do Zé')).toBeTruthy();
  });
});
