// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { Produto, RegraLeveN } from '@origem/core';
import { Promocoes } from '../src/renderer/src/telas/promocoes/Promocoes';
import { dataCurta } from '../src/renderer/src/telas/promocoes/pecas';
import { comTopo } from './topo-de-teste';

beforeEach(() => { try { localStorage.clear(); } catch { /* sem Storage */ } });
afterEach(() => cleanup());

const PASSADO = '2020-01-01T03:00:00.000Z';
const FUTURO = '2099-01-01T03:00:00.000Z';
const produto = (id: string, nome: string, categoria: string, precoCentavos: number, extra: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome, categoria, precoCentavos, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const regra = (over: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r1', lojaId: 'origem', nome: 'Latas da casa', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2500,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z', ...over,
});

const lata = produto('p1', 'Cerveja lata', 'Cervejas', 1000);
const longneck = produto('p2', 'Long neck', 'Cervejas', 1200);
const coca = produto('p3', 'Coca lata', 'Refrigerantes', 600);
const copo = produto('p4', 'Copo', 'Outros', 0);
const meia = produto('p6', 'Meia a meia', 'Petiscos', 0, {
  ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Cervejas'], partes: 2, preco: 'mais_cara', utensilios: [] } },
});
const acai = produto('p5', 'Açaí', 'Sobremesas', 1500, { ficha: { fixos: [], grupos: [{ id: 'g', nome: 'Tamanho', min: 1, max: 1, opcoes: [] }] } });

function instalar(over: Record<string, unknown> = {}) {
  const api = {
    listarProdutos: vi.fn(async () => [lata, longneck, coca, copo, acai]),
    listarRegrasLeveN: vi.fn(async () => [] as RegraLeveN[]),
    salvarRegraLeveN: vi.fn(async (_r: RegraLeveN) => {}),
    salvarProduto: vi.fn(async (_p: Produto) => {}),
    buscarProduto: vi.fn(async (_id: string): Promise<Produto | undefined> => undefined),
    listarInsumos: vi.fn(async () => []),
    saldos: vi.fn(async () => []),
    daParaMontar: vi.fn(async () => null),
    ...over,
  };
  (window as unknown as { api: unknown }).api = api;
  return api;
}

async function abrirAba(nome: string) {
  const user = userEvent.setup();
  render(comTopo(<Promocoes />));
  await user.click(screen.getByRole('tab', { name: nome }));
  return user;
}

const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const rodape = () => screen.getByRole('status').textContent;

