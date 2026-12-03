import { validarBalanca, type Balanca } from '@origem/core';
import type { SqlDriver } from './driver';

interface LinhaBalanca {
  id: string; loja_id: string; nome: string; marca: string; modelo: string; tipo: Balanca['tipo']; prefixo: string;
  digitos: number; ativo: number; atualizado_em: string;
}

const paraBalanca = (r: LinhaBalanca): Balanca => ({
  id: r.id, lojaId: r.loja_id, nome: r.nome, marca: r.marca, modelo: r.modelo, tipo: r.tipo, prefixo: r.prefixo,
  digitos: r.digitos as Balanca['digitos'], ativo: r.ativo === 1, atualizadoEm: r.atualizado_em,
});

/** Grava a linha inteira; `sincronizado`: 1 só para o que veio da nuvem. */
function gravar(db: SqlDriver, b: Balanca, sincronizado: 0 | 1): void {
  db.run(
    `INSERT INTO balancas (id, loja_id, nome, marca, modelo, tipo, prefixo, digitos, ativo, atualizado_em, sincronizado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, marca = excluded.marca,
       modelo = excluded.modelo, tipo = excluded.tipo, prefixo = excluded.prefixo, digitos = excluded.digitos,
       ativo = excluded.ativo, atualizado_em = excluded.atualizado_em, sincronizado = excluded.sincronizado`,
    [b.id, b.lojaId, b.nome, b.marca, b.modelo, b.tipo, b.prefixo, b.digitos, b.ativo ? 1 : 0, b.atualizadoEm, sincronizado],
  );
}

/** Valida pelo core e grava (nome, marca e modelo aparados); `ativo` grava como veio. */
export function salvarBalanca(db: SqlDriver, b: Balanca): void {
  validarBalanca(b);
  gravar(db, { ...b, nome: b.nome.trim(), marca: (b.marca ?? '').trim(), modelo: (b.modelo ?? '').trim() }, 0);
}

export function buscarBalanca(db: SqlDriver, lojaId: string, id: string): Balanca | undefined {
  const l = db.get<LinhaBalanca>('SELECT * FROM balancas WHERE loja_id = ? AND id = ?', [lojaId, id]);
  return l ? paraBalanca(l) : undefined;
}

const porNome = new Intl.Collator('pt-BR', { sensitivity: 'base' });

/** Balanças da loja por nome (ordem do português); empate: quem foi cadastrada antes. Padrão: só as ativas. */
export function listarBalancas(db: SqlDriver, lojaId: string, opcoes: { arquivadas?: boolean } = {}): Balanca[] {
  return db.all<LinhaBalanca>('SELECT * FROM balancas WHERE loja_id = ? AND ativo = ? ORDER BY rowid', [lojaId, opcoes.arquivadas ? 0 : 1])
    .map(paraBalanca).sort((a, b) => porNome.compare(a.nome, b.nome));
}

/** Arquiva (`ativo` = 0: some da lista e não lê mais etiquetas). */
export function arquivarBalanca(db: SqlDriver, lojaId: string, id: string, agora: string): void {
  if (!buscarBalanca(db, lojaId, id)) throw new Error('Balança não encontrada');
  db.run('UPDATE balancas SET ativo = 0, atualizado_em = ?, sincronizado = 0 WHERE loja_id = ? AND id = ?', [agora, lojaId, id]);
}

/** Balanças alteradas depois de `iso` (estrito), de todas as lojas. */
export function balancasAlteradasDesde(db: SqlDriver, iso: string): Balanca[] {
  return db.all<LinhaBalanca>('SELECT * FROM balancas WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraBalanca);
}

/** `atualizado_em` da balança local (para "última edição vence"), ou undefined se não existe. */
export function balancaAtualizadaEm(db: SqlDriver, lojaId: string, id: string): string | undefined {
  return db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM balancas WHERE loja_id = ? AND id = ?', [lojaId, id])?.atualizado_em;
}

/** Marca como sincronizadas as balanças enviadas, só se não mudaram depois do envio. */
export function marcarBalancasSincronizadas(db: SqlDriver, lista: Pick<Balanca, 'id' | 'atualizadoEm'>[]): void {
  db.transaction(() => {
    for (const b of lista) db.run('UPDATE balancas SET sincronizado = 1 WHERE id = ? AND atualizado_em = ?', [b.id, b.atualizadoEm]);
  });
}

const texto = (v: unknown, padrao: string): string => (typeof v === 'string' ? v : padrao);

/**
 * Balança vinda da nuvem: grava como veio, sem validar, já como sincronizada (campo faltando vira o padrão). Nunca
 * lança: sem id, loja ou data devolve false.
 */
export function receberBalanca(db: SqlDriver, b: Balanca): boolean {
  try {
    if (typeof b?.id !== 'string' || typeof b.lojaId !== 'string' || typeof b.atualizadoEm !== 'string') return false;
    gravar(db, {
      id: b.id, lojaId: b.lojaId, nome: texto(b.nome, ''), marca: texto(b.marca, ''), modelo: texto(b.modelo, ''),
      tipo: b.tipo === 'preco' || b.tipo === 'visor' ? b.tipo : 'peso', prefixo: texto(b.prefixo, '2'),
      digitos: b.digitos === 4 || b.digitos === 5 ? b.digitos : 6, ativo: b.ativo !== false, atualizadoEm: b.atualizadoEm,
    }, 1);
    return true;
  } catch {
    return false;
  }
}
