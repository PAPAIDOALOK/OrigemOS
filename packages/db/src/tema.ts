import { ErroComando, exigirCaixa, exigirGerente, montarEvento, temaDaLoja, validarParcialTema, type Autor, type Contexto, type ParcialTema } from '@origem/core';
import { gravarEventos, jaExecutado } from './comandas';
import type { SqlDriver } from './driver';
import { eventosDoTipo } from './minhaLojaLeitura';

export type EscolhaTemaLida = ReturnType<typeof temaDaLoja>;

/** O tema da loja agora (o padrão com as escolhas salvas juntadas em ordem). */
export function temaDaLojaNoBanco(db: SqlDriver, lojaId: string): EscolhaTemaLida {
  return temaDaLoja(eventosDoTipo(db, lojaId, 'tema_configurado'));
}

/**
 * Salva o tema da loja com os campos de `parcial` (juntados com o tema anterior na leitura). Só o gerente. A paleta
 * personalizada precisa das três cores, neste parcial ou já salvas. Repetir o mesmo `configId` não grava nada de novo.
 */
export function configurarTema(
  db: SqlDriver, c: { configId: string; parcial: ParcialTema }, autor: Autor, ctx: Contexto,
): { tema: EscolhaTemaLida; jaExecutado: boolean } {
  exigirCaixa(autor);
  const parcial = validarParcialTema(c.parcial);
  const gerente = exigirGerente(autor);
  return db.transaction(() => {
    const ja = jaExecutado(db, ctx, `tema:${c.configId}`);
    if (!ja) {
      if (parcial.paleta === 'personalizada' && !parcial.personalizada && !temaDaLojaNoBanco(db, ctx.lojaId).personalizada) {
        throw new ErroComando('Escolha as cores da paleta');
      }
      gravarEventos(db, [montarEvento(ctx, autor, null, null, { tipo: 'tema_configurado', configId: c.configId, gerenteId: gerente.id, parcial })]);
    }
    return { tema: temaDaLojaNoBanco(db, ctx.lojaId), jaExecutado: ja };
  });
}
