import type { SqlDriver } from '@origem/db';
import type { Largura } from './escpos';
import { montarCancelamento, montarConferencia, montarPedidoCozinha, type Conferencia } from './layouts';
import type { Transporte } from './transporte';

interface LinhaFila {
  id: string;
  loja_id: string;
  papel: 'cozinha' | 'caixa';
  conteudo: Uint8Array;
  impressora_id: string | null;
}

interface ItemPayload { produto: string; quantidade: number; escolhas: string[]; observacao: string }
type Payload =
  | { tipo: 'pedido'; comanda: string; garcom: string; hora: string; itens: ItemPayload[] }
  | { tipo: 'cancelamento'; comanda: string; garcom: string; hora: string; itens: ItemPayload[]; motivo: string }
  | ({ tipo: 'conferencia' } & Conferencia);

/** "20:15" a partir do instante ISO guardado na fila, no fuso do aparelho. */
function horaLocal(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** O banco guarda o pedido como JSON; os bytes ESC/POS são montados só na hora de imprimir, na largura da impressora. */
function renderizar(conteudo: Uint8Array, largura: Largura): Uint8Array {
  const p = JSON.parse(new TextDecoder().decode(conteudo)) as Payload;
  if (p.tipo === 'pedido') {
    return montarPedidoCozinha({
      comanda: p.comanda, garcom: p.garcom, hora: horaLocal(p.hora),
      itens: p.itens.map((i) => ({ quantidade: i.quantidade, nome: i.produto, escolhas: i.escolhas, observacao: i.observacao })),
    }, largura);
  }
  if (p.tipo === 'cancelamento') {
    const i = p.itens[0];
    return montarCancelamento({
      comanda: p.comanda, garcom: p.garcom, hora: horaLocal(p.hora),
      item: i ? `${i.quantidade}x ${i.produto}` : '', motivo: p.motivo,
    }, largura);
  }
  if (p.tipo === 'conferencia') return montarConferencia(p, largura);
  throw new Error('Conteúdo de impressão desconhecido');
}

/**
 * Imprime o que está pendente ou com erro. Linha sem impressora do papel (ou sem transporte para ela) continua
 * pendente, sem tentativa gasta: aparece na lista do caixa. Linha marcada como vista não imprime.
 */
export function processarFila(
  db: SqlDriver, transportes: (impressoraId: string) => Transporte | null,
): Promise<{ impressos: number; erros: number }> {
  // chamadas sobrepostas (timer + botão) dividem a mesma rodada: senão a mesma linha sairia duas vezes
  const rodando = emAndamento.get(db);
  if (rodando) return rodando;
  const rodada = processar(db, transportes).finally(() => emAndamento.delete(db));
  emAndamento.set(db, rodada);
  return rodada;
}

const emAndamento = new WeakMap<SqlDriver, Promise<{ impressos: number; erros: number }>>();

async function processar(
  db: SqlDriver, transportes: (impressoraId: string) => Transporte | null,
): Promise<{ impressos: number; erros: number }> {
  const linhas = db.all<LinhaFila>(
    `SELECT id, loja_id, papel, conteudo, impressora_id FROM fila_impressao
     WHERE estado IN ('pendente', 'erro') AND visto = 0 ORDER BY criado_em, rowid`,
  );
  let impressos = 0;
  let erros = 0;
  for (const l of linhas) {
    // linha com impressora definida (página de teste) usa essa; as demais, a primeira do papel
    const definida = l.impressora_id === null ? undefined : db.get<{ id: string; largura: Largura }>(
      'SELECT id, largura FROM impressoras WHERE loja_id = ? AND id = ?', [l.loja_id, l.impressora_id],
    );
    const impressora = definida ?? db.get<{ id: string; largura: Largura }>(
      'SELECT id, largura FROM impressoras WHERE loja_id = ? AND papel = ? ORDER BY rowid LIMIT 1', [l.loja_id, l.papel],
    );
    const transporte = impressora ? transportes(impressora.id) : null;
    if (!impressora || !transporte) continue;
    // a rodada espera cada envio: a linha pode ter mudado nesse meio-tempo (item cancelado, visto no caixa)
    const atual = db.get<{ conteudo: Uint8Array }>(
      "SELECT conteudo FROM fila_impressao WHERE id = ? AND visto = 0 AND estado IN ('pendente', 'erro')", [l.id],
    );
    if (!atual) continue;
    try {
      await transporte.enviar(renderizar(atual.conteudo, impressora.largura));
      db.run(
        `UPDATE fila_impressao SET estado = 'impresso', ja_impresso = 1, erro = NULL, impressora_id = ?, tentativas = tentativas + 1 WHERE id = ?`,
        [impressora.id, l.id],
      );
      impressos++;
    } catch (e) {
      db.run(
        `UPDATE fila_impressao SET estado = 'erro', erro = ?, impressora_id = ?, tentativas = tentativas + 1 WHERE id = ?`,
        [e instanceof Error ? e.message : String(e), impressora.id, l.id],
      );
      erros++;
    }
  }
  return { impressos, erros };
}

/** O caixa viu o pedido na lista e deu por entregue sem imprimir: o item conta como impresso, a linha não imprime. */
export function marcarVisto(db: SqlDriver, id: string): void {
  db.run('UPDATE fila_impressao SET visto = 1, ja_impresso = 1 WHERE id = ?', [id]);
}

/** Manda de novo para a fila (as tentativas ficam). Também desfaz o "visto"; `ja_impresso` fica, então o item segue contando como impresso. */
export function reimprimir(db: SqlDriver, id: string): void {
  db.run(`UPDATE fila_impressao SET estado = 'pendente', visto = 0, erro = NULL WHERE id = ?`, [id]);
}
