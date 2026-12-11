import { describe, expect, it } from 'vitest';
import {
  caminhoDoTipo, decidir, derivarPedidos, FLUXO_PADRAO, fluxoValido, normalizarFluxo, numeroDoCodigo, proximoStatus, rotuloDoStatus, tipoDeVenda, vaiParaCozinha,
} from '../src';
import type { Autor, Comando, EstadoComanda, Evento, ItemLancado, Pessoa, Situacao } from '../src';
import type { Contexto, Produto } from '../src/tipos';

const pessoa: Pessoa = { id: 'u1', lojaId: 'L1', nome: 'u1', gerente: false, ativo: true, atualizadoEm: '' };
const caixa: Autor = { pessoa, gerente: null, origem: 'caixa', aparelho: 'pc' };
const celular: Autor = { ...caixa, origem: 'celular', aparelho: 'cel' };
let n = 0;
const ctx = (): Contexto => ({ lojaId: 'L1', aparelho: 'pc', agora: '2026-12-03T20:00:00Z', novoId: () => `ev${++n}` });

const prod = (id: string, categoria: string, extra: Partial<Produto> = {}): Produto => ({
  id, lojaId: 'L1', nome: id, categoria, precoCentavos: 1000, codigo: null, faixasPreco: [], ficha: { fixos: [], grupos: [] },
  combo: null, promocao: null, ativo: true, atualizadoEm: '', ...extra,
});
const batata = prod('batata', 'Porções');
const cerveja = prod('cerveja', 'Bar');
const comboPetisco = prod('combo', 'Combos', { combo: { componentes: [{ produtoId: 'batata', quantidade: 1 }, { produtoId: 'cerveja', quantidade: 1 }], utensilios: [] } });
const produtos = new Map([[batata.id, batata], [cerveja.id, cerveja], [comboPetisco.id, comboPetisco]]);
const cozinha = new Set(['Porções']);

const comanda = (id: string, extra: Partial<EstadoComanda> = {}): EstadoComanda => ({
  id, mesaId: null, cartao: 1, balcao: false, situacao: 'aberta', abertaEm: '', abertaPor: 'u1', fechadaNaSessao: null, nome: null,
  numeroNome: null, contaPedidaEm: null, clienteId: null, itens: [], pagamentos: [], final: null, descontos: [], ...extra,
});
const situacao = (extra: Partial<Situacao> = {}): Situacao => ({
  comandas: new Map([['C1', comanda('C1')]]), abertasPorCartao: new Map(), mesas: new Map(), produtos, sessaoAberta: 'S1',
  itensImpressos: new Set(), itensExistentes: new Set(), regras: [], descontoMaximoPercentual: 0, ...extra,
});
const lancar = (itens: { id: string; produtoId: string }[]): Comando => ({
  tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens: itens.map((i) => ({ ...i, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null })),
});
const erro = (fn: () => unknown): string => {
  try { fn(); } catch (e) { return (e as Error).message; }
  throw new Error('não lançou');
};

