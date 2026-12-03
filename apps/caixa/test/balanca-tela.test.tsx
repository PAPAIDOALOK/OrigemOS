// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lerTabelaDaBalanca, tabelaDaBalanca, type Balanca, type Pessoa, type Produto } from '@origem/core';
import { Estoque } from '../src/renderer/src/telas/estoque/Estoque';
import { MSG_RESTAURANDO } from '../src/shared/api';
import { comTopo } from './topo-de-teste';

const AGORA = '2026-12-02T20:00:00Z';
const prod = { lojaId: 'origem', codigo: null, faixasPreco: [], combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, categoria: 'Açougue' };
const porQuilo = (id: string, nome: string, codigoBalanca: number, precoCentavos: number): Produto => ({
  ...prod, id, nome, precoCentavos, ficha: { fixos: [], grupos: [], porQuilo: { codigoBalanca, balancaId: null } },
});
const picanha = porQuilo('picanha', 'Picanha', 109, 5990);
const alcatra = porQuilo('alcatra', 'Alcatra', 110, 4990);
const fraldinha = porQuilo('fraldinha', 'Fraldinha', 111, 3990);
const maminha = porQuilo('maminha', 'Maminha', 112, 4590);
const cerveja: Produto = { ...prod, id: 'cerveja', nome: 'Cerveja', categoria: 'Bebidas', precoCentavos: 1000, ficha: { fixos: [], grupos: [] } };
const PRODUTOS = [picanha, alcatra, fraldinha, maminha, cerveja];

const acougue: Balanca = {
  id: 'b1', lojaId: 'origem', nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'peso', prefixo: '2', digitos: 6, ativo: true, atualizadoEm: AGORA,
};
const ana: Pessoa = { id: 'ana', lojaId: 'origem', nome: 'Ana', gerente: true, ativo: true, atualizadoEm: AGORA };
const beto: Pessoa = { ...ana, id: 'beto', nome: 'Beto', gerente: false };

function fakeApi(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => PRODUTOS),
    listarInsumos: vi.fn(async () => []),
    saldos: vi.fn(async () => []),
    custosBase: vi.fn(async () => ({})),
    listarBalancas: vi.fn(async (): Promise<Balanca[]> => []),
    salvarBalanca: vi.fn(async (_b: Balanca) => undefined),
    salvarProduto: vi.fn(async (_p: Produto) => undefined),
    operadorAtual: vi.fn(async (): Promise<Pessoa | null> => ana),
    listarPessoas: vi.fn(async () => [ana, beto]),
    entrarOperador: vi.fn(async (_pin: string, _o?: { exigirGerente?: boolean }): Promise<Pessoa> => ana),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

beforeEach(() => { try { localStorage.clear(); } catch { /* sem armazenamento */ } });
afterEach(() => cleanup());

type Usuario = ReturnType<typeof userEvent.setup>;
const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome }) as HTMLButtonElement;
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const secao = (nome: string) => screen.getByRole('region', { name: nome });

async function abrirBalanca(user: Usuario, props: Partial<Parameters<typeof Estoque>[0]> = {}) {
  render(comTopo(<Estoque restaurando={false} {...props} />));
  await user.click(await screen.findByRole('tab', { name: 'Balança' }));
  await screen.findByText('Já tem balança na loja? São quatro passos.');
}

