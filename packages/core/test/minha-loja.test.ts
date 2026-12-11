import { describe, expect, it } from 'vitest';
import {
  balcaoAberto, configMinhaLoja, configPadrao, desempenhoDoBalcao, horarioPadrao, listarCategorias, montarCardapio, pedeGerente, pedidosNasMesas, produtoCardapio,
  produtoDoCardapio, validarParcial,
  type Evento, type HorarioBalcao, type Produto, type VendaRelatorio,
} from '../src';

const SP = 'America/Sao_Paulo';
const horario = (dia: number, modo: 'fechado' | 'dia_todo' | 'horario', inicio = '08:00', fim = '18:00'): HorarioBalcao => {
  const h = horarioPadrao();
  h[dia as 0] = { modo, inicio, fim };
  return h;
};

describe('balcaoAberto (horário do balcão)', () => {
  it('padrão: aberto o dia todo', () => {
    expect(balcaoAberto(horarioPadrao(), '2026-12-09T20:00:00Z', SP)).toEqual({ aberto: true, texto: 'Balcão aberto · hoje 24 horas' });
  });

  it('fechado no dia: "Balcão fechado agora"', () => {
    expect(balcaoAberto(horario(3, 'fechado'), '2026-12-09T20:00:00Z', SP)).toEqual({ aberto: false, texto: 'Balcão fechado agora' });
  });

  it('janela do dia: início inclusivo, fim exclusivo, no fuso da loja', () => {
    const h = horario(3, 'horario', '08:00', '18:00'); // quarta
    expect(balcaoAberto(h, '2026-12-09T11:00:00Z', SP)).toEqual({ aberto: true, texto: 'Balcão aberto · hoje 08h às 18h' }); // 08:00 SP
    expect(balcaoAberto(h, '2026-12-09T10:59:00Z', SP).aberto).toBe(false);
    expect(balcaoAberto(h, '2026-12-09T20:59:00Z', SP).aberto).toBe(true); // 17:59
    expect(balcaoAberto(h, '2026-12-09T21:00:00Z', SP).aberto).toBe(false); // 18:00
  });

  it('janela que vira a noite (22:00–02:00): à 01:00 de sábado vale a de sexta; o texto traz a janela', () => {
    const h = horario(5, 'horario', '22:00', '02:00'); // sexta; sábado fica aberto o dia todo, então fechamos o sábado
    h[6] = { modo: 'fechado', inicio: '08:00', fim: '18:00' };
    expect(balcaoAberto(h, '2026-12-12T04:00:00Z', SP)).toEqual({ aberto: true, texto: 'Balcão aberto · hoje 22h às 02h' }); // sáb 01:00 SP
    expect(balcaoAberto(h, '2026-12-12T04:59:00Z', SP).aberto).toBe(true); // 01:59
    expect(balcaoAberto(h, '2026-12-12T05:00:00Z', SP).aberto).toBe(false); // 02:00 (e sábado fechado)
    expect(balcaoAberto(h, '2026-12-11T20:59:00Z', SP).aberto).toBe(false); // sex 17:59, antes das 22h
    expect(balcaoAberto(h, '2026-12-12T01:00:00Z', SP).aberto).toBe(true); // sex 22:00
  });

  it('a madrugada de sábado para domingo (virada de semana): domingo 01:00 vale a janela de sábado', () => {
    const h = horario(6, 'horario', '20:00', '03:00');
    h[0] = { modo: 'fechado', inicio: '08:00', fim: '18:00' };
    expect(balcaoAberto(h, '2026-12-13T04:00:00Z', SP).aberto).toBe(true); // dom 01:00 SP
    expect(balcaoAberto(h, '2026-12-13T06:00:00Z', SP).aberto).toBe(false); // dom 03:00 SP
  });

  it('o fuso decide o dia: a mesma hora UTC cai em outro dia da semana', () => {
    const h = horario(5, 'horario', '22:00', '02:00');
    h[6] = { modo: 'fechado', inicio: '08:00', fim: '18:00' };
    // 04:00Z de sábado: em São Paulo ainda é a madrugada de sexta (aberto); em UTC é sábado 04:00 (fechado)
    expect(balcaoAberto(h, '2026-12-12T04:00:00Z', SP).aberto).toBe(true);
    expect(balcaoAberto(h, '2026-12-12T04:00:00Z', 'UTC').aberto).toBe(false);
  });

  it('horário inválido ou com início igual ao fim: fechado', () => {
    expect(balcaoAberto(horario(3, 'horario', '08:00', '08:00'), '2026-12-09T20:00:00Z', SP).aberto).toBe(false);
    expect(balcaoAberto(horario(3, 'horario', 'xx', '18:00'), '2026-12-09T20:00:00Z', SP).aberto).toBe(false);
  });
});

