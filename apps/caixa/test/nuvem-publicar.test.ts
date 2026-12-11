import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Insumo, Pessoa, Produto } from '@origem/core';
import {
  configurarMinhaLoja, definirVisibilidade, driverNodeSqlite, migrar, registrarFotoTrocada, repo, salvarMesa, tokensDasMesas, type SqlDriver,
} from '@origem/db';
import { montarPublicacao, NOME_DA_LOJA_ONLINE, produtosComFoto, textoDoHorario } from '../src/main/nuvem/publicar';

const AGORA = '2026-12-09T20:00:00.000Z'; // quarta 17:00 em São Paulo
const insumo = (over: Partial<Insumo>): Insumo => ({
  id: 'cerveja', lojaId: 'L1', nome: 'Cerveja', unidade: 'un', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA, ...over,
});
const produto = (over: Partial<Produto>): Produto => ({
  id: 'p-cerveja', lojaId: 'L1', nome: 'Cerveja', categoria: 'Bar', precoCentavos: 800, codigo: '7891', faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'cerveja', quantidade: 1 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA, ...over,
});
const pessoa: Pessoa = { id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: true, ativo: true, atualizadoEm: AGORA };
const caixa: Autor = { pessoa, gerente: pessoa, origem: 'caixa', aparelho: 'caixa-1' };
let n = 0;
const ctx = () => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });

let db: SqlDriver;
const montar = () => montarPublicacao(db, 'L1', AGORA);
const ids = () => montar().cardapio.departamentos.flatMap((d) => d.categorias.flatMap((c) => c.produtos.map((p) => p.id))).sort();

beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, insumo({}));
  repo.salvarInsumo(db, insumo({ id: 'batata', nome: 'Batata', unidade: 'g' }));
  repo.inserirMovimentos(db, [
    { id: 'm1', lojaId: 'L1', insumoId: 'cerveja', parte: 'principal', quantidade: 4242, tipo: 'entrada', custoUnitarioCentavos: 7777, custoTotalCentavos: 7777 * 4242, referencia: 't', aparelho: 'c', criadoEm: AGORA },
    // batata: entrou e acabou (esgotada)
    { id: 'm2', lojaId: 'L1', insumoId: 'batata', parte: 'principal', quantidade: 100, tipo: 'entrada', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA },
    { id: 'm3', lojaId: 'L1', insumoId: 'batata', parte: 'principal', quantidade: -100, tipo: 'perda', custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA },
  ]);
  repo.salvarProduto(db, produto({}));
  repo.salvarProduto(db, produto({
    id: 'p-batata', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000, codigo: null,
    ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] },
    promocao: { precoCentavos: 2500, inicio: '2026-12-09T00:00:00Z', fim: '2026-12-10T00:00:00Z' },
  }));
  repo.salvarProduto(db, produto({ id: 'p-suco', nome: 'Suco', categoria: 'Bar', precoCentavos: 900, codigo: null, ficha: { fixos: [], grupos: [] } }));
});

describe('o endereço para retirada', () => {
  it('vai em loja.endereco: vazio sem configurar, o texto salvo depois', () => {
    expect(montar().loja.endereco).toBe('');
    configurarMinhaLoja(db, { configId: 'ce', parcial: { online: { enderecoRetirada: 'Rua das Flores, 10 · Centro' } } }, caixa, ctx());
    expect(montar().loja.endereco).toBe('Rua das Flores, 10 · Centro');
  });
});

