import { beforeEach, describe, expect, it } from 'vitest';
import { driverNodeSqlite, migrar, type SqlDriver } from '@origem/db';
import { marcarVisto, processarFila, reimprimir, type Transporte } from '../src';

let db: SqlDriver;
const AGORA = '2026-11-28T20:15:00Z';

function linha(id: string) {
  return db.get<{ estado: string; erro: string | null; tentativas: number; visto: number; impressora_id: string | null }>(
    'SELECT estado, erro, tentativas, visto, impressora_id FROM fila_impressao WHERE id = ?', [id],
  )!;
}
function pedido(id: string, papel = 'cozinha') {
  const conteudo = JSON.stringify({
    tipo: 'pedido', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA,
    itens: [{ produto: 'Pastel', quantidade: 1, escolhas: [], observacao: '' }],
  });
  db.run(
    `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, 'L1', ?, ?, '["i1"]', ?)`,
    [id, papel, new TextEncoder().encode(conteudo), AGORA],
  );
}
function impressora(id: string, papel = 'cozinha', largura = 58) {
  db.run(
    `INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel) VALUES (?, 'L1', ?, 'rede', '10.0.0.1', ?, ?)`,
    [id, id, largura, papel],
  );
}

beforeEach(() => {
  db = driverNodeSqlite(':memory:');
  migrar(db);
});

describe('processarFila com impressora definida na linha', () => {
  it('usa a impressora da linha, não a primeira do papel', async () => {
    impressora('a'); impressora('b');
    pedido('teste');
    db.run("UPDATE fila_impressao SET impressora_id = 'b' WHERE id = 'teste'");
    const usadas: string[] = [];
    const transportes = (id: string): Transporte => ({ async enviar() { usadas.push(id); } });
    expect(await processarFila(db, transportes)).toEqual({ impressos: 1, erros: 0 });
    expect(usadas).toEqual(['b']);
    expect(linha('teste').impressora_id).toBe('b');
  });
});

describe('processarFila com combinação', () => {
  it('o pedido imprime os sabores de cada unidade', async () => {
    impressora('cz');
    db.run(
      `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES ('l', 'L1', 'cozinha', ?, '["i1"]', ?)`,
      [new TextEncoder().encode(JSON.stringify({ tipo: 'pedido', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA,
        itens: [{ produto: 'Meio a meio', quantidade: 1, escolhas: [], observacao: '', sabores: ['½ Batata + ½ Calabresa'] }] })), AGORA],
    );
    const enviados: Uint8Array[] = [];
    await processarFila(db, () => ({ async enviar(b) { enviados.push(b); } }));
    expect(Buffer.from(enviados[0]!).toString('latin1')).toContain('- 1/2 Batata + 1/2 Calabresa');
  });
});