describe('caminho e próximo status', () => {
  it('padrão: Mesa e Comanda passam por preparo e entrega; Balcão pula Em entrega', () => {
    expect(caminhoDoTipo(FLUXO_PADRAO, 'mesa')).toEqual(['novo', 'em_preparo', 'em_entrega', 'finalizado']);
    expect(caminhoDoTipo(FLUXO_PADRAO, 'comanda')).toEqual(['novo', 'em_preparo', 'em_entrega', 'finalizado']);
    expect(caminhoDoTipo(FLUXO_PADRAO, 'balcao')).toEqual(['novo', 'em_preparo', 'finalizado']);
  });
  it('avança pelo caminho do tipo; no último e no cancelado não há próximo', () => {
    expect(proximoStatus(FLUXO_PADRAO, 'balcao', 'novo')).toBe('em_preparo');
    expect(proximoStatus(FLUXO_PADRAO, 'balcao', 'em_preparo')).toBe('finalizado');
    expect(proximoStatus(FLUXO_PADRAO, 'mesa', 'em_preparo')).toBe('em_entrega');
    expect(proximoStatus(FLUXO_PADRAO, 'mesa', 'em_entrega')).toBe('finalizado');
    expect(proximoStatus(FLUXO_PADRAO, 'mesa', 'finalizado')).toBeNull();
    expect(proximoStatus(FLUXO_PADRAO, 'mesa', 'cancelado')).toBeNull();
  });
  it('sem preparo nem entrega vai direto de Novo para Finalizado; status fora do caminho segue para o próximo', () => {
    const f = { ...FLUXO_PADRAO, comanda: { preparo: false, entrega: false } };
    expect(proximoStatus(f, 'comanda', 'novo')).toBe('finalizado');
    expect(proximoStatus(FLUXO_PADRAO, 'balcao', 'em_entrega')).toBe('finalizado');
  });
  it('normalizar completa com o padrão; validar exige as duas chaves booleanas de cada tipo', () => {
    expect(normalizarFluxo(null)).toEqual(FLUXO_PADRAO);
    expect(normalizarFluxo({ balcao: { entrega: true } })).toEqual({ ...FLUXO_PADRAO, balcao: { preparo: true, entrega: true } });
    expect(fluxoValido(FLUXO_PADRAO)).toBe(true);
    expect(fluxoValido({ ...FLUXO_PADRAO, mesa: { preparo: 'sim', entrega: true } })).toBe(false);
    expect(fluxoValido({ mesa: FLUXO_PADRAO.mesa })).toBe(false);
  });
});

describe('numeroDoCodigo', () => {
  it('aceita qualquer quantidade de dígitos, com zeros à esquerda', () => {
    expect(numeroDoCodigo('000123')).toBe(123);
    expect(numeroDoCodigo('1234567')).toBe(1234567);
    expect(numeroDoCodigo(' 42\n')).toBe(42);
    expect(numeroDoCodigo('12a')).toBeNull();
    expect(numeroDoCodigo('')).toBeNull();
  });
});

describe('lançar numera o pedido da cozinha', () => {
  it('com item da cozinha ganha o próximo número; só bebida, sem número', () => {
    const s = situacao({ cozinha, maiorNumeroCozinha: 41 });
    const [e] = decidir(lancar([{ id: 'i1', produtoId: 'batata' }, { id: 'i2', produtoId: 'cerveja' }]), s, caixa, ctx());
    expect(e).toMatchObject({ tipo: 'itens_lancados', numeroCozinha: 42, itensPedido: ['i1'] });
    const [b] = decidir(lancar([{ id: 'i3', produtoId: 'cerveja' }]), s, caixa, ctx());
    expect(b).not.toHaveProperty('numeroCozinha');
    expect(b).not.toHaveProperty('itensPedido');
  });
  it('combo com componente da cozinha conta; sem categorias da cozinha, nunca numera', () => {
    const it1 = { id: 'i1', produtoId: 'combo', quantidade: 1, escolhas: {}, observacao: '',
      escolhasCombo: [{ produtoId: 'batata', escolhas: {} }, { produtoId: 'cerveja', escolhas: {} }] };
    const [e] = decidir({ tipo: 'lancar', comandaId: 'C1', loteId: 'L', itens: [it1] }, situacao({ cozinha }), caixa, ctx());
    expect(e).toMatchObject({ numeroCozinha: 1, itensPedido: ['i1'] });
    const [b] = decidir(lancar([{ id: 'i1', produtoId: 'batata' }]), situacao(), caixa, ctx());
    expect(b).not.toHaveProperty('numeroCozinha');
    expect(vaiParaCozinha({ produtoId: 'cerveja' }, produtos, cozinha)).toBe(false);
  });
});

