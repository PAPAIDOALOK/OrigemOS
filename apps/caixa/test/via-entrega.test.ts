import { beforeEach, describe, expect, it } from 'vitest';
import type { Autor, Insumo, Pessoa, PedidoOnlineNuvem, Produto } from '@origem/core';
import {
  configurarMinhaLoja, definirCategoriasCozinha, driverNodeSqlite, executarComando, executarComandoCaixa, migrar, receberPedidoOnline, repo, type SqlDriver,
} from '@origem/db';
import { processarFila } from '@origem/impressao';
import { enfileirarViaEntrega } from '../src/main/viaEntrega';

const AGORA = '2026-12-09T20:00:00.000Z';
const insumo: Insumo = {
  id: 'batata', lojaId: 'L1', nome: 'Batata', unidade: 'g', tipo: 'simples', volumeMl: null,
  embalagens: [], estoqueMinimo: 0, ativo: true, atualizadoEm: AGORA,
};
const produto: Produto = {
  id: 'p-batata', lojaId: 'L1', nome: 'Batata frita', categoria: 'Porções', precoCentavos: 3000, codigo: null, faixasPreco: [],
  ficha: { fixos: [{ insumoId: 'batata', quantidade: 300 }], grupos: [] }, combo: null, promocao: null, ativo: true, atualizadoEm: AGORA,
};
const pessoa: Pessoa = { id: 'bia', lojaId: 'L1', nome: 'Bia', gerente: true, ativo: true, atualizadoEm: AGORA };
const caixa: Autor = { pessoa, gerente: pessoa, origem: 'caixa', aparelho: 'caixa-1' };
let n = 0;
const ctx = () => ({ lojaId: 'L1', aparelho: 'caixa-1', agora: AGORA, novoId: () => `id${++n}` });
const pedido = (over: Partial<PedidoOnlineNuvem> = {}): PedidoOnlineNuvem => ({
  id: 'nuvem-1', numero: 31, criadoEm: AGORA, tipo: 'entrega', nome: 'Ana Souza', telefone: '11912345678',
  endereco: { cep: '01001000', rua: 'Rua A', numero: '10', complemento: '', bairro: 'Centro', cidade: 'São Paulo', referencia: '', lat: -23.5, lng: -46.6 },
  pagamento: { forma: 'dinheiro', trocoParaCentavos: 10_000 }, taxaCentavos: 500, de: 'whatsapp',
  itens: [{ produtoId: 'p-batata', quantidade: 2, precoVistoCentavos: 3000 }], totalVistoCentavos: 6000, ...over,
});

let db: SqlDriver;
beforeEach(() => {
  n = 0;
  db = driverNodeSqlite(':memory:');
  migrar(db);
  repo.salvarInsumo(db, insumo);
  repo.inserirMovimentos(db, [{
    id: 'm1', lojaId: 'L1', insumoId: 'batata', parte: 'principal', quantidade: 3000, tipo: 'entrada',
    custoUnitarioCentavos: null, custoTotalCentavos: null, referencia: 't', aparelho: 'c', criadoEm: AGORA,
  }]);
  repo.salvarProduto(db, produto);
  definirCategoriasCozinha(db, 'L1', ['Porções']);
  configurarMinhaLoja(db, { configId: 'c1', parcial: { lojaOnlineLigada: true } }, caixa, ctx());
  executarComandoCaixa(db, { tipo: 'abrir_caixa', sessaoId: 's1', trocoCentavos: 0 }, caixa, ctx());
});

const receber = (p: PedidoOnlineNuvem) => {
  const r = receberPedidoOnline(db, p, { lojaId: 'L1', aparelho: 'loja-online', agora: AGORA, novoId: () => `id${++n}` });
  if (!r.aceito) throw new Error(r.motivo);
  return r;
};
const fila = () => db.all<{ papel: string; conteudo: Uint8Array }>('SELECT papel, conteudo FROM fila_impressao ORDER BY rowid')
  .map((l): Record<string, unknown> => ({ papel: l.papel, ...JSON.parse(new TextDecoder().decode(l.conteudo)) as Record<string, unknown> }));

describe('enfileirarViaEntrega', () => {
  it('põe a via na fila do caixa: cliente, endereço, itens sem a taxa, taxa à parte, total e pagamento previsto', () => {
    const { comandaId, numeroCozinha } = receber(pedido());
    enfileirarViaEntrega(db, 'L1', comandaId, AGORA);
    const via = fila().find((l) => l['tipo'] === 'via_entrega');
    expect(via).toMatchObject({
      papel: 'caixa', numeroCozinha, numeroOnline: 31, nome: 'Ana Souza', telefone: '11912345678',
      endereco: { rua: 'Rua A', bairro: 'Centro' },
      itens: [{ quantidade: 2, nome: 'Batata frita', totalCentavos: 6000 }],
      taxaCentavos: 500, totalCentavos: 6500, pagamento: { forma: 'dinheiro', trocoParaCentavos: 10_000 },
    });
  });

  it('imprime pelo fila.ts: troco calculado sobre o total com a taxa', async () => {
    const { comandaId } = receber(pedido());
    enfileirarViaEntrega(db, 'L1', comandaId, AGORA);
    db.run(`INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel) VALUES ('i1', 'L1', 'i1', 'rede', '10.0.0.1', 80, 'caixa')`);
    const enviados: Uint8Array[] = [];
    await processarFila(db, () => ({ async enviar(b) { enviados.push(b); } }));
    const texto = Buffer.from(enviados[0]!).toString('latin1');
    expect(texto).toContain('Levar troco para R$ 100,00 (troco R$ 35,00)');
    expect(texto).toContain('(11) 91234-5678');
  });

  it('pedido só com itens fora da cozinha: a via não leva número da cozinha', () => {
    repo.salvarProduto(db, { ...produto, id: 'p-agua', nome: 'Água', categoria: 'Bar' });
    const { comandaId, numeroCozinha } = receber(pedido({ itens: [{ produtoId: 'p-agua', quantidade: 1, precoVistoCentavos: 3000 }], totalVistoCentavos: 3000 }));
    expect(numeroCozinha).toBeNull();
    enfileirarViaEntrega(db, 'L1', comandaId, AGORA);
    const via = fila().find((l) => l['tipo'] === 'via_entrega')!;
    expect(via).toMatchObject({ numeroOnline: 31 });
    expect(via).not.toHaveProperty('numeroCozinha');
  });

  it('retirada não tem via', () => {
    const { comandaId } = receber(pedido({ tipo: 'retirada', endereco: null, taxaCentavos: 0 }));
    expect(() => enfileirarViaEntrega(db, 'L1', comandaId, AGORA)).toThrow('Só a entrega tem via do entregador');
    expect(fila().filter((l) => l['tipo'] === 'via_entrega')).toEqual([]);
  });

  it('comanda que não é online não tem via', () => {
    executarComando(db, { tipo: 'abrir', comandaId: 'c9', mesaId: null, cartao: 5 }, caixa, ctx());
    expect(() => enfileirarViaEntrega(db, 'L1', 'c9', AGORA)).toThrow('Só a entrega tem via do entregador');
  });
});