describe('processarFila', () => {
  it('Sem papel deixa a linha em erro; a próxima tentativa imprime; a terceira não repete', async () => {
    pedido('lote1');
    impressora('cz');
    const enviados: Uint8Array[] = [];
    let falhar = true;
    const t: Transporte = {
      async enviar(b) {
        if (falhar) throw new Error('Sem papel');
        enviados.push(b);
      },
    };
    const transportes = (id: string) => (id === 'cz' ? t : null);

    expect(await processarFila(db, transportes)).toEqual({ impressos: 0, erros: 1 });
    expect(linha('lote1')).toMatchObject({ estado: 'erro', erro: 'Sem papel', tentativas: 1 });

    falhar = false;
    // a linha com erro espera (backoff) antes da próxima tentativa
    expect(await processarFila(db, transportes, Date.now() + 60_000)).toEqual({ impressos: 1, erros: 0 });
    expect(linha('lote1')).toMatchObject({ estado: 'impresso', erro: null, tentativas: 2, impressora_id: 'cz' });
    expect(enviados).toHaveLength(1);
    // o ESC/POS é renderizado na hora de imprimir, na largura da impressora
    expect(Buffer.from(enviados[0]!).toString('latin1')).toContain('Pastel');

    expect(await processarFila(db, transportes)).toEqual({ impressos: 0, erros: 0 });
    expect(enviados).toHaveLength(1);
  });

  it('papel sem impressora cadastrada fica pendente, sem erro e sem tentativa', async () => {
    pedido('lote1');
    impressora('cx', 'caixa'); // só existe a do caixa
    expect(await processarFila(db, () => ({ enviar: async () => { throw new Error('não devia chamar'); } })))
      .toEqual({ impressos: 0, erros: 0 });
    expect(linha('lote1')).toMatchObject({ estado: 'pendente', tentativas: 0, erro: null });
  });

  it('sem transporte para a impressora também deixa pendente', async () => {
    pedido('lote1');
    impressora('cz');
    expect(await processarFila(db, () => null)).toEqual({ impressos: 0, erros: 0 });
    expect(linha('lote1').estado).toBe('pendente');
  });

  it('renderiza cancelamento', async () => {
    db.run(
      `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, criado_em) VALUES ('cancelamento:i1', 'L1', 'cozinha', ?, ?)`,
      [new TextEncoder().encode(JSON.stringify({
        tipo: 'cancelamento', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, motivo: 'errou',
        itens: [{ produto: 'Pastel', quantidade: 2, escolhas: [], observacao: '' }],
      })), AGORA],
    );
    impressora('cz');
    const enviados: Uint8Array[] = [];
    await processarFila(db, () => ({ enviar: async (b) => { enviados.push(b); } }));
    const texto = Buffer.from(enviados[0]!).toString('latin1');
    expect(texto).toContain('CANCELADO');
    expect(texto).toContain('2x Pastel');
    expect(texto).toContain('Motivo: errou');
  });

  it('cancelamento de combinação leva os sabores de cada unidade', async () => {
    db.run(
      `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, criado_em) VALUES ('cancelamento:i1', 'L1', 'cozinha', ?, ?)`,
      [new TextEncoder().encode(JSON.stringify({
        tipo: 'cancelamento', comanda: 'Mesa 4', garcom: 'Ana', hora: AGORA, motivo: 'errou',
        itens: [{ produto: 'Meio a meio', quantidade: 2, escolhas: [], observacao: '', sabores: ['½ Batata + ½ Calabresa', '½ Batata + ½ Frango'] }],
      })), AGORA],
    );
    impressora('cz');
    const enviados: Uint8Array[] = [];
    await processarFila(db, () => ({ enviar: async (b) => { enviados.push(b); } }));
    const texto = Buffer.from(enviados[0]!).toString('latin1');
    expect(texto).toContain('2x Meio a meio');
    expect(texto).toContain('- 1/2 Batata + 1/2 Calabresa');
    expect(texto).toContain('- 1/2 Batata + 1/2 Frango');
  });

  it('marcarVisto tira a linha da fila sem imprimir; reimprimir a devolve a pendente mantendo tentativas', async () => {
    pedido('lote1');
    marcarVisto(db, 'lote1');
    expect(linha('lote1')).toMatchObject({ estado: 'pendente', visto: 1 });
    impressora('cz');
    const enviados: Uint8Array[] = [];
    const transportes = () => ({ enviar: async (b: Uint8Array) => { enviados.push(b); } });
    expect(await processarFila(db, transportes)).toEqual({ impressos: 0, erros: 0 });

    reimprimir(db, 'lote1');
    expect(await processarFila(db, transportes)).toEqual({ impressos: 1, erros: 0 });
    reimprimir(db, 'lote1');
    expect(linha('lote1')).toMatchObject({ estado: 'pendente', tentativas: 1 });
    expect(await processarFila(db, transportes)).toEqual({ impressos: 1, erros: 0 });
    expect(enviados).toHaveLength(2);
  });

  it('usa a primeira impressora do papel', async () => {
    pedido('lote1');
    impressora('cz1');
    impressora('cz2');
    const usadas: string[] = [];
    await processarFila(db, (id) => ({ enviar: async () => { usadas.push(id); } }));
    expect(usadas).toEqual(['cz1']);
  });
});

describe('processarFila: impressora removida e espera após erro', () => {
  it('impressora removida (ativo = 0) não imprime: a linha vai para a próxima ativa do papel ou fica pendente', async () => {
    impressora('velha');
    pedido('lote1');
    db.run("UPDATE impressoras SET ativo = 0 WHERE id = 'velha'");
    const usadas: string[] = [];
    const transportes = (id: string): Transporte => ({ async enviar() { usadas.push(id); } });
    expect(await processarFila(db, transportes)).toEqual({ impressos: 0, erros: 0 });
    expect(linha('lote1').estado).toBe('pendente');
    // linha que tinha falhado na removida (impressora_id gravado) vai para a nova
    db.run("UPDATE fila_impressao SET impressora_id = 'velha' WHERE id = 'lote1'");
    impressora('nova');
    expect(await processarFila(db, transportes)).toEqual({ impressos: 1, erros: 0 });
    expect(usadas).toEqual(['nova']);
  });

  it('linha com erro só tenta de novo depois de min(2^tentativas x 3 s, 60 s); reimprimir tenta na hora', async () => {
    impressora('cz');
    pedido('lote1');
    let envios = 0;
    const falha: Transporte = { async enviar() { envios++; throw new Error('Impressora desligada'); } };
    const t0 = Date.parse('2026-11-28T20:00:00Z');
    await processarFila(db, () => falha, t0); // tentativa 1
    expect(envios).toBe(1);
    await processarFila(db, () => falha, t0 + 5_999); // espera 2^1 x 3 s = 6 s
    expect(envios).toBe(1);
    await processarFila(db, () => falha, t0 + 6_000); // tentativa 2
    expect(envios).toBe(2);
    await processarFila(db, () => falha, t0 + 6_000 + 11_999); // espera 12 s
    expect(envios).toBe(2);
    await processarFila(db, () => falha, t0 + 18_000); // tentativa 3
    expect(envios).toBe(3);
    db.run("UPDATE fila_impressao SET tentativas = 10 WHERE id = 'lote1'");
    await processarFila(db, () => falha, t0 + 18_000 + 60_000); // teto de 60 s
    expect(envios).toBe(4);
    reimprimir(db, 'lote1');
    await processarFila(db, () => falha, t0 + 78_001);
    expect(envios).toBe(5);
  });
});

