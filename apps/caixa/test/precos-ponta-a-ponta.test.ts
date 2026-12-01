// Preços e promoções de ponta a ponta: combo (copão + batata), regra "Cervejas 3 por R$ 25" com acompanha, promoção numa lata,
// garçom lançando pelo celular (HTTP), desconto de 10% acima do limite com PIN de gerente, pagamento por itens e fechamento.
// Banco SQLite real em arquivo, servidor real em porta 0, cardápio real. Todo valor esperado sai dos preços do cardápio e das
// entradas do teste (a conta de cada um está no comentário).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Insumo, Produto, RegraLeveN } from '@origem/core';
import { driverNodeSqlite, migrar, salvarMesa, type SqlDriver } from '@origem/db';
import { criarApi, semearCardapio, type ApiCaixa } from '../src/main/api';
import { iniciarServidor, type ServidorLoja } from '../src/main/servidor';
import { semearPessoas } from './fixtures/pessoas';

const LOJA = 'origem';
const AGORA = '2026-12-01T20:00:00.000Z';
const cardapio = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'dados', 'cardapio-origem.json'), 'utf8')) as Produto[];
const achar = (nome: string): Produto => {
  const p = cardapio.find((x) => x.nome === nome);
  if (!p) throw new Error(`Produto ${nome} não está no cardápio`);
  return p;
};

// ---- entradas do teste (não são resultados esperados) ----
const TROCO_INICIAL_CENTAVOS = 5000;
const ESTOQUE_INICIAL = 100; // de cada insumo (a batata em gramas: 100 × 1000)
const LIMITE_DESCONTO_PERCENTUAL = 5;
const DESCONTO_PERCENTUAL = 10;
const N_LEVE = 3;
const PRECO_GRUPO_CENTAVOS = 2500;
const PRECO_COMBO_CENTAVOS = 3500;
const ACRESCIMO_GELO_COCO_CENTAVOS = 150;
const PRECO_PROMO_LATA_CENTAVOS = 300; // a lata custa 400 no cardápio
const QTD_LATAS = 2;
const GRAMAS_BATATA = 500; // "Batata Frita (500g)"
const FUTURO = '2099-01-01T00:00:00.000Z';
const PASSADO = '2020-01-01T00:00:00.000Z';

const insumo = (id: string, unidade: Insumo['unidade'] = 'un'): Insumo => ({
  id, lojaId: LOJA, nome: id, unidade, tipo: 'simples', volumeMl: null, embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
});

// 4 cervejas de preços diferentes; cada uma baixa 1 insumo próprio
const CERVEJAS = ['Amstel long neck 355ml', 'Amstel ultra long neck', 'Amstel ultra lata 269ml', 'Amstel 350ml'].map(achar);
const LATA = achar('Brahma duplo malte 269 ml');
const COPAO = achar('Copao GIN');
const BATATA = achar('Batata Frita (500g)');
const COPO = achar('Copo 700ml'); // o acompanha do Leve N
const ID_COMBO = 'combo-copao-batata';

let pasta: string;
let db: SqlDriver;
let srv: ServidorLoja;
let base: string;
let api: ApiCaixa;

beforeAll(async () => {
  pasta = mkdtempSync(join(tmpdir(), 'origem-precos-pap-'));
  db = driverNodeSqlite(join(pasta, 'origem.db'));
  migrar(db);
  semearCardapio(db, cardapio, LOJA);
  semearPessoas(db);
  srv = await iniciarServidor({ db, lojaId: LOJA, porta: 0, pastaGarcom: join(pasta, 'sem-garcom'), host: '127.0.0.1', aoMudar: () => {} });
  base = `http://127.0.0.1:${new URL(srv.endereco).port}`;
  api = criarApi(db, { lojaId: LOJA, aparelho: 'caixa-pc' });
});
afterAll(async () => {
  await srv.parar();
  db.close();
  rmSync(pasta, { recursive: true, force: true });
});

