// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { montarFichaFabricoNaHora, type FabricoNaHora, type Insumo, type Pessoa, type Produto } from '@origem/core';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', tipo: 'simples' as const, volumeMl: null, embalagens: [] };
const laranja: Insumo = { ...base, id: 'laranja', nome: 'Suco de laranja', unidade: 'ml' };
const acucar: Insumo = { ...base, id: 'acucar', nome: 'Açúcar', unidade: 'g' };
const leite: Insumo = { ...base, id: 'leite', nome: 'Leite condensado', unidade: 'g' };
const copo300: Insumo = { ...base, id: 'copo300', nome: 'Copo 300', unidade: 'un' };
const copo500: Insumo = { ...base, id: 'copo500', nome: 'Copo 500', unidade: 'un' };
const limao: Insumo = { ...base, id: 'limao', nome: 'Limão', unidade: 'un' };
const cachaca: Insumo = { ...base, id: 'cachaca', nome: 'Cachaça', unidade: 'ml' };
// laranja 1 c/ml, açúcar 0,5 c/g, copo 300 R$ 0,20, copo 500 R$ 0,30, leite 2 c/g
const CUSTOS = { laranja: 1, acucar: 0.5, copo300: 20, copo500: 30, leite: 2 };

const prod = { lojaId: 'origem', codigo: null, faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
/** uma ficha antiga (sem o assistente), com um grupo de escolha */
const caipirinha: Produto = {
  ...prod, id: 'caipi', nome: 'Caipirinha', categoria: 'Drinks', precoCentavos: 1800, codigo: '77',
  ficha: {
    fixos: [{ insumoId: 'limao', quantidade: 1 }, { insumoId: 'cachaca', quantidade: 50 }],
    grupos: [{
      id: 'gelo', nome: 'Gelo', min: 1, max: 1,
      opcoes: [{ id: 'com', nome: 'Com gelo', componentes: [], acrescimoCentavos: 0 }, { id: 'sem', nome: 'Sem gelo', componentes: [], acrescimoCentavos: 0 }],
    }],
  },
};

/** o que o assistente monta para o suco do teste de criar */
const SUCO: FabricoNaHora = {
  unidade: 'ml', quantidadeUnidade: 300,
  receita: [{ insumoId: 'laranja', quantidade: 200 }, { insumoId: 'acucar', quantidade: 30 }], removiveis: ['acucar'],
  tamanhos: [
    { nome: '', quantidade: 300, embalagem: { insumoId: 'copo300', quantidade: 1 }, precoCentavos: 1000 },
    { nome: 'Grande', quantidade: 500, embalagem: { insumoId: 'copo500', quantidade: 1 }, precoCentavos: 1500 },
  ],
  adicionais: [{ nome: 'Leite condensado', componentes: [{ insumoId: 'leite', quantidade: 20 }], precoCentavos: 200 }],
};
const fichaDoSuco = () => {
  const { ficha } = montarFichaFabricoNaHora(SUCO);
  return { ...ficha, fabrico: { ...ficha.fabrico!, tarjas: ['zero_gluten' as const] } };
};
/** o suco já salvo pelo assistente (para editar) */
const suco: Produto = {
  ...prod, id: 'suco', nome: 'Suco de laranja', categoria: 'Sucos', precoCentavos: 1000,
  faixasPreco: [{ aPartirDe: 10, precoUnitarioCentavos: 800 }], ficha: fichaDoSuco(),
};

const ana: Pessoa = { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const beto: Pessoa = { ...ana, id: 'beto', nome: 'Beto', gerente: false };

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [caipirinha, suco]),
    listarInsumos: vi.fn(async () => [laranja, acucar, leite, copo300, copo500, limao, cachaca]),
    salvarInsumo: vi.fn(async (_i: Insumo) => undefined),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    produzir: vi.fn(async () => undefined),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => CUSTOS),
    listarMovimentos: vi.fn(async () => []),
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
const botao = (nome: string) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const campo = (rotulo: string) => screen.getByLabelText(rotulo) as HTMLInputElement;
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const voltarTopo = () => screen.getAllByRole('button', { name: 'Voltar' }).find((b) => b.textContent === '‹')!;
const passoAtual = () => within(screen.getByRole('list', { name: 'Passos' })).getAllByRole('listitem').findIndex((li) => li.getAttribute('aria-current') === 'step') + 1;

