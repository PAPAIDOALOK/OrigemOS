// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MSG_CODIGO_BALANCA, type Balanca, type Fornecedor, type Insumo, type Pessoa, type Produto } from '@origem/core';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const AGORA = '2026-12-02T20:00:00Z';
const prod = { lojaId: 'origem', codigo: null, faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: AGORA };
const alcatra: Produto = {
  ...prod, id: 'alcatra', nome: 'Alcatra', categoria: 'Açougue', precoCentavos: 4990,
  ficha: { fixos: [{ insumoId: 'alcatra-g', quantidade: 1000 }], grupos: [], porQuilo: { codigoBalanca: 1, balancaId: 'b1' } },
};
const fraldinha: Produto = {
  ...prod, id: 'fraldinha', nome: 'Fraldinha', categoria: 'Açougue', precoCentavos: 3990,
  ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca: 2, balancaId: null } },
};
const cerveja: Produto = { ...prod, id: 'cerveja', nome: 'Cerveja', categoria: 'Bebidas', precoCentavos: 1000, ficha: { fixos: [], grupos: [] } };
const alcatraG: Insumo = {
  id: 'alcatra-g', lojaId: 'origem', nome: 'Alcatra', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 3000,
  ativo: true, atualizadoEm: AGORA,
};
const acougue: Balanca = {
  id: 'b1', lojaId: 'origem', nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'peso', prefixo: '2', digitos: 6, ativo: true, atualizadoEm: AGORA,
};
const frios: Balanca = { ...acougue, id: 'b2', nome: 'Frios' };
const ana: Pessoa = { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: AGORA };
const beto: Pessoa = { ...ana, id: 'beto', nome: 'Beto', gerente: false };
const friboi = { id: 'f1', nome: 'Friboi' } as unknown as Fornecedor;

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [alcatra, fraldinha, cerveja]),
    listarInsumos: vi.fn(async () => [alcatraG]),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => ({})),
    listarBalancas: vi.fn(async (): Promise<Balanca[]> => [acougue, frios]),
    listarFornecedores: vi.fn(async () => [friboi]),
    salvarBalanca: vi.fn(async (_b: Balanca) => undefined),
    salvarInsumo: vi.fn(async (_i: Insumo) => undefined),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    registrarEntrada: vi.fn(async (_e: unknown) => ({})),
    operadorAtual: vi.fn(async (): Promise<Pessoa | null> => ana),
    listarPessoas: vi.fn(async () => [ana, beto]),
    entrarOperador: vi.fn(async (_pin: string, _o?: { exigirGerente?: boolean }): Promise<Pessoa> => ana),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

afterEach(() => cleanup());

type Usuario = ReturnType<typeof userEvent.setup>;
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const campo = (rotulo: string) => screen.getByLabelText(rotulo) as HTMLInputElement;
const dica = () => document.querySelector('.fab-dica')?.textContent ?? '';

async function abrirPorPeso(user: Usuario, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  render(comTopo(<Estoque restaurando={false} {...props} />));
  await user.click(await screen.findByRole('tab', { name: 'Balança' }));
  await user.click(await screen.findByRole('button', { name: 'Cadastrar por peso' }));
  // o código já vem com o próximo livre (1 e 2 estão em uso)
  await waitFor(() => expect(campo('Código do produto na balança').value).toBe('3'));
}

async function preencher(user: Usuario) {
  await user.type(campo('Nome do produto'), 'Picanha');
  await user.type(campo('Custo por quilo'), '39,90');
  await user.type(campo('quantos?'), '1,5');
  await user.type(campo('Balcão (kg)'), '59,90');
  await user.selectOptions(campo('Categoria'), 'Açougue');
  await user.type(campo('Estoque mínimo'), '2');
}

