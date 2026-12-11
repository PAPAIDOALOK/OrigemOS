// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Insumo, Produto } from '@origem/core';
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
  const chamadas: string[] = [];
  const api = {
    listarProdutos: vi.fn(async () => [existente]),
    salvarInsumo: vi.fn(async (_i: Insumo) => { chamadas.push('insumo'); }),
    salvarProduto: vi.fn(async (_p: Produto) => { chamadas.push('produto'); }),
    salvarCodigoBarras: vi.fn(async (_c: { codigo: string; insumoId: string; embalagem: string | null }) => { chamadas.push('codigo'); }),
    registrarEntrada: vi.fn(async () => { chamadas.push('entrada'); }),
    copiarFotoDoCatalogo: vi.fn(async (_codigo: string, _id: string) => { chamadas.push('foto'); }),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return { api, chamadas };
}

afterEach(() => cleanup());

const campo = (nome: string | RegExp) => screen.getByLabelText(nome) as HTMLInputElement;
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;

describe('cadastro de produto preenchido pelo catálogo', () => {
  it('sem preenchimento, nada muda: o formulário vem vazio e só grava o produto', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto aoCriar={aoCriar} aoCancelar={() => undefined} />);
    expect(campo('Nome').value).toBe('');
    expect(screen.queryByText(/Confira o código/)).toBeNull();
    expect(screen.queryByLabelText(/Quantos entraram/)).toBeNull();
    await user.type(campo('Nome'), 'Batata');
    await user.type(campo(/Preço/), '5');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.salvarProduto).toHaveBeenCalledTimes(1);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect(api.copiarFotoDoCatalogo).not.toHaveBeenCalled();
  });

  it('nome, categoria e código chegam preenchidos, e o dono muda o que quiser', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={() => undefined} aoCancelar={() => undefined} />);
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
    render(<NovoProduto preenchido={{ ...amstel, conferirCodigo: true }} aoCriar={() => undefined} aoCancelar={() => undefined} />);
    expect(screen.getByText('Confira o código com a embalagem')).toBeTruthy();
  });

  it('a categoria usa a da loja quando o nome bate, sem acento nem maiúscula; senão, a do catálogo', async () => {
    fakeApi({ listarProdutos: vi.fn(async () => [{ ...existente, categoria: 'ÁGUAS' }, { ...existente, id: 'e2', categoria: 'Bar' }]) });
    const { unmount } = render(<NovoProduto preenchido={{ ...amstel, categoria: 'Águas' }} aoCriar={() => undefined} aoCancelar={() => undefined} />);
    await waitFor(() => expect(campo('Categoria').value).toBe('ÁGUAS'));
    unmount();
    render(<NovoProduto preenchido={{ ...amstel, categoria: 'Cervejas' }} aoCriar={() => undefined} aoCancelar={() => undefined} />);
    await waitFor(() => expect(window.api.listarProdutos).toHaveBeenCalledTimes(2));
    expect(campo('Categoria').value).toBe('Cervejas');
  });

  it('a categoria que o dono já trocou não é sobrescrita quando a lista chega', async () => {
    let chegou: (ps: Produto[]) => void = () => undefined;
    fakeApi({ listarProdutos: vi.fn(() => new Promise<Produto[]>((r) => { chegou = r; })) });
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, categoria: 'Águas' }} aoCriar={() => undefined} aoCancelar={() => undefined} />);
    await user.clear(campo('Categoria'));
    await user.type(campo('Categoria'), 'Minha');
    chegou([{ ...existente, categoria: 'ÁGUAS' }]);
    await waitFor(() => expect(window.api.listarProdutos).toHaveBeenCalled());
    expect(campo('Categoria').value).toBe('Minha');
  });

  it('com pacote, mostra a embalagem "Pacote de N" e o código do pacote', () => {
    fakeApi();
    render(<NovoProduto preenchido={{ ...amstel, pacote: { quantidade: 12, codigo: '7896045505311' } }} aoCriar={() => undefined} aoCancelar={() => undefined} />);
    expect(screen.getByText('Pacote de 12')).toBeTruthy();
    expect(campo(/Código do pacote/).value).toBe('7896045505311');
  });

  it('cancelar não grava nada e não copia a foto', async () => {
    const { api } = fakeApi();
    const aoCancelar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={() => undefined} aoCancelar={aoCancelar} />);
    await user.type(campo(/Preço/), '5');
    await user.click(botao('Cancelar'));
    expect(aoCancelar).toHaveBeenCalled();
    for (const f of [api.salvarProduto, api.salvarInsumo, api.salvarCodigoBarras, api.registrarEntrada, api.copiarFotoDoCatalogo]) expect(f).not.toHaveBeenCalled();
  });

  it('salvar grava insumo, produto ligado, códigos e entrada, e só depois copia a foto', async () => {
    const { api, chamadas } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, pacote: { quantidade: 12, codigo: '7896045505311' } }} aoCriar={aoCriar} aoCancelar={() => undefined} />);
    await user.type(campo(/Preço/), '6,50');
    await user.type(campo(/Quanto pagou/), '48');
    await user.type(campo(/Quantos entraram/), '24');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());

    const insumo = api.salvarInsumo.mock.calls[0]![0];
    expect(insumo).toMatchObject({ nome: 'Amstel Lager lata 350ml', unidade: 'un', tipo: 'simples', embalagens: [{ nome: 'Pacote de 12', fator: 12 }] });
    const p = api.salvarProduto.mock.calls[0]![0];
    expect(p).toMatchObject({ nome: 'Amstel Lager lata 350ml', categoria: 'Cervejas', precoCentavos: 650, codigo: '7896045505319' });
    expect(p.ficha.fixos).toEqual([{ insumoId: insumo.id, quantidade: 1 }]);
    expect(api.salvarCodigoBarras.mock.calls.map((c) => c[0])).toEqual([
      { codigo: '7896045505319', insumoId: insumo.id, embalagem: null },
      { codigo: '7896045505311', insumoId: insumo.id, embalagem: 'Pacote de 12' },
    ]);
    expect(api.registrarEntrada).toHaveBeenCalledWith({ insumoId: insumo.id, embalagem: null, quantidade: 24, custoTotalCentavos: 4800 });
    expect(api.copiarFotoDoCatalogo).toHaveBeenCalledWith('7896045505319', p.id);
    // a foto vai por último, com o produto já salvo
    expect(chamadas.at(-1)).toBe('foto');
    expect(chamadas.indexOf('produto')).toBeLessThan(chamadas.indexOf('foto'));
    expect(chamadas.indexOf('insumo')).toBeLessThan(chamadas.indexOf('produto'));
  });

  it('só o pacote marcado: o produto segue sendo a unidade e a entrada é em pacotes', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, levarUnidade: false, pacote: { quantidade: 12, codigo: null } }} aoCriar={aoCriar} aoCancelar={() => undefined} />);
    await user.type(campo(/Preço/), '6');
    await user.type(campo(/Quanto pagou/), '60');
    await user.type(campo(/Quantos entraram/), '2');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    const insumo = api.salvarInsumo.mock.calls[0]![0];
    expect(api.salvarProduto.mock.calls[0]![0].codigo).toBe('7896045505319');
    expect(api.salvarCodigoBarras.mock.calls.map((c) => c[0])).toEqual([{ codigo: '7896045505319', insumoId: insumo.id, embalagem: null }]);
    expect(api.registrarEntrada).toHaveBeenCalledWith({ insumoId: insumo.id, embalagem: 'Pacote de 12', quantidade: 2, custoTotalCentavos: 6000 });
  });

  it('sem quanto pagou e quantos entraram, cadastra sem entrada; com só um deles, pede o outro', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={aoCriar} aoCancelar={() => undefined} />);
    await user.type(campo(/Preço/), '6');
    await user.type(campo(/Quantos entraram/), '24');
    await user.click(botao('Cadastrar produto'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/quanto pagou/i);
    expect(api.salvarProduto).not.toHaveBeenCalled();
    await user.clear(campo(/Quantos entraram/));
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.registrarEntrada).not.toHaveBeenCalled();
  });

  it('falha ao copiar a foto não desfaz o cadastro', async () => {
    const { api } = fakeApi({ copiarFotoDoCatalogo: vi.fn(async () => { throw new Error('sem espaço'); }) });
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={amstel} aoCriar={aoCriar} aoCancelar={() => undefined} />);
    await user.type(campo(/Preço/), '6');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.salvarProduto).toHaveBeenCalledTimes(1);
  });

  it('sem codigoFoto, não copia foto nenhuma', async () => {
    const { api } = fakeApi();
    const aoCriar = vi.fn();
    const user = userEvent.setup();
    render(<NovoProduto preenchido={{ ...amstel, codigoFoto: null }} aoCriar={aoCriar} aoCancelar={() => undefined} />);
    await user.type(campo(/Preço/), '6');
    await user.click(botao('Cadastrar produto'));
    await waitFor(() => expect(aoCriar).toHaveBeenCalled());
    expect(api.copiarFotoDoCatalogo).not.toHaveBeenCalled();
  });
});
