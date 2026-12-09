// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { configPadrao, type DepartamentoListado } from '@origem/core';
import type { CategoriasDaLoja, ItemGaleria, MinhaLojaDados } from '../src/shared/api';
import { AbaCategorias } from '../src/renderer/src/telas/minhaLoja/AbaCategorias';
import { AbaGaleria } from '../src/renderer/src/telas/minhaLoja/AbaGaleria';
import { MinhaLoja } from '../src/renderer/src/telas/minhaLoja/MinhaLoja';
import { MSG_FORMATO_FOTO, MSG_FOTO_GRANDE, tamanhoReduzido } from '../src/renderer/src/telas/minhaLoja/reduzirFoto';
import { comTopo } from './topo-de-teste';

vi.mock('../src/renderer/src/telas/minhaLoja/reduzirFoto', async (original) => ({
  ...(await original<typeof import('../src/renderer/src/telas/minhaLoja/reduzirFoto')>()),
  reduzirFoto: vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
}));

afterEach(() => cleanup());

const dep = (nome: string, ...cs: [string, number][]): DepartamentoListado => ({ nome, categorias: cs.map(([n, p]) => ({ nome: n, produtos: p })) });
const DADOS = (): CategoriasDaLoja => ({
  departamentos: [dep('Cozinha', ['PORÇÕES', 2], ['DRINKS', 0]), dep('Bar', ['BEBIDAS', 1]), dep('Outros departamentos', ['COMBOS', 0])],
  vazias: 2,
  produtos: [{ nome: 'Batata Frita', categoria: 'PORÇÕES' }, { nome: 'Calabresa', categoria: 'PORÇÕES' }, { nome: 'Chopp Pilsen', categoria: 'BEBIDAS' }],
});