describe('Cadastrar por peso — a tela', () => {
  it('tem os textos do print, o código sugerido, Em unidades / Loja online / Atacado em construção e as prévias com o selo Por quilo', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    expect(titulo()).toBe('Cadastrar por peso');
    for (const t of [
      'Informações do item', 'o nome e o tamanho: é esta dupla que a busca de foto procura', 'Já tenho aqui',
      'Item que já estava na prateleira e você já pagou. Ligando, nada vai para o Financeiro.', 'POR QUILO',
      'Gerado pelo sistema. Se um dia você comprar uma balança que imprime etiqueta, é este número que entra nela.', 'Comprei',
      'Ainda não chegou? Cadastrar sem estoque', 'preço menor a partir de uma quantidade', 'Estoque', 'onde ele fica, de quem veio e quando avisar',
      'kg ou menos, me avise', 'Deixe em branco para não ser avisado deste produto.', 'A balança', 'onde este item está programado',
      'A compra', 'quanto pagou e como: é o que vai para o Financeiro', 'Assim aparece no catálogo', 'Assim aparece no perfil do produto',
      'Sem nome ainda', 'nº ao salvar',
    ]) expect(screen.getAllByText(t).length, t).toBeGreaterThan(0);
    expect(campo('Nome do produto').placeholder).toBe('Ex.: Picanha bovina');
    expect(campo('Estoque mínimo').placeholder).toBe('Opcional');
    expect(botao('A granel').getAttribute('aria-pressed')).toBe('true');
    expect(botao('Em unidades').disabled).toBe(true);
    expect(botao('Em unidades').title).toBe('Em unidades: em construção.');
    expect((screen.getByRole('switch', { name: 'Loja online' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Atacado' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('switch', { name: 'Balcão (kg) ligado' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/A compra: em construção/)).toBeTruthy();
    // as duas prévias têm o selo Por quilo
    expect(within(screen.getByRole('region', { name: 'Assim aparece no catálogo' })).getByText('Por quilo')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Assim aparece no perfil do produto' })).getByText('Por quilo')).toBeTruthy();
    expect(screen.getByText('Sem preço · fora do ar')).toBeTruthy();
    // a balança vem da lista (a primeira)
    expect((campo('A balança deste item') as unknown as HTMLSelectElement).value).toBe('b1');
    // a prévia segue o que foi digitado
    await user.type(campo('Nome do produto'), 'Picanha');
    await user.type(campo('Balcão (kg)'), '59,90');
    await user.type(campo('quantos?'), '2');
    expect(within(screen.getByRole('region', { name: 'Assim aparece no perfil do produto' })).getByText('Picanha')).toBeTruthy();
    expect(screen.getByText('R$ 59,90/kg · fora do ar')).toBeTruthy();
    expect(screen.getByText('2 kg em estoque')).toBeTruthy();
  });

  it('o rodapé diz o que falta; com tudo preenchido libera Cadastrar e dar entrada', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    expect(dica()).toBe('Falta o nome, o valor pago, a quantidade e o preço do quilo');
    expect(botao('Cadastrar e dar entrada').disabled).toBe(true);
    await user.type(campo('Nome do produto'), 'Picanha');
    await user.type(campo('Balcão (kg)'), '59,90');
    expect(dica()).toBe('Falta o valor pago e a quantidade');
    await user.type(campo('Custo por quilo'), '39,90');
    expect(dica()).toBe('Falta a quantidade');
    await user.type(campo('quantos?'), '1');
    expect(dica()).not.toMatch(/^Falta/);
    expect(botao('Cadastrar e dar entrada').disabled).toBe(false);
    // Já tenho aqui só muda o texto do rodapé
    const antes = dica();
    await user.click(screen.getByRole('switch', { name: 'Já tenho aqui' }));
    expect(dica()).not.toBe(antes);
    expect(dica()).toMatch(/nada vai para o Financeiro/);
  });

  it('quantos? anda de 1 kg ou de 100 g, e trocar g/kg converte o número', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await user.click(botao('Mais'));
    await user.click(botao('Mais'));
    expect(campo('quantos?').value).toBe('2');
    await user.click(botao('g'));
    expect(campo('quantos?').value).toBe('2000');
    await user.click(botao('Mais'));
    expect(campo('quantos?').value).toBe('2100');
    await user.click(botao('Menos'));
    await user.click(botao('Menos'));
    expect(campo('quantos?').value).toBe('1900');
    await user.click(botao('kg'));
    expect(campo('quantos?').value).toBe('1,9');
  });
});

describe('Cadastrar por peso — gravar (Review Focus 6)', () => {
  it('grava o insumo em g, o produto por quilo com fixos 1000 e a entrada com custo = kg × custo/kg', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await preencher(user);
    await user.selectOptions(campo('A balança deste item'), 'b2');
    await user.click(botao('Cadastrar e dar entrada'));
    await waitFor(() => expect(api.registrarEntrada).toHaveBeenCalledTimes(1));
    const insumo = api.salvarInsumo.mock.calls[0]![0];
    expect(insumo).toEqual({
      id: insumo.id, lojaId: '', nome: 'Picanha', unidade: 'g', tipo: 'simples', volumeMl: null, embalagens: [],
      estoqueMinimo: 2000, ativo: true, atualizadoEm: insumo.atualizadoEm,
    });
    const produto = api.salvarProduto.mock.calls[0]![0];
    expect(produto).toEqual({
      id: produto.id, lojaId: '', nome: 'Picanha', categoria: 'Açougue', precoCentavos: 5990, codigo: null, faixasPreco: [],
      ficha: { fixos: [{ insumoId: insumo.id, quantidade: 1000 }], grupos: [], porQuilo: { codigoBalanca: 3, balancaId: 'b2' } },
      combo: null, promocao: null, ativo: true, atualizadoEm: produto.atualizadoEm,
    });
    expect(produto.id).not.toBe(insumo.id);
    // 1,5 kg × R$ 39,90 = R$ 59,85
    expect(api.registrarEntrada).toHaveBeenCalledWith({ insumoId: insumo.id, embalagem: null, quantidade: 1500, custoTotalCentavos: 5985 });
    // a ordem: insumo, produto, entrada
    expect(api.salvarInsumo.mock.invocationCallOrder[0]).toBeLessThan(api.salvarProduto.mock.invocationCallOrder[0]!);
    expect(api.salvarProduto.mock.invocationCallOrder[0]).toBeLessThan(api.registrarEntrada.mock.invocationCallOrder[0]!);
    // volta para a aba com o recado
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Picanha cadastrado por quilo, código 3. Entrada de 1,5 kg.');
  });

  it('custo arredonda o centavo: 679 g × R$ 59,90/kg = R$ 40,67', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await user.type(campo('Nome do produto'), 'Picanha');
    await user.type(campo('Custo por quilo'), '59,90');
    await user.click(botao('g'));
    await user.type(campo('quantos?'), '679');
    await user.type(campo('Balcão (kg)'), '79,90');
    await user.click(botao('Cadastrar e dar entrada'));
    await waitFor(() => expect(api.registrarEntrada).toHaveBeenCalledTimes(1));
    expect(api.registrarEntrada.mock.calls[0]![0]).toMatchObject({ quantidade: 679, custoTotalCentavos: 4067 });
  });

  it('Cadastrar sem estoque: grava insumo e produto e não dá entrada', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await user.click(botao('Ainda não chegou? Cadastrar sem estoque'));
    expect(screen.queryByLabelText('Custo por quilo')).toBeNull();
    expect(screen.queryByLabelText('quantos?')).toBeNull();
    await user.type(campo('Nome do produto'), 'Picanha');
    expect(dica()).toBe('Falta o preço do quilo');
    await user.type(campo('Balcão (kg)'), '59,90');
    await user.click(botao('Cadastrar'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarInsumo).toHaveBeenCalledTimes(1);
    expect(api.salvarInsumo.mock.calls[0]![0].estoqueMinimo).toBe(0);
    expect(api.registrarEntrada).not.toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Picanha cadastrado por quilo, código 3.');
  });

  it('código já usado mostra o erro e bloqueia; Sugerir o próximo livre corrige', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await preencher(user);
    await user.clear(campo('Código do produto na balança'));
    await user.type(campo('Código do produto na balança'), '2');
    expect(screen.getByText(MSG_CODIGO_BALANCA)).toBeTruthy();
    expect(botao('Cadastrar e dar entrada').disabled).toBe(true);
    await user.clear(campo('Código do produto na balança'));
    expect(dica()).toBe('Falta o código na balança');
    await user.click(botao('Sugerir o próximo livre'));
    expect(campo('Código do produto na balança').value).toBe('3');
    expect(screen.queryByText(MSG_CODIGO_BALANCA)).toBeNull();
    expect(botao('Cadastrar e dar entrada').disabled).toBe(false);
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });

  it('operador sem gerente: pede o PIN do gerente antes de gravar qualquer coisa', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto) });
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await preencher(user);
    await user.click(botao('Cadastrar e dar entrada'));
    await user.type(await screen.findByLabelText('PIN do gerente'), '1234');
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    await user.click(botao('Confirmar e cadastrar'));
    await waitFor(() => expect(api.registrarEntrada).toHaveBeenCalledTimes(1));
    expect(api.entrarOperador).toHaveBeenCalledWith('1234', { exigirGerente: true });
  });

  it('se a entrada falhar, tentar de novo regrava os mesmos ids', async () => {
    const api = fakeApi({
      registrarEntrada: vi.fn().mockRejectedValueOnce(new Error('falhou')).mockResolvedValue({}),
    });
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await preencher(user);
    await user.click(botao('Cadastrar e dar entrada'));
    expect((await screen.findByRole('alert')).textContent).toBe('falhou');
    await user.click(botao('Cadastrar e dar entrada'));
    await waitFor(() => expect(api.registrarEntrada).toHaveBeenCalledTimes(2));
    expect(api.salvarInsumo.mock.calls[1]![0].id).toBe(api.salvarInsumo.mock.calls[0]![0].id);
    expect(api.salvarProduto.mock.calls[1]![0].id).toBe(api.salvarProduto.mock.calls[0]![0].id);
  });

  it('restaurando da nuvem: o botão fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user, { restaurando: true });
    await preencher(user);
    const b = botao(MSG_RESTAURANDO);
    expect(b.disabled).toBe(true);
    await user.click(b);
    expect(api.salvarInsumo).not.toHaveBeenCalled();
  });

  it('sem balança cadastrada: avisa e o link leva a Minhas balanças; grava com balancaId nulo', async () => {
    const api = fakeApi({ listarBalancas: vi.fn(async () => []) });
    const user = userEvent.setup();
    await abrirPorPeso(user);
    expect(screen.getByText('Nenhuma balança cadastrada.')).toBeTruthy();
    await preencher(user);
    await user.click(botao('Cadastrar e dar entrada'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0].ficha.porQuilo).toEqual({ codigoBalanca: 3, balancaId: null });
    // de novo, agora pelo link
    await user.click(await screen.findByRole('button', { name: 'Cadastrar por peso' }));
    await user.click(await screen.findByRole('button', { name: 'Cadastrar em Minhas balanças' }));
    expect(screen.getByRole('tab', { name: 'Balança' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Já tem balança na loja? São quatro passos.')).toBeTruthy();
  });
});

describe('Cadastrar por peso — editar', () => {
  it('o produto por quilo da lista abre esta tela preenchida; Salvar mantém os ids e não dá entrada', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: /Alcatra/ }));
    await waitFor(() => expect(titulo()).toBe('Editar produto por peso'));
    await waitFor(() => expect(campo('Nome do produto').value).toBe('Alcatra'));
    expect(campo('Código do produto na balança').value).toBe('1');
    expect(campo('Balcão (kg)').value).toBe('49,90');
    expect(campo('Estoque mínimo').value).toBe('3');
    expect((campo('A balança deste item') as unknown as HTMLSelectElement).value).toBe('b1');
    expect(screen.queryByLabelText('Custo por quilo')).toBeNull();
    expect(screen.queryByLabelText('quantos?')).toBeNull();
    expect(screen.queryByText('Ainda não chegou? Cadastrar sem estoque')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cadastrar e dar entrada' })).toBeNull();
    await user.clear(campo('Balcão (kg)'));
    await user.type(campo('Balcão (kg)'), '52,90');
    await user.clear(campo('Estoque mínimo'));
    await user.type(campo('Estoque mínimo'), '1,5');
    await user.click(botao('Salvar'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarInsumo.mock.calls[0]![0]).toEqual({ ...alcatraG, estoqueMinimo: 1500, atualizadoEm: api.salvarInsumo.mock.calls[0]![0].atualizadoEm });
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({ ...alcatra, precoCentavos: 5290, atualizadoEm: api.salvarProduto.mock.calls[0]![0].atualizadoEm });
    expect(api.registrarEntrada).not.toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Alcatra salvo.');
  });

  it('um produto comum segue abrindo o editor de sempre', async () => {
    fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('button', { name: /Cerveja/ }));
    await waitFor(() => expect(titulo()).toBe('Cerveja'));
    expect(screen.queryByLabelText('Código do produto na balança')).toBeNull();
  });
});