async function chamar(metodo: string, caminho: string, corpo?: unknown, cab: Record<string, string> = {}) {
  const r = await fetch(base + caminho, {
    method: metodo, headers: { 'content-type': 'application/json', ...cab }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, json: (await r.json()) as any };
}
const saldo = async (id: string) => (await api.saldos([id]))[0]?.principal ?? 0;

describe('preços e promoções de ponta a ponta', () => {
  it('combo, Leve 3 por R$ 25 com acompanha e promoção: lança no celular, desconta com PIN, paga por itens, fecha e a conta não muda', async () => {
    // ---- caixa (gerente): insumos, fichas, combo, regra, promoção e limite de desconto ----
    await api.entrarOperador('9999');
    const insumos = [
      ...CERVEJAS.map((c) => `un-${c.id}`), `un-${LATA.id}`, 'gin', 'gelo-coco', 'sacola', 'copo',
    ].map((id) => insumo(id));
    insumos.push(insumo('batata', 'g'));
    for (const i of insumos) {
      await api.salvarInsumo(i);
      await api.registrarEntrada({ insumoId: i.id, embalagem: null, quantidade: i.id === 'batata' ? ESTOQUE_INICIAL * 1000 : ESTOQUE_INICIAL, custoTotalCentavos: 1000 });
    }
    for (const c of [...CERVEJAS, LATA]) {
      await api.salvarProduto({ ...c, ficha: { fixos: [{ insumoId: `un-${c.id}`, quantidade: 1 }], grupos: [] } });
    }
    await api.salvarProduto({ ...BATATA, ficha: { fixos: [{ insumoId: 'batata', quantidade: GRAMAS_BATATA }], grupos: [] } });
    await api.salvarProduto({ ...COPO, ficha: { fixos: [{ insumoId: 'copo', quantidade: 1 }], grupos: [] } });
    // copão: 1 dose de gin; o gelo de coco gasta 1 insumo e cobra acréscimo
    const grupoGelo = COPAO.ficha.grupos.find((g) => g.nome === 'GELO DE SABOR')!;
    const gelo = grupoGelo.opcoes.find((o) => o.nome === 'GELO DE COCO')!;
    await api.salvarProduto({
      ...COPAO,
      ficha: {
        fixos: [{ insumoId: 'gin', quantidade: 1 }],
        grupos: COPAO.ficha.grupos.map((g) => g.id !== grupoGelo.id ? g : {
          ...g, opcoes: g.opcoes.map((o) => o.id !== gelo.id ? o : { ...o, componentes: [{ insumoId: 'gelo-coco', quantidade: 1 }], acrescimoCentavos: ACRESCIMO_GELO_COCO_CENTAVOS }),
        }),
      },
    });
    const combo: Produto = {
      ...COPAO, id: ID_COMBO, nome: 'Copão com batata', categoria: 'Combos e kits', precoCentavos: PRECO_COMBO_CENTAVOS, codigo: null, faixasPreco: [],
      ficha: { fixos: [], grupos: [] }, promocao: null, atualizadoEm: AGORA,
      combo: { componentes: [{ produtoId: COPAO.id, quantidade: 1 }, { produtoId: BATATA.id, quantidade: 1 }], utensilios: [{ insumoId: 'sacola', quantidade: 1 }] },
    };
    await api.salvarProduto(combo);
    const regra: RegraLeveN = {
      id: 'regra-cervejas', lojaId: LOJA, nome: 'Cervejas 3 por R$ 25', categorias: [], produtos: CERVEJAS.map((c) => c.id), n: N_LEVE,
      precoGrupoCentavos: PRECO_GRUPO_CENTAVOS, acompanha: { produtoId: COPO.id, quantidade: 1 }, inicio: null, fim: null, ativa: true, atualizadoEm: AGORA,
    };
    await api.salvarRegraLeveN(regra);
    await api.salvarProduto({ ...(await api.buscarProduto(LATA.id))!, promocao: { precoCentavos: PRECO_PROMO_LATA_CENTAVOS, inicio: PASSADO, fim: FUTURO } });
    await api.salvarConfigLoja({ descontoMaximoPercentual: LIMITE_DESCONTO_PERCENTUAL });
    expect(await api.daParaMontar(ID_COMBO)).toBe(ESTOQUE_INICIAL); // copão (gin 100) e batata (100000 g ÷ 500 = 200): manda o gin = 100

    // ---- caixa abre; aprova o celular; a Ana (garçom) entra ----
    salvarMesa(db, { id: 'mesa-9', lojaId: LOJA, numero: 9, nome: null, ativo: true, atualizadoEm: AGORA });
    await api.executarComandoCaixa({ tipo: 'abrir_caixa', sessaoId: 'sessao-1', trocoCentavos: TROCO_INICIAL_CENTAVOS });
    const pedido = await chamar('POST', '/api/aparelho', { nome: 'Celular da Ana' });
    await api.aprovarAparelho(pedido.json.aparelhoId, 'Celular da Ana');
    const entrada = await chamar('POST', '/api/entrar', { pin: '1234' }, { 'x-aparelho': `${pedido.json.aparelhoId}:${pedido.json.token}` });
    const cel = { 'x-aparelho': `${pedido.json.aparelhoId}:${pedido.json.token}`, authorization: `Bearer ${entrada.json.sessaoToken}` };
    const comando = (c: unknown) => chamar('POST', '/api/comando', { comando: c }, cel);
    const dados = await chamar('GET', '/api/dados', undefined, cel);
    expect(dados.json.regras).toMatchObject([{ id: regra.id, n: N_LEVE, precoGrupoCentavos: PRECO_GRUPO_CENTAVOS }]);

    // ---- celular: abre a mesa e lança 4 cervejas, 1 combo com escolhas e 2 latas em promoção ----
    expect((await comando({ tipo: 'abrir', comandaId: 'c-mesa9', mesaId: 'mesa-9', cartao: null })).status).toBe(200);
    const lancado = await comando({
      tipo: 'lancar', comandaId: 'c-mesa9', loteId: 'lote-1',
      itens: [
        ...CERVEJAS.map((c, k) => ({ id: `i-cerveja-${k}`, produtoId: c.id, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null })),
        {
          id: 'i-combo', produtoId: ID_COMBO, quantidade: 1, escolhas: {}, observacao: '',
          escolhasCombo: [{ produtoId: COPAO.id, escolhas: { [grupoGelo.id]: [gelo.id] } }, { produtoId: BATATA.id, escolhas: {} }],
        },
        { id: 'i-latas', produtoId: LATA.id, quantidade: QTD_LATAS, escolhas: {}, observacao: '', escolhasCombo: null },
      ],
    });
    expect(lancado.status).toBe(200);

    // ---- valores esperados, derivados das entradas ----
    const precos = CERVEJAS.map((c) => c.precoCentavos).sort((a, b) => b - a); // 1200, 800, 600, 500
    const grupo = precos.slice(0, N_LEVE); // as 3 mais caras entram no grupo
    const somaGrupoAvulso = grupo.reduce((t, p) => t + p, 0); // 1200 + 800 + 600 = 2600 (R$ 25 economiza 100)
    expect(PRECO_GRUPO_CENTAVOS).toBeLessThan(somaGrupoAvulso);
    const sobra = precos[N_LEVE]!; // a 4ª cerveja (500) sai no preço normal
    // o preço do grupo se reparte proporcional ao preço cheio, centavos que sobram na última
    const partes = grupo.map((p) => Math.floor((PRECO_GRUPO_CENTAVOS * p) / somaGrupoAvulso));
    partes[N_LEVE - 1] = PRECO_GRUPO_CENTAVOS - partes.slice(0, N_LEVE - 1).reduce((t, p) => t + p, 0);
    const totalCervejas = PRECO_GRUPO_CENTAVOS + sobra; // 2500 + 500 = 3000
    const totalCombo = PRECO_COMBO_CENTAVOS + ACRESCIMO_GELO_COCO_CENTAVOS; // 3500 + 150 = 3650 (o acréscimo cobra por cima)
    const totalLatas = QTD_LATAS * PRECO_PROMO_LATA_CENTAVOS; // 2 × 300 = 600
    const totalBruto = totalCervejas + totalCombo + totalLatas; // 3000 + 3650 + 600 = 7250

    // ---- a conta aberta: regra por linha ----
    const conta = await api.contaDe('c-mesa9');
    expect(conta.totalCentavos).toBe(totalBruto);
    const linha = (itemId: string) => conta.linhas.find((l) => l.itemId === itemId)!;
    const porPreco = new Map(CERVEJAS.map((c, k) => [c.precoCentavos, `i-cerveja-${k}`]));
    grupo.forEach((p, k) => {
      expect(linha(porPreco.get(p)!).unidades).toMatchObject([{ precoCentavos: partes[k], regra: `Leve N: ${regra.nome}` }]);
    });
    expect(linha(porPreco.get(sobra)!).unidades).toMatchObject([{ precoCentavos: sobra, regra: 'Normal' }]);
    expect(linha('i-latas').unidades.map((u) => [u.precoCentavos, u.regra])).toEqual(Array(QTD_LATAS).fill([PRECO_PROMO_LATA_CENTAVOS, 'Promoção']));
    expect(linha('i-combo').totalAbertoCentavos).toBe(totalCombo);

    // ---- estoque: cada cerveja e lata −1; copão −1 gin e −1 gelo de coco; batata −500 g; sacola −1; 1 grupo fechado → 1 copo ----
    const gruposFechados = 1;
    const consumo: Record<string, number> = {
      ...Object.fromEntries(CERVEJAS.map((c) => [`un-${c.id}`, 1])), [`un-${LATA.id}`]: QTD_LATAS,
      gin: 1, 'gelo-coco': 1, batata: GRAMAS_BATATA, sacola: 1, copo: gruposFechados * regra.acompanha!.quantidade,
    };
    const conferirEstoque = async (consumido: Record<string, number>) => {
      for (const i of insumos) {
        const inicial = i.id === 'batata' ? ESTOQUE_INICIAL * 1000 : ESTOQUE_INICIAL;
        expect(await saldo(i.id), i.id).toBe(inicial - (consumido[i.id] ?? 0));
      }
    };
    await conferirEstoque(consumo);

    // ---- editar promoção, preço do combo e a regra depois não muda o que já foi lançado (retrato); a regra é lida ao vivo ----
    await api.salvarProduto({ ...(await api.buscarProduto(LATA.id))!, promocao: { precoCentavos: 100, inicio: PASSADO, fim: FUTURO } });
    await api.salvarProduto({ ...(await api.buscarProduto(ID_COMBO))!, precoCentavos: 9900 });
    const depoisDeEditar = await api.contaDe('c-mesa9');
    expect(linha('i-latas').unidades.length).toBe(QTD_LATAS);
    expect(depoisDeEditar.linhas.find((l) => l.itemId === 'i-latas')!.totalAbertoCentavos).toBe(totalLatas);
    expect(depoisDeEditar.linhas.find((l) => l.itemId === 'i-combo')!.totalAbertoCentavos).toBe(totalCombo);
    expect(depoisDeEditar.totalCentavos).toBe(totalBruto);

    // ---- caixa (Ana, sem ser gerente): 10% está acima do limite de 5% → pede o PIN do gerente ----
    await api.entrarOperador('1234');
    const centavosDesconto = Math.floor((totalBruto * DESCONTO_PERCENTUAL) / 100); // 7250 × 10% = 725
    expect(centavosDesconto * 100).toBeGreaterThan(LIMITE_DESCONTO_PERCENTUAL * totalBruto);
    const desconto = {
      tipo: 'aplicar_desconto', comandaId: 'c-mesa9', descontoId: 'desc-1', alvo: 'conta', itemId: null, modo: 'percentual',
      valor: DESCONTO_PERCENTUAL, motivo: 'Cliente antigo',
    } as const;
    await expect(api.executarComando(desconto)).rejects.toThrow('Precisa do PIN de um gerente');
    await expect(api.executarComando(desconto, '0000')).rejects.toThrow(/PIN|gerente/);
    expect((await api.contaDe('c-mesa9')).descontoCentavos).toBe(0);
    await api.executarComando(desconto, '9999');
    const comDesconto = await api.contaDe('c-mesa9');
    const totalLiquido = totalBruto - centavosDesconto; // 7250 − 725 = 6525
    expect(comDesconto.descontoCentavos).toBe(centavosDesconto);
    expect(comDesconto.totalCentavos).toBe(totalLiquido);
    // a regra de cada linha continua a mesma depois do desconto
    expect(comDesconto.linhas.find((l) => l.itemId === 'i-latas')!.unidades.every((u) => u.regra === 'Promoção')).toBe(true);
    const liquidoDe = (itemIds: string[]) => comDesconto.linhas.filter((l) => itemIds.includes(l.itemId))
      .reduce((t, l) => t + l.unidades.reduce((u, x) => u + x.precoCentavos - x.reducaoCentavos, 0), 0);
    const idsCervejas = CERVEJAS.map((_, k) => `i-cerveja-${k}`);
    expect(liquidoDe(idsCervejas) + liquidoDe(['i-combo']) + liquidoDe(['i-latas'])).toBe(totalLiquido);

    // ---- paga por itens: combo e latas no pix, cervejas em dinheiro; o desconto vem junto em cada unidade ----
    const pagar = async (pagamentoId: string, forma: 'pix' | 'dinheiro', itemIds: string[]) => {
      const valorCentavos = liquidoDe(itemIds);
      await api.executarComando({
        tipo: 'pagar', comandaId: 'c-mesa9', pagamentoId, forma, valorCentavos, recebidoCentavos: forma === 'dinheiro' ? valorCentavos : null,
        itens: itemIds.map((itemId) => ({ itemId, quantidade: comDesconto.linhas.find((l) => l.itemId === itemId)!.quantidadeAberta })),
      });
      return valorCentavos;
    };
    const pagoPix = await pagar('pg-pix', 'pix', ['i-combo', 'i-latas']);
    const pagoDinheiro = await pagar('pg-din', 'dinheiro', idsCervejas);
    expect(pagoPix + pagoDinheiro).toBe(totalLiquido);
    const quitada = await api.contaDe('c-mesa9');
    expect(quitada).toMatchObject({ totalCentavos: totalLiquido, pagoCentavos: totalLiquido, restanteCentavos: 0 });
    await api.executarComando({ tipo: 'fechar', comandaId: 'c-mesa9' });
    expect((await api.lerComanda('c-mesa9'))!.situacao).toBe('fechada');

    // ---- conta fechada = valores gravados; mudar promoção, preço e regra depois não mexe nela ----
    const fechada = await api.contaDe('c-mesa9');
    expect(fechada).toMatchObject({ totalCentavos: totalLiquido, descontoCentavos: centavosDesconto });
    await api.entrarOperador('9999');
    await api.salvarProduto({ ...(await api.buscarProduto(LATA.id))!, precoCentavos: 5000, promocao: null });
    await api.salvarRegraLeveN({ ...regra, n: 2, precoGrupoCentavos: 100, ativa: false, atualizadoEm: '2026-12-02T00:00:00.000Z' });
    expect(await api.contaDe('c-mesa9')).toEqual(fechada);

    // ---- estoque depois de fechar: o mesmo (o acompanha do grupo pago continua baixado) ----
    await conferirEstoque(consumo);

    // ---- fecha o caixa: dinheiro esperado = troco + cervejas pagas em dinheiro; pix à parte ----
    const esperado = TROCO_INICIAL_CENTAVOS + pagoDinheiro;
    const encerrado = await api.executarComandoCaixa({ tipo: 'fechar_caixa', contadoDinheiroCentavos: esperado });
    expect(encerrado.resumo).toMatchObject({ fechada: true, esperadoDinheiroCentavos: esperado, diferencaCentavos: 0 });
    expect(encerrado.resumo.porForma).toMatchObject({ pix: pagoPix, dinheiro: pagoDinheiro });
  });
});
