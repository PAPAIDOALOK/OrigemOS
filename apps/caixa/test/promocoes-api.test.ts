import { beforeEach, describe, expect, it } from 'vitest';
import type { Insumo, Produto, RegraLeveN } from '@origem/core';
import { driverNodeSqlite, lerConfigLoja, migrar, receberConfigLoja, repo, type SqlDriver } from '@origem/db';
import { criarApi, type ApiCaixa } from '../src/main/api';
import { MSG_GERENTE } from '../src/main/acesso';
import { semearPessoas } from './fixtures/pessoas';

const AGORA = '2026-12-01T20:00:00Z';
const produto = (id: string, over: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'origem', nome: id, categoria: 'Bar', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const insumo = (id: string): Insumo => ({
  id, lojaId: 'origem', nome: id, unidade: 'un', tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
});
const regra = (over: Partial<RegraLeveN> = {}): RegraLeveN => ({
  id: 'r1', lojaId: 'origem', nome: 'Latas', categorias: ['Bar'], produtos: [], n: 3, precoGrupoCentavos: 2500,
  acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: AGORA, ...over,
});

let db: SqlDriver;
let api: ApiCaixa;
beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  semearPessoas(db);
  api = criarApi(db, { lojaId: 'origem', aparelho: 'caixa-1' });
});

describe('regras Leve N pela ponte', () => {
  it('só o operador gerente salva; listar devolve as regras da loja', async () => {
    await expect(api.salvarRegraLeveN(regra())).rejects.toThrow(MSG_GERENTE);
    await api.entrarOperador('1234');
    await expect(api.salvarRegraLeveN(regra())).rejects.toThrow(MSG_GERENTE);
    await api.entrarOperador('9999');
    await api.salvarRegraLeveN(regra({ lojaId: 'outra' }));
    expect(await api.listarRegrasLeveN()).toEqual([expect.objectContaining({ id: 'r1', lojaId: 'origem', n: 3, precoGrupoCentavos: 2500 })]);
  });

  it('valida com o core e recusa acompanhante com escolhas ou combo', async () => {
    await api.entrarOperador('9999');
    await expect(api.salvarRegraLeveN(regra({ n: 1 }))).rejects.toThrow('N deve ser 2 ou mais');
    repo.salvarProduto(db, produto('copo', {
      ficha: { fixos: [], grupos: [{ id: 'g', nome: 'Sabor', min: 1, max: 1, opcoes: [] }] },
    }));
    repo.salvarProduto(db, produto('a')); repo.salvarProduto(db, produto('b'));
    repo.salvarProduto(db, produto('kit', { combo: { componentes: [{ produtoId: 'a', quantidade: 1 }, { produtoId: 'b', quantidade: 1 }], utensilios: [] } }));
    repo.salvarProduto(db, produto('gelo'));
    repo.salvarProduto(db, produto('meia', {
      precoCentavos: 0, ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Bar'], partes: 2, preco: 'mais_cara', utensilios: [] } },
    }));
    for (const id of ['copo', 'kit', 'meia']) {
      await expect(api.salvarRegraLeveN(regra({ acompanha: { produtoId: id, quantidade: 1 } })))
        .rejects.toThrow('O que vai junto não pode ter escolhas nem ser combo');
    }
    await expect(api.salvarRegraLeveN(regra({ acompanha: { produtoId: 'sumiu', quantidade: 1 } }))).rejects.toThrow('Produto não encontrado');
    expect(await api.listarRegrasLeveN()).toEqual([]);
    await api.salvarRegraLeveN(regra({ acompanha: { produtoId: 'gelo', quantidade: 1 } }));
    expect((await api.listarRegrasLeveN())[0]?.acompanha).toEqual({ produtoId: 'gelo', quantidade: 1 });
  });

  it('daParaMontar: o insumo que menos tem manda; combo sem insumo = null (sem controle)', async () => {
    repo.salvarInsumo(db, insumo('lata')); repo.salvarInsumo(db, insumo('batata'));
    repo.salvarProduto(db, produto('cerva', { ficha: { fixos: [{ insumoId: 'lata', quantidade: 1 }], grupos: [] } }));
    repo.salvarProduto(db, produto('porcao', { ficha: { fixos: [{ insumoId: 'batata', quantidade: 1 }], grupos: [] } }));
    repo.salvarProduto(db, produto('balde', { combo: { componentes: [{ produtoId: 'cerva', quantidade: 2 }, { produtoId: 'porcao', quantidade: 1 }], utensilios: [] } }));
    repo.salvarProduto(db, produto('vazio', { combo: { componentes: [{ produtoId: 'a', quantidade: 1 }, { produtoId: 'b', quantidade: 1 }], utensilios: [] } }));
    repo.salvarProduto(db, produto('a')); repo.salvarProduto(db, produto('b'));
    await api.entrarOperador('9999');
    await api.registrarEntrada({ insumoId: 'lata', embalagem: null, quantidade: 7, custoTotalCentavos: 700 });
    await api.registrarEntrada({ insumoId: 'batata', embalagem: null, quantidade: 10, custoTotalCentavos: 100 });
    expect(await api.daParaMontar('balde')).toBe(3);
    expect(await api.daParaMontar('vazio')).toBeNull();
    await expect(api.daParaMontar('cerva')).rejects.toThrow('Produto não é combo');
  });
});

