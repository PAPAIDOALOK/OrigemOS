// A via do entregador: o papel que sai do caixa quando chega uma Entrega (e quando o dono pede de novo no quadro).
import { randomUUID } from 'node:crypto';
import { brutoDaLinha, ErroComando, ID_PRODUTO_TAXA_ENTREGA, textoDoItemPorPeso, textosDosSabores } from '@origem/core';
import { repo, type SqlDriver } from '@origem/db';
import type { ViaEntrega } from '@origem/impressao';
import { comandaComConta } from './servidor';

export const MSG_SO_ENTREGA_TEM_VIA = 'Só a entrega tem via do entregador';

/**
 * Põe a via da entrega da comanda na fila do papel `caixa` (sem impressora, ela aparece na fila da tela do caixa).
 * `numeroCozinha` é o do pedido da cozinha, o mesmo do quadro e do código de barras que o leitor Kanban lê; a comanda sem
 * item da cozinha não tem e a via sai sem código de barras. `numeroOnline` é o que o cliente vê no site.
 */
export function enfileirarViaEntrega(db: SqlDriver, lojaId: string, comandaId: string, agoraIso: string): void {
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
  const { estado, conta } = comandaComConta(db, lojaId, comandaId, produtos);
  const online = estado.online;
  if (online?.tipo !== 'entrega') throw new ErroComando(MSG_SO_ENTREGA_TEM_VIA);
  const ativos = new Map(estado.itens.filter((i) => !i.cancelado).map((i) => [i.id, i]));
  // o lançamento do pedido online tem como loteId o id do pedido na nuvem
  const lote = db.get<{ numero: number | null }>(
    `SELECT json_extract(dados, '$.numeroCozinha') AS numero FROM eventos
     WHERE loja_id = ? AND comanda_id = ? AND tipo = 'itens_lancados' AND json_extract(dados, '$.loteId') = ? LIMIT 1`,
    [lojaId, comandaId, online.pedidoNuvemId],
  );
  const itens: ViaEntrega['itens'] = conta.linhas.flatMap((l) => {
    const item = ativos.get(l.itemId);
    if (!item || item.produtoId === ID_PRODUTO_TAXA_ENTREGA) return [];
    const detalhes = [textoDoItemPorPeso(item, produtos), ...textosDosSabores(item.sabores, item.quantidade, produtos)]
      .filter((t): t is string => !!t);
    const nome = produtos.get(item.produtoId)?.nome ?? item.produtoId;
    return [{ quantidade: item.quantidade, nome: detalhes.length > 0 ? `${nome} (${detalhes.join('; ')})` : nome, totalCentavos: brutoDaLinha(item, l) }];
  });
  const via: Omit<ViaEntrega, 'logo'> = {
    ...(lote?.numero != null ? { numeroCozinha: lote.numero } : {}), numeroOnline: online.numero, nome: estado.nome ?? 'Cliente', telefone: online.telefone,
    endereco: online.endereco, itens, taxaCentavos: online.taxaCentavos, totalCentavos: conta.totalCentavos, pagamento: online.pagamento,
  };
  db.run(
    "INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, ?, 'caixa', ?, '[]', ?)",
    [randomUUID(), lojaId, new TextEncoder().encode(JSON.stringify({ tipo: 'via_entrega', ...via })), agoraIso],
  );
}
