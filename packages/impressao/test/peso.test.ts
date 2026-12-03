import { beforeEach, describe, expect, it } from 'vitest';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { montarCancelamento, montarConferencia, montarPedidoCozinha, processarFila, semAcentos } from '../src';

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const PESO = '0,679 kg × R$ 59,90/kg';

describe('linha do peso na impressão', () => {
  it('semAcentos troca o × por x', () => {
    expect(semAcentos(PESO)).toBe('0,679 kg x R$ 59,90/kg');
  });
  it('pedido da cozinha: o peso logo abaixo do item', () => {
    const t = latin1(montarPedidoCozinha({ comanda: 'Mesa 4', garcom: 'Ana', hora: '20:15',
      itens: [{ quantidade: 1, nome: 'Picanha', escolhas: [], peso: PESO, observacao: '' }] }, 80));
    expect(t).toContain('1x Picanha');
    expect(t).toContain('   - 0,679 kg x R$ 59,90/kg');
    expect(t).not.toMatch(/[^\x00-\x7f]/);
  });
  it('cancelamento e conferência também', () => {
    expect(latin1(montarCancelamento({ comanda: 'Mesa 4', garcom: 'Ana', hora: '20:15', item: '1x Picanha', peso: PESO, motivo: 'errou' }, 80)))
      .toContain('- 0,679 kg x R$ 59,90/kg');
    const t = latin1(montarConferencia({ comanda: 'Mesa 4', linhas: [{ quantidade: 1, nome: 'Picanha', totalCentavos: 4067, peso: PESO }],
      totalCentavos: 4067, pagoCentavos: 0, restanteCentavos: 4067 }, 80));
    expect(t).toContain('- 0,679 kg x R$ 59,90/kg');
  });
});

describe('processarFila com item por quilo', () => {
  let db: SqlDriver;
  beforeEach(() => {
    db = driverNodeSqlite(':memory:');
    migrar(db);
    db.run(`INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel) VALUES ('cz', 'L1', 'cz', 'rede', '10.0.0.1', 58, 'cozinha')`);
  });
  const AGORA = '2026-12-02T20:15:00Z';
  const imprimir = async (id: string, conteudo: unknown) => {
    db.run(`INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, 'L1', 'cozinha', ?, '["i1"]', ?)`,
      [id, new TextEncoder().encode(JSON.stringify(conteudo)), AGORA]);
    const enviados: Uint8Array[] = [];
    await processarFila(db, () => ({ async enviar(b) { enviados.push(b); } }));
    return latin1(enviados[0]!);
  };
  it('pedido e cancelamento levam o peso', async () => {
    const item = { produto: 'Picanha', quantidade: 1, escolhas: [], observacao: '', peso: PESO };
    expect(await imprimir('p', { tipo: 'pedido', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, itens: [item] }))
      .toContain('- 0,679 kg x R$ 59,90/kg');
    expect(await imprimir('c', { tipo: 'cancelamento', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, motivo: 'errou', itens: [item] }))
      .toContain('- 0,679 kg x R$ 59,90/kg');
  });
});
