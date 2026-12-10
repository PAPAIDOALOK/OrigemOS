import { describe, expect, it } from 'vitest';
import { ErroComando } from '../comanda/comandos';
import { validarPedidoOnline } from './pedidoOnline';

const endereco = {
  cep: '01310100', rua: 'Av. Paulista', numero: '1000', complemento: 'ap 3', bairro: 'Bela Vista', cidade: 'São Paulo',
  referencia: 'portão azul', lat: -23.56, lng: -46.65,
};
const base = (): Record<string, unknown> => ({
  id: 'n1', numero: 7, criadoEm: '2026-12-10T20:00:00.000Z', tipo: 'entrega', nome: 'Ana', telefone: '11987654321',
  endereco: { ...endereco }, pagamento: { forma: 'dinheiro', trocoParaCentavos: 10000 }, taxaCentavos: 500, de: 'whatsapp',
  itens: [{ produtoId: 'p1', quantidade: 2, observacao: 'sem sal', precoVistoCentavos: 2500 }], totalVistoCentavos: 5000,
});
const com = (mudar: (p: Record<string, any>) => void) => { const p = base(); mudar(p); return p; };
const recusa = (p: unknown) => expect(() => validarPedidoOnline(p)).toThrow(new ErroComando('Pedido inválido'));

describe('validarPedidoOnline', () => {
  it('aceita um pedido de entrega completo', () => {
    const p = validarPedidoOnline(base());
    expect(p).toMatchObject({ id: 'n1', numero: 7, tipo: 'entrega', nome: 'Ana', totalVistoCentavos: 5000 });
    expect(p.itens[0]).toMatchObject({ produtoId: 'p1', quantidade: 2, precoVistoCentavos: 2500 });
  });
  it('aceita retirada com endereco null', () => {
    expect(validarPedidoOnline(com((p) => { p.tipo = 'retirada'; p.endereco = null; p.taxaCentavos = 0; })).endereco).toBeNull();
  });
  it('aceita pix e cartão sem troco', () => {
    expect(validarPedidoOnline(com((p) => { p.pagamento = { forma: 'pix', trocoParaCentavos: null }; })).pagamento.forma).toBe('pix');
  });
  it('recusa 31 unidades e 41 itens', () => {
    recusa(com((p) => { p.itens[0].quantidade = 31; }));
    recusa(com((p) => { p.itens = Array.from({ length: 41 }, () => ({ produtoId: 'p1', quantidade: 1 })); }));
  });
  it('aceita 30 unidades e 40 itens', () => {
    validarPedidoOnline(com((p) => { p.itens[0].quantidade = 30; }));
    validarPedidoOnline(com((p) => { p.itens = Array.from({ length: 40 }, () => ({ produtoId: 'p1', quantidade: 1 })); }));
  });
  it('recusa quantidade zero, fracionada ou sem itens', () => {
    recusa(com((p) => { p.itens[0].quantidade = 0; }));
    recusa(com((p) => { p.itens[0].quantidade = 1.5; }));
    recusa(com((p) => { p.itens = []; }));
  });
  it('recusa celular com 9 dígitos, e aceita com 10', () => {
    recusa(com((p) => { p.telefone = '119876543'; }));
    recusa(com((p) => { p.telefone = '1198765432a'; }));
    validarPedidoOnline(com((p) => { p.telefone = '1132654321'; }));
  });
  it('recusa CEP com 7 dígitos', () => {
    recusa(com((p) => { p.endereco.cep = '0131010'; }));
  });
  it('recusa entrega sem endereço', () => {
    recusa(com((p) => { p.endereco = null; }));
  });
  it('recusa troco menor que o total (itens mais taxa)', () => {
    recusa(com((p) => { p.pagamento = { forma: 'dinheiro', trocoParaCentavos: 5000 }; }));
    validarPedidoOnline(com((p) => { p.pagamento = { forma: 'dinheiro', trocoParaCentavos: 5500 }; }));
  });
  it('recusa troco fora do dinheiro e forma desconhecida', () => {
    recusa(com((p) => { p.pagamento = { forma: 'pix', trocoParaCentavos: 10000 }; }));
    recusa(com((p) => { p.pagamento = { forma: 'fiado', trocoParaCentavos: null }; }));
  });
  it('recusa textos acima dos limites', () => {
    recusa(com((p) => { p.nome = 'a'.repeat(61); }));
    recusa(com((p) => { p.nome = ''; }));
    recusa(com((p) => { p.itens[0].observacao = 'a'.repeat(141); }));
    recusa(com((p) => { p.endereco.rua = 'a'.repeat(81); }));
    recusa(com((p) => { p.endereco.bairro = 'a'.repeat(81); }));
    recusa(com((p) => { p.endereco.cidade = 'a'.repeat(81); }));
    recusa(com((p) => { p.endereco.numero = '1'.repeat(11); }));
    recusa(com((p) => { p.endereco.complemento = 'a'.repeat(61); }));
    recusa(com((p) => { p.endereco.referencia = 'a'.repeat(101); }));
  });
  it('recusa lixo: não objeto, tipo desconhecido, taxa negativa, coordenada inválida', () => {
    recusa(null);
    recusa('x');
    recusa(com((p) => { p.tipo = 'mesa'; }));
    recusa(com((p) => { p.taxaCentavos = -1; }));
    recusa(com((p) => { p.endereco.lat = 100; }));
    recusa(com((p) => { p.totalVistoCentavos = 'x'; }));
  });
});