describe('aba Leve N por X', () => {
  it('sem regras: cartão Como funciona com os textos do print e Criar a primeira regra; recolher fica guardado', async () => {
    instalar();
    const user = await abrirAba('Leve N por X');
    expect(await screen.findByRole('button', { name: 'Criar a primeira regra' })).toBeTruthy();
    for (const t of ['Como funciona o Leve N por X', 'Um preço fechado para quem leva mais',
      'Você escolhe as categorias e diz quanto custa levar N itens delas. Todo produto da categoria entra, e eles somam entre si: '
        + 'no caixa e na vitrine, quando a quantidade bate, o preço do grupo entra sozinho no lugar da soma.',
      'O CLÁSSICO DO BALCÃO', 'Cervejas: 3 por R$ 25,00', 'avulso R$ 30,00 · o cliente economiza R$ 5,00',
      'MISTURANDO DENTRO DA CATEGORIA', 'Vinhos: 2 por R$ 89,90', 'pode ser um tinto e um branco, qualquer rótulo do grupo',
      'LEVE 5, PAGUE 4', 'Energéticos: 5 por R$ 40,00', 'o quinto sai de graça, sem você dar desconto na mão']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByText('fecha o grupo sozinho').tagName).toBe('STRONG');
    expect(screen.getByText('fecha o grupo sozinho').closest('p')?.textContent)
      .toBe('O caixa fecha o grupo sozinho quando a quantidade bate, e o que sobrar sai pelo preço normal. Ninguém precisa decorar a regra.');
    await user.click(screen.getByRole('button', { name: 'recolher' }));
    cleanup();
    await abrirAba('Leve N por X');
    expect(await screen.findByRole('button', { name: 'mostrar' })).toBeTruthy();
    expect(screen.queryByText('Um preço fechado para quem leva mais')).toBeNull();
  });

  it('lista as regras com rótulo, alvo, vigência, acompanha e estado', async () => {
    const inicio = '2025-12-05T21:00:00.000Z';
    instalar({
      listarRegrasLeveN: vi.fn(async () => [
        regra({ id: 'a', nome: 'Agendada', inicio: FUTURO, fim: null }),
        regra({ id: 'b', nome: 'Balde', categorias: ['Cervejas'], produtos: ['p3'], n: 2, precoGrupoCentavos: 8990, inicio, fim: FUTURO,
          acompanha: { produtoId: 'p4', quantidade: 2 } }),
        regra({ id: 'c', nome: 'Desligada', ativa: false }),
        regra({ id: 'd', nome: 'Encerrada', fim: PASSADO }),
      ]),
    });
    await abrirAba('Leve N por X');
    const lista = await screen.findByRole('list', { name: 'Regras Leve N' });
    const linhas = within(lista).getAllByRole('button');
    expect(linhas.map((l) => l.textContent)).toEqual([
      `AgendadaLeve 3 por R$ 25Cervejasa partir de ${dataCurta(FUTURO)}agendada`,
      `BaldeLeve 2 por R$ 89,90Cervejas · Coca latade ${dataCurta(inicio)} até ${dataCurta(FUTURO)}acompanha 2× Copovalendo agora`,
      'DesligadaLeve 3 por R$ 25Cervejassem data para acabardesativada',
      `EncerradaLeve 3 por R$ 25Cervejasaté ${dataCurta(PASSADO)}encerrada`,
    ]);
    expect(screen.getByRole('button', { name: 'Nova regra' })).toBeTruthy();
  });

  it('Nova regra: tabela de 1 a N+1, validações do core e o payload exato', async () => {
    const api = instalar();
    const user = await abrirAba('Leve N por X');
    await user.click(await screen.findByRole('button', { name: 'Criar a primeira regra' }));
    expect(titulo()).toBe('Nova regra');
    const criar = () => screen.getByRole('button', { name: 'Criar regra' }) as HTMLButtonElement;
    expect(rodape()).toBe('Falta o nome da regra');
    expect(criar().disabled).toBe(true);
    await user.type(screen.getByRole('textbox', { name: 'Nome da regra' }), 'Cervejas 3 por 25');
    expect(rodape()).toBe('Escolha pelo menos uma categoria ou produto');
    expect(screen.getByText('Escolha uma categoria ou produto pra ver.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cervejas' }));
    expect(screen.getByRole('button', { name: 'Cervejas' }).getAttribute('aria-pressed')).toBe('true');
    expect(rodape()).toBe('Preço do grupo inválido');
    const n = screen.getByRole('textbox', { name: 'Leve' });
    await user.clear(n);
    await user.type(n, '1');
    expect(rodape()).toBe('N deve ser 2 ou mais');
    await user.clear(n);
    await user.type(n, '3');
    await user.type(screen.getByRole('textbox', { name: 'por R$' }), '25');
    expect(rodape()).toBe('');
    expect(screen.getByText('A cada 3 fecha um grupo; o que sobrar sai no preço normal.')).toBeTruthy();

    // a tabela usa o mais barato que entra (Cerveja lata, R$ 10,00); dá para trocar o exemplo
    const tabela = screen.getByRole('table', { name: 'Tabela do Leve N' });
    const linhas = () => within(tabela).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
    expect(linhas()).toEqual([
      ['1', 'R$ 10,00', '—'], ['2', 'R$ 20,00', '—'], ['3', 'R$ 25,00', 'R$ 5,00'], ['4', 'R$ 35,00', 'R$ 5,00'],
    ]);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Exemplo com' }), 'p2');
    expect(linhas()[2]).toEqual(['3', 'R$ 25,00', 'R$ 11,00']);

    // produto solto pela busca
    await user.type(screen.getByRole('searchbox', { name: 'Buscar produto pelo nome' }), 'coca');
    await user.click(within(screen.getByRole('list', { name: 'Produtos encontrados' })).getByRole('button', { name: /Coca lata/ }));
    expect(within(screen.getByRole('list', { name: 'Produtos escolhidos' })).getByText('Coca lata')).toBeTruthy();

    // vigência
    await user.type(screen.getByLabelText('Vigência (opcional): de'), '2026-12-10T18:00');
    await user.type(screen.getByLabelText('até'), '2026-12-05T18:00');
    expect(rodape()).toBe('O fim deve ser depois do início');
    await user.clear(screen.getByLabelText('até'));
    await user.type(screen.getByLabelText('até'), '2026-12-20T23:00');

    // acompanha: produto com escolhas é recusado; o copo vai
    await user.click(screen.getByRole('button', { name: '+ Adicionar acompanhamento · clique para escolher' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Escolher acompanhamento' })).getByRole('button', { name: /Açaí/ }));
    expect(rodape()).toBe('O que vai junto não pode ter escolhas nem ser combo');
    expect(criar().disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Remover Açaí' }));
    await user.click(screen.getByRole('button', { name: '+ Adicionar acompanhamento · clique para escolher' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Copo/ }));
    await user.click(screen.getByRole('button', { name: 'Mais Copo' }));

    await user.click(criar());
    expect(api.salvarRegraLeveN).toHaveBeenCalledTimes(1);
    expect(api.salvarRegraLeveN.mock.calls[0]![0]).toEqual({
      id: expect.any(String), lojaId: '', nome: 'Cervejas 3 por 25', categorias: ['Cervejas'], produtos: ['p3'], n: 3,
      precoGrupoCentavos: 2500, acompanha: { produtoId: 'p4', quantidade: 2 },
      inicio: new Date('2026-12-10T18:00').toISOString(), fim: new Date('2026-12-20T23:00').toISOString(),
      ativa: true, atualizadoEm: expect.any(String),
    });
    expect(api.salvarRegraLeveN.mock.calls[0]![0].id).not.toBe('nova');
    expect(await screen.findByRole('tablist', { name: 'Promoções' })).toBeTruthy();
    expect(api.listarRegrasLeveN).toHaveBeenCalledTimes(2);
  });

  it('Editar regra: carrega tudo, desativa e salva no mesmo id; erro do main fica na tela', async () => {
    const r = regra({ produtos: ['p3'], acompanha: { produtoId: 'p4', quantidade: 1 }, inicio: '2026-12-05T21:00:00.000Z', fim: FUTURO });
    const api = instalar({ listarRegrasLeveN: vi.fn(async () => [r]) });
    api.salvarRegraLeveN.mockRejectedValueOnce(new Error('Precisa do PIN de um gerente'));
    const user = await abrirAba('Leve N por X');
    await user.click(within(await screen.findByRole('list', { name: 'Regras Leve N' })).getByRole('button'));
    expect(titulo()).toBe('Editar regra');
    expect((screen.getByRole('textbox', { name: 'Nome da regra' }) as HTMLInputElement).value).toBe('Latas da casa');
    expect((screen.getByRole('textbox', { name: 'por R$' }) as HTMLInputElement).value).toBe('25,00');
    expect(await within(screen.getByRole('list', { name: 'Acompanha' })).findByText('Copo')).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: 'Ativa' }));
    await user.click(screen.getByRole('button', { name: 'Salvar regra' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Precisa do PIN de um gerente');
    expect(screen.getByRole('button', { name: 'Entrar como gerente' })).toBeTruthy();
    expect(titulo()).toBe('Editar regra');
    await user.click(screen.getByRole('button', { name: 'Salvar regra' }));
    expect(api.salvarRegraLeveN.mock.calls[1]![0]).toEqual({ ...r, ativa: false, atualizadoEm: expect.any(String) });
  });
});

describe('combinação (meio a meio) fora das promoções', () => {
  it('não vai junto num Leve N', async () => {
    instalar({ listarProdutos: vi.fn(async () => [lata, longneck, coca, copo, acai, meia]) });
    const user = await abrirAba('Leve N por X');
    await user.click(await screen.findByRole('button', { name: 'Criar a primeira regra' }));
    await user.click(screen.getByRole('button', { name: '+ Adicionar acompanhamento · clique para escolher' }));
    const janela = screen.getByRole('dialog', { name: 'Escolher acompanhamento' });
    expect(within(janela).getByRole('button', { name: /Coca lata/ })).toBeTruthy();
    expect(within(janela).queryByText('Meia a meia')).toBeNull();
  });

  it('não entra no preço promocional, nem no editor nem na lista', async () => {
    const meiaEmOferta = { ...meia, promocao: { precoCentavos: 100, inicio: PASSADO, fim: FUTURO } } satisfies Produto;
    const lataEmOferta = { ...lata, promocao: { precoCentavos: 800, inicio: PASSADO, fim: FUTURO } } satisfies Produto;
    instalar({ listarProdutos: vi.fn(async () => [lataEmOferta, coca, meiaEmOferta]) });
    const user = await abrirAba('Preço promocional');
    const lista = await screen.findByRole('list', { name: 'Preços promocionais' });
    expect(within(lista).queryByText('Meia a meia')).toBeNull();
    expect(within(lista).getByText('Cerveja lata')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Novo preço promocional|Pôr .* em oferta/ }));
    await user.click(screen.getByRole('button', { name: '+ Escolher produto · clique para escolher' }));
    const janela = screen.getByRole('dialog', { name: 'Escolher produto' });
    expect(within(janela).getByRole('button', { name: /Coca lata/ })).toBeTruthy();
    expect(within(janela).queryByText('Meia a meia')).toBeNull();
  });
});

describe('aba Preço promocional', () => {
  it('sem ofertas: cartão Como funciona com os textos do print e Pôr o primeiro produto em oferta', async () => {
    instalar();
    await abrirAba('Preço promocional');
    expect(await screen.findByRole('button', { name: 'Pôr o primeiro produto em oferta' })).toBeTruthy();
    for (const t of ['Como funciona o preço promocional', 'O mesmo produto, mais barato, por um tempo',
      'Você põe um preço promocional e diz até quando ele vale. O de/por aparece no card da vitrine e o caixa cobra o valor novo '
        + 'enquanto a data durar.',
      'A OFERTA DA SEMANA', 'De R$ 12,90 por R$ 9,90', 'o card mostra o preço riscado ao lado', 'AGENDADA', 'Começa sexta, acaba domingo',
      'entra e sai sozinha, na data que você marcar', 'CAMPANHA DO MÊS', '30 dias com preço menor',
      'vale no balcão e na loja online ao mesmo tempo']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.getByText('volta ao normal sozinho').closest('p')?.textContent)
      .toBe('Quando a data passa, o preço volta ao normal sozinho. Você não precisa lembrar de desligar a oferta.');
  });

  it('lista os produtos com de/por, datas e estado', async () => {
    const com = (p: Produto, precoCentavos: number, inicio: string, fim: string): Produto => ({ ...p, promocao: { precoCentavos, inicio, fim } });
    instalar({
      listarProdutos: vi.fn(async () => [
        com(lata, 900, PASSADO, FUTURO), com(longneck, 1000, FUTURO, '2099-02-01T03:00:00.000Z'), com(coca, 500, '2019-01-01T03:00:00.000Z', PASSADO),
        com(acai, 1500, PASSADO, FUTURO), copo,
      ]),
    });
    await abrirAba('Preço promocional');
    const linhas = within(await screen.findByRole('list', { name: 'Preços promocionais' })).getAllByRole('button');
    expect(linhas.map((l) => l.textContent)).toEqual([
      `Açaíde R$ 15,00 por R$ 15,00de ${dataCurta(PASSADO)} até ${dataCurta(FUTURO)}inválida`,
      `Cerveja latade R$ 10,00 por R$ 9,00de ${dataCurta(PASSADO)} até ${dataCurta(FUTURO)}valendo agora`,
      `Coca latade R$ 6,00 por R$ 5,00de ${dataCurta('2019-01-01T03:00:00.000Z')} até ${dataCurta(PASSADO)}encerrada`,
      `Long neckde R$ 12,00 por R$ 10,00de ${dataCurta(FUTURO)} até ${dataCurta('2099-02-01T03:00:00.000Z')}agendada`,
    ]);
    expect(screen.getByRole('button', { name: 'Novo preço promocional' })).toBeTruthy();
  });

  it('Novo preço promocional: escolhe o produto, valida e salva só a promoção', async () => {
    const lataCompleta = { ...lata, codigo: '7891', faixasPreco: [{ aPartirDe: 6, precoUnitarioCentavos: 900 }],
      ficha: { fixos: [{ insumoId: 'i1', quantidade: 1 }], grupos: [] } } satisfies Produto;
    const api = instalar({ listarProdutos: vi.fn(async () => [lataCompleta, coca]) });
    const user = await abrirAba('Preço promocional');
    await user.click(await screen.findByRole('button', { name: 'Pôr o primeiro produto em oferta' }));
    expect(titulo()).toBe('Novo preço promocional');
    expect(rodape()).toBe('Escolha o produto');
    expect(screen.getByText('Escolha o produto pra ver.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '+ Escolher produto · clique para escolher' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Escolher produto' })).getByRole('button', { name: /Cerveja lata/ }));
    expect((screen.getByRole('textbox', { name: 'De (R$)' }) as HTMLInputElement).value).toBe('10,00');
    expect((screen.getByRole('textbox', { name: 'De (R$)' }) as HTMLInputElement).readOnly).toBe(true);
    const salvar = () => screen.getByRole('button', { name: 'Salvar promoção' }) as HTMLButtonElement;
    expect(rodape()).toBe('Preço promocional inválido');
    const por = screen.getByRole('textbox', { name: 'Por (R$)' });
    await user.type(por, '10');
    expect(rodape()).toBe('O preço promocional precisa ser menor que o normal');
    await user.clear(por);
    await user.type(por, '8,90');
    expect(rodape()).toBe('Datas da promoção inválidas');
    await user.type(screen.getByLabelText('Início'), '2026-12-10T18:00');
    await user.type(screen.getByLabelText('Fim'), '2026-12-10T18:00');
    expect(rodape()).toBe('O fim deve ser depois do início');
    expect(salvar().disabled).toBe(true);
    await user.clear(screen.getByLabelText('Fim'));
    await user.type(screen.getByLabelText('Fim'), '2026-12-13T23:59');
    expect(rodape()).toBe('');
    expect(within(screen.getByRole('complementary', { name: 'Como fica na vitrine' })).getByText('R$ 8,90')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remover promoção' })).toBeNull();
    await user.click(salvar());
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({
      ...lataCompleta,
      promocao: { precoCentavos: 890, inicio: new Date('2026-12-10T18:00').toISOString(), fim: new Date('2026-12-13T23:59').toISOString() },
      atualizadoEm: expect.any(String),
    });
    expect(await screen.findByRole('tablist', { name: 'Promoções' })).toBeTruthy();
  });

  it('Editar preço promocional: muda o por e remove a promoção (combos também podem ter)', async () => {
    const combo = produto('c1', 'Combo balde', 'Combos e kits', 5000, {
      combo: { componentes: [{ produtoId: 'p1', quantidade: 5 }], utensilios: [] },
      promocao: { precoCentavos: 4500, inicio: '2026-12-05T21:00:00.000Z', fim: FUTURO },
    });
    const api = instalar({ listarProdutos: vi.fn(async () => [lata, combo]) });
    const user = await abrirAba('Preço promocional');
    await user.click(within(await screen.findByRole('list', { name: 'Preços promocionais' })).getByRole('button'));
    expect(titulo()).toBe('Editar preço promocional');
    const por = screen.getByRole('textbox', { name: 'Por (R$)' }) as HTMLInputElement;
    expect(por.value).toBe('45,00');
    await user.clear(por);
    await user.type(por, '44');
    await user.click(screen.getByRole('button', { name: 'Salvar promoção' }));
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({
      ...combo, promocao: { ...combo.promocao!, precoCentavos: 4400 }, atualizadoEm: expect.any(String),
    });

    await user.click(within(await screen.findByRole('list', { name: 'Preços promocionais' })).getByRole('button'));
    await user.click(screen.getByRole('button', { name: 'Remover promoção' }));
    expect(api.salvarProduto.mock.calls[1]![0]).toEqual({ ...combo, promocao: null, atualizadoEm: expect.any(String) });
  });

  it('salvar relê o produto e muda só a promoção (o que outra tela mudou fica)', async () => {
    const emOferta = { ...lata, promocao: { precoCentavos: 800, inicio: '2026-12-05T21:00:00.000Z', fim: FUTURO } } satisfies Produto;
    const mudadoEmOutraTela = { ...emOferta, nome: 'Cerveja lata 350', codigo: '7891', ativo: false, atualizadoEm: '2026-12-01T10:00:00.000Z' };
    const api = instalar({ listarProdutos: vi.fn(async () => [emOferta]), buscarProduto: vi.fn(async () => mudadoEmOutraTela) });
    const user = await abrirAba('Preço promocional');
    await user.click(within(await screen.findByRole('list', { name: 'Preços promocionais' })).getByRole('button'));
    const por = screen.getByRole('textbox', { name: 'Por (R$)' });
    await user.clear(por);
    await user.type(por, '7,50');
    await user.click(screen.getByRole('button', { name: 'Salvar promoção' }));
    expect(api.buscarProduto).toHaveBeenCalledWith(lata.id);
    expect(api.salvarProduto.mock.calls[0]![0]).toEqual({
      ...mudadoEmOutraTela, promocao: { ...emOferta.promocao, precoCentavos: 750 }, atualizadoEm: expect.any(String),
    });
  });
});
