import { normalizarRegraLeveN, validarRegraLeveN, type Insumo, type Movimento, type Produto, type RegraLeveN, type Saldo, type TipoMovimento } from '@origem/core';
import type { SqlDriver } from './driver';
import { MIGRACOES } from './schema';

/** chave em sync_estado: 'sim' = banco restaurado da nuvem ou com dados gravados aqui (não restaura mais). */
const CHAVE_RESTAURADO = 'restaurado';

/** Aplica as migrações pendentes, cada uma na sua transação (junto com o novo user_version). */
export function migrar(db: SqlDriver): void {
  const atual = db.get<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
  for (let v = atual; v < MIGRACOES.length; v++) {
    db.transaction(() => {
      db.exec(MIGRACOES[v]!);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

export interface FiltroMovimentos {
  insumoId?: string; tipo?: TipoMovimento; de?: string; ate?: string; referencia?: string;
  /** página: mais recentes primeiro (criado_em DESC); offset só vale com limite */
  limite?: number; offset?: number;
}

/** Linha da tabela `eventos` como vai e vem da nuvem; `dados` é o JSON em texto. */
export interface LinhaEvento {
  id: string; seq: number; loja_id: string; comanda_id: string | null; sessao_id: string | null; tipo: string; dados: string;
  pessoa_id: string; aparelho: string; criado_em: string;
}

interface LinhaInsumo {
  id: string; loja_id: string; nome: string; unidade: Insumo['unidade']; tipo: Insumo['tipo'];
  volume_ml: number | null; embalagens: string; estoque_minimo: number; ativo: number; atualizado_em: string;
  receita: string | null; tarjas: string;
}
interface LinhaProduto {
  id: string; loja_id: string; nome: string; categoria: string; preco_centavos: number; codigo: string | null;
  faixas_preco: string; ficha: string; combo: string | null; promocao: string | null; ativo: number; atualizado_em: string;
}
interface LinhaMovimento {
  id: string; loja_id: string; insumo_id: string; parte: Movimento['parte']; quantidade: number; tipo: TipoMovimento;
  custo_unitario_centavos: number | null; custo_total_centavos: number | null; referencia: string | null; aparelho: string; criado_em: string;
}

/** receita e tarjas só aparecem quando existem (ausente = comprado pronto, sem tarja), como no tipo `Insumo`. */
const paraInsumo = (r: LinhaInsumo): Insumo => {
  const tarjas = JSON.parse(r.tarjas) as Insumo['tarjas'];
  return {
    id: r.id, lojaId: r.loja_id, nome: r.nome, unidade: r.unidade, tipo: r.tipo, volumeMl: r.volume_ml,
    embalagens: JSON.parse(r.embalagens), estoqueMinimo: r.estoque_minimo, ativo: r.ativo === 1, atualizadoEm: r.atualizado_em,
    ...(r.receita === null ? {} : { receita: JSON.parse(r.receita) }),
    ...(tarjas && tarjas.length > 0 ? { tarjas } : {}),
  };
};
const paraProduto = (r: LinhaProduto): Produto => ({
  id: r.id, lojaId: r.loja_id, nome: r.nome, categoria: r.categoria, precoCentavos: r.preco_centavos, codigo: r.codigo,
  faixasPreco: JSON.parse(r.faixas_preco), ficha: JSON.parse(r.ficha),
  combo: r.combo === null ? null : JSON.parse(r.combo), promocao: r.promocao === null ? null : JSON.parse(r.promocao), ativo: r.ativo === 1, atualizadoEm: r.atualizado_em,
});
const paraMovimento = (r: LinhaMovimento): Movimento => ({
  id: r.id, lojaId: r.loja_id, insumoId: r.insumo_id, parte: r.parte, quantidade: r.quantidade, tipo: r.tipo,
  custoUnitarioCentavos: r.custo_unitario_centavos, custoTotalCentavos: r.custo_total_centavos, referencia: r.referencia, aparelho: r.aparelho, criadoEm: r.criado_em,
});

export const repo = {
  salvarInsumo(db: SqlDriver, i: Insumo): void {
    db.run(
      `INSERT INTO insumos (id, loja_id, nome, unidade, tipo, volume_ml, embalagens, estoque_minimo, ativo, atualizado_em, receita, tarjas)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, unidade = excluded.unidade,
         tipo = excluded.tipo, volume_ml = excluded.volume_ml, embalagens = excluded.embalagens,
         estoque_minimo = excluded.estoque_minimo, ativo = excluded.ativo, atualizado_em = excluded.atualizado_em,
         receita = excluded.receita, tarjas = excluded.tarjas`,
      [i.id, i.lojaId, i.nome, i.unidade, i.tipo, i.volumeMl, JSON.stringify(i.embalagens), i.estoqueMinimo, i.ativo ? 1 : 0, i.atualizadoEm,
        i.receita == null ? null : JSON.stringify(i.receita), JSON.stringify(i.tarjas ?? [])],
    );
  },

  listarInsumos(db: SqlDriver, lojaId: string): Insumo[] {
    return db.all<LinhaInsumo>('SELECT * FROM insumos WHERE loja_id = ? ORDER BY rowid', [lojaId]).map(paraInsumo);
  },

  salvarProduto(db: SqlDriver, p: Produto): void {
    db.run(
      `INSERT INTO produtos (id, loja_id, nome, categoria, preco_centavos, codigo, faixas_preco, ficha, combo, promocao, ativo, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, categoria = excluded.categoria,
         preco_centavos = excluded.preco_centavos, codigo = excluded.codigo, faixas_preco = excluded.faixas_preco,
         ficha = excluded.ficha, combo = excluded.combo, promocao = excluded.promocao, ativo = excluded.ativo,
         atualizado_em = excluded.atualizado_em`,
      [p.id, p.lojaId, p.nome, p.categoria, p.precoCentavos, p.codigo, JSON.stringify(p.faixasPreco), JSON.stringify(p.ficha),
        p.combo == null ? null : JSON.stringify(p.combo), p.promocao == null ? null : JSON.stringify(p.promocao), p.ativo ? 1 : 0, p.atualizadoEm],
    );
  },

  listarProdutos(db: SqlDriver, lojaId: string): Produto[] {
    return db.all<LinhaProduto>('SELECT * FROM produtos WHERE loja_id = ? ORDER BY rowid', [lojaId]).map(paraProduto);
  },

  /** Grava a regra Leve N já normalizada (formato antigo vira o atual); regra inválida é recusada. */
  salvarRegraLeveN(db: SqlDriver, regra: RegraLeveN): void {
    validarRegraLeveN(regra);
    const r = normalizarRegraLeveN(regra);
    db.run(
      `INSERT INTO regras_leve_n (id, loja_id, dados, atualizado_em, sincronizado) VALUES (?, ?, ?, ?, 0)
       ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, dados = excluded.dados,
         atualizado_em = excluded.atualizado_em, sincronizado = 0`,
      [r.id, r.lojaId, JSON.stringify(r), r.atualizadoEm],
    );
  },

  /**
   * Regra Leve N vinda da nuvem: só normaliza e nunca lança erro. Inválida é gravada como veio, mas inativa
   * (não entra no cálculo). Já fica como sincronizada. As telas usam `salvarRegraLeveN`, que valida.
   */
  receberRegraLeveN(db: SqlDriver, regra: RegraLeveN): void {
    const r = normalizarRegraLeveN(regra);
    let valida = true;
    try {
      validarRegraLeveN(r);
    } catch {
      valida = false;
    }
    const gravada = valida ? r : { ...r, ativa: false };
    db.run(
      `INSERT INTO regras_leve_n (id, loja_id, dados, atualizado_em, sincronizado) VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, dados = excluded.dados,
         atualizado_em = excluded.atualizado_em, sincronizado = 1`,
      [gravada.id, gravada.lojaId, JSON.stringify(gravada), gravada.atualizadoEm],
    );
  },

  /** `atualizado_em` da regra local (para "última edição vence"), ou undefined se não existe. */
  regraLeveNAtualizadaEm(db: SqlDriver, lojaId: string, id: string): string | undefined {
    return db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM regras_leve_n WHERE loja_id = ? AND id = ?', [lojaId, id])
      ?.atualizado_em;
  },

  /** Regras alteradas depois de `iso` (estrito), de todas as lojas, como os cadastros. */
  regrasLeveNAlteradasDesde(db: SqlDriver, iso: string): RegraLeveN[] {
    return db.all<{ dados: string }>('SELECT dados FROM regras_leve_n WHERE atualizado_em > ? ORDER BY rowid', [iso])
      .map((l) => normalizarRegraLeveN(JSON.parse(l.dados) as RegraLeveN));
  },

  /** Marca como sincronizadas as regras enviadas, só se não mudaram depois do envio. */
  marcarRegrasLeveNSincronizadas(db: SqlDriver, regras: Pick<RegraLeveN, 'id' | 'atualizadoEm'>[]): void {
    db.transaction(() => {
      for (const r of regras) {
        db.run('UPDATE regras_leve_n SET sincronizado = 1 WHERE id = ? AND atualizado_em = ?', [r.id, r.atualizadoEm]);
      }
    });
  },

  /** Todas as regras Leve N da loja (ativas ou não), na ordem de cadastro, no formato atual. */
  listarRegrasLeveN(db: SqlDriver, lojaId: string): RegraLeveN[] {
    return db.all<{ dados: string }>('SELECT dados FROM regras_leve_n WHERE loja_id = ? ORDER BY rowid', [lojaId])
      .map((l) => normalizarRegraLeveN(JSON.parse(l.dados) as RegraLeveN));
  },

  /** `sincronizado`: true só para movimentos que vieram da nuvem (restauração), para não reenviá-los. */
  inserirMovimentos(db: SqlDriver, ms: Movimento[], opcoes: { sincronizado?: boolean } = {}): number {
    const sinc = opcoes.sincronizado ? 1 : 0;
    return db.transaction(() => {
      let n = 0;
      for (const m of ms) {
        n += db.run(
          `INSERT INTO movimentos (id, loja_id, insumo_id, parte, quantidade, tipo, custo_unitario_centavos, custo_total_centavos,
             referencia, aparelho, criado_em, sincronizado)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO NOTHING`,
          [m.id, m.lojaId, m.insumoId, m.parte, m.quantidade, m.tipo, m.custoUnitarioCentavos, m.custoTotalCentavos ?? null, m.referencia, m.aparelho, m.criadoEm, sinc],
        );
      }
      // movimento local (não veio da nuvem): o banco está em uso e nunca mais é restaurado por cima
      if (!opcoes.sincronizado && ms.length > 0) repo.marcarBancoEmUso(db);
      return n;
    });
  },

  listarMovimentos(
    db: SqlDriver,
    f: FiltroMovimentos & { lojaId: string },
  ): Movimento[] {
    const where = ['loja_id = ?'];
    const params: unknown[] = [f.lojaId];
    if (f.insumoId !== undefined) { where.push('insumo_id = ?'); params.push(f.insumoId); }
    if (f.tipo !== undefined) { where.push('tipo = ?'); params.push(f.tipo); }
    if (f.de !== undefined) { where.push('criado_em >= ?'); params.push(f.de); }
    if (f.ate !== undefined) { where.push('criado_em <= ?'); params.push(f.ate); }
    if (f.referencia !== undefined) { where.push('referencia = ?'); params.push(f.referencia); }
    // com limite: página dos mais recentes primeiro (histórico); sem limite: tudo em ordem cronológica
    let sql = `SELECT * FROM movimentos WHERE ${where.join(' AND ')}`;
    if (f.limite !== undefined) {
      sql += ' ORDER BY criado_em DESC, rowid DESC LIMIT ? OFFSET ?';
      params.push(f.limite, f.offset ?? 0);
    } else {
      sql += ' ORDER BY criado_em, rowid';
    }
    return db.all<LinhaMovimento>(sql, params).map(paraMovimento);
  },

  buscarProduto(db: SqlDriver, lojaId: string, id: string): Produto | undefined {
    const l = db.get<LinhaProduto>('SELECT * FROM produtos WHERE loja_id = ? AND id = ?', [lojaId, id]);
    return l ? paraProduto(l) : undefined;
  },

  saldos(db: SqlDriver, lojaId: string, insumoIds?: string[]): Map<string, Saldo> {
    const params: unknown[] = [lojaId];
    let filtro = '';
    if (insumoIds !== undefined) {
      if (insumoIds.length === 0) return new Map();
      filtro = ` AND insumo_id IN (${insumoIds.map(() => '?').join(',')})`;
      params.push(...insumoIds);
    }
    const linhas = db.all<{ insumo_id: string; parte: string; soma: number }>(
      `SELECT insumo_id, parte, SUM(quantidade) AS soma FROM movimentos WHERE loja_id = ?${filtro} GROUP BY insumo_id, parte ORDER BY MIN(rowid)`,
      params,
    );
    const mapa = new Map<string, Saldo>();
    for (const l of linhas) {
      const s = mapa.get(l.insumo_id) ?? { insumoId: l.insumo_id, principal: 0, abertaMl: 0 };
      if (l.parte === 'aberta') s.abertaMl = l.soma; else s.principal = l.soma;
      mapa.set(l.insumo_id, s);
    }
    return mapa;
  },

  /** há algum movimento no banco (de qualquer loja)? */
  temMovimentos(db: SqlDriver): boolean {
    return db.get<{ x: number }>('SELECT 1 AS x FROM movimentos LIMIT 1') !== undefined;
  },

  /**
   * Banco de reinstalação, que pode ser restaurado da nuvem: sem movimentos, sem eventos e nunca marcado como
   * restaurado/em uso. Um cardápio sem ficha técnica gera só eventos, então movimentos sozinhos não bastam. A
   * `primeiraVez` da licença não conta: ela é gravada ao abrir o caixa, antes da restauração.
   */
  bancoVazio(db: SqlDriver): boolean {
    if (repo.temMovimentos(db)) return false;
    if (db.get("SELECT 1 AS x FROM eventos WHERE tipo <> 'licenca_primeira_vez' LIMIT 1") !== undefined) return false;
    return db.get<{ valor: string | null }>('SELECT valor FROM sync_estado WHERE chave = ?', [CHAVE_RESTAURADO])?.valor !== 'sim';
  },

  /** Marca o banco como restaurado ou com dados locais: a restauração da nuvem não roda mais. */
  marcarBancoEmUso(db: SqlDriver): void {
    db.run(
      `INSERT INTO sync_estado (chave, valor) VALUES (?, 'sim') ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor`,
      [CHAVE_RESTAURADO],
    );
  },

  pendentesSync(db: SqlDriver, limite: number): Movimento[] {
    return db
      .all<LinhaMovimento>('SELECT * FROM movimentos WHERE sincronizado = 0 ORDER BY rowid LIMIT ?', [limite])
      .map(paraMovimento);
  },

  marcarSincronizados(db: SqlDriver, ids: string[]): void {
    const TAM = 500;
    for (let i = 0; i < ids.length; i += TAM) {
      const lote = ids.slice(i, i + TAM);
      db.run(`UPDATE movimentos SET sincronizado = 1 WHERE id IN (${lote.map(() => '?').join(',')})`, lote);
    }
  },

  /** Eventos das comandas ainda não enviados, na ordem de gravação. `dados` segue como texto JSON. */
  eventosPendentes(db: SqlDriver, limite: number): LinhaEvento[] {
    return db.all<LinhaEvento>(
      `SELECT id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em
       FROM eventos WHERE sincronizado = 0 ORDER BY seq, rowid LIMIT ?`,
      [limite],
    );
  },

  marcarEventosSincronizados(db: SqlDriver, ids: string[]): void {
    const TAM = 500;
    for (let i = 0; i < ids.length; i += TAM) {
      const lote = ids.slice(i, i + TAM);
      db.run(`UPDATE eventos SET sincronizado = 1 WHERE id IN (${lote.map(() => '?').join(',')})`, lote);
    }
  },

  /** Grava eventos vindos da nuvem já como sincronizados, mantendo o seq de origem; id repetido é ignorado. Devolve quantos entraram. */
  inserirEventosRecebidos(db: SqlDriver, linhas: LinhaEvento[]): number {
    return db.transaction(() => {
      let n = 0;
      for (const l of linhas) {
        n += db.run(
          `INSERT INTO eventos (id, seq, loja_id, comanda_id, sessao_id, tipo, dados, pessoa_id, aparelho, criado_em, sincronizado)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
           ON CONFLICT(id) DO NOTHING`,
          [l.id, l.seq, l.loja_id, l.comanda_id, l.sessao_id, l.tipo, l.dados, l.pessoa_id, l.aparelho, l.criado_em],
        );
      }
      return n;
    });
  },

  cadastrosAlteradosDesde(db: SqlDriver, iso: string): { insumos: Insumo[]; produtos: Produto[] } {
    return {
      insumos: db.all<LinhaInsumo>('SELECT * FROM insumos WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraInsumo),
      produtos: db.all<LinhaProduto>('SELECT * FROM produtos WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraProduto),
    };
  },
};