const ev = (parcial: unknown, n: number): Evento => ({
  id: `e${n}`, lojaId: 'L1', comandaId: null, sessaoId: null, pessoaId: 'p', aparelho: 'a', criadoEm: '2026-12-09T20:00:00Z',
  tipo: 'minha_loja_configurada', configId: `c${n}`, gerenteId: null, parcial,
} as Evento);

describe('configMinhaLoja', () => {
  it('sem definição: os padrões', () => {
    const c = configMinhaLoja([]);
    expect(c.balcao.aceitarPedidos).toBe(true);
    expect(c.balcao.wifi).toBeNull();
    expect(c.balcao.horario[0]).toMatchObject({ modo: 'dia_todo' });
    expect(c.online.mostrarEsgotados).toBe(true);
    expect(c.balcao.mostrarEsgotados).toBe(true);
  });

  it('junta duas definições parciais em ordem; a última vale', () => {
    const c = configMinhaLoja([
      ev({ balcao: { cartaz: { titulo: 'Peça aqui' }, wifi: { rede: 'Loja', senha: '123' } } }, 1),
      ev({ balcao: { cartaz: { subtitulo: 'Sem fila' }, horario: { 2: { modo: 'fechado' } } }, online: { pedidoMinimoCentavos: 1500 } }, 2),
      ev({ balcao: { cartaz: { titulo: 'Peça já' } } }, 3),
    ]);
    expect(c.balcao.cartaz).toEqual({ titulo: 'Peça já', subtitulo: 'Sem fila' });
    expect(c.balcao.wifi).toEqual({ rede: 'Loja', senha: '123' });
    expect(c.balcao.horario[2].modo).toBe('fechado');
    expect(c.balcao.horario[1].modo).toBe('dia_todo');
    expect(c.online.pedidoMinimoCentavos).toBe(1500);
    expect(c.online.mostrarEsgotados).toBe(true);
  });

  it('null tira o Wi-Fi e a configuração padrão nunca é mexida', () => {
    const c = configMinhaLoja([ev({ balcao: { wifi: { rede: 'A', senha: 'b' } } }, 1), ev({ balcao: { wifi: null } }, 2)]);
    expect(c.balcao.wifi).toBeNull();
    expect(configMinhaLoja([]).balcao.wifi).toBeNull();
  });

  it('o que pede gerente: Wi-Fi, horário, aceitar pedidos e entrega; o resto é do operador', () => {
    expect(pedeGerente({ balcao: { wifi: null } })).toBe(true);
    expect(pedeGerente({ balcao: { horario: { 1: { modo: 'fechado' } } } })).toBe(true);
    expect(pedeGerente({ mesas: { aceitarPedidos: false } })).toBe(true);
    expect(pedeGerente({ online: { entrega: { raioKm: 3 } } })).toBe(true);
    expect(pedeGerente({ balcao: { cartaz: { titulo: 'x' } }, online: { mostrarEsgotados: false, pedidoMinimoCentavos: 100 }, lojaOnlineLigada: true })).toBe(false);
    expect(pedeGerente({ balcao: { mostrarEsgotados: false } })).toBe(false);
  });

  it('validarParcial apara textos e recusa o que não faz sentido', () => {
    expect(validarParcial({ balcao: { cartaz: { titulo: '  Peça   aqui ' } } }).balcao?.cartaz?.titulo).toBe('Peça aqui');
    expect(() => validarParcial({ balcao: { horario: { 1: { inicio: '25:00' } } } })).toThrow('Confira o horário');
    expect(() => validarParcial({ online: { pedidoMinimoCentavos: -1 } })).toThrow('Confira os dados da loja');
    expect(() => validarParcial({ balcao: { wifi: { rede: '', senha: 'x' } } })).toThrow('Confira os dados da loja');
    expect(validarParcial({ online: { enderecoRetirada: '  Rua  A, 10 ' } }).online?.enderecoRetirada).toBe('Rua A, 10');
    expect(validarParcial({ online: { enderecoRetirada: '' } }).online?.enderecoRetirada).toBe('');
    expect(() => validarParcial({ online: { enderecoRetirada: 'x'.repeat(201) } })).toThrow('Confira os dados da loja');
    expect(() => validarParcial({ online: { enderecoRetirada: 5 as never } })).toThrow('Confira os dados da loja');
    expect(configPadrao().online.enderecoRetirada).toBe('');
    expect(pedeGerente({ online: { enderecoRetirada: 'Rua A' } })).toBe(false);
  });

  it('a entrega: faixas, fixa + km, raio e pino (o pino fora do mapa é recusado, null tira o pino)', () => {
    const ok = validarParcial({ online: { entrega: { modo: 'fixa_km', fixaCentavos: 500, porKmCentavos: 100, raioKm: 3.5, pino: { lat: -23.5, lng: -46.6 }, faixas: [{ ateKm: 2, taxaCentavos: 300 }] } } });
    expect(ok.online?.entrega?.pino).toEqual({ lat: -23.5, lng: -46.6 });
    expect(validarParcial({ online: { entrega: { pino: null } } }).online?.entrega?.pino).toBeNull();
    expect(() => validarParcial({ online: { entrega: { pino: { lat: 95, lng: 0 } } } })).toThrow('Confira os dados da loja');
    expect(() => validarParcial({ online: { entrega: { pino: { lat: 'x', lng: 0 } as never } } })).toThrow('Confira os dados da loja');
    expect(() => validarParcial({ online: { entrega: { raioKm: 0 } } })).toThrow('Confira os dados da loja');
    const c = configMinhaLoja([ev({ online: { entrega: { modo: 'fixa_km', raioKm: 4, taxaDefinida: true } } }, 1)]);
    expect(c.online.entrega).toMatchObject({ modo: 'fixa_km', raioKm: 4, taxaDefinida: true, faixas: [], pino: null });
  });
});

