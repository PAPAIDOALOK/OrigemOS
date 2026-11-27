import { repo, type SqlDriver } from '@origem/db';
import type { Remoto } from './remoto';

const EPOCA = '1970-01-01T00:00:00.000Z';
const TAM_LOTE = 500;
const CHAVE_ENVIO = 'ultimo_envio_cadastros';
const CHAVE_RECEBIMENTO = 'ultimo_recebimento_cadastros';

function lerEstado(db: SqlDriver, chave: string): string {
  return db.get<{ valor: string | null }>('SELECT valor FROM sync_estado WHERE chave = ?', [chave])?.valor ?? EPOCA;
}

function gravarEstado(db: SqlDriver, chave: string, valor: string): void {
  db.run(
    'INSERT INTO sync_estado (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor',
    [chave, valor],
  );
}

const mensagem = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function sincronizar(
  db: SqlDriver,
  remoto: Remoto,
  agora: string,
): Promise<{ enviados: number; recebidos: number; erro: string | null }> {
  let enviados = 0;
  let recebidos = 0;
  try {
    // 1) movimentos pendentes, em lotes; marca só depois do lote confirmado
    for (;;) {
      const lote = repo.pendentesSync(db, TAM_LOTE);
      if (lote.length === 0) break;
      await remoto.enviarMovimentos(lote);
      repo.marcarSincronizados(db, lote.map((m) => m.id));
      enviados += lote.length;
    }

    // 2) cadastros alterados localmente desde o último envio
    const alterados = repo.cadastrosAlteradosDesde(db, lerEstado(db, CHAVE_ENVIO));
    if (alterados.insumos.length > 0 || alterados.produtos.length > 0) {
      await remoto.enviarCadastros(alterados);
    }
    gravarEstado(db, CHAVE_ENVIO, agora);

    // 3) cadastros remotos desde o último recebimento; última edição vence
    const desde = lerEstado(db, CHAVE_RECEBIMENTO);
    const remotos = await remoto.buscarCadastrosDesde(desde);
    let maior = desde;
    for (const r of remotos.insumos) {
      const local = db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM insumos WHERE id = ?', [r.id]);
      if (!local || r.atualizadoEm > local.atualizado_em) {
        repo.salvarInsumo(db, r);
        recebidos++;
      }
      if (r.atualizadoEm > maior) maior = r.atualizadoEm;
    }
    for (const r of remotos.produtos) {
      const local = repo.buscarProduto(db, r.lojaId, r.id);
      if (!local || r.atualizadoEm > local.atualizadoEm) {
        repo.salvarProduto(db, r);
        recebidos++;
      }
      if (r.atualizadoEm > maior) maior = r.atualizadoEm;
    }
    if (maior !== desde) gravarEstado(db, CHAVE_RECEBIMENTO, maior);
    return { enviados, recebidos, erro: null };
  } catch (e) {
    return { enviados, recebidos, erro: mensagem(e) };
  }
}