async function abrirAba(user: Usuario, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  render(comTopo(<Estoque restaurando={false} {...props} />));
  await user.click(await screen.findByRole('tab', { name: 'Fabricação própria' }));
}
async function abrirNaHora(user: Usuario, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  await abrirAba(user, props);
  await user.click(await screen.findByRole('button', { name: 'Fabricar produto' }));
  await user.click(await screen.findByRole('button', { name: /^Fabrico na hora da venda/ }));
}
async function ingrediente(user: Usuario, nome: string, quantidade: string) {
  await user.click(botao('Adicionar ingrediente · clique para escolher'));
  await user.click(within(await screen.findByRole('list', { name: 'Escolher ingrediente' })).getByRole('button', { name: nome }));
  await user.type(campo(`Quantidade de ${nome}`), quantidade);
}
/** passos 1 a 3 do suco: 300 ml no copo 300 e o "Grande" de 500 ml no copo 500; laranja e açúcar (que dá para tirar); leite condensado de adicional */
async function atePreco(user: Usuario) {
  await user.type(await screen.findByPlaceholderText('Ex.: Produto pronto'), 'Suco de laranja');
  await user.click(botao('+ novo'));
  await user.type(campo('Categoria'), 'Sucos');
  await user.click(botao('Avançar'));
  await user.type(campo('Quanto tem uma unidade'), '300');
  await user.selectOptions(campo('Embalagem do tamanho 1'), 'Copo 300');
  await user.click(botao('+ Tamanho'));
  await user.type(campo('Nome do tamanho 2'), 'Grande');
  await user.type(campo('Quantidade do tamanho 2'), '500');
  await user.selectOptions(campo('Embalagem do tamanho 2'), 'Copo 500');
  await user.click(botao('Avançar'));
  await ingrediente(user, 'Suco de laranja', '200');
  await ingrediente(user, 'Açúcar', '30');
  await user.click(botao('Dá para tirar Açúcar'));
  await user.click(botao('+ Adicional'));
  await user.type(campo('Nome do adicional 1'), 'Leite condensado');
  await user.selectOptions(campo('Insumo do adicional 1'), 'Leite condensado');
  await user.type(campo('Quantidade do adicional 1'), '20');
  await user.type(campo('Preço do adicional 1'), '2');
  await user.click(screen.getByRole('checkbox', { name: 'ZERO GLÚTEN' }));
  await user.click(botao('Avançar'));
}
async function precos(user: Usuario) {
  await user.type(campo('Preço de balcão de 300 ml'), '10');
  await user.type(campo('Preço de balcão de Grande'), '15');
}