function instalarCategorias(dados: CategoriasDaLoja = DADOS()) {
  const estado = { dados };
  const api = {
    categoriasDaLoja: vi.fn(async () => estado.dados),
    organizarCategorias: vi.fn(async (o: { orgId: string; departamentos: { nome: string; categorias: string[] }[]; vazias: string[] }) => {
      estado.dados = {
        ...estado.dados,
        departamentos: o.departamentos.map((d) => dep(d.nome, ...d.categorias.map((c): [string, number] => [c, estado.dados.produtos.filter((p) => p.categoria === c).length]))),
      };
    }),
    renomearCategoria: vi.fn(async (_r: { de: string; para: string; comandoId: string }) => 2),
    apagarCategorias: vi.fn(async (_a: { categorias: string[]; comandoId: string }, _pin: string) => {}),
    fotoDoProduto: vi.fn(async () => null),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const nomesDasCategorias = () => [...document.querySelectorAll('.mloja-cat-nome')].map((e) => e.textContent);
const dialogo = () => screen.getByRole('dialog');

describe('Minha loja › Categorias', () => {
  it('os textos do print, a lista agrupada e o número de produtos', async () => {
    instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await screen.findByText('Categorias da loja');
    expect(screen.getByText('4 categoria(s), as mesmas em todos os módulos.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Buscar categoria ou o que entra nela')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Apagar as vazias\s*2/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+?\s*Departamento/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /\+?\s*Categoria$/ })).toBeTruthy();
    expect(nomesDasCategorias()).toEqual(['PORÇÕES', 'DRINKS', 'BEBIDAS', 'COMBOS']);
    expect(screen.getByRole('button', { name: 'PORÇÕES, 2 produto(s)' })).toBeTruthy();
    expect(screen.getByText('Outros departamentos')).toBeTruthy();
  });

  it('a busca acha pelo nome da categoria e pelo nome do produto, e abre a categoria', async () => {
    instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await screen.findByText('Categorias da loja');
    await userEvent.type(screen.getByLabelText('Buscar categoria ou o que entra nela'), 'chopp');
    expect(nomesDasCategorias()).toEqual(['BEBIDAS']);
    expect(screen.getByText('Chopp Pilsen')).toBeTruthy();
    await userEvent.clear(screen.getByLabelText('Buscar categoria ou o que entra nela'));
    await userEvent.type(screen.getByLabelText('Buscar categoria ou o que entra nela'), 'drin');
    expect(nomesDasCategorias()).toEqual(['DRINKS']);
    await userEvent.clear(screen.getByLabelText('Buscar categoria ou o que entra nela'));
    await userEvent.type(screen.getByLabelText('Buscar categoria ou o que entra nela'), 'zzz');
    expect(screen.getByText('Nenhuma categoria encontrada.')).toBeTruthy();
  });

  it('abrir a categoria lista os produtos dela', async () => {
    instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await userEvent.click(await screen.findByRole('button', { name: 'PORÇÕES, 2 produto(s)' }));
    expect(screen.getByText('Batata Frita')).toBeTruthy();
    expect(screen.getByText('Calabresa')).toBeTruthy();
  });

  it('+ Categoria grava vazia no departamento escolhido; + Departamento cria um novo; nome repetido é recusado', async () => {
    const api = instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await screen.findByText('Categorias da loja');
    await userEvent.click(screen.getByRole('button', { name: /\+?\s*Categoria$/ }));
    await userEvent.type(within(dialogo()).getByLabelText('Nome da categoria'), 'porções');
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Criar' }));
    expect(screen.queryByText('Essa categoria já existe')).toBeNull(); // 'porções' difere de 'PORÇÕES' (nomes são literais)
    await waitFor(() => expect(api.organizarCategorias).toHaveBeenCalledTimes(1));

    await userEvent.click(screen.getByRole('button', { name: /\+?\s*Categoria$/ }));
    await userEvent.type(within(dialogo()).getByLabelText('Nome da categoria'), 'PORÇÕES');
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Criar' }));
    expect(await screen.findByText('Essa categoria já existe')).toBeTruthy();
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));

    await userEvent.click(screen.getByRole('button', { name: /\+?\s*Departamento/ }));
    await userEvent.type(within(dialogo()).getByLabelText('Nome do departamento'), 'Sobremesas');
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Criar' }));
    await waitFor(() => expect(api.organizarCategorias).toHaveBeenCalledTimes(2));
    const o = api.organizarCategorias.mock.calls[1]![0];
    expect(o.departamentos.map((d) => d.nome)).toEqual(['Cozinha', 'Bar', 'Outros departamentos', 'Sobremesas']);
    expect(o.vazias).toContain('DRINKS');
    expect(await screen.findByText('Sobremesas')).toBeTruthy();
  });

  it('renomear chama o comando com de e para', async () => {
    const api = instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await userEvent.click(await screen.findByRole('button', { name: 'BEBIDAS, 1 produto(s)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Renomear' }));
    const campo = within(dialogo()).getByLabelText('Novo nome');
    await userEvent.clear(campo);
    await userEvent.type(campo, 'SUCOS');
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Renomear' }));
    await waitFor(() => expect(api.renomearCategoria).toHaveBeenCalledTimes(1));
    expect(api.renomearCategoria.mock.calls[0]![0]).toMatchObject({ de: 'BEBIDAS', para: 'SUCOS' });
  });

  it('mover de departamento grava a organização com a categoria no novo lugar', async () => {
    const api = instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await userEvent.click(await screen.findByRole('button', { name: 'BEBIDAS, 1 produto(s)' }));
    await userEvent.selectOptions(screen.getByLabelText('Departamento de BEBIDAS'), 'Cozinha');
    await waitFor(() => expect(api.organizarCategorias).toHaveBeenCalledTimes(1));
    expect(api.organizarCategorias.mock.calls[0]![0].departamentos).toEqual([
      { nome: 'Cozinha', categorias: ['PORÇÕES', 'DRINKS', 'BEBIDAS'] }, { nome: 'Bar', categorias: [] }, { nome: 'Outros departamentos', categorias: ['COMBOS'] },
    ]);
  });

  it('arrastar para ordenar grava categorias_organizadas na nova ordem', async () => {
    const api = instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await screen.findByText('Categorias da loja');
    const linha = (nome: string) => document.querySelector(`[data-categoria="${nome}"] .mloja-cat-linha`)!;
    fireEvent.dragStart(linha('BEBIDAS'));
    fireEvent.dragOver(linha('PORÇÕES'));
    fireEvent.drop(linha('PORÇÕES'));
    await waitFor(() => expect(api.organizarCategorias).toHaveBeenCalledTimes(1));
    expect(api.organizarCategorias.mock.calls[0]![0].departamentos).toEqual([
      { nome: 'Cozinha', categorias: ['BEBIDAS', 'PORÇÕES', 'DRINKS'] }, { nome: 'Bar', categorias: [] }, { nome: 'Outros departamentos', categorias: ['COMBOS'] },
    ]);
    await waitFor(() => expect(nomesDasCategorias()).toEqual(['BEBIDAS', 'PORÇÕES', 'DRINKS', 'COMBOS']));
    // arrastar um departamento para antes de outro
    fireEvent.dragStart(document.querySelector('[data-departamento="Outros departamentos"]')!);
    fireEvent.drop(document.querySelector('[data-departamento="Cozinha"]')!);
    await waitFor(() => expect(api.organizarCategorias).toHaveBeenCalledTimes(2));
    expect(api.organizarCategorias.mock.calls[1]![0].departamentos.map((d) => d.nome)).toEqual(['Outros departamentos', 'Cozinha', 'Bar']);
  });

  it('Apagar as vazias pede o PIN do gerente e manda só as vazias; apagar uma com produto fica desligado', async () => {
    const api = instalarCategorias();
    render(comTopo(<AbaCategorias />));
    await userEvent.click(await screen.findByRole('button', { name: /Apagar as vazias\s*2/ }));
    await userEvent.type(within(dialogo()).getByLabelText('PIN do gerente'), '9999');
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Apagar' }));
    await waitFor(() => expect(api.apagarCategorias).toHaveBeenCalledTimes(1));
    expect(api.apagarCategorias.mock.calls[0]![0].categorias).toEqual(['DRINKS', 'COMBOS']);
    expect(api.apagarCategorias.mock.calls[0]![1]).toBe('9999');
    await userEvent.click(await screen.findByRole('button', { name: 'PORÇÕES, 2 produto(s)' }));
    expect((screen.getByRole('button', { name: 'Apagar' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a aba Categorias abre pela pílula de Minha loja', async () => {
    const api = {
      ...instalarCategorias(),
      minhaLoja: vi.fn(async (): Promise<MinhaLojaDados> => ({
        config: configPadrao(), status: { aberto: true, texto: 'Balcão aberto' }, endereco: null, urlBalcao: null, qrBalcao: null, qrWifi: null, enderecoMudou: false,
      })),
    };
    (window as unknown as { api: unknown }).api = api;
    render(comTopo(<MinhaLoja />));
    await userEvent.click(await screen.findByRole('tab', { name: 'Categorias' }));
    expect(await screen.findByText('Categorias da loja')).toBeTruthy();
  });
});

const ITENS: ItemGaleria[] = [
  { produtoId: 'p1', nome: 'Batata Frita', categoria: 'PORÇÕES', temFoto: true },
  { produtoId: 'p2', nome: 'Picanha', categoria: 'PORÇÕES', temFoto: false },
  { produtoId: 'p3', nome: 'Chopp', categoria: 'BEBIDAS', temFoto: false },
];
function instalarGaleria() {
  const api = {
    galeria: vi.fn(async () => ITENS),
    fotoDoProduto: vi.fn(async (id: string) => (id === 'p1' ? 'data:image/jpeg;base64,AAAA' : null)),
    enviarFoto: vi.fn(async (_f: { fotoId: string; produtoId: string; bytes: Uint8Array }) => {}),
    removerFoto: vi.fn(async (_f: { fotoId: string; produtoId: string }) => {}),
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}
const arquivo = (nome: string, tipo: string, tamanho = 100) => {
  const f = new File(['x'], nome, { type: tipo });
  Object.defineProperty(f, 'size', { value: tamanho });
  return f;
};

describe('Minha loja › Galeria de imagens', () => {
  it('grade com a foto ou a inicial, e o filtro Sem foto', async () => {
    instalarGaleria();
    const { container } = render(comTopo(<AbaGaleria />));
    await screen.findByText('Batata Frita');
    await waitFor(() => expect(container.querySelector('img.mloja-galeria-foto')?.getAttribute('src')).toBe('data:image/jpeg;base64,AAAA'));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Trocar a foto de Batata Frita' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar foto de Picanha' })).toBeTruthy();
    await userEvent.click(screen.getByRole('switch', { name: 'Sem foto (2)' }));
    expect(screen.queryByText('Batata Frita')).toBeNull();
    expect(screen.getByText('Picanha')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Buscar produto'), 'chop');
    expect(screen.queryByText('Picanha')).toBeNull();
    expect(screen.getByText('Chopp')).toBeTruthy();
  });

  it('recusa arquivo acima de 5 MB e formato errado, com aviso, sem enviar', async () => {
    const api = instalarGaleria();
    render(comTopo(<AbaGaleria />));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar foto de Picanha' }));
    const entrada = screen.getByLabelText('Arquivo da foto');
    fireEvent.change(entrada, { target: { files: [arquivo('grande.jpg', 'image/jpeg', 5 * 1024 * 1024 + 1)] } });
    expect((await screen.findByRole('alert')).textContent).toContain(MSG_FOTO_GRANDE);
    await userEvent.click(screen.getByRole('button', { name: 'Enviar foto de Picanha' }));
    fireEvent.change(entrada, { target: { files: [arquivo('doc.gif', 'image/gif')] } });
    expect((await screen.findByRole('alert')).textContent).toContain(MSG_FORMATO_FOTO);
    expect(api.enviarFoto).not.toHaveBeenCalled();
  });

  it('um arquivo bom é reduzido e enviado para o produto escolhido', async () => {
    const api = instalarGaleria();
    render(comTopo(<AbaGaleria />));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar foto de Picanha' }));
    fireEvent.change(screen.getByLabelText('Arquivo da foto'), { target: { files: [arquivo('p.png', 'image/png')] } });
    await waitFor(() => expect(api.enviarFoto).toHaveBeenCalledTimes(1));
    expect(api.enviarFoto.mock.calls[0]![0]).toMatchObject({ produtoId: 'p2' });
    expect(api.enviarFoto.mock.calls[0]![0].bytes[0]).toBe(0xff);
  });

  it('Remover pede confirmação; Cancelar não remove', async () => {
    const api = instalarGaleria();
    render(comTopo(<AbaGaleria />));
    await userEvent.click(await screen.findByRole('button', { name: 'Remover a foto de Batata Frita' }));
    expect(within(dialogo()).getByText('Remover a foto?')).toBeTruthy();
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
    expect(api.removerFoto).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Remover a foto de Batata Frita' }));
    await userEvent.click(within(dialogo()).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(api.removerFoto).toHaveBeenCalledTimes(1));
    expect(api.removerFoto.mock.calls[0]![0]).toMatchObject({ produtoId: 'p1' });
  });

  it('a redução mantém a proporção, no máximo 800 px no lado maior, e não aumenta', () => {
    expect(tamanhoReduzido(1600, 1200)).toEqual({ largura: 800, altura: 600 });
    expect(tamanhoReduzido(600, 2400)).toEqual({ largura: 200, altura: 800 });
    expect(tamanhoReduzido(500, 300)).toEqual({ largura: 500, altura: 300 });
  });
});