describe('aba Balança — topo e guia', () => {
  it('o topo tem Voltar para itens (vai para Produtos) e Cadastrar por peso (subpágina); o título é Balança', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    expect(titulo()).toBe('Balança');
    expect(screen.queryByText(/está sendo construído/)).toBeNull();
    await user.click(botao('Cadastrar por peso'));
    expect(titulo()).toBe('Cadastrar por peso');
    await user.click(screen.getAllByRole('button', { name: 'Voltar' }).find((b) => b.textContent === '‹')!);
    await screen.findByText('Já tem balança na loja? São quatro passos.');
    await user.click(botao('Voltar para itens'));
    expect(screen.getByRole('tab', { name: 'Produtos' }).getAttribute('aria-selected')).toBe('true');
    expect(botao('Cadastrar / Lançar produto')).toBeTruthy();
  });

  it('o guia tem o desenho, os 4 passos, os dois modos, as notas, a linha final e o aviso do visor, com os textos do print', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    const guia = secao('Já tem balança na loja? São quatro passos.');
    const t = guia.textContent!.replace(/\s+/g, ' ');
    const desenho = within(guia).getByRole('img', { name: 'Etiqueta 2 000109 00679 6' });
    expect(desenho.textContent).toContain('2000109006796');
    for (const r of ['PREFIXO', 'O PRODUTO', '679 G', 'CONFERE']) expect(desenho.textContent).toContain(r);
    for (const trecho of [
      'Diga o prefixo dela',
      'Aqui embaixo, uma vez só. Está no manual da balança ou no programa do fabricante, e quase sempre é o 2.',
      'Diga quantos dígitos ela usa',
      'Quantas casas a balança reserva para o código do produto. No exemplo acima, seis. Confira no desenho abaixo se bate com a sua etiqueta.',
      'Cadastre cada produto com o código que ela já tem',
      'A sua balança já tem um número para a picanha, outro para o tomate. Use o mesmo número ao cadastrar o item aqui.',
      'Informe o preço do quilo',
      'É dele que sai o valor da etiqueta e o que o caixa cobra quando bipar.',
      'Recomendamos configurar a sua balança no modo PESO',
      'Os dois modos funcionam aqui e cobram o valor certo. A diferença aparece no dia em que você muda o preço de um produto.',
      'MODO PESO · RECOMENDADO',
      'O código de barras carrega quanto pesou. O caixa multiplica pelo preço que está aqui no sistema.',
      'Esqueceu de atualizar a balança? O caixa cobra o preço novo assim mesmo. Só o texto impresso na etiqueta fica desatualizado. O dinheiro e o estoque entram certos.',
      'MODO PREÇO',
      'O código de barras carrega o total em reais, já calculado pela balança. O caixa cobra exatamente aquilo.',
      'Esqueceu de atualizar a balança? O caixa cobra o preço velho, e as etiquetas que já estão na gôndola também. Ninguém percebe até conferir o caixa.',
      'Nos dois modos a balança sabe o preço, porque é com ele que ela imprime o "PREÇO/kg" e o "TOTAL" que o cliente lê na etiqueta. O que o modo decide é outra coisa: qual número vai dentro do código de barras, que é o único que o caixa enxerga ao bipar.',
      'Quer o preço num lugar só? Dá para configurar a balança para imprimir sem o preço: só nome, peso e validade. Aí ela nunca contradiz o caixa, e você de fato não volta mais nela. A troca é que o cliente só vê o valor no caixa, o que incomoda em self-service e incomoda menos em açougue.',
      'Não é questão de balança velha ou nova: as duas opções estão no menu da mesma máquina, e você troca sem comprar nada. E se a sua já está no modo preço, pode deixar: o sistema lê os dois do mesmo jeito.',
      'A sua balança só mostra o peso no visor? Cadastre como "Só mostra o peso". No caixa, tocar no item pergunta quanto pesou, e o valor entra na hora. Cada produto ganha um código gerado pelo sistema: se um dia você comprar uma balança que imprime etiqueta, é só exportar a tabela.',
    ]) expect(t, trecho).toContain(trecho);
  });

  it('recolher esconde o guia e a escolha fica guardada', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    await user.click(botao('recolher'));
    expect(screen.queryByText('Diga o prefixo dela')).toBeNull();
    expect(screen.getByText('Já tem balança na loja? São quatro passos.')).toBeTruthy();
    cleanup();
    await abrirBalanca(user);
    expect(screen.queryByText('Diga o prefixo dela')).toBeNull();
    await user.click(botao('mostrar'));
    expect(screen.getByText('Diga o prefixo dela')).toBeTruthy();
  });
});