describe('listarCategorias', () => {
  it('sem organização: tudo em "Outros departamentos"', () => {
    expect(listarCategorias(['Bar', 'Porções', 'Bar'], null)).toEqual({
      departamentos: [{ nome: 'Outros departamentos', categorias: [{ nome: 'Bar', produtos: 2 }, { nome: 'Porções', produtos: 1 }] }], vazias: 0,
    });
  });

  it('a organização manda na ordem; o que ela não conhece entra em Outros; vazia criada aparece e conta', () => {
    const r = listarCategorias(['Bar', 'Porções', 'Doces'], {
      departamentos: [{ nome: 'Comida', categorias: ['Porções', 'Sumiu'] }, { nome: 'Vazio', categorias: [] }], vazias: ['Nova'],
    });
    expect(r.departamentos).toEqual([
      { nome: 'Comida', categorias: [{ nome: 'Porções', produtos: 1 }] }, // "Sumiu" não tem produto nem foi criada vazia
      { nome: 'Vazio', categorias: [] },
      { nome: 'Outros departamentos', categorias: [{ nome: 'Bar', produtos: 1 }, { nome: 'Doces', produtos: 1 }, { nome: 'Nova', produtos: 0 }] },
    ]);
    expect(r.vazias).toBe(1);
  });
});

