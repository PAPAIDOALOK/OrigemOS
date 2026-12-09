import type { Pessoa } from './tipos';

/**
 * Quem lança o pedido que o cliente faz pelo QR. Existe só no código: nunca é gravada em pessoas (não aparece em Equipe,
 * não tem PIN e não entra no caixa), e o evento leva o id dela como `pessoaId`.
 */
export const ID_CLIENTE_QR = 'cliente-qr';

export const CLIENTE_QR: Pessoa = {
  id: ID_CLIENTE_QR, lojaId: '', nome: 'Cliente (QR)', gerente: false, ativo: true, atualizadoEm: '',
};