describe('Minhas balanças', () => {
  it('sem nenhuma: o texto do print', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    expect(await within(secao('Minhas balanças')).findByText(
      'Nenhuma balança cadastrada. Se a sua imprime etiqueta, cadastre para o caixa saber ler o código. Se só mostra o peso no visor, cadastre também: o caixa pergunta o peso ao tocar no item.',
    )).toBeTruthy();
  });

  it('lista nome, tipo, marca/modelo e formato; Arquivar grava com ativo false; Editar abre o formulário preenchido', async () => {
    const visor: Balanca = { ...acougue, id: 'b2', nome: 'Balcão', marca: '', modelo: '', tipo: 'visor' };
    const api = fakeApi({ listarBalancas: vi.fn(async () => [acougue, visor]) });
    const user = userEvent.setup();
    await abrirBalanca(user);
    const itens = within(await screen.findByRole('list', { name: 'Minhas balanças' })).getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]!.textContent).toContain('Açougue');
    expect(itens[0]!.textContent).toContain('Imprime etiqueta com o peso');
    expect(itens[0]!.textContent).toContain('Toledo · Prix 4 Uno');
    expect(itens[0]!.textContent).toContain('Prefixo 2 · código de 6 dígitos · peso em 5 dígitos');
    expect(itens[1]!.textContent).toContain('Só mostra o peso no visor');
    expect(itens[1]!.textContent).not.toContain('Prefixo');

    await user.click(within(itens[0]!).getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(api.salvarBalanca).toHaveBeenCalledTimes(1));
    expect(api.salvarBalanca.mock.calls[0]![0]).toMatchObject({ id: 'b1', ativo: false, nome: 'Açougue' });

    await user.click(within(itens[1]!).getByRole('button', { name: 'Editar' }));
    const form = secao('Editar balança');
    expect((within(form).getByLabelText('Nome') as HTMLInputElement).value).toBe('Balcão');
    expect(within(form).getByRole('button', { name: /Só mostra o peso no visor/ }).getAttribute('aria-pressed')).toBe('true');
    await user.click(within(form).getByRole('button', { name: 'Salvar balança' }));
    await waitFor(() => expect(api.salvarBalanca).toHaveBeenCalledTimes(2));
    expect(api.salvarBalanca.mock.calls[1]![0]).toMatchObject({ id: 'b2', nome: 'Balcão', tipo: 'visor', ativo: true });
  });
});

