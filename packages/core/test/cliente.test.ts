import { describe, test, expect } from 'vitest';
import {
  normalizarTelefone,
  validarCliente,
  cpfValido,
  cnpjValido,
  buscarClientes,
  aniversariantes,
  numerosDoCliente,
  mensagemCobranca,
  linkWhatsApp,
  anonimizar,
  type Cliente,
  type CompraCliente,
} from '../src/cliente';

function cliente(parcial: Partial<Cliente> = {}): Cliente {
  return {
    id: 'c1',
    lojaId: 'loja-1',
    nome: 'João Silva',
    telefone: '11988881111',
    email: null,
    aniversarioDia: null,
    aniversarioMes: null,
    tipoDocumento: null,
    documento: null,
    razaoSocial: null,
    inscricaoEstadual: null,
    endereco: null,
    observacoes: '',
    atacadoLiberado: false,
    arquivado: false,
    anonimizado: false,
    atualizadoEm: '2026-11-01T10:00:00.000Z',
    ...parcial,
  };
}

describe('normalizarTelefone', () => {
  test('máscara, +55 e espaços dão o mesmo número', () => {
    expect(normalizarTelefone('(11) 98888-1111')).toBe('11988881111');
    expect(normalizarTelefone('+55 11 98888-1111')).toBe('11988881111');
    expect(normalizarTelefone('(11) 98888-1111')).toBe(normalizarTelefone('+55 11 98888-1111'));
  });
  test('fixo com 55 e número sem 55', () => {
    expect(normalizarTelefone('55 11 3333-4444')).toBe('1133334444');
    expect(normalizarTelefone('1133334444')).toBe('1133334444');
  });
  test('DDD 55 (RS) sem código do país não perde o DDD', () => {
    expect(normalizarTelefone('55 98888-1111')).toBe('55988881111');
  });
  test('vazio', () => {
    expect(normalizarTelefone('')).toBe('');
  });
});

describe('CPF e CNPJ', () => {
  test('CPF válido, com e sem máscara', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('52998224725')).toBe(true);
  });
  test('CPF inválido', () => {
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('123')).toBe(false);
  });
  test('CNPJ', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11222333000181')).toBe(true);
    expect(cnpjValido('11.222.333/0001-82')).toBe(false);
    expect(cnpjValido('00.000.000/0000-00')).toBe(false);
  });
});

describe('validarCliente', () => {
  test('cliente válido não lança', () => {
    expect(() => validarCliente(cliente())).not.toThrow();
    expect(() =>
      validarCliente(
        cliente({
          email: 'a@b.com',
          aniversarioDia: 29,
          aniversarioMes: 2,
          tipoDocumento: 'cpf',
          documento: '529.982.247-25',
        }),
      ),
    ).not.toThrow();
  });
  test('nome e telefone obrigatórios', () => {
    expect(() => validarCliente(cliente({ nome: '   ' }))).toThrow('Nome é obrigatório');
    expect(() => validarCliente(cliente({ telefone: '' }))).toThrow('Telefone é obrigatório');
  });
  test('telefone com tamanho errado', () => {
    expect(() => validarCliente(cliente({ telefone: '1198888' }))).toThrow('Telefone inválido');
    expect(() => validarCliente(cliente({ telefone: '119888811112' }))).toThrow('Telefone inválido');
  });
  test('documento', () => {
    expect(() => validarCliente(cliente({ tipoDocumento: 'cpf', documento: '111.111.111-11' }))).toThrow('CPF inválido');
    expect(() => validarCliente(cliente({ tipoDocumento: 'cnpj', documento: '11.222.333/0001-82' }))).toThrow('CNPJ inválido');
    expect(() => validarCliente(cliente({ tipoDocumento: 'cnpj', documento: '11.222.333/0001-81' }))).not.toThrow();
  });
  test('e-mail', () => {
    expect(() => validarCliente(cliente({ email: 'sem-arroba' }))).toThrow('E-mail inválido');
    expect(() => validarCliente(cliente({ email: 'a@b' }))).toThrow('E-mail inválido');
  });
  test('aniversário', () => {
    expect(() => validarCliente(cliente({ aniversarioDia: 10, aniversarioMes: null }))).toThrow('Aniversário inválido');
    expect(() => validarCliente(cliente({ aniversarioDia: 31, aniversarioMes: 11 }))).toThrow('Aniversário inválido');
    expect(() => validarCliente(cliente({ aniversarioDia: 30, aniversarioMes: 2 }))).toThrow('Aniversário inválido');
    expect(() => validarCliente(cliente({ aniversarioDia: 1, aniversarioMes: 13 }))).toThrow('Aniversário inválido');
    expect(() => validarCliente(cliente({ aniversarioDia: 31, aniversarioMes: 12 }))).not.toThrow();
  });
});

