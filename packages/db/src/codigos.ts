import type { SqlDriver } from './driver';

export interface CodigoInsumo {
  id: string;
  lojaId: string;
  tipo: 'ean' | 'fornecedor';
  /** O EAN, ou 'cnpj:cProd' do fornecedor. */
  codigo: string;
  insumoId: string | null;
  embalagem: string | null;
  atualizadoEm: string;
}

interface LinhaCodigo {
  id: string; loja_id: string; tipo: CodigoInsumo['tipo']; codigo: string; insumo_id: string | null; embalagem: string | null;
  atualizado_em: string;
}

const paraCodigo = (r: LinhaCodigo): CodigoInsumo => ({
  id: r.id, lojaId: r.loja_id, tipo: r.tipo, codigo: r.codigo, insumoId: r.insumo_id, embalagem: r.embalagem, atualizadoEm: r.atualizado_em,
});

/** Upsert por (loja, tipo, código): quem já existe mantém o id e troca o resto. */
function gravar(db: SqlDriver, c: CodigoInsumo, sincronizado: 0 | 1): void {
  db.run(
    `INSERT INTO codigos_insumo (id, loja_id, tipo, codigo, insumo_id, embalagem, atualizado_em, sincronizado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(loja_id, tipo, codigo) DO UPDATE SET insumo_id = excluded.insumo_id, embalagem = excluded.embalagem,
       atualizado_em = excluded.atualizado_em, sincronizado = excluded.sincronizado`,
    [c.id, c.lojaId, c.tipo, c.codigo, c.insumoId, c.embalagem, c.atualizadoEm, sincronizado],
  );
}

/** Aprende (ou corrige) o código: repetir o mesmo (loja, tipo, código) mantém o id já gravado. */
export function salvarCodigo(db: SqlDriver, c: CodigoInsumo): void {
  gravar(db, c, 0);
}

export function acharCodigo(db: SqlDriver, lojaId: string, tipo: CodigoInsumo['tipo'], codigo: string): CodigoInsumo | undefined {
  const l = db.get<LinhaCodigo>('SELECT * FROM codigos_insumo WHERE loja_id = ? AND tipo = ? AND codigo = ?', [lojaId, tipo, codigo]);
  return l ? paraCodigo(l) : undefined;
}

/** Todos os códigos de barras (EAN) cadastrados da loja: o do produto e o de cada embalagem de compra. */
export function listarCodigosEan(db: SqlDriver, lojaId: string): CodigoInsumo[] {
  return db.all<LinhaCodigo>("SELECT * FROM codigos_insumo WHERE loja_id = ? AND tipo = 'ean' ORDER BY rowid", [lojaId]).map(paraCodigo);
}

/** Códigos alterados depois de `iso` (estrito), de todas as lojas. */
export function codigosAlteradosDesde(db: SqlDriver, iso: string): CodigoInsumo[] {
  return db.all<LinhaCodigo>('SELECT * FROM codigos_insumo WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraCodigo);
}

/** `atualizado_em` do código local (por id), ou undefined se não existe. */
export function codigoAtualizadoEm(db: SqlDriver, lojaId: string, id: string): string | undefined {
  return db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM codigos_insumo WHERE loja_id = ? AND id = ?', [lojaId, id])?.atualizado_em;
}

/** Marca como sincronizados os códigos enviados, só se não mudaram depois do envio. */
export function marcarCodigosSincronizados(db: SqlDriver, lista: Pick<CodigoInsumo, 'id' | 'atualizadoEm'>[]): void {
  db.transaction(() => {
    for (const c of lista) db.run('UPDATE codigos_insumo SET sincronizado = 1 WHERE id = ? AND atualizado_em = ?', [c.id, c.atualizadoEm]);
  });
}

/**
 * Código vindo da nuvem: grava como veio, já sincronizado. Se a loja já tem o mesmo (tipo, código), o mais novo vence
 * e o id local fica. Nunca lança: dado inválido devolve false.
 */
export function receberCodigo(db: SqlDriver, c: CodigoInsumo): boolean {
  try {
    if (typeof c?.id !== 'string' || typeof c.lojaId !== 'string' || typeof c.atualizadoEm !== 'string'
      || typeof c.codigo !== 'string' || (c.tipo !== 'ean' && c.tipo !== 'fornecedor')) return false;
    const local = acharCodigo(db, c.lojaId, c.tipo, c.codigo);
    if (local && local.atualizadoEm > c.atualizadoEm) return false;
    gravar(db, {
      ...c, insumoId: typeof c.insumoId === 'string' ? c.insumoId : null,
      embalagem: typeof c.embalagem === 'string' ? c.embalagem : null,
    }, 1);
    return true;
  } catch {
    return false;
  }
}