describe('Adicionar balança', () => {
  it('3 tipos, placeholders, prefixo e dígitos, "Sobram N dígitos" e a prévia; o visor esconde o formato', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    const form = secao('Adicionar balança');
    expect(form.textContent).toContain('Primeiro diga o que ela faz. O formato da etiqueta vem do manual dela, ou do programa do fabricante. Na dúvida, use o campo de teste abaixo com uma etiqueta impressa na mão.');
    const tipo = (n: RegExp) => within(form).getByRole('button', { name: n });
    expect(tipo(/Imprime etiqueta com o peso/).getAttribute('aria-pressed')).toBe('true');
    expect(tipo(/Imprime etiqueta com o peso/).textContent).toContain('O código de barras carrega quanto pesou. O caixa lê e multiplica pelo preço daqui.');
    expect(tipo(/Imprime etiqueta com o preço/).textContent).toContain('O código de barras carrega o total em reais. O caixa lê e cobra aquilo.');
    expect(tipo(/Só mostra o peso no visor/).textContent).toContain('Sem etiqueta. No caixa, tocar no item pergunta o peso, e quem digita é o operador.');
    expect((within(form).getByLabelText('Nome') as HTMLInputElement).placeholder).toBe('Açougue');
    expect((within(form).getByLabelText('Marca') as HTMLInputElement).placeholder).toBe('Toledo');
    expect((within(form).getByLabelText('Modelo') as HTMLInputElement).placeholder).toBe('Prix 4 Uno');
    const prefixo = within(form).getByLabelText('Prefixo') as HTMLSelectElement;
    expect([...prefixo.options].map((o) => o.text)).toEqual(['2 (qualquer)', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29']);
    const digitos = within(form).getByLabelText('Dígitos do código do produto') as HTMLSelectElement;
    expect([...digitos.options].map((o) => o.text)).toEqual(['4 dígitos', '5 dígitos', '6 dígitos']);
    expect(digitos.value).toBe('6');
    expect(within(form).getByText('Sobram 5 dígitos para o peso.')).toBeTruthy();
    const previa = within(form).getByRole('img', { name: /COM ESTA CONFIGURAÇÃO, A ETIQUETA SAI ASSIM/ });
    expect(previa.textContent).toContain('2000001010006');
    expect(previa.textContent).toContain('1,000 KG');
    expect(form.textContent).toContain('Não bate com a etiqueta que você tem na mão? Mude os dígitos ou o prefixo até bater.');

    await user.selectOptions(prefixo, '20');
    await user.selectOptions(digitos, '5');
    expect(within(form).getByText('Sobram 5 dígitos para o peso.')).toBeTruthy();
    expect(within(form).getByRole('img', { name: /A ETIQUETA SAI ASSIM/ }).textContent).toContain('20000010100');
    await user.click(tipo(/Imprime etiqueta com o preço/));
    expect(within(form).getByText('Sobram 5 dígitos para o preço.')).toBeTruthy();
    expect(within(form).getByRole('img', { name: /A ETIQUETA SAI ASSIM/ }).textContent).toContain('R$ 10,00');

    await user.click(tipo(/Só mostra o peso no visor/));
    expect(within(form).queryByLabelText('Prefixo')).toBeNull();
    expect(within(form).queryByLabelText('Dígitos do código do produto')).toBeNull();
    expect(within(form).queryByText(/Sobram/)).toBeNull();
    expect(within(form).queryByRole('img', { name: /A ETIQUETA SAI ASSIM/ })).toBeNull();
  });

  it('Cadastrar balança manda o payload e limpa o formulário; sem nome mostra o erro', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    const form = secao('Adicionar balança');
    await user.click(within(form).getByRole('button', { name: 'Cadastrar balança' }));
    expect(await within(form).findByText('Informe o nome da balança')).toBeTruthy();
    expect(api.salvarBalanca).not.toHaveBeenCalled();
    await user.type(within(form).getByLabelText('Nome'), 'Açougue');
    await user.type(within(form).getByLabelText('Marca'), 'Toledo');
    await user.type(within(form).getByLabelText('Modelo'), 'Prix 4 Uno');
    await user.click(within(form).getByRole('button', { name: /Imprime etiqueta com o preço/ }));
    await user.selectOptions(within(form).getByLabelText('Prefixo'), '21');
    await user.selectOptions(within(form).getByLabelText('Dígitos do código do produto'), '4');
    await user.click(within(form).getByRole('button', { name: 'Cadastrar balança' }));
    await waitFor(() => expect(api.salvarBalanca).toHaveBeenCalledTimes(1));
    const b = api.salvarBalanca.mock.calls[0]![0];
    expect(b).toMatchObject({ nome: 'Açougue', marca: 'Toledo', modelo: 'Prix 4 Uno', tipo: 'preco', prefixo: '21', digitos: 4, ativo: true });
    expect(b.id).toMatch(/[0-9a-f-]{36}/);
    expect(api.listarBalancas.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect((within(secao('Adicionar balança')).getByLabelText('Nome') as HTMLInputElement).value).toBe('');
  });

  it('sem operador gerente, pede o PIN de um gerente antes de gravar', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto) });
    const user = userEvent.setup();
    await abrirBalanca(user);
    const form = secao('Adicionar balança');
    await user.type(within(form).getByLabelText('Nome'), 'Açougue');
    await user.click(within(form).getByRole('button', { name: 'Cadastrar balança' }));
    expect(api.salvarBalanca).not.toHaveBeenCalled();
    await user.type(await screen.findByLabelText('PIN do gerente'), '9999');
    await user.click(botao('Confirmar'));
    await waitFor(() => expect(api.salvarBalanca).toHaveBeenCalledTimes(1));
    expect(api.entrarOperador).toHaveBeenCalledWith('9999', { exigirGerente: true });
  });

  it('restaurando: Cadastrar balança fica bloqueado', async () => {
    fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user, { restaurando: true });
    const b = within(secao('Adicionar balança')).getByRole('button', { name: MSG_RESTAURANDO }) as HTMLButtonElement;
    expect(b.disabled).toBe(true);
  });
});

