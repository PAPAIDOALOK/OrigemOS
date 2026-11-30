import type { Evento } from '@origem/core';
import { paraEvento } from './comandas';
import type { SqlDriver } from './driver';

type LinhaDeEvento = Parameters<typeof paraEvento>[0];

/** Os eventos de compras e contas a pagar da loja, em ordem de gravação. */
export function eventosCompras(db: SqlDriver, lojaId: string): Evento[] {
  return db.all<LinhaDeEvento>(
    `SELECT * FROM eventos WHERE loja_id = ? AND tipo IN ('compra_lancada', 'compra_estornada', 'conta_paga', 'conta_pagamento_estornado')
     ORDER BY seq, rowid`,
    [lojaId],
  ).map(paraEvento);
}
