// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { montarFichaFabricoNaHora, type Insumo, type Pessoa, type Produto } from '@origem/core';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const base = { lojaId: 'origem', estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', tipo: 'simples' as const, volumeMl: null, embalagens: [] };
const ins = (id: string, nome: string, unidade: Insumo['unidade']): Insumo => ({ ...base, id, nome, unidade });
const INSUMOS = [
  ins('batata', 'Batata', 'g'), ins('oleo', 'Óleo', 'ml'), ins('calabresa', 'Calabresa', 'g'), ins('cebola', 'Cebola', 'g'),
  ins('mandioca', 'Mandioca', 'g'), ins('pote', 'Pote', 'un'), ins('caixinha', 'Caixinha', 'un'), ins('garfo', 'Garfo', 'un'),
  ins('cheddar', 'Cheddar', 'g'), ins('bacon', 'Bacon', 'g'),
];

const prod = { lojaId: 'origem', codigo: null, faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const naHora = (receita: { insumoId: string; quantidade: number }[], adicionais: { nome: string; insumoId: string; q: number; preco: number }[]) =>
  montarFichaFabricoNaHora({
    unidade: 'g', quantidadeUnidade: 400, receita, removiveis: [],
    tamanhos: [{ nome: '', quantidade: 400, embalagem: { insumoId: 'pote', quantidade: 1 }, precoCentavos: 0 }],
    adicionais: adicionais.map((a) => ({ nome: a.nome, componentes: [{ insumoId: a.insumoId, quantidade: a.q }], precoCentavos: a.preco })),
  }).ficha;
const batata: Produto = {
  ...prod, id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000,
  ficha: naHora([{ insumoId: 'batata', quantidade: 400 }, { insumoId: 'oleo', quantidade: 50 }], [{ nome: 'Cheddar', insumoId: 'cheddar', q: 20, preco: 500 }]),
};
const mandioca: Produto = {
  ...prod, id: 'p-mandioca', nome: 'Mandioca frita', categoria: 'Porções', precoCentavos: 2800,
  ficha: naHora([{ insumoId: 'mandioca', quantidade: 400 }], [
    { nome: 'cheddar', insumoId: 'cheddar', q: 30, preco: 600 }, { nome: 'Bacon', insumoId: 'bacon', q: 20, preco: 400 },
  ]),
};
const calabresa: Produto = {
  ...prod, id: 'p-calabresa', nome: 'Calabresa acebolada', categoria: 'Porções', precoCentavos: 3500,
  ficha: { fixos: [{ insumoId: 'calabresa', quantidade: 300 }, { insumoId: 'cebola', quantidade: 100 }], grupos: [] },
};
const cerveja: Produto = { ...prod, id: 'p-cerveja', nome: 'Cerveja', categoria: 'Bebidas', precoCentavos: 1000, ficha: { fixos: [], grupos: [] } };

/** uma combinação já salva (para editar) */
const meia: Produto = {
  ...prod, id: 'p-meia', codigo: '55', nome: 'Meia a meia', categoria: 'Porções', precoCentavos: 0,
  ficha: {
    fixos: [{ insumoId: 'caixinha', quantidade: 1 }, { insumoId: 'garfo', quantidade: 2 }],
    grupos: [{
      id: 'combinar:Borda', nome: 'Borda', min: 0, max: 2,
      opcoes: [
        { id: 'combinar:Borda:Cheddar', nome: 'Cheddar', componentes: [{ insumoId: 'cheddar', quantidade: 20 }], acrescimoCentavos: 500 },
        { id: 'antigo-bacon', nome: 'Bacon', componentes: [{ insumoId: 'bacon', quantidade: 15 }], acrescimoCentavos: 300 },
      ],
    }],
    combinacao: { categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: ['garfo'], explicacao: 'Metade de um, metade de outro' },
  },
};

const ana: Pessoa = { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z' };
const beto: Pessoa = { ...ana, id: 'beto', nome: 'Beto', gerente: false };

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [batata, mandioca, calabresa, cerveja]),
    listarInsumos: vi.fn(async () => INSUMOS),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => ({})),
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
const chip = (nome: string) => within(screen.getByRole('group', { name: 'Categorias dos sabores' })).getByRole('button', { name: nome });
const linhas = (lista: string) => within(screen.getByRole('list', { name: lista })).getAllByRole('listitem');