describe('Fabrico na hora — os 4 passos', () => {
  it('tem os textos dos prints e cada passo só avança com o que precisa', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirNaHora(user);
    expect(titulo()).toBe('Fabricar produto');
    expect(screen.getByText('Montado na hora. O cliente escolhe o que vem, e o insumo sai a cada venda.')).toBeTruthy();
    const passos = within(screen.getByRole('list', { name: 'Passos' })).getAllByRole('listitem');
    expect(passos.map((p) => p.textContent)).toEqual(['1O produto', '2Tamanho e embalagem', '3A receita', '4Preço de venda']);
    expect(passoAtual()).toBe(1);

    // passo 1
    for (const t of ['Informações do produto', 'O que você está fabricando.', 'Nome', 'Categoria', 'Fabricante', 'Dê um nome ao produto']) {
      expect(screen.getByText(t), t).toBeTruthy();
    }
    expect(campo('Fabricante').value).toBe('Origem');
    expect(campo('Fabricante').readOnly).toBe(true);
    expect(botao('Cancelar')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    await user.type(screen.getByPlaceholderText('Ex.: Produto pronto'), 'Suco');
    await user.click(botao('Avançar'));

    // passo 2: só a unidade até digitar o número
    expect(passoAtual()).toBe(2);
    for (const t of [
      'Tamanhos', 'Quanto tem uma unidade: é a referência da receita e o primeiro tamanho à venda. Os outros saem dela. A embalagem mora aqui; os preços, na última etapa.',
      'Quanto tem uma unidade', 'O número abre a embalagem e os outros tamanhos.',
    ]) expect(screen.getByText(t), t).toBeTruthy();
    expect((campo('Unidade do tamanho') as unknown as HTMLSelectElement).value).toBe('ml');
    expect(screen.queryByRole('button', { name: '+ Tamanho' })).toBeNull();
    await user.click(botao('Avançar'));

    // passo 3 sem o tamanho: bloqueado, com a pílula e a dica do print
    expect(passoAtual()).toBe(3);
    for (const t of ['O que sai do estoque a cada venda', 'Informe o tamanho de uma unidade para começar a receita', 'Tarjas do produto',
      'O que a receita garante. Marcada fica verde e aparece no card.', 'Escolha o que sai do estoque a cada venda']) {
      expect(screen.getByText(t), t).toBeTruthy();
    }
    expect(botao('Adicionar ingrediente · clique para escolher').disabled).toBe(true);
    expect(botao('Avançar').disabled).toBe(true);

    // de volta ao passo 2: o número abre a embalagem e os tamanhos; os tamanhos crescem do menor para o maior
    await user.click(voltarTopo());
    await user.type(campo('Quanto tem uma unidade'), '300');
    expect(campo('Nome do tamanho 1').placeholder).toBe('300 ml');
    await user.click(botao('+ Tamanho'));
    expect(screen.getByText('Informe a quantidade de cada tamanho')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    await user.type(campo('Quantidade do tamanho 2'), '200');
    expect(screen.getByText('Os tamanhos devem crescer do menor para o maior')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    await user.clear(campo('Quantidade do tamanho 2'));
    await user.type(campo('Quantidade do tamanho 2'), '500');
    expect(campo('Nome do tamanho 2').placeholder).toBe('500 ml');
    await user.selectOptions(campo('Embalagem do tamanho 2'), 'Copo 500');
    expect(campo('Quantidade da embalagem do tamanho 2').value).toBe('1');
    await user.clear(campo('Quantidade da embalagem do tamanho 2'));
    expect(screen.getByText('Informe a quantidade da embalagem')).toBeTruthy();
    await user.type(campo('Quantidade da embalagem do tamanho 2'), '1');
    await user.click(botao('Avançar'));

    // passo 3: a receita, o "dá para tirar" e os adicionais (com nome)
    expect(screen.queryByText('Informe o tamanho de uma unidade para começar a receita')).toBeNull();
    expect(screen.getByText('Receita de uma unidade (300 ml). Os outros tamanhos saem dela.')).toBeTruthy();
    await ingrediente(user, 'Suco de laranja', '200');
    const marca = botao('Dá para tirar Suco de laranja');
    expect(marca.textContent).toBe('dá para tirar');
    expect(marca.getAttribute('aria-pressed')).toBe('false');
    await user.click(marca);
    expect(marca.getAttribute('aria-pressed')).toBe('true');
    expect(botao('Avançar').disabled).toBe(false);
    for (const t of ['Adicionais', 'O que o cliente pode acrescentar. Cada um tira do estoque o insumo dele e cobra o preço a mais.']) {
      expect(screen.getByText(t), t).toBeTruthy();
    }
    await user.click(botao('+ Adicional'));
    expect(screen.getByText('Dê um nome ao adicional')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    await user.type(campo('Nome do adicional 1'), 'Leite');
    await user.selectOptions(campo('Insumo do adicional 1'), 'Leite condensado');
    expect(screen.getByText('Informe a quantidade de cada adicional')).toBeTruthy();
    await user.click(botao('Tirar adicional 1'));
    expect(botao('Avançar').disabled).toBe(false);
    await user.click(botao('Avançar'));

    // passo 4
    expect(passoAtual()).toBe(4);
    for (const t of [
      'Preço de venda', 'Uma linha por tamanho: o custo, o balcão, a loja online e o atacado.',
      'Balcão é o caixa. A loja online em branco vale o balcão; um valor diferente é o preço de lá. O atacado liga na própria linha: a partir de tantas unidades, outro preço.',
      'Assim o seu cliente vê', 'Escolher foto', 'Fora do ar', 'Dê um nome ao produto e os dois caminhos abrem.', 'Antes de publicar',
    ]) expect(screen.getAllByText(t).length, t).toBeGreaterThan(0);
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['TAMANHO', 'CUSTO', 'BALCÃO', 'LOJA ONLINE', 'ATACADO']);
    expect(botao('Publicar na vitrine')).toBeTruthy();
  });

  it('o custo de cada tamanho sai da receita, da parte a mais e da embalagem dele', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirNaHora(user);
    await atePreco(user);
    const [, l300, lGrande] = screen.getAllByRole('row');
    // 300 ml: 200 ml de laranja + 30 g de açúcar + copo 300 = 2,00 + 0,15 + 0,20
    expect(l300!.textContent).toContain('300 ml');
    expect(l300!.textContent).toMatch(/R\$\s2,35/);
    // Grande (500 ml): 333,33 ml de laranja + 50 g de açúcar + copo 500 = 3,33 + 0,25 + 0,30
    expect(lGrande!.textContent).toContain('Grande');
    expect(lGrande!.textContent).toMatch(/R\$\s3,88/);
    // o atacado só no primeiro tamanho; a loja online em construção
    expect(within(l300!).getByRole('checkbox', { name: 'Atacado' })).toBeTruthy();
    expect(within(lGrande!).queryByRole('checkbox')).toBeNull();
    expect((within(l300!).getByLabelText('Loja online de 300 ml') as HTMLInputElement).disabled).toBe(true);
  });

  it('sem o preço de balcão não publica; o Antes de publicar lista o que falta', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNaHora(user);
    await atePreco(user);
    const antes = screen.getByRole('region', { name: 'Antes de publicar' });
    expect(within(antes).getByText('Informe o preço de balcão')).toBeTruthy();
    expect(screen.getAllByText('Informe o preço de balcão').length).toBe(2);
    expect(botao('Publicar na vitrine').disabled).toBe(true);
    await user.click(botao('Publicar na vitrine'));
    expect(api.salvarProduto).not.toHaveBeenCalled();
    await user.type(campo('Preço de balcão de 300 ml'), '10');
    // o maior também precisa do preço, e não pode custar menos que o primeiro
    expect(botao('Publicar na vitrine').disabled).toBe(true);
    await user.type(campo('Preço de balcão de Grande'), '9');
    expect(screen.getAllByText('O preço de um tamanho maior não pode ser menor que o do primeiro').length).toBeGreaterThan(0);
    await user.clear(campo('Preço de balcão de Grande'));
    await user.type(campo('Preço de balcão de Grande'), '15');
    expect(within(antes).getByText('Tudo pronto para publicar.')).toBeTruthy();
    expect(botao('Publicar na vitrine').disabled).toBe(false);
    // a prévia mostra o nome, o primeiro tamanho e o preço dele
    expect(screen.getByText('Suco de laranja', { selector: '.fab-previa-nome' })).toBeTruthy();
    expect(screen.getByText('300 ml', { selector: '.fab-previa-selo' })).toBeTruthy();
  });

  it('publica o produto com a ficha montada, o preço do primeiro tamanho e a faixa do atacado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNaHora(user);
    await atePreco(user);
    await precos(user);
    await user.click(screen.getByRole('checkbox', { name: 'Atacado' }));
    await user.type(campo('Atacado a partir de'), '10');
    await user.type(campo('Preço do atacado'), '8');
    await user.click(botao('Publicar na vitrine'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Suco de laranja', categoria: 'Sucos', precoCentavos: 1000, codigo: null,
      faixasPreco: [{ aPartirDe: 10, precoUnitarioCentavos: 800 }], ficha: fichaDoSuco(),
      combo: null, promocao: null, ativo: true, atualizadoEm: expect.any(String),
    });
    expect(api.salvarInsumo).not.toHaveBeenCalled();
    expect(api.produzir).not.toHaveBeenCalled();
    expect((await screen.findByRole('status')).textContent).toBe('Suco de laranja: publicado na vitrine.');
    expect(screen.getByRole('tab', { name: 'Fabricação própria' }).getAttribute('aria-selected')).toBe('true');
  });

  it('operador sem gerente: pede o PIN do gerente antes de gravar', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto) });
    api.entrarOperador.mockImplementationOnce(async () => { throw new Error('Este PIN não é de gerente'); });
    const user = userEvent.setup();
    await abrirNaHora(user);
    await atePreco(user);
    await precos(user);
    await user.click(botao('Publicar na vitrine'));
    expect(await screen.findByText('Cadastrar o produto precisa do PIN de um gerente.')).toBeTruthy();
    expect(api.salvarProduto).not.toHaveBeenCalled();
    await user.type(campo('PIN do gerente'), '1111');
    await user.click(botao('Confirmar e publicar'));
    expect((await screen.findByRole('alert')).textContent).toBe('Este PIN não é de gerente');
    expect(api.salvarProduto).not.toHaveBeenCalled();
    await user.type(campo('PIN do gerente'), '1234');
    await user.click(botao('Confirmar e publicar'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.entrarOperador).toHaveBeenLastCalledWith('1234', { exigirGerente: true });
    expect(api.entrarOperador.mock.invocationCallOrder.at(-1)!).toBeLessThan(api.salvarProduto.mock.invocationCallOrder[0]!);
  });

  it('restaurando da nuvem: o Publicar fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNaHora(user, { restaurando: true });
    await atePreco(user);
    await precos(user);
    const b = botao(MSG_RESTAURANDO);
    expect(b.disabled).toBe(true);
    await user.click(b);
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });

  it('o "‹" do passo 1 volta para a escolha', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirNaHora(user);
    await user.click(voltarTopo());
    expect(screen.getByText('Como este produto é vendido?')).toBeTruthy();
  });
});