describe('salvarConfigLoja pela ponte', () => {
  it('exige gerente e recusa horário ou limite inválidos', async () => {
    await expect(api.salvarConfigLoja({ descontoMaximoPercentual: 10 })).rejects.toThrow(MSG_GERENTE);
    await api.entrarOperador('9999');
    const atacado = { modo: 'horario', inicio: '08:00', fim: '17:00', fuso: 'America/Sao_Paulo' } as const;
    await expect(api.salvarConfigLoja({ atacado: { ...atacado, inicio: '25:00' } })).rejects.toThrow('Horário de atacado inválido');
    await expect(api.salvarConfigLoja({ atacado: { ...atacado, fuso: 'Nada/Nenhum' } })).rejects.toThrow('Horário de atacado inválido');
    await expect(api.salvarConfigLoja({ descontoMaximoPercentual: 150 })).rejects.toThrow('Limite de desconto inválido');
    await expect(api.salvarConfigLoja({ descontoMaximoPercentual: Number.NaN })).rejects.toThrow('Limite de desconto inválido');
    await api.salvarConfigLoja({ atacado, descontoMaximoPercentual: 10 });
    expect(await api.lerConfigLoja()).toMatchObject({ atacado, descontoMaximoPercentual: 10 });
  });

  it('um atacado ruim que chegou pela nuvem não trava salvar o limite nem o Atacado para todos', async () => {
    const ruim = { modo: 'horario', inicio: 'xx', fim: '17:00', fuso: 'America/Sao_Paulo' } as const;
    receberConfigLoja(db, { lojaId: 'origem', descontoMaximoPercentual: 0, atacado: ruim, atualizadoEm: AGORA });
    await api.entrarOperador('9999');
    await api.salvarConfigLoja({ descontoMaximoPercentual: 15 });
    await api.salvarConfigLoja({ atacadoParaTodos: false });
    expect(lerConfigLoja(db, 'origem')).toMatchObject({ descontoMaximoPercentual: 15, atacadoParaTodos: false, atacado: ruim });
    // mexer no próprio atacado continua validando
    await expect(api.salvarConfigLoja({ atacado: ruim })).rejects.toThrow('Horário de atacado inválido');
  });
});