describe('mudar_status_pedido', () => {
  const caminho = caminhoDoTipo(FLUXO_PADRAO, 'balcao');
  const pedidosDaComanda = new Map([['L', { numero: 7, cancelado: false, caminho }], ['X', { numero: 8, cancelado: true, caminho }]]);
  const cmd = (extra: Partial<Extract<Comando, { tipo: 'mudar_status_pedido' }>> = {}): Comando =>
    ({ tipo: 'mudar_status_pedido', comandaId: 'C1', loteId: 'L', status: 'em_preparo', ...extra });
  it('grava pedido_status na comanda do pedido', () => {
    const [e] = decidir(cmd(), situacao({ pedidosDaComanda }), caixa, ctx());
    expect(e).toMatchObject({ tipo: 'pedido_status', comandaId: 'C1', loteId: 'L', status: 'em_preparo' });
  });
  it('vale mesmo com a comanda fechada; volta de status também grava', () => {
    const s = situacao({ pedidosDaComanda, comandas: new Map([['C1', comanda('C1', { situacao: 'fechada' })]]) });
    expect(decidir(cmd({ status: 'novo' }), s, caixa, ctx())[0]).toMatchObject({ status: 'novo' });
  });
  it('recusa: celular, lote que não é pedido, cancelado, status inválido, comanda inexistente', () => {
    const s = situacao({ pedidosDaComanda });
    expect(erro(() => decidir(cmd(), s, celular, ctx()))).toBe('Só o caixa pode fazer isso');
    expect(erro(() => decidir(cmd({ loteId: 'Z' }), s, caixa, ctx()))).toBe('Pedido não encontrado');
    expect(erro(() => decidir(cmd({ loteId: 'X' }), s, caixa, ctx()))).toBe('Este pedido foi cancelado');
    expect(erro(() => decidir(cmd({ status: 'cancelado' as never }), s, caixa, ctx()))).toBe('Status inválido');
    expect(erro(() => decidir(cmd({ comandaId: 'C9' }), s, caixa, ctx()))).toBe('Comanda não encontrada');
  });
  it('status fora do caminho do tipo é recusado; Novo e Finalizado valem sempre', () => {
    const s = situacao({ pedidosDaComanda });
    expect(erro(() => decidir(cmd({ status: 'em_entrega' }), s, caixa, ctx()))).toBe('Este pedido não passa por Em entrega');
    expect(decidir(cmd({ status: 'finalizado' }), s, caixa, ctx())[0]).toMatchObject({ status: 'finalizado' });
    const direto = caminhoDoTipo({ ...FLUXO_PADRAO, balcao: { preparo: false, entrega: false } }, 'balcao');
    const s2 = situacao({ pedidosDaComanda: new Map([['L', { numero: 7, cancelado: false, caminho: direto }]]) });
    expect(erro(() => decidir(cmd({ status: 'em_preparo' }), s2, caixa, ctx()))).toBe('Este pedido não passa por Em preparo');
    expect(decidir(cmd({ status: 'novo' }), s2, caixa, ctx())[0]).toMatchObject({ status: 'novo' });
  });
});