describe('Enviar a tabela para a balança', () => {
  it('Baixar tabela gera o CSV codigo;descricao;preco_kg com os dígitos da balança', async () => {
    fakeApi({ listarBalancas: vi.fn(async () => [{ ...acougue, digitos: 5 as const }]) });
    const blobs: Blob[] = [];
    Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => { blobs.push(b); return 'blob:tabela'; }), revokeObjectURL: vi.fn() });
    let nome = '';
    const clique = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nome = this.download; });
    try {
      const user = userEvent.setup();
      await abrirBalanca(user);
      const sec = secao('Enviar a tabela para a balança');
      expect(sec.textContent).toContain('Baixa um CSV com código, descrição e preço por quilo. Você importa esse arquivo no programa do fabricante (Toledo, Filizola, Urano, Elgin), e é ele que fala com a balança. Quase todos aceitam mapear as colunas na primeira vez. Os códigos saem com os zeros no tamanho da balança (5 dígitos).');
      expect(sec.textContent).toContain('Já tem a balança programada com os seus itens? Exporte a tabela pelo programa do fabricante e suba aqui: o sistema casa cada código com o produto e mostra o que vai acontecer antes de gravar.');
      await waitFor(() => expect(botao('Baixar tabela para a balança').disabled).toBe(false));
      await user.click(botao('Baixar tabela para a balança'));
      expect(nome).toBe('tabela-balanca.csv');
      expect(await blobs[0]!.text()).toBe(tabelaDaBalanca(PRODUTOS, 5));
      expect(await blobs[0]!.text()).toBe('codigo;descricao;preco_kg\n00109;Picanha;59,90\n00110;Alcatra;49,90\n00111;Fraldinha;39,90\n00112;Maminha;45,90\n');
    } finally {
      clique.mockRestore();
    }
  });

  it('Subir a tabela mostra mudanças, não encontrados e repetidos; Aplicar grava os produtos', async () => {
    const api = fakeApi();
    const user = userEvent.setup();
    await abrirBalanca(user);
    const csv = 'codigo;descricao;preco_kg\n000109;Picanha;64,90\n000999;Cupim;39,90\n000500;Fraldinha;39,90\n000500;Maminha;45,90\n000120;Alcatra;49,90\n';
    const esperado = lerTabelaDaBalanca(csv, PRODUTOS);
    expect(esperado.conflitos.length).toBeGreaterThan(0);
    await user.upload(screen.getByLabelText('Arquivo da tabela da balança'), new File([csv], 'tabela.csv', { type: 'text/csv' }));
    const previa = await screen.findByRole('region', { name: 'O que vai mudar' });
    const t = previa.textContent!.replace(/\s+/g, ' ');
    expect(t).toContain('Picanha: preço muda de R$ 59,90 para R$ 64,90');
    expect(t).toContain('Alcatra: código novo para 120');
    expect(t).toContain('Não encontrados');
    expect(t).toContain('Linha 3: 000999 Cupim');
    for (const c of esperado.conflitos) expect(t).toContain(`${c.nome}: código ${c.codigo} repetido — não aplicado`);
    await user.click(within(previa).getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(esperado.mudancas.length));
    const salvos = api.salvarProduto.mock.calls.map((c) => c[0]);
    expect(salvos.find((p) => p.id === 'picanha')!.precoCentavos).toBe(6490);
    expect(salvos.find((p) => p.id === 'alcatra')!.ficha.porQuilo!.codigoBalanca).toBe(120);
    expect(await screen.findByText(`Tabela aplicada: ${esperado.mudancas.length} produtos.`)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'O que vai mudar' })).toBeNull();
  });

  it('sem operador gerente, Aplicar pede o PIN uma vez para o lote', async () => {
    const api = fakeApi({ operadorAtual: vi.fn(async () => beto) });
    const user = userEvent.setup();
    await abrirBalanca(user);
    const csv = 'codigo;descricao;preco_kg\n000109;Picanha;64,90\n000110;Alcatra;55,00\n';
    await user.upload(screen.getByLabelText('Arquivo da tabela da balança'), new File([csv], 'tabela.csv'));
    await user.click(within(await screen.findByRole('region', { name: 'O que vai mudar' })).getByRole('button', { name: 'Aplicar' }));
    await user.type(await screen.findByLabelText('PIN do gerente'), '9999');
    await user.click(botao('Confirmar'));
    await waitFor(() => expect(api.salvarProduto).toHaveBeenCalledTimes(2));
    expect(api.entrarOperador).toHaveBeenCalledTimes(1);
  });
});

