import {
  balancaAtualizadaEm, balancasAlteradasDesde, marcarBalancasSincronizadas, receberBalanca,
  clienteAtualizadoEm, clientesAlteradosDesde, codigoAtualizadoEm, codigosAlteradosDesde, configsLojaAlteradasDesde,
  fornecedorAtualizadoEm, fornecedoresAlteradosDesde, lerConfigLoja, marcarClientesSincronizados, marcarCodigosSincronizados,
  marcarFornecedoresSincronizados, receberCliente, receberCodigo, receberConfigLoja, receberFornecedor, repo, type SqlDriver,
} from '@origem/db';
import { PAGINA_EVENTOS, PAGINA_MOVIMENTOS, type Remoto } from './remoto';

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

/**
 * Aplica os cadastros remotos (insumos, produtos, regras Leve N, config da loja, clientes, fornecedores, códigos e balanças) desde o último recebimento
 * (última edição vence). Devolve quantos gravou. Regra ou config inválida da nuvem é gravada sem lançar erro.
 */
export async function receberCadastros(db: SqlDriver, remoto: Remoto): Promise<number> {
  let recebidos = 0;
  const desde = lerEstado(db, CHAVE_RECEBIMENTO);
  const remotos = await remoto.buscarCadastrosDesde(desde);
  for (const r of remotos.insumos) {
    const local = db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM insumos WHERE loja_id = ? AND id = ?', [r.lojaId, r.id]);
    if (!local || r.atualizadoEm > local.atualizado_em) {
      repo.salvarInsumo(db, r);
      recebidos++;
    }
  }
  for (const r of remotos.produtos) {
    const local = repo.buscarProduto(db, r.lojaId, r.id);
    if (!local || r.atualizadoEm > local.atualizadoEm) {
      repo.salvarProduto(db, r);
      recebidos++;
    }
  }
  for (const r of remotos.regrasLeveN) {
    const local = repo.regraLeveNAtualizadaEm(db, r.lojaId, r.id);
    if (local === undefined || r.atualizadoEm > local) {
      repo.receberRegraLeveN(db, r);
      recebidos++;
    }
  }
  for (const c of remotos.configsLoja) {
    const local = lerConfigLoja(db, c.lojaId).atualizadoEm;
    if (local === null || c.atualizadoEm > local) {
      receberConfigLoja(db, c);
      recebidos++;
    }
  }
  for (const c of remotos.clientes) {
    const local = clienteAtualizadoEm(db, c.lojaId, c.id);
    if (local === undefined || c.atualizadoEm > local) {
      if (receberCliente(db, c)) recebidos++;
    }
  }
  for (const f of remotos.fornecedores) {
    const local = fornecedorAtualizadoEm(db, f.lojaId, f.id);
    if (local === undefined || f.atualizadoEm > local) {
      if (receberFornecedor(db, f)) recebidos++;
    }
  }
  for (const c of remotos.codigosInsumo) {
    // pelo id local; se a nuvem tem o mesmo código com outro id, `receberCodigo` casa pela chave (tipo, código) e decide pela data
    const local = codigoAtualizadoEm(db, c.lojaId, c.id);
    if (local === undefined || c.atualizadoEm > local) {
      if (receberCodigo(db, c)) recebidos++;
    }
  }
  for (const b of remotos.balancas ?? []) {
    const local = balancaAtualizadaEm(db, b.lojaId, b.id);
    if (local === undefined || b.atualizadoEm > local) {
      if (receberBalanca(db, b)) recebidos++;
    }
  }
  if (remotos.cursor !== desde) gravarEstado(db, CHAVE_RECEBIMENTO, remotos.cursor);
  return recebidos;
}

/**
 * Reinstalação: com o banco local vazio (`repo.bancoVazio`: sem movimentos, sem eventos, nunca restaurado), puxa
 * todos os movimentos da nuvem e grava como já sincronizados (não voltam a subir). Tudo numa transação só, depois de baixar todas as páginas: se a rede cair no
 * meio, nada fica pela metade e a próxima tentativa recomeça. Com dados locais, não faz nada.
 * Os eventos das comandas da loja vêm junto, na mesma transação (`restaurados` conta só movimentos).
 */
export async function restaurarMovimentos(db: SqlDriver, remoto: Remoto, lojaId: string): Promise<{ restaurados: number; pulou: boolean }> {
  if (!repo.bancoVazio(db)) return { restaurados: 0, pulou: true };
  const todos: Awaited<ReturnType<Remoto['buscarMovimentos']>> = [];
  for (let pagina = 0; ; pagina++) {
    const lote = await remoto.buscarMovimentos(null, pagina);
    todos.push(...lote);
    if (lote.length < PAGINA_MOVIMENTOS) break;
  }
  const eventos: Awaited<ReturnType<Remoto['baixarEventos']>> = [];
  for (let pagina = 0; ; pagina++) {
    const lote = await remoto.baixarEventos(lojaId, pagina, PAGINA_EVENTOS);
    eventos.push(...lote);
    if (lote.length < PAGINA_EVENTOS) break;
  }
  const restaurados = db.transaction(() => {
    if (!repo.bancoVazio(db)) return 0; // alguém gravou enquanto baixava: não mistura
    repo.inserirEventosRecebidos(db, eventos);
    const n = repo.inserirMovimentos(db, todos, { sincronizado: true });
    repo.marcarBancoEmUso(db);
    return n;
  });
  return { restaurados, pulou: false };
}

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

    // 1b) eventos das comandas pendentes, no mesmo esquema
    for (;;) {
      const lote = repo.eventosPendentes(db, TAM_LOTE);
      if (lote.length === 0) break;
      await remoto.enviarEventos(lote);
      repo.marcarEventosSincronizados(db, lote.map((e) => e.id));
    }

    // 2) cadastros remotos desde o último recebimento; última edição vence
    recebidos = await receberCadastros(db, remoto);

    // 3) cadastros alterados localmente desde o último envio
    const desde = lerEstado(db, CHAVE_ENVIO);
    const alterados = {
      ...repo.cadastrosAlteradosDesde(db, desde),
      regrasLeveN: repo.regrasLeveNAlteradasDesde(db, desde),
      configsLoja: configsLojaAlteradasDesde(db, desde),
      clientes: clientesAlteradosDesde(db, desde),
      fornecedores: fornecedoresAlteradosDesde(db, desde),
      codigosInsumo: codigosAlteradosDesde(db, desde),
      balancas: balancasAlteradasDesde(db, desde),
    };
    const total = alterados.insumos.length + alterados.produtos.length + alterados.regrasLeveN.length
      + alterados.configsLoja.length + alterados.clientes.length + alterados.fornecedores.length + alterados.codigosInsumo.length
      + alterados.balancas.length;
    if (total > 0) {
      await remoto.enviarCadastros(alterados);
      repo.marcarRegrasLeveNSincronizadas(db, alterados.regrasLeveN);
      marcarClientesSincronizados(db, alterados.clientes);
      marcarFornecedoresSincronizados(db, alterados.fornecedores);
      marcarCodigosSincronizados(db, alterados.codigosInsumo);
      marcarBalancasSincronizadas(db, alterados.balancas);
    }
    gravarEstado(db, CHAVE_ENVIO, agora);

    return { enviados, recebidos, erro: null };
  } catch (e) {
    return { enviados, recebidos, erro: mensagem(e) };
  }
}