describe('derivarPedidos', () => {
  const base = { lojaId: 'L1', sessaoId: 'S1', pessoaId: 'u1', aparelho: 'pc' };
  const item = (id: string, produtoId: string): ItemLancado => ({
    id, produtoId, quantidade: 1, escolhas: {}, observacao: '', escolhasCombo: null,
    retrato: { precoBaseCentavos: 1000, promocao: null, combo: null, acrescimoCentavos: 0 },
  });
  const ev = (id: string, comandaId: string, criadoEm: string, corpo: Record<string, unknown>): Evento =>
    ({ ...base, id, comandaId, criadoEm, ...corpo }) as Evento;
  const mesas = [{ id: 'M4', lojaId: 'L1', numero: 4, nome: 'Varanda', ativo: true, atualizadoEm: '' }];

  it('comanda online: tipo entrega/retirada, rótulo "Entrega · nome" e etiqueta online', () => {
    const online = (tipo: 'entrega' | 'retirada') => ({
      tipo, pedidoNuvemId: 'n1', numero: 1, telefone: '11987654321', endereco: null,
      pagamento: { forma: 'pix', trocoParaCentavos: null }, taxaCentavos: 0, de: '',
    });
    const eventos = (id: string, tipo: 'entrega' | 'retirada', nome: string): Evento[] => [
      ev(`${id}a`, id, '2026-12-03T20:00:00Z', { tipo: 'comanda_aberta', mesaId: null, cartao: null, nome, online: online(tipo) }),
      ev(`${id}b`, id, '2026-12-03T20:00:01Z', { tipo: 'itens_lancados', loteId: `${id}L`, pessoaId: 'cliente-online', itens: [item('i1', 'batata')], numeroCozinha: 1, itensPedido: ['i1'] }),
    ];
    const [e, r] = derivarPedidos([...eventos('C1', 'entrega', 'Ana'), ...eventos('C2', 'retirada', 'Beto')]);
    expect(e).toMatchObject({ tipo: 'entrega', label: 'Entrega · Ana', online: true });
    expect(r).toMatchObject({ tipo: 'retirada', label: 'Retirada · Beto', online: true });
  });

  it('a etiqueta online é da comanda: o lançamento do caixa numa comanda online também a leva', () => {
    const online = {
      tipo: 'entrega', pedidoNuvemId: 'n1', numero: 1, telefone: '11987654321', endereco: null,
      pagamento: { forma: 'pix', trocoParaCentavos: null }, taxaCentavos: 0, de: '',
    };
    const [doCliente, doCaixa] = derivarPedidos([
      ev('a', 'C1', '2026-12-03T20:00:00Z', { tipo: 'comanda_aberta', mesaId: null, cartao: null, nome: 'Ana', online }),
      ev('b', 'C1', '2026-12-03T20:00:01Z', { tipo: 'itens_lancados', loteId: 'L1', pessoaId: 'cliente-online', itens: [item('i1', 'batata')], numeroCozinha: 1, itensPedido: ['i1'] }),
      ev('c', 'C1', '2026-12-03T20:05:00Z', { tipo: 'itens_lancados', loteId: 'L2', pessoaId: 'g1', itens: [item('i2', 'batata')], numeroCozinha: 2, itensPedido: ['i2'] }),
    ]);
    expect(doCliente).toMatchObject({ online: true });
    expect(doCaixa).toMatchObject({ tipo: 'entrega', label: 'Entrega · Ana', online: true });
  });

  it('só os itens da cozinha; status pelo último evento; sem evento é Novo; antigo sem número fica de fora', () => {
    const evs = [
      ev('a', 'C1', 't0', { tipo: 'comanda_aberta', mesaId: 'M4', cartao: null }),
      ev('l0', 'C1', 't1', { tipo: 'itens_lancados', loteId: 'L0', itens: [item('i0', 'batata')] }),
      ev('l1', 'C1', 't2', { tipo: 'itens_lancados', loteId: 'L1', itens: [item('i1', 'batata'), item('i2', 'cerveja')], numeroCozinha: 1, itensPedido: ['i1'] }),
      ev('l2', 'C1', 't3', { tipo: 'itens_lancados', loteId: 'L2', itens: [item('i3', 'batata')], numeroCozinha: 2, itensPedido: ['i3'] }),
      ev('s1', 'C1', 't4', { tipo: 'pedido_status', loteId: 'L1', status: 'em_preparo' }),
      ev('s2', 'C1', 't5', { tipo: 'pedido_status', loteId: 'L1', status: 'em_entrega' }),
    ];
    const ps = derivarPedidos(evs, mesas);
    expect(ps.map((p) => [p.numero, p.loteId, p.tipo, p.label, p.status, p.statusEm, p.itens.map((i) => i.id)])).toEqual([
      [1, 'L1', 'mesa', 'Mesa 4', 'em_entrega', 't5', ['i1']],
      [2, 'L2', 'mesa', 'Mesa 4', 'novo', 't3', ['i3']],
    ]);
  });

  it('pedido do QR: balcão mostra "Balcão · nome" e leva qr; a mesa leva qr; o resto não', () => {
    const lote = (c: string) => ev(`l${c}`, c, 't1', { pessoaId: c === 'B2' ? 'u1' : 'cliente-qr', tipo: 'itens_lancados', loteId: `L${c}`, itens: [item(`i${c}`, 'batata')], numeroCozinha: 1, itensPedido: [`i${c}`] });
    const evs = [
      ev('a1', 'B1', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true, nome: 'João', numero: 12, qr: 'balcao', telefone: '11999998888' }), lote('B1'),
      ev('a2', 'M1', 't0', { tipo: 'comanda_aberta', mesaId: 'M4', cartao: null, qr: 'mesa' }), lote('M1'),
      ev('a3', 'B2', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true }), lote('B2'),
    ];
    const por = Object.fromEntries(derivarPedidos(evs, mesas).map((p) => [p.comandaId, p]));
    expect(por['B1']).toMatchObject({ tipo: 'balcao', label: 'Balcão · João', qr: 'balcao' });
    expect(por['M1']).toMatchObject({ tipo: 'mesa', label: 'Mesa 4', qr: 'mesa' });
    expect(por['B2']).toMatchObject({ label: 'Balcão' });
    expect(por['B2']).not.toHaveProperty('qr');
  });

  it('a etiqueta QR é do lote: lote do cliente em comanda do garçom leva; lote do garçom em comanda do QR não', () => {
    const lote = (c: string, pessoaId: string) => ({ ...ev(`l${c}${pessoaId}`, c, 't1', { tipo: 'itens_lancados', loteId: `L${c}${pessoaId}`, itens: [item(`i${c}${pessoaId}`, 'batata')], numeroCozinha: pessoaId === 'u1' ? 2 : 1, itensPedido: [`i${c}${pessoaId}`] }), pessoaId }) as Evento;
    const evs = [
      ev('a1', 'G1', 't0', { tipo: 'comanda_aberta', mesaId: 'M4', cartao: null }), lote('G1', 'u1'), lote('G1', 'cliente-qr'),
      ev('a2', 'Q1', 't0', { pessoaId: 'cliente-qr', tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true, nome: 'Ana', qr: 'balcao' }), lote('Q1', 'cliente-qr'), lote('Q1', 'u1'),
    ];
    const ps = derivarPedidos(evs, mesas);
    const de = (c: string, lotePessoa: string) => ps.find((p) => p.comandaId === c && p.loteId === `L${c}${lotePessoa}`)!;
    expect(de('G1', 'cliente-qr')).toMatchObject({ qr: 'mesa', label: 'Mesa 4' });
    expect(de('G1', 'u1')).not.toHaveProperty('qr');
    expect(de('Q1', 'cliente-qr')).toMatchObject({ qr: 'balcao', label: 'Balcão · Ana' });
    expect(de('Q1', 'u1')).not.toHaveProperty('qr');
  });

  it('cancelar todos os itens da cozinha → Cancelado; só um deles, não', () => {
    const evs = [
      ev('a', 'C1', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: 12 }),
      ev('l1', 'C1', 't1', { tipo: 'itens_lancados', loteId: 'L1', itens: [item('i1', 'batata'), item('i2', 'batata'), item('i3', 'cerveja')], numeroCozinha: 3, itensPedido: ['i1', 'i2'] }),
      ev('x1', 'C1', 't2', { tipo: 'item_cancelado', itemId: 'i1', motivo: 'x', gerenteId: null }),
    ];
    expect(derivarPedidos(evs)[0]).toMatchObject({ status: 'novo', label: 'Cartão 12', tipo: 'comanda' });
    const todos = [...evs, ev('x2', 'C1', 't3', { tipo: 'item_cancelado', itemId: 'i2', motivo: 'x', gerenteId: null })];
    expect(derivarPedidos(todos)[0]).toMatchObject({ status: 'cancelado', statusEm: 't3' });
  });

  it('comanda cancelada cancela o pedido; item transferido continua no pedido de origem', () => {
    const aberta = ev('a', 'C1', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: null, nome: 'Walter', numero: 24 });
    const lote = ev('l1', 'C1', 't1', { tipo: 'itens_lancados', loteId: 'L1', itens: [item('i1', 'batata')], numeroCozinha: 5, itensPedido: ['i1'] });
    const cancelada = ev('c', 'C1', 't2', { tipo: 'comanda_cancelada', motivo: 'x', gerenteId: 'g' });
    expect(derivarPedidos([aberta, lote, cancelada])[0]).toMatchObject({ status: 'cancelado', label: 'C: 24 Walter' });
    const transferido = ev('t', 'C1', 't2', { tipo: 'itens_transferidos', paraComandaId: 'C2', itens: [{ itemId: 'i1', quantidade: 1, novoItemId: 'i1b',
      item: { ...item('i1', 'batata'), pessoaId: 'u1', lancadoEm: 't1', origemIds: [], reducoes: [[]] } }] });
    const [p] = derivarPedidos([aberta, lote, transferido]);
    expect(p).toMatchObject({ numero: 5, comandaId: 'C1', status: 'novo' });
    expect(p!.itens.map((i) => i.id)).toEqual(['i1']);
  });

  it('o pedido são os itens gravados no lançamento, não os da configuração de hoje', () => {
    // i2 é cerveja: hoje "seria" da cozinha se a categoria mudasse, mas o evento gravou só i1
    const evs = [
      ev('a', 'C1', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: 1 }),
      ev('l1', 'C1', 't1', { tipo: 'itens_lancados', loteId: 'L1', itens: [item('i1', 'batata'), item('i2', 'cerveja')], numeroCozinha: 1, itensPedido: ['i1'] }),
      ev('x', 'C1', 't2', { tipo: 'item_cancelado', itemId: 'i1', motivo: 'x', gerenteId: null }),
    ];
    const [p] = derivarPedidos(evs);
    expect(p!.itens.map((i) => i.id)).toEqual(['i1']);
    expect(p!.status).toBe('cancelado');
  });

  it('número sem itensPedido não vira pedido', () => {
    const evs = [
      ev('a', 'C1', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: 1 }),
      ev('l1', 'C1', 't1', { tipo: 'itens_lancados', loteId: 'L1', itens: [item('i1', 'batata')], numeroCozinha: 1 }),
    ];
    expect(derivarPedidos(evs)).toEqual([]);
  });

  it('balcão é do tipo balcao', () => {
    const evs = [
      ev('a', 'B1', 't0', { tipo: 'comanda_aberta', mesaId: null, cartao: null, balcao: true }),
      ev('l1', 'B1', 't1', { tipo: 'itens_lancados', loteId: 'L1', itens: [item('i1', 'batata')], numeroCozinha: 9, itensPedido: ['i1'] }),
    ];
    expect(derivarPedidos(evs)[0]).toMatchObject({ tipo: 'balcao', label: 'Balcão' });
  });
});