const venda = (qr: 'balcao' | 'mesa' | undefined, fechadaEm: string, vendidoCentavos: number): VendaRelatorio => ({
  numero: 1, comandaId: 'c', abertaEm: fechadaEm, fechadaEm, fechadaPor: 'x', sessaoId: 's', tipo: qr === 'mesa' ? 'mesa' : 'balcao',
  mesaId: null, cartao: null, nome: null, numeroNome: null, clienteId: null, ...(qr ? { qr } : {}), itens: [], unidades: 1, totalCentavos: vendidoCentavos,
  brutoCentavos: vendidoCentavos, descontoCentavos: 0, vendidoCentavos, consumoInternoCentavos: 0, formas: [], pagamentos: [],
});

describe('desempenhoDoBalcao', () => {
  it('conta só o QR do balcão; mesa vai no card à parte; aberto conta como pedido sem faturamento', () => {
    const de = '2026-12-08T03:00:00.000Z';
    const ate = '2026-12-11T03:00:00.000Z';
    const d = desempenhoDoBalcao([
      venda('balcao', '2026-12-08T15:00:00Z', 3000), venda('balcao', '2026-12-08T16:00:00Z', 2000),
      venda('mesa', '2026-12-09T15:00:00Z', 5000), venda(undefined, '2026-12-09T15:00:00Z', 9999),
    ], ['2026-12-09T14:00:00Z', '2026-12-20T14:00:00Z'], de, ate, { pedidos: 1, centavos: 5000 });
    expect(d).toMatchObject({ pedidos: 3, retirados: 2, faturamentoCentavos: 5000, ticketCentavos: 2500, mesas: { pedidos: 1, centavos: 5000 } });
    expect(d.porDia).toEqual([
      { dia: '2026-12-08', pedidos: 2, centavos: 5000 }, { dia: '2026-12-09', pedidos: 1, centavos: 0 }, { dia: '2026-12-10', pedidos: 0, centavos: 0 },
    ]);
  });

  it('sem retirado: ticket null', () => {
    expect(desempenhoDoBalcao([], [], '2026-12-08T03:00:00.000Z', '2026-12-09T03:00:00.000Z').ticketCentavos).toBeNull();
  });
});

const produto = (over: Partial<Produto> = {}): Produto => ({
  id: 'p1', lojaId: 'L1', nome: 'Pizza', categoria: 'Pizzas', precoCentavos: 4000, codigo: '789', faixasPreco: [{ aPartirDe: 5, precoUnitarioCentavos: 3500 }],
  ficha: {
    fixos: [{ insumoId: 'queijo', quantidade: 200 }],
    grupos: [{ id: 'tam', nome: 'Tamanho', min: 1, max: 1, opcoes: [{ id: 'g', nome: 'Grande', componentes: [{ insumoId: 'massa', quantidade: 400 }], acrescimoCentavos: 500 }] }],
    removiveis: ['cebola'],
  }, combo: null, promocao: null, ativo: true, atualizadoEm: '2026-12-09T20:00:00Z', ...over,
});

