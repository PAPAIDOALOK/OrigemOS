import { describe, expect, it } from 'vitest';
import { calcularBaixaCombo, daParaMontar, gruposLeveN } from '../src/combo';
import { calcularConta } from '../src/comanda';
import type { EstadoComanda, ItemComanda } from '../src/comanda';
import type { EscolhaComponente } from '../src/comanda/tipos';
import { retratoDe } from '../src/promocao';
import type { Combo, Contexto, Insumo, Produto, RegraLeveN, Saldo } from '../src/tipos';

const ins = (id: string, extra: Partial<Insumo> = {}): Insumo => ({
  id, lojaId: 'L1', nome: id, unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const garrafa = (id: string, ml: number) => ins(id, { tipo: 'garrafa', volumeMl: ml });
const insumos = new Map([
  ins('copo'), ins('batata-pct'), ins('sacola'), ins('lata'),
  garrafa('vodka', 1000), garrafa('gin', 1000),
].map((i) => [i.id, i]));

const base = (extra: Partial<Produto>): Produto => ({
  id: 'p', lojaId: 'L1', nome: 'P', categoria: 'C', precoCentavos: 1000, codigo: null, faixasPreco: [],
  ficha: { fixos: [], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-01-01T00:00:00Z', ...extra,
});
const copao = base({
  id: 'copao', nome: 'Copão', precoCentavos: 3000,
  ficha: {
    fixos: [{ insumoId: 'copo', quantidade: 1 }],
    grupos: [{ id: 'alcool', nome: 'Álcool', min: 1, max: 1, opcoes: [
      { id: 'vodka', nome: 'Vodka', componentes: [{ insumoId: 'vodka', quantidade: 50 }], acrescimoCentavos: 0 },
      { id: 'gin', nome: 'Gin', componentes: [{ insumoId: 'gin', quantidade: 50 }], acrescimoCentavos: 0 },
    ] }],
  },
});
const batata = base({ id: 'batata', nome: 'Batata', ficha: { fixos: [{ insumoId: 'batata-pct', quantidade: 1 }], grupos: [] } });
const composicao: Combo = {
  componentes: [{ produtoId: 'copao', quantidade: 2 }, { produtoId: 'batata', quantidade: 1 }],
  utensilios: [{ insumoId: 'sacola', quantidade: 2 }],
};
const combo = base({ id: 'combo', nome: 'Combo', precoCentavos: 6000, combo: composicao });
const produtos = new Map([copao, batata, combo].map((p) => [p.id, p]));

const ctx = (): Contexto => {
  let n = 0;
  return { lojaId: 'L1', aparelho: 'caixa-1', agora: '2026-11-28T20:00:00Z', novoId: () => `m${++n}` };
};
const saldo = (insumoId: string, principal: number, abertaMl = 0): [string, Saldo] => [insumoId, { insumoId, principal, abertaMl }];
const resumo = (r: { movimentos: { insumoId: string; parte: string; quantidade: number; tipo: string }[] }) =>
  r.movimentos.map((m) => `${m.insumoId}:${m.parte}:${m.quantidade}:${m.tipo}`);
const T = '2026-11-28T21:00:00Z';
const retrato = (c: Combo | null = composicao) => ({ precoBaseCentavos: 6000, promocao: null, combo: c, acrescimoCentavos: 0 });
// um combo de quantidade 1: copão, copão, batata
const escolhas: EscolhaComponente[] = [
  { produtoId: 'copao', escolhas: { alcool: ['vodka'] } },
  { produtoId: 'copao', escolhas: { alcool: ['gin'] } },
  { produtoId: 'batata', escolhas: {} },
];

describe('calcularBaixaCombo', () => {
  it('2 copões (vodka e gin) + batata + utensílio geram os movimentos exatos', () => {
    const saldos = new Map([saldo('copo', 10), saldo('vodka', 1, 500), saldo('gin', 1, 500), saldo('batata-pct', 5), saldo('sacola', 9)]);
    const r = calcularBaixaCombo({ produto: combo, quantidade: 1, escolhasCombo: escolhas, retrato: retrato() }, produtos, insumos, saldos, 'v1', ctx());
    expect(resumo(r)).toEqual([
      'copo:principal:-1:venda', 'vodka:aberta:-50:venda',
      'copo:principal:-1:venda', 'gin:aberta:-50:venda',
      'batata-pct:principal:-1:venda',
      'sacola:principal:-2:venda',
    ]);
    expect(r.avisos).toEqual([]);
    expect(new Set(r.movimentos.map((m) => m.referencia))).toEqual(new Set(['v1']));
  });

  it('usa a composição do retrato, não a do produto atual', () => {
    const antigo: Combo = { componentes: [{ produtoId: 'batata', quantidade: 1 }], utensilios: [] };
    const saldos = new Map([saldo('batata-pct', 5)]);
    const r = calcularBaixaCombo({ produto: combo, quantidade: 1, escolhasCombo: [{ produtoId: 'batata', escolhas: {} }], retrato: retrato(antigo) },
      produtos, insumos, saldos, 'v', ctx());
    expect(resumo(r)).toEqual(['batata-pct:principal:-1:venda']);
  });

  it('a dose do 2º copão abre garrafa nova, vendo o que o 1º deixou', () => {
    const dois: EscolhaComponente[] = [{ produtoId: 'copao', escolhas: { alcool: ['vodka'] } }, { produtoId: 'copao', escolhas: { alcool: ['vodka'] } }];
    const so2: Combo = { componentes: [{ produtoId: 'copao', quantidade: 2 }], utensilios: [] };
    const saldos = new Map([saldo('copo', 5), saldo('vodka', 2, 70)]);
    const r = calcularBaixaCombo({ produto: combo, quantidade: 1, escolhasCombo: dois, retrato: retrato(so2) }, produtos, insumos, saldos, 'v', ctx());
    // 1º copão: 70 -> 20 ml abertos; 2º: 50 > 20, abre outra garrafa
    expect(resumo(r)).toEqual([
      'copo:principal:-1:venda', 'vodka:aberta:-50:venda',
      'copo:principal:-1:venda',
      'vodka:principal:-1:abertura_garrafa', 'vodka:aberta:1000:abertura_garrafa', 'vodka:aberta:-50:venda',
    ]);
    expect(r.avisos).toEqual([]);
    expect(saldos.get('vodka')).toEqual({ insumoId: 'vodka', principal: 2, abertaMl: 70 }); // não muta o saldo de quem chamou
  });

  it('quantidade 3 multiplica unidades e utensílios (2 sacolas × 3 = 6)', () => {
    const so: Combo = { componentes: [{ produtoId: 'batata', quantidade: 1 }], utensilios: [{ insumoId: 'sacola', quantidade: 2 }] };
    const tres = Array.from({ length: 3 }, () => ({ produtoId: 'batata', escolhas: {} }));
    const saldos = new Map([saldo('batata-pct', 9), saldo('sacola', 9)]);
    const r = calcularBaixaCombo({ produto: combo, quantidade: 3, escolhasCombo: tres, retrato: retrato(so) }, produtos, insumos, saldos, 'v', ctx());
    expect(resumo(r)).toEqual([
      'batata-pct:principal:-1:venda', 'batata-pct:principal:-1:venda', 'batata-pct:principal:-1:venda', 'sacola:principal:-6:venda',
    ]);
  });

  it('estoque negativo vira aviso e não bloqueia', () => {
    const so: Combo = { componentes: [{ produtoId: 'batata', quantidade: 1 }], utensilios: [{ insumoId: 'sacola', quantidade: 1 }] };
    const r = calcularBaixaCombo({ produto: combo, quantidade: 1, escolhasCombo: [{ produtoId: 'batata', escolhas: {} }], retrato: retrato(so) },
      produtos, insumos, new Map(), 'v', ctx());
    expect(r.movimentos).toHaveLength(2);
    expect(r.avisos).toEqual([{ tipo: 'estoque_negativo', insumoId: 'batata-pct' }, { tipo: 'estoque_negativo', insumoId: 'sacola' }]);
  });

  it('rejeita escolhas que não batem com a composição', () => {
    expect(() => calcularBaixaCombo({ produto: combo, quantidade: 1, escolhasCombo: escolhas.slice(0, 2), retrato: retrato() },
      produtos, insumos, new Map(), 'v', ctx())).toThrow();
    expect(() => calcularBaixaCombo({ produto: combo, quantidade: 1, escolhasCombo: escolhas, retrato: retrato(null) },
      produtos, insumos, new Map(), 'v', ctx())).toThrow();
  });
});

describe('daParaMontar', () => {
  const pronto = () => new Map([saldo('copo', 10), saldo('batata-pct', 5), saldo('sacola', 9)]);
  it('é o mínimo entre os insumos necessários', () => {
    // copo: 10 / 2 = 5; batata: 5 / 1 = 5; sacola: 9 / 2 = 4
    expect(daParaMontar(composicao, produtos, insumos, pronto())).toBe(4);
  });
  it('um componente zerado, negativo ou sem saldo dá 0', () => {
    const s = pronto();
    s.set('batata-pct', { insumoId: 'batata-pct', principal: -2, abertaMl: 0 });
    expect(daParaMontar(composicao, produtos, insumos, s)).toBe(0);
    s.delete('batata-pct');
    expect(daParaMontar(composicao, produtos, insumos, s)).toBe(0);
  });
  it('garrafa conta fechadas × volume + aberta', () => {
    const c: Combo = { componentes: [], utensilios: [{ insumoId: 'vodka', quantidade: 300 }] };
    expect(daParaMontar(c, produtos, insumos, new Map([saldo('vodka', 1, 250)]))).toBe(4); // 1250 / 300
  });
});

describe('gruposLeveN', () => {
  const regra: RegraLeveN = {
    id: 'r1', lojaId: 'L1', nome: '3 por 25', categorias: ['Cervejas'], produtos: [], n: 3, precoGrupoCentavos: 2500,
    acompanha: null, inicio: null, fim: null, ativa: true, atualizadoEm: '2026-01-01T00:00:00Z',
  };
  const cerveja = base({ id: 'c', categoria: 'Cervejas', precoCentavos: 1000 });
  const item = (qtd: number): ItemComanda => ({
    id: 'i', produtoId: 'c', quantidade: qtd, escolhas: {}, observacao: '', pessoaId: 'u', lancadoEm: T, escolhasCombo: null,
    retrato: retratoDe(cerveja, {}, null, new Map([['c', cerveja]]), T), cancelado: false, pagas: [], origemIds: [],
    reducoes: Array.from({ length: qtd }, () => []),
  });
  const comanda = (qtd: number): EstadoComanda => ({
    id: 'C1', mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u',
    fechadaNaSessao: null, nome: null, numeroNome: null, contaPedidaEm: null, clienteId: null, itens: [item(qtd)], pagamentos: [], final: null, descontos: [],
  });
  it('conta os grupos fechados por regra', () => {
    const conta = calcularConta(comanda(7), new Map([['c', cerveja]]), [regra]);
    expect(gruposLeveN(conta)).toEqual(new Map([['r1', 2]]));
  });
  it('sem grupo fechado, mapa vazio', () => {
    expect(gruposLeveN(calcularConta(comanda(2), new Map([['c', cerveja]]), [regra])).size).toBe(0);
  });
});

describe('daParaMontar: insumo indisponível como na baixa', () => {
  const c: Combo = { componentes: [], utensilios: [{ insumoId: 'x', quantidade: 1 }] };
  const com = (i: Insumo) => daParaMontar(c, produtos, new Map([[i.id, i]]), new Map([saldo('x', 10, 500)]));
  it('inativo, garrafa sem volume e saldo exatamente 0 dão 0', () => {
    expect(com(ins('x'))).toBe(10);
    expect(com(ins('x', { ativo: false }))).toBe(0);
    expect(com(ins('x', { tipo: 'garrafa', volumeMl: null }))).toBe(0);
    expect(com(ins('x', { tipo: 'garrafa', volumeMl: 0 }))).toBe(0);
    expect(daParaMontar(c, produtos, new Map([['x', ins('x')]]), new Map([saldo('x', 0)]))).toBe(0);
  });
});
