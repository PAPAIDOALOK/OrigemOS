// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Produto } from '@origem/core';
import type { CadastroDoCatalogo } from '../src/main/cadastroDoCatalogo';
import { NovoProduto } from '../src/renderer/src/telas/Produtos';
import type { PreenchimentoDoCatalogo } from '../src/renderer/src/telas/preenchimentoDoCatalogo';

const T = '2026-01-01T00:00:00Z';
const existente: Produto = {
  id: 'ex', lojaId: 'origem', nome: 'Skol', categoria: 'Águas', precoCentavos: 500, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: T,
};
const amstel: PreenchimentoDoCatalogo = {
  nome: 'Amstel Lager lata 350ml', categoria: 'Cervejas', codigo: '7896045505319', conferirCodigo: false,
  pacote: null, levarUnidade: true, codigoFoto: '7896045505319',
};

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [existente]),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    cadastrarDoCatalogo: vi.fn(async (_c: CadastroDoCatalogo, _foto: string | null) => ({ aviso: null as string | null })),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return { api };
}

afterEach(() => cleanup());

const campo = (nome: string | RegExp) => screen.getByLabelText(nome) as HTMLInputElement;
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const nenhum = () => undefined;

describe('cadastro de produto preenchido pelo catálogo', () => {
  it('sem preenchimento, nada muda: o formulário vem vazio e só grava o produto', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto aoCriar={aoCriar} aoCancelar={nenhum} />);
    expect(campo('Nome').value).toBe('');
    expect(screen.queryByText(/Confira o código/)).toBeNull();
    expect(screen.queryByLabelText(/Quantos entraram/)).toBeNull();
    await user.type(campo('Nome'), 'Batata');
    await user.type(campo(/Preço/), '5');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.salvarProduto).toHaveBeenCalledTimes(1);
    expect(api.cadastrarDoCatalogo).not.toHaveBeenCalled();
  });

  it('nome, categoria e código chegam preenchidos, e o dono muda o que quiser', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={nenhum} aoCancelar={nenhum} />);
    expect(campo('Nome').value).toBe('Amstel Lager lata 350ml');
    expect(campo('Categoria').value).toBe('Cervejas');
    expect(campo(/^Código/).value).toBe('7896045505319');
    expect(screen.queryByText('Confira o código com a embalagem')).toBeNull();
    await user.clear(campo('Nome'));
    await user.type(campo('Nome'), 'Amstel 350');
    expect(campo('Nome').value).toBe('Amstel 350');
  });

  it('com conferirCodigo, avisa para conferir o código com a embalagem', () => {
    fakeApi();
    render(<NovoProduto preenchido={{ ...amstel, conferirCodigo: true }} aoCriar={nenhum} aoCancelar={nenhum} />);
    expect(screen.getByText('Confira o código com a embalagem')).toBeTruthy();
  });

  it('a categoria usa a da loja quando o nome bate, sem acento nem maiúscula; senão, a do catálogo', async () => {
    fakeApi({ listarProdutos: vi.fn(async () => [{ ...existente, categoria: 'ÁGUAS' }, { ...existente, id: 'e2', categoria: 'Bar' }]) });
    const { unmount } = render(<NovoProduto preenchido={{ ...amstel, categoria: 'Águas' }} aoCriar={nenhum} aoCancelar={nenhum} />);
    await waitFor(() => expect(campo('Categoria').value).toBe('ÁGUAS'));
    unmount();
    render(<NovoProduto preenchido={{ ...amstel, categoria: 'Cervejas' }} aoCriar={nenhum} aoCancelar={nenhum} />);
    await waitFor(() => expect(window.api.listarProdutos).toHaveBeenCalledTimes(2));
    expect(campo('Categoria').value).toBe('Cervejas');
  });

  it('a categoria que o dono já trocou não é sobrescrita quando a lista chega', async () => {
    let chegou: (ps: Produto[]) => void = nenhum;
    fakeApi({ listarProdutos: vi.fn(() => new Promise<Produto[]>((r) => { chegou = r; })) });
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, categoria: 'Águas' }} aoCriar={nenhum} aoCancelar={nenhum} />);
    await user.clear(campo('Categoria'));
    await user.type(campo('Categoria'), 'Minha');
    chegou([{ ...existente, categoria: 'ÁGUAS' }]);
    await waitFor(() => expect(window.api.listarProdutos).toHaveBeenCalled());
    expect(campo('Categoria').value).toBe('Minha');
  });

  it('com pacote, mostra a embalagem "Pacote de N" e o código do pacote', () => {
    fakeApi();
    render(<NovoProduto preenchido={{ ...amstel, pacote: { quantidade: 12, codigo: '7891991010030' } }} aoCriar={nenhum} aoCancelar={nenhum} />);
    expect(screen.getByText('Pacote de 12')).toBeTruthy();
    expect(campo(/Código do pacote/).value).toBe('7891991010030');
  });

  it('cancelar não grava nada e não copia a foto', async () => {
    const { api } = fakeApi();
    const aoCancelar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={nenhum} aoCancelar={aoCancelar} />);
    await user.type(campo(/Preço/), '5');
    await user.click(botao('Cancelar'));
    expect(aoCancelar).toHaveBeenCalled();
    for (const f of [api.salvarProduto, api.cadastrarDoCatalogo]) expect(f).not.toHaveBeenCalled();
  });

  it('salvar manda tudo numa chamada só: insumo, produto ligado, códigos, entrada e a foto', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, pacote: { quantidade: 12, codigo: '7891991010030' } }} aoCriar={aoCriar} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6,50');
    await user.type(campo(/Quanto pagou/), '48');
    await user.type(campo(/Quantos entraram/), '24');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.cadastrarDoCatalogo).toHaveBeenCalledTimes(1);
    expect(api.salvarProduto).not.toHaveBeenCalled();
    const [c, foto] = api.cadastrarDoCatalogo.mock.calls[0]!;
    expect(c.insumo).toMatchObject({ nome: 'Amstel Lager lata 350ml', unidade: 'un', tipo: 'simples', embalagens: [{ nome: 'Pacote de 12', fator: 12 }] });
    expect(c.produto).toMatchObject({ nome: 'Amstel Lager lata 350ml', categoria: 'Cervejas', precoCentavos: 650, codigo: '7896045505319' });
    expect(c.produto.ficha.fixos).toEqual([{ insumoId: c.insumo.id, quantidade: 1 }]);
    expect(c.codigos).toEqual([{ codigo: '7896045505319', embalagem: null }, { codigo: '7891991010030', embalagem: 'Pacote de 12' }]);
    expect(c.entrada).toEqual({ embalagem: null, quantidade: 24, custoTotalCentavos: 4800 });
    expect(foto).toBe('7896045505319');
    expect(aoCriar.mock.calls[0]![0].id).toBe(c.produto.id);
  });

  it('código com dígito verificador errado bloqueia o salvar, com o erro no campo', async () => {
    const { api } = fakeApi();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={nenhum} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.clear(campo(/^Código/));
    await user.type(campo(/^Código/), '7896045505310');
    await user.click(botao('Cadastrar produto'));
    expect((await screen.findByRole('alert')).textContent).toBe('Código de barras inválido (confira os números)');
    expect(api.cadastrarDoCatalogo).not.toHaveBeenCalled();
  });

  it('o erro do main (código já é de outro produto) aparece e dá para tentar de novo com os mesmos ids', async () => {
    const cadastrar = vi.fn(async (_c: CadastroDoCatalogo, _f: string | null) => ({ aviso: null as string | null }));
    cadastrar.mockRejectedValueOnce(new Error('Esse código já é de Skol'));
    fakeApi({ cadastrarDoCatalogo: cadastrar });
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={aoCriar} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.click(botao('Cadastrar produto'));
    expect((await screen.findByRole('alert')).textContent).toBe('Esse código já é de Skol');
    expect(aoCriar).not.toHaveBeenCalled();
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(cadastrar.mock.calls[1]![0].produto.id).toBe(cadastrar.mock.calls[0]![0].produto.id);
    expect(cadastrar.mock.calls[1]![0].insumo.id).toBe(cadastrar.mock.calls[0]![0].insumo.id);
  });

  it('só o pacote marcado: o produto segue sendo a unidade e a entrada é em pacotes', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, levarUnidade: false, pacote: { quantidade: 12, codigo: null } }} aoCriar={aoCriar} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.type(campo(/Quanto pagou/), '60');
    await user.type(campo(/Quantos entraram/), '2');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    const [c] = api.cadastrarDoCatalogo.mock.calls[0]!;
    expect(c.produto.codigo).toBe('7896045505319');
    expect(c.codigos).toEqual([{ codigo: '7896045505319', embalagem: null }]);
    expect(c.entrada).toEqual({ embalagem: 'Pacote de 12', quantidade: 2, custoTotalCentavos: 6000 });
  });

  it('sem quanto pagou e quantos entraram, cadastra sem entrada; com só um deles, pede o outro', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={aoCriar} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.type(campo(/Quantos entraram/), '24');
    await user.click(botao('Cadastrar produto'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/quanto pagou/i);
    expect(api.cadastrarDoCatalogo).not.toHaveBeenCalled();
    await user.clear(campo(/Quantos entraram/));
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.cadastrarDoCatalogo.mock.calls[0]![0].entrada).toBeNull();
  });

  it('foto que não copiou: mostra o aviso e só segue quando o dono continua', async () => {
    fakeApi({ cadastrarDoCatalogo: vi.fn(async () => ({ aviso: 'Produto cadastrado, mas a foto não foi copiada' })) });
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={aoCriar} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.click(botao('Cadastrar produto'));
    expect((await screen.findByRole('status')).textContent).toBe('Produto cadastrado, mas a foto não foi copiada');
    expect(aoCriar).not.toHaveBeenCalled();
    await user.click(botao('Continuar'));
    expect(aoCriar).toHaveBeenCalledTimes(1);
  });

  it('código trocado por outro: não copia a foto do catálogo e avisa', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={aoCriar} aoCancelar={nenhum} />);
    expect(screen.queryByText('A foto do catálogo não foi usada porque o código mudou')).toBeNull();
    await user.type(campo(/Preço/), '6');
    await user.clear(campo(/^Código/));
    await user.type(campo(/^Código/), '7894900011517');
    expect(screen.getByText('A foto do catálogo não foi usada porque o código mudou')).toBeTruthy();
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.cadastrarDoCatalogo.mock.calls[0]![0].produto.codigo).toBe('7894900011517');
    expect(api.cadastrarDoCatalogo.mock.calls[0]![1]).toBeNull();
  });

  it('código apagado também não leva a foto; o mesmo UPC-A com 0 na frente leva', async () => {
    const { api } = fakeApi();
    const user = userEvent.setup();
    const { unmount } = render(<NovoProduto preenchido={amstel} aoCriar={nenhum} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.clear(campo(/^Código/));
    expect(screen.getByText('A foto do catálogo não foi usada porque o código mudou')).toBeTruthy();
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(api.cadastrarDoCatalogo).toHaveBeenCalledTimes(1));
    expect(api.cadastrarDoCatalogo.mock.calls[0]![1]).toBeNull();
    unmount();
    const monster = { ...amstel, codigo: '070847022305', codigoFoto: '070847022305' };
    render(<NovoProduto preenchido={monster} aoCriar={nenhum} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.clear(campo(/^Código/));
    await user.type(campo(/^Código/), '0070847022305');
    expect(screen.queryByText('A foto do catálogo não foi usada porque o código mudou')).toBeNull();
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(api.cadastrarDoCatalogo).toHaveBeenCalledTimes(2));
    expect(api.cadastrarDoCatalogo.mock.calls[1]![1]).toBe('070847022305');
  });

  it('sem codigoFoto, manda null para a foto', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, codigoFoto: null }} aoCriar={aoCriar} aoCancelar={nenhum} />);
    await user.type(campo(/Preço/), '6');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.cadastrarDoCatalogo.mock.calls[0]![1]).toBeNull();
  });
});