describe('Fabrico na hora — editar os montados', () => {
  async function abrirMontado(user: Usuario, nome: RegExp) {
    await abrirAba(user);
    const montados = within(await screen.findByRole('list', { name: 'Montados na hora' }));
    await user.click(montados.getByRole('button', { name: nome }));
    await screen.findByText('Montado na hora. O cliente escolhe o que vem, e o insumo sai a cada venda.');
  }
  async function ateOFim(user: Usuario) {
    for (let k = 0; k < 3; k++) await user.click(botao('Avançar'));
  }

  it('a ficha do assistente reabre com os mesmos dados, e publicar sem mudar nada grava o mesmo produto', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirMontado(user, /Suco de laranja/);
    expect((screen.getByPlaceholderText('Ex.: Produto pronto') as HTMLInputElement).value).toBe('Suco de laranja');
    expect((campo('Categoria') as unknown as HTMLSelectElement).value).toBe('Sucos');
    await user.click(botao('Avançar'));
    expect(campo('Quanto tem uma unidade').value).toBe('300');
    // o nome deixado em branco volta em branco
    expect(campo('Nome do tamanho 1').value).toBe('');
    expect(campo('Nome do tamanho 1').placeholder).toBe('300 ml');
    expect(campo('Nome do tamanho 2').value).toBe('Grande');
    expect(campo('Quantidade do tamanho 2').value).toBe('500');
    expect((campo('Embalagem do tamanho 1') as unknown as HTMLSelectElement).value).toBe('copo300');
    expect((campo('Embalagem do tamanho 2') as unknown as HTMLSelectElement).value).toBe('copo500');
    await user.click(botao('Avançar'));
    expect(campo('Quantidade de Suco de laranja').value).toBe('200');
    expect(campo('Quantidade de Açúcar').value).toBe('30');
    expect(botao('Dá para tirar Açúcar').getAttribute('aria-pressed')).toBe('true');
    expect(botao('Dá para tirar Suco de laranja').getAttribute('aria-pressed')).toBe('false');
    expect(campo('Nome do adicional 1').value).toBe('Leite condensado');
    expect(campo('Quantidade do adicional 1').value).toBe('20');
    expect(campo('Preço do adicional 1').value).toBe('2,00');
    expect((screen.getByRole('checkbox', { name: 'ZERO GLÚTEN' }) as HTMLInputElement).checked).toBe(true);
    await user.click(botao('Avançar'));
    expect(campo('Preço de balcão de 300 ml').value).toBe('10,00');
    expect(campo('Preço de balcão de Grande').value).toBe('15,00');
    expect(campo('Atacado a partir de').value).toBe('10');
    expect(campo('Preço do atacado').value).toBe('8,00');
    await user.click(botao('Publicar na vitrine'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({ ...suco, atualizadoEm: expect.any(String) });
    expect((await screen.findByRole('status')).textContent).toBe('Suco de laranja: publicado na vitrine.');
  });

  it('renomear um tamanho ou um adicional mantém o id da opção (as comandas abertas continuam valendo)', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirMontado(user, /Suco de laranja/);
    await user.click(botao('Avançar'));
    await user.clear(campo('Nome do tamanho 2'));
    await user.type(campo('Nome do tamanho 2'), 'Grandão');
    // um tamanho novo com o nome antigo ganha outro id
    await user.click(botao('+ Tamanho'));
    await user.type(campo('Nome do tamanho 3'), 'Grande');
    await user.type(campo('Quantidade do tamanho 3'), '700');
    await user.click(botao('Avançar'));
    await user.clear(campo('Nome do adicional 1'));
    await user.type(campo('Nome do adicional 1'), 'Leite moça');
    await user.click(botao('Avançar'));
    await user.type(campo('Preço de balcão de Grande'), '18');
    await user.click(botao('Publicar na vitrine'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    const { ficha } = api.salvarProduto.mock.calls[0]![0];
    const tamanho = ficha.grupos.find((g) => g.papel === 'tamanho')!;
    expect(tamanho.opcoes.map((o) => [o.id, o.nome])).toEqual([
      ['tamanho:300 ml', '300 ml'], ['tamanho:Grande', 'Grandão'], ['tamanho:Grande (2)', 'Grande'],
    ]);
    expect(ficha.grupos.find((g) => g.papel === 'adicionais')!.opcoes.map((o) => [o.id, o.nome])).toEqual([['adicional:Leite condensado', 'Leite moça']]);
  });

  it('uma ficha antiga abre como receita de um tamanho e guarda os grupos dela, só para ver (Review Focus 5)', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirMontado(user, /Caipirinha/);
    await user.click(botao('Avançar'));
    expect((campo('Unidade do tamanho') as unknown as HTMLSelectElement).value).toBe('un');
    expect(campo('Quanto tem uma unidade').value).toBe('1');
    await user.click(botao('Avançar'));
    expect(campo('Quantidade de Limão').value).toBe('1');
    expect(campo('Quantidade de Cachaça').value).toBe('50');
    const outras = screen.getByRole('region', { name: 'Outras escolhas' });
    expect(outras.textContent).toContain('Gelo');
    expect(outras.textContent).toContain('Com gelo');
    expect(outras.textContent).toContain('Sem gelo');
    expect(within(outras).queryByRole('textbox')).toBeNull();
    await user.click(botao('Avançar'));
    expect(campo('Preço de balcão de 1 un').value).toBe('18,00');
    await user.click(botao('Publicar na vitrine'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({
      ...caipirinha, atualizadoEm: expect.any(String),
      ficha: {
        fixos: caipirinha.ficha.fixos, grupos: caipirinha.ficha.grupos, removiveis: [],
        fabrico: { unidade: 'un', quantidadeUnidade: 1, tamanhos: [{ nome: '1 un', quantidade: 1, embalagem: null }] },
      },
    });
  });

  it('um montado de um ingrediente só, do assistente, também aparece nos Montados na hora', async () => {
    const { ficha } = montarFichaFabricoNaHora({
      unidade: 'ml', quantidadeUnidade: 300, receita: [{ insumoId: 'laranja', quantidade: 300 }], removiveis: [],
      tamanhos: [{ nome: '', quantidade: 300, embalagem: null, precoCentavos: 900 }], adicionais: [],
    });
    fakeApi({ listarProdutos: vi.fn(async () => [{ ...prod, id: 'puro', nome: 'Suco puro', categoria: 'Sucos', precoCentavos: 900, ficha }]) });
    const user = userEvent.setup();
    await abrirAba(user);
    const montados = within(await screen.findByRole('list', { name: 'Montados na hora' }));
    await user.click(montados.getByRole('button', { name: /Suco puro/ }));
    expect(await screen.findByText('Montado na hora. O cliente escolhe o que vem, e o insumo sai a cada venda.')).toBeTruthy();
    // o "‹" do passo 1 volta para a aba
    await ateOFim(user);
    for (let k = 0; k < 4; k++) await user.click(voltarTopo());
    expect(screen.getByRole('tab', { name: 'Fabricação própria' }).getAttribute('aria-selected')).toBe('true');
  });

  it('desligar o atacado tira a faixa do produto, e ela não volta', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirMontado(user, /Suco de laranja/);
    await ateOFim(user);
    await user.click(screen.getByRole('checkbox', { name: 'Atacado' }));
    await user.click(botao('Publicar na vitrine'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0].faixasPreco).toEqual([]);
  });

  it('com várias faixas de atacado (da tela Preço de atacado), o assistente não mexe nelas', async () => {
    const faixas = [{ aPartirDe: 10, precoUnitarioCentavos: 800 }, { aPartirDe: 20, precoUnitarioCentavos: 700 }];
    const api = fakeApi({ listarProdutos: vi.fn(async () => [{ ...suco, faixasPreco: faixas }]) });
    const user = userEvent.setup();
    await abrirMontado(user, /Suco de laranja/);
    await ateOFim(user);
    expect(screen.queryByRole('checkbox', { name: 'Atacado' })).toBeNull();
    expect(screen.getByText('Este produto tem 2 faixas de atacado, que ficam como estão. Mude em Produtos › Preço de atacado.')).toBeTruthy();
    await user.click(botao('Publicar na vitrine'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0].faixasPreco).toEqual(faixas);
  });

  it('ficha do assistente mexida fora dele: avisa e não grava por cima', async () => {
    const mexida: Produto = {
      ...suco,
      ficha: {
        ...suco.ficha,
        grupos: suco.ficha.grupos.map((g) => (g.papel !== 'tamanho' ? g : {
          ...g, opcoes: g.opcoes.map((o, k) => (k === 1 ? { ...o, componentes: [...o.componentes, { insumoId: 'leite', quantidade: 5 }] } : o)),
        })),
      },
    };
    const api = fakeApi({ listarProdutos: vi.fn(async () => [mexida]) });
    const user = userEvent.setup();
    await abrirMontado(user, /Suco de laranja/);
    expect(screen.getByText('Este produto foi alterado fora do assistente. Edite a ficha em Produtos.')).toBeTruthy();
    expect(botao('Avançar').disabled).toBe(true);
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });
});