async function abrirCombinar(user: Usuario, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  render(comTopo(<Estoque restaurando={false} {...props} />));
  await user.click(await screen.findByRole('tab', { name: 'Fabricação própria' }));
  await user.click(await screen.findByRole('button', { name: 'Combinar' }));
}
async function abrirNova(user: Usuario, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  await abrirCombinar(user, props);
  await user.click(await screen.findByRole('button', { name: '+ Nova combinação' }));
  await screen.findByText('Cadastre como um produto novo');
}

describe('Combinar — a vista na aba Fabricação própria', () => {
  it('Combinar abre a vista: banner, estado vazio e o topo Voltar para fabricados / Fabricar produto', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirCombinar(user);
    const banner = screen.getByRole('region', { name: 'O que é Combinar' });
    expect(banner.textContent).toContain('Cadastrar um produto novo feito de produtos que você já tem: as duas metades da pizza, as bolas do sorvete, os acompanhamentos da marmita. Você monta a embalagem e os opcionais como em qualquer cadastro; a receita é a única coisa que vem dos sabores escolhidos na hora da venda.');
    expect(within(banner).getByRole('button', { name: '+ Nova combinação' })).toBeTruthy();
    expect(await screen.findByText('Nenhuma combinação ainda')).toBeTruthy();
    expect(screen.getByText('Crie a primeira e ela aparece no caixa e na loja online como um card, na categoria que você escolher.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Combinar' })).toBeNull();
    expect(botao('Fabricar produto')).toBeTruthy();
    expect(titulo()).toBe('Fabricação própria');
    await user.click(botao('Voltar para fabricados'));
    expect(titulo()).toBe('Página principal');
    expect(botao('Combinar')).toBeTruthy();
    expect(screen.queryByText('O que é Combinar')).toBeNull();
  });

  it('Criar a primeira combinação abre a subpágina Nova combinação; o "‹" e o Cancelar voltam para a vista', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirCombinar(user);
    await user.click(await screen.findByRole('button', { name: 'Criar a primeira combinação' }));
    expect(titulo()).toBe('Nova combinação');
    await user.click(voltarTopo());
    expect(await screen.findByText('O que é Combinar')).toBeTruthy();
    await user.click(botao('+ Nova combinação'));
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByText('O que é Combinar')).toBeTruthy();
  });

  it('lista as combinações com as partes, as categorias, o "a partir de" e Editar; elas saem dos Montados na hora', async () => {
    fakeApi({ listarProdutos: vi.fn(async () => [batata, mandioca, calabresa, cerveja, meia]) });
    const user = userEvent.setup();
    render(comTopo(<Estoque restaurando={false} />));
    await user.click(await screen.findByRole('tab', { name: 'Fabricação própria' }));
    const montados = within(await screen.findByRole('list', { name: 'Montados na hora' }));
    expect(montados.queryByText('Meia a meia')).toBeNull();
    expect(montados.getByText('Batata frita')).toBeTruthy();
    await user.click(botao('Combinar'));
    const [item] = linhas('Combinações');
    expect(item!.textContent).toContain('Meia a meia');
    expect(item!.textContent).toContain('2 partes');
    expect(item!.textContent).toContain('Porções');
    // mais cara dos 2 mais baratos: Mandioca 28 e Batata 30
    expect(item!.textContent).toContain('a partir de R$ 30,00');
    expect(screen.queryByText('Nenhuma combinação ainda')).toBeNull();
    await user.click(within(item!).getByRole('button', { name: 'Editar' }));
    expect(titulo()).toBe('Editar combinação');
  });
});

