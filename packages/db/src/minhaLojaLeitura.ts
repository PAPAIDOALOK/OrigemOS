import { configMinhaLoja, ultimaOrganizacao, type ConfigMinhaLoja, type Evento, type Organizacao } from '@origem/core';
import { paraEvento } from './comandas';
import type { SqlDriver } from './driver';

type LinhaDeEvento = Parameters<typeof paraEvento>[0];

/** Os eventos da loja de um tipo, na ordem de gravação. */
export function eventosDoTipo(db: SqlDriver, lojaId: string, tipo: Evento['tipo']): Evento[] {
  return db.all<LinhaDeEvento>('SELECT * FROM eventos WHERE loja_id = ? AND tipo = ? ORDER BY seq, rowid', [lojaId, tipo]).map(paraEvento);
}

/** A configuração da Minha loja (o padrão com as definições juntadas em ordem). */
export function minhaLojaDaLoja(db: SqlDriver, lojaId: string): ConfigMinhaLoja {
  return configMinhaLoja(eventosDoTipo(db, lojaId, 'minha_loja_configurada'));
}

/** A organização das categorias (a última gravada), ou null se nunca organizou. */
export function organizacaoDaLoja(db: SqlDriver, lojaId: string): Organizacao | null {
  return ultimaOrganizacao(eventosDoTipo(db, lojaId, 'categorias_organizadas'));
}

export interface Visibilidade { balcao: boolean; online: boolean }

/** A visibilidade de todos os produtos que já tiveram uma definição (o padrão é ligado; cada campo vale pela última definição). */
export function visibilidadeDaLoja(db: SqlDriver, lojaId: string): Map<string, Visibilidade> {
  const mapa = new Map<string, Visibilidade>();
  for (const e of eventosDoTipo(db, lojaId, 'cardapio_visibilidade')) {
    if (e.tipo !== 'cardapio_visibilidade') continue;
    const v = mapa.get(e.produtoId) ?? { balcao: true, online: true };
    mapa.set(e.produtoId, { balcao: e.balcao ?? v.balcao, online: e.online ?? v.online });
  }
  return mapa;
}

/** A visibilidade de um produto (uma consulta só, para quem confere um produto de cada vez). */
export function visibilidadeDoProduto(db: SqlDriver, lojaId: string, produtoId: string): Visibilidade {
  const ultimo = (campo: 'balcao' | 'online'): boolean => {
    const r = db.get<{ v: number }>(
      `SELECT json_extract(dados, '$.${campo}') AS v FROM eventos
       WHERE loja_id = ? AND tipo = 'cardapio_visibilidade' AND json_extract(dados, '$.produtoId') = ?
         AND json_extract(dados, '$.${campo}') IS NOT NULL ORDER BY seq DESC, rowid DESC LIMIT 1`,
      [lojaId, produtoId],
    );
    return r === undefined ? true : r.v === 1;
  };
  return { balcao: ultimo('balcao'), online: ultimo('online') };
}