describe('Entrega e Retirada', () => {
  it('o fluxo padrão traz entrega e retirada com preparo e entrega', () => {
    expect(FLUXO_PADRAO.entrega).toEqual({ preparo: true, entrega: true });
    expect(FLUXO_PADRAO.retirada).toEqual({ preparo: true, entrega: true });
  });
  it('um fluxo antigo, sem as chaves novas, ganha o padrão', () => {
    const antigo = { mesa: { preparo: false, entrega: false }, comanda: { preparo: true, entrega: true }, balcao: { preparo: true, entrega: false } };
    const f = normalizarFluxo(antigo);
    expect(f.mesa).toEqual({ preparo: false, entrega: false });
    expect(f.entrega).toEqual({ preparo: true, entrega: true });
    expect(f.retirada).toEqual({ preparo: true, entrega: true });
    expect(fluxoValido(antigo)).toBe(true);
    expect(fluxoValido({ ...antigo, entrega: { preparo: 1 } })).toBe(false);
  });
  it('o rótulo do status em_entrega muda por tipo', () => {
    expect(rotuloDoStatus('retirada', 'em_entrega')).toBe('Pronto: retire na loja');
    expect(rotuloDoStatus('entrega', 'em_entrega')).toBe('Saiu para entrega');
    expect(rotuloDoStatus('mesa', 'em_entrega')).toBe('Em entrega');
    expect(rotuloDoStatus('retirada', 'em_preparo')).toBe('Em preparo');
  });
  it('tipoDeVenda olha o online antes do resto', () => {
    const online = (tipo: 'entrega' | 'retirada') => ({ mesaId: null, balcao: false, online: { tipo } as never });
    expect(tipoDeVenda(online('entrega'))).toBe('entrega');
    expect(tipoDeVenda(online('retirada'))).toBe('retirada');
    expect(tipoDeVenda({ mesaId: 'm', balcao: false })).toBe('mesa');
    expect(tipoDeVenda({ mesaId: null, balcao: true })).toBe('balcao');
    expect(tipoDeVenda({ mesaId: null, balcao: false })).toBe('comanda');
  });
});