describe('o cardápio publicado', () => {
  it('só os produtos ligados no online (o balcão não conta)', () => {
    definirVisibilidade(db, { visId: 'v1', produtoId: 'p-suco', online: false }, caixa, ctx());
    definirVisibilidade(db, { visId: 'v2', produtoId: 'p-cerveja', balcao: false }, caixa, ctx());
    expect(ids()).toEqual(['p-batata', 'p-cerveja']);
    expect(Object.keys(montar().precos).sort()).toEqual(['p-batata', 'p-cerveja']);
  });

  it('preço unitário com a promoção que vale agora', () => {
    expect(montar().precos).toEqual({ 'p-batata': 2500, 'p-cerveja': 800, 'p-suco': 900 });
  });

  it('segue o "Mostrar esgotados" do online: ligado lista e marca, desligado tira', () => {
    // batata sem estoque: esgotada
    configurarMinhaLoja(db, { configId: 'c1', parcial: { online: { mostrarEsgotados: true }, balcao: { mostrarEsgotados: false } } }, caixa, ctx());
    expect(ids()).toEqual(['p-batata', 'p-cerveja', 'p-suco']);
    expect(montar().esgotados).toEqual(['p-batata']);
    configurarMinhaLoja(db, { configId: 'c2', parcial: { online: { mostrarEsgotados: false }, balcao: { mostrarEsgotados: true } } }, caixa, ctx());
    expect(ids()).toEqual(['p-cerveja', 'p-suco']);
    expect(montar().esgotados).toEqual([]);
    expect(montar().precos['p-batata']).toBeUndefined();
  });

  it('a entrega, o pedido mínimo, a retirada com a loja ligada, o nome e o horário', () => {
    const entrega = {
      modo: 'faixa' as const, faixas: [{ ateKm: 3, taxaCentavos: 500 }], fixaCentavos: 0, porKmCentavos: 0, mostrarNaLojaOnline: true,
      raioKm: 3, pino: { lat: -23.5, lng: -46.6 }, taxaDefinida: true,
    };
    expect(montar().retirada).toBe(false);
    configurarMinhaLoja(db, {
      configId: 'c3', parcial: { lojaOnlineLigada: true, online: { pedidoMinimoCentavos: 2000, entrega } },
    }, caixa, ctx());
    const d = montar();
    expect(d.entrega).toEqual(entrega);
    expect(d.pedidoMinimoCentavos).toBe(2000);
    expect(d.retirada).toBe(true);
    expect(d.loja.nome).toBe(NOME_DA_LOJA_ONLINE);
    expect(NOME_DA_LOJA_ONLINE).toBe('Origem Porções');
    expect(d.horarioTexto).toBe('Todos os dias, 24 horas');
    expect(d).toMatchObject({ fechaAs: null, abreEm: null });
    expect(d.tema).toMatchObject({ logos: { claro: null, escuro: null } });
    expect(d.tema?.variaveis.claro).toBeTypeOf('object');
  });

  it('fechaAs e abreEm pelo horário do balcão no fuso da loja (quarta 17:00)', () => {
    const dia = (inicio: string, fim: string) => ({ modo: 'horario' as const, inicio, fim });
    const semana = (d: ReturnType<typeof dia>) => ({ 0: d, 1: d, 2: d, 3: d, 4: d, 5: d, 6: d });
    configurarMinhaLoja(db, { configId: 'h1', parcial: { balcao: { horario: semana(dia('16:00', '23:30')) } } }, caixa, ctx());
    expect(montar()).toMatchObject({ fechaAs: '23:30', abreEm: null });
    configurarMinhaLoja(db, { configId: 'h2', parcial: { balcao: { horario: semana(dia('18:00', '02:00')) } } }, caixa, ctx());
    expect(montar()).toMatchObject({ fechaAs: null, abreEm: 'hoje às 18:00' });
  });

  it('não leva custo, estoque, Wi-Fi nem os tokens das mesas', () => {
    configurarMinhaLoja(db, { configId: 'w', parcial: { balcao: { wifi: { rede: 'RedeSecreta', senha: 'SenhaDoWifi' } } } }, caixa, ctx());
    salvarMesa(db, { id: 'm4', lojaId: 'L1', numero: 4, nome: null, ativo: true, atualizadoEm: AGORA });
    const tokens = [...tokensDasMesas(db, 'L1', ctx()).values()];
    expect(tokens.length).toBe(1);
    const json = JSON.stringify(montar());
    expect(json).not.toMatch(/7777|4242|custo|saldo|estoque|RedeSecreta|SenhaDoWifi|wifi/i);
    for (const t of tokens) expect(json).not.toContain(t);
  });

  it('as fotos: quem tem foto no cardápio', () => {
    registrarFotoTrocada(db, { fotoId: 'f1', produtoId: 'p-suco', removida: false }, caixa, ctx());
    expect(produtosComFoto(montar().cardapio)).toEqual(['p-suco']);
    expect(montar().fotos).toEqual({});
  });
});

describe('textoDoHorario', () => {
  it('junta os dias iguais', () => {
    const h = { 0: { modo: 'fechado', inicio: '08:00', fim: '18:00' } } as const;
    const base = { modo: 'horario', inicio: '18:00', fim: '02:00' } as const;
    expect(textoDoHorario({ ...h, 1: base, 2: base, 3: base, 4: base, 5: base, 6: { modo: 'dia_todo', inicio: '', fim: '' } }))
      .toBe('Dom fechado · Seg a Sex 18h às 02h · Sáb 24 horas');
  });
});