describe('Nova combinação', () => {
  it('as 6 seções e o banner, com os textos literais', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirNova(user);
    expect(titulo()).toBe('Nova combinação');
    const textos = [
      'A embalagem e os opcionais são os desta tela. A única coisa que vem dos sabores escolhidos na hora é a receita, e vem só ela: a embalagem e os opcionais cadastrados naquele produto ficam de fora.',
      'Informações', 'o que o cliente vê no card', 'Imagem do card', 'É assim que ela aparece no caixa e na vitrine.',
      'As partes', 'de onde o cliente escolhe', 'Pode marcar mais de uma. Entram os produtos ativos dessas categorias.', 'Em quantas partes',
      'O preço', 'quando as partes custam diferente',
      'Vale nos dois canais, cada um pelo preço dele: no caixa manda o preço de balcão do sabor, e na loja online o de vitrine. Sabor sem preço próprio na vitrine usa o do balcão. Os opcionais são cobrados por fora, e quem faz a conta da venda é o servidor.',
      'Embalagem', '1 por unidade, não divide', 'Puxada dos sabores que você marcou, sem repetir: duas pizzas numa caixa só. Tire o que não usar.',
      'Nenhuma ainda. A caixa, o suporte, o saco: o que vai junto em toda unidade, qualquer que seja a dupla de sabores.',
      'Opcionais', 'Cada categoria ("Gelo", "Energético") é uma escolha separada para o cliente, com as opções dentro dela. O que ele levar sai do estoque.',
      'Os opcionais dos sabores marcados entram aqui sozinhos, juntados por nome. O opcional vale para a unidade inteira, não para a metade: a borda é uma borda, e meia mais meia é uma pizza.',
      'Utensílios', 'o que vai junto e não se cobra', 'Nenhum. O garfo, o guardanapo, a mesinha: o que acompanha e não entra na conta do cliente.',
      'Vêm dos sabores marcados, sem repetir. Um por unidade, qualquer que seja a dupla.',
    ];
    for (const t of textos) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByPlaceholderText('Dois sabores')).toBeTruthy();
    expect(screen.getByPlaceholderText('Metade de um, metade de outro')).toBeTruthy();
    expect(campo('Nome')).toBeTruthy();
    expect(campo('Uma linha de explicação')).toBeTruthy();
    expect(botao('Buscar na internet')).toBeTruthy();
    expect(botao('Criar com IA')).toBeTruthy();
    // as categorias do Origem (as do catálogo), não a lista do 360giro
    const chips = within(screen.getByRole('group', { name: 'Categorias dos sabores' })).getAllByRole('button').map((b) => b.textContent);
    expect(chips).toEqual(['Bebidas', 'Porções']);
    expect(botao('2 partes').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Duas metades:')).toBeTruthy();
    expect(screen.getByText(/cada uma traz metade da receita do seu sabor\./)).toBeTruthy();
    expect(screen.getByText('Cada parte é um sabor diferente: o que o cliente escolher sai da lista da parte seguinte. Para a unidade inteira de um sabor só, ele compra o produto dele.')).toBeTruthy();
    await user.click(botao('3 partes'));
    expect(screen.getByText('Três terços:')).toBeTruthy();
    await user.click(botao('4 partes'));
    expect(screen.getByText('Quatro quartos:')).toBeTruthy();
    expect((screen.getByRole('radio', { name: /A parte mais cara/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('nunca sai no prejuízo')).toBeTruthy();
    expect(screen.getByText('o meio do caminho')).toBeTruthy();
    expect(botao('+ Adicionar embalagem')).toBeTruthy();
    expect(botao('+ Adicionar opcional')).toBeTruthy();
    expect(botao('+ Adicionar utensílio')).toBeTruthy();
    expect(botao('Cancelar')).toBeTruthy();
    expect(botao('Criar combinação')).toBeTruthy();
    await user.click(botao('Buscar na internet'));
    expect(screen.getByText('Imagem do card: em construção.')).toBeTruthy();
  });

  it('marcar a categoria puxa a embalagem e os opcionais dos sabores (sem repetir), e o salvo é o produto da combinação', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNova(user);
    await user.type(campo('Nome'), 'Meia a meia');
    await user.type(campo('Uma linha de explicação'), 'Metade de um, metade de outro');
    await user.click(chip('Porções'));
    expect(chip('Porções').getAttribute('aria-pressed')).toBe('true');
    // a categoria do produto vem da primeira categoria marcada
    expect(campo('Categoria').value).toBe('Porções');
    // o pote dos 2 sabores do Fabrico na hora, uma vez só
    expect(linhas('Embalagens').map((l) => l.textContent)).toEqual([expect.stringContaining('Pote')]);
    expect(campo('Quantidade da embalagem Pote').value).toBe('1');
    // Cheddar (Batata) e cheddar (Mandioca) juntam pelo nome; Bacon vem da Mandioca
    expect(linhas('Opcionais')).toHaveLength(2);
    expect(campo('Categoria do opcional 1').value).toBe('Adicionais');
    expect(campo('Nome do opcional 1').value).toBe('Cheddar');
    expect(campo('Insumo do opcional 1').value).toBe('cheddar');
    expect(campo('Quantidade do opcional 1').value).toBe('20');
    expect(campo('Preço do opcional 1').value).toBe('5,00');
    expect(campo('Nome do opcional 2').value).toBe('Bacon');
    // tirar o Bacon e remarcar a categoria: ele não volta
    await user.click(botao('Tirar opcional 2'));
    await user.click(chip('Porções'));
    await user.click(chip('Porções'));
    expect(linhas('Opcionais')).toHaveLength(1);
    // utensílio: garfo
    await user.click(botao('+ Adicionar utensílio'));
    await user.click(within(await screen.findByRole('list', { name: 'Escolher utensílio' })).getByRole('button', { name: 'Garfo' }));
    expect(campo('Quantidade do utensílio Garfo').value).toBe('1');
    await user.click(screen.getByRole('radio', { name: /A média das partes/ }));
    await user.click(botao('Criar combinação'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({
      id: expect.any(String), lojaId: '', codigo: null, combo: null, promocao: null, ativo: true,
      nome: 'Meia a meia', categoria: 'Porções', precoCentavos: 0, faixasPreco: [], atualizadoEm: expect.any(String),
      ficha: {
        fixos: [{ insumoId: 'pote', quantidade: 1 }, { insumoId: 'garfo', quantidade: 1 }],
        grupos: [{
          id: 'combinar:Adicionais', nome: 'Adicionais', min: 0, max: 1,
          opcoes: [{ id: 'combinar:Adicionais:Cheddar', nome: 'Cheddar', componentes: [{ insumoId: 'cheddar', quantidade: 20 }], acrescimoCentavos: 500 }],
        }],
        combinacao: { categorias: ['Porções'], partes: 2, preco: 'media', utensilios: ['garfo'], explicacao: 'Metade de um, metade de outro' },
      },
    });
    // de volta à vista Combinar, com o recado
    expect((await screen.findByRole('status')).textContent).toBe('Meia a meia: combinação criada.');
    expect(screen.getByText('O que é Combinar')).toBeTruthy();
  });

  it('opcionais na mão: a mesma categoria vira um grupo só; tirar a embalagem puxada não a traz de volta', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNova(user);
    await user.type(campo('Nome'), 'Dupla');
    await user.click(chip('Porções'));
    await user.click(botao('Tirar embalagem Pote'));
    await user.click(chip('Porções'));
    await user.click(chip('Porções'));
    expect(screen.queryByRole('list', { name: 'Embalagens' })).toBeNull();
    await user.click(botao('Tirar opcional 2'));
    await user.click(botao('Tirar opcional 1'));
    await user.click(botao('+ Adicionar opcional'));
    await user.type(campo('Categoria do opcional 1'), 'Borda');
    await user.type(campo('Nome do opcional 1'), 'Catupiry');
    await user.type(campo('Preço do opcional 1'), '4');
    await user.click(botao('+ Adicionar opcional'));
    await user.type(campo('Categoria do opcional 2'), 'Borda');
    await user.type(campo('Nome do opcional 2'), 'Cheddar');
    await user.selectOptions(campo('Insumo do opcional 2'), 'Cheddar');
    await user.type(campo('Quantidade do opcional 2'), '25');
    await user.click(botao('+ Adicionar embalagem'));
    await user.click(within(await screen.findByRole('list', { name: 'Escolher embalagem' })).getByRole('button', { name: 'Caixinha' }));
    await user.click(botao('Criar combinação'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    const p = api.salvarProduto.mock.calls[0]![0];
    expect(p.ficha.fixos).toEqual([{ insumoId: 'caixinha', quantidade: 1 }]);
    expect(p.ficha.grupos).toEqual([{
      id: 'combinar:Borda', nome: 'Borda', min: 0, max: 2,
      opcoes: [
        { id: 'combinar:Borda:Catupiry', nome: 'Catupiry', componentes: [], acrescimoCentavos: 400 },
        { id: 'combinar:Borda:Cheddar', nome: 'Cheddar', componentes: [{ insumoId: 'cheddar', quantidade: 25 }], acrescimoCentavos: 0 },
      ],
    }]);
    expect(p.ficha.combinacao).toEqual({ categorias: ['Porções'], partes: 2, preco: 'mais_cara', utensilios: [] });
  });

  it('validação: nome, categoria e categorias com sabores bastantes para as partes', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNova(user);
    const criar = () => botao('Criar combinação');
    expect(criar().disabled).toBe(true);
    expect(screen.getByText('Dê um nome à combinação')).toBeTruthy();
    await user.type(campo('Nome'), 'Dupla');
    expect(screen.getByText('Escolha a categoria do produto')).toBeTruthy();
    await user.click(chip('Bebidas'));
    expect(campo('Categoria').value).toBe('Bebidas');
    expect(screen.getByText('Marque categorias com pelo menos 2 sabores')).toBeTruthy();
    expect(criar().disabled).toBe(true);
    await user.click(chip('Porções'));
    expect(criar().disabled).toBe(false);
    await user.click(botao('4 partes'));
    // Bebidas + Porções = 4 sabores ativos
    expect(criar().disabled).toBe(false);
    await user.click(chip('Bebidas'));
    expect(screen.getByText('Marque categorias com pelo menos 4 sabores')).toBeTruthy();
    await user.click(botao('3 partes'));
    expect(criar().disabled).toBe(false);
    await user.clear(campo('Quantidade da embalagem Pote'));
    expect(screen.getByText('Informe a quantidade de cada embalagem')).toBeTruthy();
    await user.type(campo('Quantidade da embalagem Pote'), '1');
    await user.clear(campo('Nome do opcional 1'));
    expect(screen.getByText('Dê um nome a cada opcional')).toBeTruthy();
    await user.click(criar());
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });

  it('sem o operador gerente, criar pede o PIN do gerente antes de gravar', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto) });
    const user = userEvent.setup();
    await abrirNova(user);
    await user.type(campo('Nome'), 'Dupla');
    await user.click(chip('Porções'));
    await user.click(botao('Criar combinação'));
    expect(await screen.findByLabelText('PIN do gerente')).toBeTruthy();
    expect(api.salvarProduto).not.toHaveBeenCalled();
    await user.type(campo('PIN do gerente'), '1234');
    await user.click(botao('Confirmar e criar'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.entrarOperador).toHaveBeenLastCalledWith('1234', { exigirGerente: true });
    expect(api.entrarOperador.mock.invocationCallOrder.at(-1)!).toBeLessThan(api.salvarProduto.mock.invocationCallOrder[0]!);
  });

  it('restaurando da nuvem: o Criar combinação fica bloqueado', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirNova(user, { restaurando: true });
    await user.type(campo('Nome'), 'Dupla');
    await user.click(chip('Porções'));
    const b = botao(MSG_RESTAURANDO);
    expect(b.disabled).toBe(true);
    await user.click(b);
    expect(api.salvarProduto).not.toHaveBeenCalled();
  });
});