describe('Cadastrar por peso — revisão final', () => {
  it('peso com ponto: "1.500" kg em quantos? e "0.500" no mínimo são 1500 g e 500 g (nunca 1000× mais)', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await user.type(campo('Nome do produto'), 'Picanha');
    await user.type(campo('Custo por quilo'), '40,00');
    await user.type(campo('quantos?'), '1.500');
    await user.type(campo('Balcão (kg)'), '59,90');
    await user.type(campo('Estoque mínimo'), '0.500');
    await user.click(botao('Cadastrar e dar entrada'));
    await waitFor(() => expect(api.registrarEntrada).toHaveBeenCalledTimes(1));
    expect(api.registrarEntrada.mock.calls[0]![0]).toMatchObject({ quantidade: 1500, custoTotalCentavos: 6000 });
    expect(api.salvarInsumo.mock.calls[0]![0].estoqueMinimo).toBe(500);
  });

  it('com uma balança escolhida, o código tem de caber nos dígitos dela', async () => {
    fakeApi({ listarBalancas: vi.fn(async () => [{ ...acougue, digitos: 4 }]) });
    const user = userEvent.setup();
    await abrirPorPeso(user);
    await preencher(user);
    await user.clear(campo('Código do produto na balança'));
    await user.type(campo('Código do produto na balança'), '12345');
    expect(dica()).toBe('Falta um código de até 4 dígitos');
    expect(botao('Cadastrar e dar entrada').disabled).toBe(true);
    await user.selectOptions(campo('A balança deste item'), '');
    expect(botao('Cadastrar e dar entrada').disabled).toBe(false);
  });

  it('editar: Salvar espera os insumos carregarem; sem insumo na ficha, o Estoque mínimo some', async () => {
    let soltar: (v: Insumo[]) => void = () => {};
    const api = fakeApi();
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    const fraldinhaNaLista = await screen.findByRole('button', { name: /Fraldinha/ });
    // daqui em diante, os insumos demoram (a lista já carregou)
    api.listarInsumos.mockImplementation(() => new Promise<Insumo[]>((r) => { soltar = r; }));
    await user.click(fraldinhaNaLista);
    await waitFor(() => expect(titulo()).toBe('Editar produto por peso'));
    expect(botao('Salvar').disabled).toBe(true);
    soltar([alcatraG]);
    await waitFor(() => expect(botao('Salvar').disabled).toBe(false));
    expect(screen.queryByLabelText('Estoque mínimo')).toBeNull();
  });
});