describe('Testar uma etiqueta', () => {
  async function testar(user: Usuario, codigo: string) {
    const sec = secao('Testar uma etiqueta');
    const campo = within(sec).getByLabelText('Código da etiqueta') as HTMLInputElement;
    await user.clear(campo);
    await user.type(campo, codigo);
    return sec;
  }

  it('mostra produto, peso e preço; dígito errado, produto que não existe e código que não é de balança', async () => {
    fakeApi({ listarBalancas: vi.fn(async () => [acougue]) });
    const user = userEvent.setup();
    await abrirBalanca(user);
    const sec0 = secao('Testar uma etiqueta');
    expect(sec0.textContent).toContain('Bipe ou digite o código de uma etiqueta impressa. O teste usa o mesmo leitor do caixa, então o que ele mostrar aqui é o que vai acontecer lá.');
    expect((within(sec0).getByLabelText('Código da etiqueta') as HTMLInputElement).placeholder).toBe('2000101003502');
    await screen.findByRole('list', { name: 'Minhas balanças' });

    let sec = await testar(user, '2000109006796');
    const ok = within(sec).getByRole('status');
    expect(ok.textContent).toContain('Picanha');
    expect(ok.textContent).toContain('0,679 kg × R$ 59,90/kg');
    expect(ok.textContent).toMatch(/R\$\s40,67/);

    sec = await testar(user, '2000109006795');
    expect(within(sec).getByRole('status').textContent).toContain('Etiqueta com dígito verificador errado');
    sec = await testar(user, '2000999006791');
    expect(within(sec).getByRole('status').textContent).toContain('Nenhum produto da balança com o código 999');
    sec = await testar(user, '7891234567895');
    expect(within(sec).getByRole('status').textContent).toContain('Não é etiqueta de balança');
  });

  it('etiqueta de preço mostra o valor', async () => {
    fakeApi({ listarBalancas: vi.fn(async () => [{ ...acougue, tipo: 'preco' as const }]) });
    const user = userEvent.setup();
    await abrirBalanca(user);
    await screen.findByRole('list', { name: 'Minhas balanças' });
    const sec = await testar(user, '2000109040677');
    const ok = within(sec).getByRole('status');
    expect(ok.textContent).toContain('Picanha');
    expect(ok.textContent).toMatch(/Valor R\$\s40,67/);
  });
});