describe('buscarClientes', () => {
  const lista = [
    cliente({ id: '1', nome: 'João Silva', telefone: '11988881111', tipoDocumento: 'cpf', documento: '529.982.247-25' }),
    cliente({ id: '2', nome: 'Ana da Silva', telefone: '21977776666', email: 'ana@exemplo.com' }),
    cliente({ id: '3', nome: 'Pedro Arquivado', telefone: '31955554444', arquivado: true }),
  ];
  const ids = (r: Cliente[]) => r.map((c) => c.id);

  test('sem acento nem maiúscula', () => {
    expect(ids(buscarClientes(lista, 'joao'))).toEqual(['1']);
    expect(ids(buscarClientes(lista, 'SILVA'))).toEqual(['1', '2']);
  });
  test('nome por pedaço, várias palavras em qualquer ordem', () => {
    expect(ids(buscarClientes(lista, 'sil ana'))).toEqual(['2']);
  });
  test('telefone com máscara ou +55', () => {
    expect(ids(buscarClientes(lista, '(11) 98888'))).toEqual(['1']);
    expect(ids(buscarClientes(lista, '+55 21 97777-6666'))).toEqual(['2']);
  });
  test('documento por dígitos', () => {
    expect(ids(buscarClientes(lista, '52998224725'))).toEqual(['1']);
    expect(ids(buscarClientes(lista, '529.982'))).toEqual(['1']);
  });
  test('e-mail', () => {
    expect(ids(buscarClientes(lista, 'ana@exemplo'))).toEqual(['2']);
  });
  test('arquivado não aparece, nem por telefone', () => {
    expect(buscarClientes(lista, 'pedro')).toEqual([]);
    expect(buscarClientes(lista, '31955554444')).toEqual([]);
  });
  test('texto vazio devolve todos os não arquivados', () => {
    expect(ids(buscarClientes(lista, '  '))).toEqual(['1', '2']);
  });
});

describe('aniversariantes', () => {
  test('do mês, ordenados por dia', () => {
    const lista = [
      cliente({ id: 'a', aniversarioDia: 25, aniversarioMes: 11 }),
      cliente({ id: 'b', aniversarioDia: 3, aniversarioMes: 11 }),
      cliente({ id: 'c', aniversarioDia: 10, aniversarioMes: 12 }),
      cliente({ id: 'd' }),
      cliente({ id: 'e', aniversarioDia: 14, aniversarioMes: 11, arquivado: true }),
    ];
    expect(aniversariantes(lista, 11).map((c) => c.id)).toEqual(['b', 'a']);
  });
});