describe('ProdutoCardapio', () => {
  it('só o que a sequência de escolhas precisa: sem receita, código, faixas nem insumo além do que dá para tirar', () => {
    const pc = produtoCardapio(produto(), new Map([['cebola', 'Cebola']]), [], '2026-12-09T20:00:00Z', { esgotado: false, temFoto: true });
    const json = JSON.stringify(pc);
    expect(json).not.toMatch(/queijo|massa|componentes|custo|saldo|789|faixas|atualizadoEm|ficha/i);
    expect(pc.escolhas?.removiveis).toEqual([{ insumoId: 'cebola', nome: 'Cebola' }]);
    expect(pc.escolhas?.grupos[0]?.opcoes[0]).toEqual({ id: 'g', nome: 'Grande', acrescimoCentavos: 500 });
  });

  it('o adaptador devolve um Produto com as mesmas escolhas (ficha sem receita)', () => {
    const original = produto();
    const volta = produtoDoCardapio(produtoCardapio(original, new Map(), [], '2026-12-09T20:00:00Z', { esgotado: false, temFoto: false }), 'L1');
    expect(volta.ficha.grupos.map((g) => ({ id: g.id, min: g.min, max: g.max, opcoes: g.opcoes.map((o) => [o.id, o.acrescimoCentavos]) })))
      .toEqual(original.ficha.grupos.map((g) => ({ id: g.id, min: g.min, max: g.max, opcoes: g.opcoes.map((o) => [o.id, o.acrescimoCentavos]) })));
    expect(volta.ficha.removiveis).toEqual(['cebola']);
    expect(volta.ficha.fixos).toEqual([]);
    expect(volta.ficha.grupos[0]!.opcoes[0]!.componentes).toEqual([]);
  });

  it('produto sem nada a escolher: escolhas null; o cardápio agrupa pela organização e esconde categoria sem produto', () => {
    const a = produtoCardapio(produto({ id: 'a', ficha: { fixos: [], grupos: [] }, categoria: 'Bar' }), new Map(), [], '2026-12-09T20:00:00Z', { esgotado: false, temFoto: false });
    const b = produtoCardapio(produto({ id: 'b', categoria: 'Pizzas' }), new Map(), [], '2026-12-09T20:00:00Z', { esgotado: false, temFoto: false });
    expect(a.escolhas).toBeNull();
    const c = montarCardapio([a, b], { departamentos: [{ nome: 'Comida', categorias: ['Pizzas', 'Vazia'] }], vazias: ['Vazia'] });
    expect(c.map((d) => [d.nome, d.categorias.map((x) => x.nome)])).toEqual([['Comida', ['Pizzas']], ['Outros departamentos', ['Bar']]]);
  });
});

describe('pedidosNasMesas', () => {
  const lote = (comandaId: string, pessoaId: string, loteId: string, ids: string[]) => ({
    tipo: 'itens_lancados', comandaId, pessoaId, loteId, itens: ids.map((id) => ({ id })),
  }) as unknown as Evento;
  const vendaMesa = (comandaId: string, itens: [string, number][], tipo: VendaRelatorio['tipo'] = 'mesa'): VendaRelatorio => ({
    ...venda(undefined, '2026-12-09T15:00:00Z', 0), comandaId, tipo,
    itens: itens.map(([itemId, bruto]) => ({ itemId, produtoId: 'p', lancadoPor: 'x', lancadoEm: '', quantidade: 1, unidades: 1, brutoCentavos: bruto, descontoCentavos: 0, vendidoCentavos: bruto - 100 })),
  });

  it('o lote do QR numa mesa que o garçom abriu conta, pelas linhas dele (antes do desconto da conta)', () => {
    const eventos = [[lote('c1', 'garcom', 'l0', ['a']), lote('c1', 'cliente-qr', 'l1', ['b', 'c'])]];
    expect(pedidosNasMesas(eventos, [vendaMesa('c1', [['a', 1000], ['b', 2000], ['c', 500]])])).toEqual({ pedidos: 1, centavos: 2500 });
  });

  it('os lotes do garçom numa comanda que o QR abriu não contam; balcão e lote todo cancelado também não', () => {
    const eventos = [
      [lote('c1', 'garcom', 'l1', ['a']), lote('c1', 'garcom', 'l2', ['b'])],
      [lote('c2', 'cliente-qr', 'l3', ['x'])],
      [lote('c3', 'cliente-qr', 'l4', ['z'])],
    ];
    expect(pedidosNasMesas(eventos, [vendaMesa('c1', [['a', 1000], ['b', 1000]]), vendaMesa('c2', [['x', 900]], 'balcao'), vendaMesa('c3', [])]))
      .toEqual({ pedidos: 0, centavos: 0 });
  });
});