describe('processarFila: chamadas sobrepostas', () => {
  it('duas chamadas ao mesmo tempo imprimem a linha uma só vez', async () => {
    pedido('lote1');
    impressora('cz');
    let envios = 0;
    const lento: Transporte = { enviar: async () => { envios++; await new Promise((r) => setTimeout(r, 50)); } };
    const [a, b] = await Promise.all([processarFila(db, () => lento), processarFila(db, () => lento)]);
    expect(envios).toBe(1);
    expect(a).toEqual({ impressos: 1, erros: 0 });
    expect(b).toEqual(a);
    expect(linha('lote1')).toMatchObject({ estado: 'impresso', tentativas: 1 });
    // terminada a rodada, uma nova chamada volta a funcionar
    pedido('lote2');
    expect(await processarFila(db, () => lento)).toEqual({ impressos: 1, erros: 0 });
  });
});

describe('processarFila: linha alterada durante a rodada', () => {
  it('lê a linha de novo antes de enviar: pedido esvaziado (item cancelado) enquanto outro imprimia não sai', async () => {
    pedido('lote1');
    pedido('lote2');
    impressora('cz');
    const enviados: string[] = [];
    const t: Transporte = {
      async enviar(b) {
        enviados.push(Buffer.from(b).toString('latin1'));
        // enquanto o lote1 imprime, o caixa cancela o único item do lote2
        db.run("UPDATE fila_impressao SET visto = 1, itens = '[]' WHERE id = 'lote2'");
      },
    };
    expect(await processarFila(db, () => t)).toEqual({ impressos: 1, erros: 0 });
    expect(enviados).toHaveLength(1);
    expect(linha('lote2')).toMatchObject({ estado: 'pendente', visto: 1, tentativas: 0 });
  });
});

describe('item já impresso', () => {
  it('reimprimir não tira o item de itensImpressos: cancelar ainda exige o gerente', async () => {
    pedido('lote1');
    impressora('cz');
    await processarFila(db, () => ({ enviar: async () => {} }));
    reimprimir(db, 'lote1');
    expect(linha('lote1')).toMatchObject({ estado: 'pendente' });
    expect(db.get('SELECT 1 FROM fila_impressao f, json_each(f.itens) j WHERE f.ja_impresso = 1 AND j.value = ?', ['i1'])).toBeTruthy();
  });
});

describe('processarFila com comprovante de fiado', () => {
  it('imprime o comprovante na impressora do caixa', async () => {
    impressora('cx', 'caixa');
    const conteudo = JSON.stringify({
      tipo: 'comprovante_fiado', cliente: 'Joao', devidoCentavos: 2000,
      compras: [{ comandaId: 'c1', em: '2026-11-29T15:00:00Z', valorCentavos: 3000, quitadoCentavos: 1000 }],
      recebimentos: [{ em: '2026-11-30T15:00:00Z', valorCentavos: 1000, forma: 'pix' }],
    });
    db.run(
      `INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES ('f1', 'L1', 'caixa', ?, '[]', ?)`,
      [new TextEncoder().encode(conteudo), AGORA],
    );
    const enviados: Uint8Array[] = [];
    expect(await processarFila(db, () => ({ async enviar(b) { enviados.push(b); } }))).toEqual({ impressos: 1, erros: 0 });
    const texto = Buffer.from(enviados[0]!).toString('latin1');
    expect(texto).toContain('COMPROVANTE DE FIADO');
    expect(texto).toContain('R$ 20,00');
    // datas com o ano (dd/mm/aa), no fuso do aparelho
    expect(texto).toContain('29/11/26');
    expect(texto).toContain('30/11/26 Pix');
    expect(linha('f1').estado).toBe('impresso');
  });
});