describe('numerosDoCliente', () => {
  const compra = (n: number, em: string, total: number, itens: CompraCliente['itens'], aPrazo = false): CompraCliente => ({
    comandaId: `cmd-${n}`,
    em,
    totalCentavos: total,
    aPrazo,
    onde: 'Balcão',
    formas: [aPrazo ? 'fiado' : 'pix'],
    itens,
  });

  test('total, ticket médio, última compra, frequência e produtos', () => {
    const compras = [
      compra(2, '2026-11-11T20:00:00.000Z', 5000, [{ produtoId: 'p2', nome: 'Pizza', quantidade: 1 }, { produtoId: 'p1', nome: 'Chopp', quantidade: 2 }], true),
      compra(1, '2026-11-01T20:00:00.000Z', 3000, [{ produtoId: 'p1', nome: 'Chopp', quantidade: 3 }]),
      compra(3, '2026-11-21T20:00:00.000Z', 1000, [{ produtoId: 'p3', nome: 'Água', quantidade: 1 }]),
    ];
    const n = numerosDoCliente(compras);
    expect(n.totalGastoCentavos).toBe(9000);
    expect(n.ticketMedioCentavos).toBe(3000);
    expect(n.ultimaCompra).toBe('2026-11-21T20:00:00.000Z');
    expect(n.frequenciaDias).toBe(10);
    expect(n.topProdutos[0]).toEqual({ produtoId: 'p1', nome: 'Chopp', quantidade: 5 });
    expect(n.topProdutos).toHaveLength(3);
    expect(n.itemFavorito).toBe('Chopp');
  });
  test('top 5 produtos', () => {
    const itens = Array.from({ length: 7 }, (_, i) => ({ produtoId: `p${i}`, nome: `P${i}`, quantidade: i + 1 }));
    expect(numerosDoCliente([compra(1, '2026-11-01T10:00:00.000Z', 100, itens)]).topProdutos).toHaveLength(5);
  });
  test('frequência arredonda a média dos intervalos', () => {
    const compras = [
      compra(1, '2026-11-01T10:00:00.000Z', 100, []),
      compra(2, '2026-11-02T10:00:00.000Z', 100, []),
      compra(3, '2026-11-05T10:00:00.000Z', 100, []),
    ];
    expect(numerosDoCliente(compras).frequenciaDias).toBe(2); // (1 + 3) / 2
  });
  test('uma compra: sem frequência; nenhuma: zerado', () => {
    const uma = numerosDoCliente([compra(1, '2026-11-01T10:00:00.000Z', 2500, [])]);
    expect(uma.frequenciaDias).toBeNull();
    expect(uma.ticketMedioCentavos).toBe(2500);
    expect(numerosDoCliente([])).toEqual({
      totalGastoCentavos: 0,
      ticketMedioCentavos: 0,
      ultimaCompra: null,
      frequenciaDias: null,
      topProdutos: [],
      itemFavorito: null,
    });
  });
});

describe('cobrança por WhatsApp', () => {
  test('mensagem literal com espaço comum', () => {
    const m = mensagemCobranca(cliente({ nome: 'João Silva' }), 3000, 'Bar do Zé');
    expect(m).toBe(
      'Olá, João! Aqui é da Bar do Zé. Consta em aberto na sua ficha R$ 30,00. Quando puder, passe aqui ou me chame para combinarmos. Obrigado!',
    );
    expect(m).not.toContain(' ');
  });
  test('link com texto codificado', () => {
    const m = mensagemCobranca(cliente(), 3000, 'Bar do Zé');
    const link = linkWhatsApp('(11) 98888-1111', m);
    expect(link).toBe(`https://wa.me/5511988881111?text=${encodeURIComponent(m)}`);
    expect(link.startsWith('https://wa.me/5511988881111?text=Ol%C3%A1')).toBe(true);
  });
  test('link aceita telefone já com 55', () => {
    expect(linkWhatsApp('+55 11 98888-1111', 'oi')).toBe('https://wa.me/5511988881111?text=oi');
  });
});

describe('anonimizar', () => {
  test('limpa dados pessoais e mantém id e valores', () => {
    const original = cliente({
      email: 'a@b.com',
      tipoDocumento: 'cpf',
      documento: '52998224725',
      razaoSocial: 'Silva LTDA',
      inscricaoEstadual: '123',
      aniversarioDia: 3,
      aniversarioMes: 11,
      observacoes: 'alérgico',
      atacadoLiberado: true,
      endereco: { cep: '01001000', rua: 'Rua A', numero: '1', complemento: '', bairro: 'Centro', cidade: 'SP', uf: 'SP', referencia: '' },
    });
    const a = anonimizar(original, '2026-11-29T12:00:00.000Z');
    expect(a).toMatchObject({
      id: 'c1',
      lojaId: 'loja-1',
      nome: 'Cliente anonimizado',
      telefone: '',
      email: null,
      documento: null,
      tipoDocumento: null,
      razaoSocial: null,
      inscricaoEstadual: null,
      aniversarioDia: null,
      aniversarioMes: null,
      endereco: null,
      observacoes: '',
      anonimizado: true,
      atualizadoEm: '2026-11-29T12:00:00.000Z',
      atacadoLiberado: true,
    });
    expect(original.nome).toBe('João Silva');
  });
});
