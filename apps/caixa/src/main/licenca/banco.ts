// A cópia da `primeiraVez` no origem.db: um evento da loja (`licenca_primeira_vez`), só acrescentado. Apagar o
// `licenca.json` ou mexer na data dele não dá prazo de ativação novo, porque vale a mais antiga das duas.
import { randomUUID } from 'node:crypto';
import { montarEvento, type Autor, type Evento } from '@origem/core';
import { gravarPrimeiraVezDaLicenca, type SqlDriver } from '@origem/db';

/** Quem grava o evento: o próprio caixa, sem pessoa. */
const SISTEMA = 'sistema';

export interface PrimeiraVezNoBanco {
  /** a mais antiga `primeiraVez` gravada no banco, ou null */
  ler(): string | null;
  gravar(em: string): void;
}

export function primeiraVezNoBanco(db: SqlDriver, lojaId: string, aparelho: string): PrimeiraVezNoBanco {
  return {
    ler() {
      const datas = db.all<{ em: unknown }>(
        "SELECT json_extract(dados, '$.em') AS em FROM eventos WHERE loja_id = ? AND tipo = 'licenca_primeira_vez'", [lojaId],
      ).map((l) => (typeof l.em === 'string' ? Date.parse(l.em) : NaN)).filter((ms) => !Number.isNaN(ms));
      return datas.length > 0 ? new Date(Math.min(...datas)).toISOString() : null;
    },
    gravar(em) {
      const autor: Autor = {
        pessoa: { id: SISTEMA, lojaId, nome: 'Origem', gerente: false, ativo: true, atualizadoEm: em }, gerente: null, origem: 'caixa', aparelho,
      };
      const ctx = { lojaId, aparelho, agora: new Date().toISOString(), novoId: () => randomUUID() };
      // sem marcar o banco como em uso: a restauração da nuvem de uma reinstalação ainda precisa rodar
      gravarPrimeiraVezDaLicenca(db, montarEvento(ctx, autor, null, null, { tipo: 'licenca_primeira_vez', em }) as Extract<Evento, { tipo: 'licenca_primeira_vez' }>);
    },
  };
}