describe('salvarProduto valida combo e preço promocional no main', () => {
  const promo = (precoCentavos: number, inicio = '2026-12-05T21:00:00.000Z', fim = '2026-12-08T03:00:00.000Z') => ({ precoCentavos, inicio, fim });

  it('combo: roda validarCombo contra os produtos gravados', async () => {
    await api.entrarOperador('9999');
    await api.salvarProduto(produto('a'));
    await api.salvarProduto(produto('b'));
    await api.salvarProduto(produto('kit', { combo: { componentes: [{ produtoId: 'a', quantidade: 1 }, { produtoId: 'b', quantidade: 1 }], utensilios: [] } }));
    const combo = (componentes: { produtoId: string; quantidade: number }[]) => produto('novo', { combo: { componentes, utensilios: [] } });
    await expect(api.salvarProduto(combo([{ produtoId: 'a', quantidade: 1 }]))).rejects.toThrow('Um combo precisa de pelo menos 2 produtos');
    await expect(api.salvarProduto(combo([{ produtoId: 'a', quantidade: 1 }, { produtoId: 'sumiu', quantidade: 1 }])))
      .rejects.toThrow('Produto do combo não encontrado');
    await expect(api.salvarProduto(combo([{ produtoId: 'a', quantidade: 1 }, { produtoId: 'kit', quantidade: 1 }])))
      .rejects.toThrow('Combo não pode conter outro combo');
    await api.salvarProduto(produto('meia', {
      precoCentavos: 0, ficha: { fixos: [], grupos: [], combinacao: { categorias: ['Bar'], partes: 2, preco: 'mais_cara', utensilios: [] } },
    }));
    await expect(api.salvarProduto(combo([{ produtoId: 'a', quantidade: 1 }, { produtoId: 'meia', quantidade: 1 }])))
      .rejects.toThrow('Combo não pode conter uma combinação');
    await expect(api.salvarProduto(combo([{ produtoId: 'a', quantidade: 1.5 }, { produtoId: 'b', quantidade: 1 }])))
      .rejects.toThrow('Quantidade inválida');
    expect(await api.buscarProduto('novo')).toBeUndefined();
    await api.salvarProduto(combo([{ produtoId: 'a', quantidade: 2 }]));
    expect((await api.buscarProduto('novo'))?.combo?.componentes).toEqual([{ produtoId: 'a', quantidade: 2 }]);
  });

  it('preço promocional: inteiro > 0, menor que o normal e fim depois do início', async () => {
    await api.entrarOperador('9999');
    await expect(api.salvarProduto(produto('p', { promocao: promo(0) }))).rejects.toThrow('Preço promocional inválido');
    await expect(api.salvarProduto(produto('p', { promocao: promo(899.5) }))).rejects.toThrow('Preço promocional inválido');
    await expect(api.salvarProduto(produto('p', { promocao: promo(1000) }))).rejects.toThrow('O preço promocional precisa ser menor que o normal');
    await expect(api.salvarProduto(produto('p', { promocao: promo(900, 'amanhã') }))).rejects.toThrow('Datas da promoção inválidas');
    await expect(api.salvarProduto(produto('p', { promocao: promo(900, '2026-12-08T03:00:00.000Z', '2026-12-08T03:00:00.000Z') })))
      .rejects.toThrow('O fim deve ser depois do início');
    expect(await api.buscarProduto('p')).toBeUndefined();
    await api.salvarProduto(produto('p', { promocao: promo(900) }));
    expect((await api.buscarProduto('p'))?.promocao).toEqual(promo(900));
  });
});

describe('salvarProduto só valida o combo e a promoção que mudaram', () => {
  const promo = { precoCentavos: 900, inicio: '2026-12-05T21:00:00.000Z', fim: '2026-12-08T03:00:00.000Z' };

  it('promoção ruim gravada (veio da nuvem) não trava salvar só a ficha', async () => {
    repo.salvarProduto(db, produto('p', { promocao: { ...promo, precoCentavos: 1500 } }));
    await api.entrarOperador('9999');
    await api.salvarProduto(produto('p', { promocao: { ...promo, precoCentavos: 1500 }, ficha: { fixos: [{ insumoId: 'x', quantidade: 1 }], grupos: [] } }));
    expect((await api.buscarProduto('p'))?.ficha.fixos).toEqual([{ insumoId: 'x', quantidade: 1 }]);
  });

  it('combo com componente sumido: Remover promoção (promocao null) passa', async () => {
    const combo = { componentes: [{ produtoId: 'a', quantidade: 1 }, { produtoId: 'sumiu', quantidade: 1 }], utensilios: [] };
    repo.salvarProduto(db, produto('a'));
    repo.salvarProduto(db, produto('kit', { combo, promocao: promo }));
    await api.entrarOperador('9999');
    await api.salvarProduto(produto('kit', { combo, promocao: null }));
    expect((await api.buscarProduto('kit'))?.promocao).toBeNull();
    // mexer no combo continua validando
    await expect(api.salvarProduto(produto('kit', { combo: { ...combo, utensilios: [{ insumoId: 'i', quantidade: 1 }] } })))
      .rejects.toThrow('Produto do combo não encontrado');
  });

  it('baixar o preço para baixo da promoção gravada é recusado', async () => {
    repo.salvarProduto(db, produto('p', { promocao: promo }));
    await api.entrarOperador('9999');
    await expect(api.salvarProduto(produto('p', { precoCentavos: 800, promocao: promo })))
      .rejects.toThrow('O preço promocional precisa ser menor que o normal');
    expect((await api.buscarProduto('p'))?.precoCentavos).toBe(1000);
  });
});
