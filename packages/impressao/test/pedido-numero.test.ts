import { beforeEach, describe, expect, it } from 'vitest';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { codigoBarras128, codigoDoPedido, montarPedidoCozinha, processarFila, reimprimir } from '../src';

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const AGORA = '2026-12-03T20:15:00Z';
const pedido = {
  comanda: 'Mesa 4', garcom: 'Ana', hora: '20:15',
  itens: [{ quantidade: 1, nome: 'Batata frita', escolhas: [], observacao: '' }],
};
// GS h 80, GS w 2|3, GS H 0 (sem texto embaixo), GS k 73 n {B 000123
const code128 = (modulo: number) => `\x1dh\x50\x1dw${String.fromCharCode(modulo)}\x1dH\x00\x1dk\x49\x08{B000123`;

describe('Review Focus 3: papel da cozinha com o número do pedido', () => {
  it('o número vira 6 dígitos; só dígitos no código', () => {
    expect(codigoDoPedido(123)).toBe('000123');
    expect(codigoDoPedido(1)).toBe('000001');
    expect(() => codigoBarras128('12A')).toThrow();
  });

  it('bytes ESC/POS com GS k CODE128 de 000123 e o texto Pedido 123', () => {
    for (const [largura, modulo] of [[58, 2], [80, 3]] as const) {
      const t = latin1(montarPedidoCozinha({ ...pedido, numeroCozinha: 123 }, largura));
      expect(t).toContain(code128(modulo));
      expect(t).toContain('Pedido 123\n');
      expect(t.indexOf('Pedido 123')).toBeLessThan(t.indexOf('1x Batata frita'));
      expect(t.indexOf('1x Batata frita')).toBeLessThan(t.indexOf('k'));
      expect(t.endsWith('\x1dV\x00')).toBe(true);
    }
  });

  it('pedido antigo (sem número) sai sem código e sem o texto', () => {
    const t = latin1(montarPedidoCozinha(pedido, 80));
    expect(t).not.toContain('\x1dk');
    expect(t).not.toContain('Pedido ');
  });

  describe('pela fila', () => {
    let db: SqlDriver;
    beforeEach(() => {
      db = driverNodeSqlite(':memory:');
      migrar(db);
      db.run(`INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel) VALUES ('cz', 'L1', 'cz', 'rede', '10.0.0.1', 80, 'cozinha')`);
      db.run(
        `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES ('lote1', 'L1', 'cozinha', ?, '["i1"]', ?)`,
        [new TextEncoder().encode(JSON.stringify({ tipo: 'pedido', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, numeroCozinha: 123,
          itens: [{ produto: 'Batata frita', quantidade: 1, escolhas: [], observacao: '' }] })), AGORA],
      );
    });

    it('a reimpressão sai com o mesmo código e o mesmo texto', async () => {
      const enviados: Uint8Array[] = [];
      const transportes = () => ({ async enviar(b: Uint8Array) { enviados.push(b); } });
      await processarFila(db, transportes);
      reimprimir(db, 'lote1');
      await processarFila(db, transportes);
      expect(enviados).toHaveLength(2);
      expect(latin1(enviados[0]!)).toContain(code128(3));
      expect(latin1(enviados[0]!)).toContain('Pedido 123');
      expect(Array.from(enviados[1]!)).toEqual(Array.from(enviados[0]!));
    });
  });
});