describe('Editar combinação', () => {
  async function abrirEditar(user: Usuario) {
    await abrirCombinar(user);
    const [item] = linhas('Combinações');
    await user.click(within(item!).getByRole('button', { name: 'Editar' }));
    await screen.findByText('Cadastre como um produto novo');
    await waitFor(() => expect(campo('Nome').value).toBe('Meia a meia'));
  }

  it('reabre com os mesmos dados e salvar sem mudar nada grava o mesmo produto (ids iguais)', async () => {
    const api = fakeApi({ listarProdutos: vi.fn(async () => [batata, mandioca, calabresa, cerveja, meia]) });
    const user = userEvent.setup();
    await abrirEditar(user);
    expect(titulo()).toBe('Editar combinação');
    expect(campo('Uma linha de explicação').value).toBe('Metade de um, metade de outro');
    expect(campo('Categoria').value).toBe('Porções');
    expect(chip('Porções').getAttribute('aria-pressed')).toBe('true');
    expect(chip('Bebidas').getAttribute('aria-pressed')).toBe('false');
    expect(botao('2 partes').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByRole('radio', { name: /A parte mais cara/ }) as HTMLInputElement).checked).toBe(true);
    expect(campo('Quantidade da embalagem Caixinha').value).toBe('1');
    expect(campo('Quantidade do utensílio Garfo').value).toBe('2');
    expect(campo('Categoria do opcional 2').value).toBe('Borda');
    expect(campo('Nome do opcional 2').value).toBe('Bacon');
    expect(campo('Preço do opcional 2').value).toBe('3,00');
    // abrir para editar não puxa nada dos sabores
    expect(screen.queryByRole('button', { name: 'Tirar embalagem Pote' })).toBeNull();
    await user.click(botao('Salvar combinação'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({ ...meia, atualizadoEm: expect.any(String) });
    expect((await screen.findByRole('status')).textContent).toBe('Meia a meia: combinação salva.');
  });

  it('renomear um opcional e a categoria dele mantém os ids; trocar o preço também', async () => {
    const api = fakeApi({ listarProdutos: vi.fn(async () => [batata, mandioca, calabresa, cerveja, meia]) });
    const user = userEvent.setup();
    await abrirEditar(user);
    await user.clear(campo('Preço do opcional 2'));
    await user.type(campo('Preço do opcional 2'), '3,50');
    await user.clear(campo('Nome do opcional 2'));
    await user.type(campo('Nome do opcional 2'), 'Bacon crocante');
    for (const k of [1, 2]) {
      await user.clear(campo(`Categoria do opcional ${k}`));
      await user.type(campo(`Categoria do opcional ${k}`), 'Bordas');
    }
    await user.click(botao('Salvar combinação'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
    const p = api.salvarProduto.mock.calls[0]![0];
    expect(p.id).toBe('p-meia');
    expect(p.codigo).toBe('55');
    expect(p.ficha.grupos).toHaveLength(1);
    expect(p.ficha.grupos[0]!.id).toBe('combinar:Borda');
    expect(p.ficha.grupos[0]!.nome).toBe('Bordas');
    expect(p.ficha.grupos[0]!.opcoes.map((o) => [o.id, o.nome, o.acrescimoCentavos])).toEqual([
      ['combinar:Borda:Cheddar', 'Cheddar', 500], ['antigo-bacon', 'Bacon crocante', 350],
    ]);
  });

  it('editando, o PIN do gerente confirma com Confirmar e salvar', async () => {
    const api = fakeApi({ listarProdutos: vi.fn(async () => [batata, mandioca, calabresa, cerveja, meia]), operadorAtual: vi.fn(async () => beto) });
    const user = userEvent.setup();
    await abrirEditar(user);
    await user.click(botao('Salvar combinação'));
    await user.type(await screen.findByLabelText('PIN do gerente'), '1234');
    await user.click(botao('Confirmar e salvar'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(1));
  });
});
