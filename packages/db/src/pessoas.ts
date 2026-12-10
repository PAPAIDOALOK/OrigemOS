import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { ATACADO_PADRAO, FLUXO_PADRAO, ID_CLIENTE_ONLINE, ID_CLIENTE_QR, fluxoValido, normalizarFluxo, type ConfigAtacado, type FluxoPedidos, type Mesa, type Pessoa } from '@origem/core';
import type { SqlDriver } from './driver';

export interface Impressora {
  id: string; lojaId: string; nome: string; tipo: 'rede' | 'windows'; endereco: string;
  largura: 58 | 80; papel: 'cozinha' | 'caixa'; gaveta: boolean;
}

interface LinhaPessoa {
  id: string; loja_id: string; nome: string; gerente: number; ativo: number;
  pin_hash: string | null; pin_sal: string | null; atualizado_em: string;
}
interface LinhaMesa { id: string; loja_id: string; numero: number; nome: string | null; ativo: number; atualizado_em: string }
interface LinhaImpressora {
  id: string; loja_id: string; nome: string; tipo: Impressora['tipo']; endereco: string;
  largura: Impressora['largura']; papel: Impressora['papel']; gaveta: number;
}

const paraPessoa = (r: LinhaPessoa): Pessoa => ({
  id: r.id, lojaId: r.loja_id, nome: r.nome, gerente: r.gerente === 1, ativo: r.ativo === 1, atualizadoEm: r.atualizado_em,
});
const paraMesa = (r: LinhaMesa): Mesa => ({
  id: r.id, lojaId: r.loja_id, numero: r.numero, nome: r.nome, ativo: r.ativo === 1, atualizadoEm: r.atualizado_em,
});
const paraImpressora = (r: LinhaImpressora): Impressora => ({
  id: r.id, lojaId: r.loja_id, nome: r.nome, tipo: r.tipo, endereco: r.endereco, largura: r.largura, papel: r.papel, gaveta: r.gaveta === 1,
});

const PIN_VALIDO = /^[0-9]{4,6}$/;
const TAMANHO_HASH = 32;

function hashPin(pin: string, salHex: string): Buffer {
  return scryptSync(pin, Buffer.from(salHex, 'hex'), TAMANHO_HASH);
}

function pinConfere(pin: string, l: LinhaPessoa): boolean {
  if (l.pin_hash === null || l.pin_sal === null) return false;
  return timingSafeEqual(hashPin(pin, l.pin_sal), Buffer.from(l.pin_hash, 'hex'));
}

/** Confere o PIN contra todas as pessoas ativas da loja (sem parar na primeira, para não vazar tempo). */
function donosDoPin(db: SqlDriver, lojaId: string, pin: string): LinhaPessoa[] {
  const ativas = db.all<LinhaPessoa>('SELECT * FROM pessoas WHERE loja_id = ? AND ativo = 1 ORDER BY rowid', [lojaId]);
  const donos: LinhaPessoa[] = [];
  // o Cliente (QR) nunca entra no caixa, nem se uma linha com o id dele chegar de fora (sincronização)
  for (const l of ativas) if (l.id !== ID_CLIENTE_QR && l.id !== ID_CLIENTE_ONLINE && pinConfere(pin, l)) donos.push(l);
  return donos;
}

/** `pin`: 4 a 6 dígitos; `null` mantém o PIN atual. O PIN só é guardado como hash scrypt com sal aleatório. */
export function salvarPessoa(db: SqlDriver, p: Pessoa, pin: string | null): void {
  // o Cliente (QR) é uma pessoa fixa do código: nunca vira linha em pessoas (nem entra no caixa)
  if (p.id === ID_CLIENTE_QR || p.id === ID_CLIENTE_ONLINE) throw new Error('Esse cadastro é reservado');
  if (pin !== null && !PIN_VALIDO.test(pin)) throw new Error('PIN deve ter de 4 a 6 números');
  db.transaction(() => {
    // o último gerente ativo não pode ser rebaixado nem desativado: ninguém mais conseguiria alterar cadastros
    const antes = db.get<{ gerente: number; ativo: number; loja_id: string }>('SELECT gerente, ativo, loja_id FROM pessoas WHERE id = ?', [p.id]);
    if (antes && antes.gerente === 1 && antes.ativo === 1 && !(p.gerente && p.ativo)) {
      const outros = db.get<{ n: number }>(
        'SELECT COUNT(*) AS n FROM pessoas WHERE loja_id = ? AND gerente = 1 AND ativo = 1 AND id <> ?', [antes.loja_id, p.id],
      );
      if (!outros || outros.n === 0) throw new Error('Precisa ficar pelo menos um gerente ativo');
    }
    let hash: string | null = null;
    let sal: string | null = null;
    let limparPin = false;
    if (pin === null) {
      // voltar a ficar ativo (ou mudar de loja) sem PIN novo apaga o antigo: ele pode ter sido dado a outra pessoa
      const atual = db.get<{ ativo: number; loja_id: string }>('SELECT ativo, loja_id FROM pessoas WHERE id = ?', [p.id]);
      limparPin = atual !== undefined && p.ativo && (atual.ativo === 0 || atual.loja_id !== p.lojaId);
    } else {
      if (p.ativo && donosDoPin(db, p.lojaId, pin).some((l) => l.id !== p.id)) {
        throw new Error('PIN já usado por outra pessoa');
      }
      sal = randomBytes(16).toString('hex');
      hash = hashPin(pin, sal).toString('hex');
    }
    db.run(
      `INSERT INTO pessoas (id, loja_id, nome, gerente, ativo, pin_hash, pin_sal, atualizado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, gerente = excluded.gerente,
         ativo = excluded.ativo, atualizado_em = excluded.atualizado_em,
         pin_hash = CASE WHEN ? THEN NULL ELSE COALESCE(excluded.pin_hash, pessoas.pin_hash) END,
         pin_sal = CASE WHEN ? THEN NULL ELSE COALESCE(excluded.pin_sal, pessoas.pin_sal) END`,
      [p.id, p.lojaId, p.nome, p.gerente ? 1 : 0, p.ativo ? 1 : 0, hash, sal, p.atualizadoEm, limparPin ? 1 : 0, limparPin ? 1 : 0],
    );
  });
}

/** A pessoa ativa da loja dona do PIN, ou null. */
export function conferirPin(db: SqlDriver, lojaId: string, pin: string): Pessoa | null {
  if (!PIN_VALIDO.test(pin)) return null;
  const donos = donosDoPin(db, lojaId, pin);
  return donos.length === 1 ? paraPessoa(donos[0]!) : null;
}

export function listarPessoas(db: SqlDriver, lojaId: string): Pessoa[] {
  return db.all<LinhaPessoa>('SELECT * FROM pessoas WHERE loja_id = ? ORDER BY nome, rowid', [lojaId]).map(paraPessoa);
}

export function salvarMesa(db: SqlDriver, m: Mesa): void {
  db.run(
    `INSERT INTO mesas (id, loja_id, numero, nome, ativo, atualizado_em) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, numero = excluded.numero, nome = excluded.nome,
       ativo = excluded.ativo, atualizado_em = excluded.atualizado_em`,
    [m.id, m.lojaId, m.numero, m.nome, m.ativo ? 1 : 0, m.atualizadoEm],
  );
}

export function listarMesas(db: SqlDriver, lojaId: string): Mesa[] {
  return db.all<LinhaMesa>('SELECT * FROM mesas WHERE loja_id = ? ORDER BY numero, rowid', [lojaId]).map(paraMesa);
}

/** Grava a impressora (salvar uma removida a traz de volta). */
export function salvarImpressora(db: SqlDriver, i: Impressora): void {
  db.run(
    `INSERT INTO impressoras (id, loja_id, nome, tipo, endereco, largura, papel, gaveta, ativo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, tipo = excluded.tipo,
       endereco = excluded.endereco, largura = excluded.largura, papel = excluded.papel, gaveta = excluded.gaveta, ativo = 1`,
    [i.id, i.lojaId, i.nome, i.tipo, i.endereco, i.largura, i.papel, i.gaveta ? 1 : 0],
  );
}

/** Remove a impressora do caixa: some da lista e não imprime mais (fica no banco como inativa). */
export function removerImpressora(db: SqlDriver, lojaId: string, id: string): void {
  db.run('UPDATE impressoras SET ativo = 0 WHERE loja_id = ? AND id = ?', [lojaId, id]);
}

/** As impressoras ativas da loja, na ordem de cadastro. */
export function listarImpressoras(db: SqlDriver, lojaId: string): Impressora[] {
  return db.all<LinhaImpressora>('SELECT * FROM impressoras WHERE loja_id = ? AND ativo = 1 ORDER BY rowid', [lojaId]).map(paraImpressora);
}

/** Troca o conjunto de categorias de produto que imprimem na cozinha. */
export function definirCategoriasCozinha(db: SqlDriver, lojaId: string, categorias: string[]): void {
  db.transaction(() => {
    db.run('DELETE FROM categorias_cozinha WHERE loja_id = ?', [lojaId]);
    for (const c of new Set(categorias)) {
      db.run('INSERT INTO categorias_cozinha (loja_id, categoria) VALUES (?, ?)', [lojaId, c]);
    }
  });
}

export function categoriasCozinha(db: SqlDriver, lojaId: string): string[] {
  return db.all<{ categoria: string }>('SELECT categoria FROM categorias_cozinha WHERE loja_id = ? ORDER BY rowid', [lojaId])
    .map((r) => r.categoria);
}

/** Configuração de preço da loja. `atualizadoEm` null = nunca salva (valem os padrões). */
export interface ConfigLoja {
  lojaId: string;
  /** acima deste % do valor em aberto do alvo, o desconto pede PIN de gerente (0 = sempre pede) */
  descontoMaximoPercentual: number;
  atacado: ConfigAtacado;
  /** faixas de atacado valem para qualquer venda (padrão); desligado, só para cliente com atacado liberado */
  atacadoParaTodos: boolean;
  /** caminho dos pedidos da cozinha por tipo de venda (nunca salvo = `FLUXO_PADRAO`) */
  fluxoPedidos: FluxoPedidos;
  atualizadoEm: string | null;
}

/**
 * Config da loja já salva (com data), como vai e vem da nuvem e como as telas salvam. `atacadoParaTodos` ausente
 * (nuvem ainda sem a coluna, ou tela que não mexe nela) mantém o que já está gravado.
 */
export type ConfigLojaSalva = Omit<ConfigLoja, 'atacadoParaTodos' | 'fluxoPedidos' | 'atualizadoEm'> & {
  atacadoParaTodos?: boolean;
  /** ausente (nunca salvo, nuvem sem a coluna, ou tela que não mexe nele) mantém o que já está gravado */
  fluxoPedidos?: FluxoPedidos;
  atualizadoEm: string;
};

interface LinhaConfigLoja {
  loja_id: string; desconto_maximo_percentual: number; atacado: string; atacado_para_todos: number; atualizado_em: string;
  /** v9: JSON do fluxo; NULL = nunca salvo (vale o padrão) */
  fluxo_pedidos: string | null;
}

function fluxoGravado(l: LinhaConfigLoja): unknown {
  if (l.fluxo_pedidos == null) return undefined;
  try {
    return JSON.parse(l.fluxo_pedidos);
  } catch {
    return undefined;
  }
}

/** A config como vai para a nuvem: o fluxo só quando já foi salvo. */
const paraConfig = (l: LinhaConfigLoja): ConfigLojaSalva & { atacadoParaTodos: boolean } => {
  const fluxo = fluxoGravado(l);
  return {
    lojaId: l.loja_id, descontoMaximoPercentual: l.desconto_maximo_percentual,
    atacado: { ...ATACADO_PADRAO, ...(JSON.parse(l.atacado) as Partial<ConfigAtacado>) },
    atacadoParaTodos: l.atacado_para_todos !== 0,
    ...(fluxo !== undefined ? { fluxoPedidos: normalizarFluxo(fluxo) } : {}),
    atualizadoEm: l.atualizado_em,
  };
};

export function lerConfigLoja(db: SqlDriver, lojaId: string): ConfigLoja {
  const l = db.get<LinhaConfigLoja>('SELECT * FROM config_loja WHERE loja_id = ?', [lojaId]);
  if (!l) {
    return { lojaId, descontoMaximoPercentual: 0, atacado: { ...ATACADO_PADRAO }, atacadoParaTodos: true, fluxoPedidos: normalizarFluxo(FLUXO_PADRAO), atualizadoEm: null };
  }
  return { ...paraConfig(l), fluxoPedidos: normalizarFluxo(fluxoGravado(l)) };
}

/** `atacadoParaTodos` e `fluxo` null = mantém o gravado (linha nova: ligado e o fluxo padrão). */
function gravarConfig(
  db: SqlDriver, lojaId: string, desconto: number, atacado: string, atacadoParaTodos: boolean | null, atualizadoEm: string,
  fluxo: string | null = null,
): void {
  const paraTodos = atacadoParaTodos === null ? null : atacadoParaTodos ? 1 : 0;
  db.run(
    `INSERT INTO config_loja (loja_id, desconto_maximo_percentual, atacado, atacado_para_todos, fluxo_pedidos, atualizado_em)
     VALUES (?, ?, ?, COALESCE(?, 1), ?, ?)
     ON CONFLICT(loja_id) DO UPDATE SET desconto_maximo_percentual = excluded.desconto_maximo_percentual,
       atacado = excluded.atacado, atacado_para_todos = COALESCE(?, config_loja.atacado_para_todos),
       fluxo_pedidos = COALESCE(?, config_loja.fluxo_pedidos), atualizado_em = excluded.atualizado_em`,
    [lojaId, desconto, atacado, paraTodos, fluxo, atualizadoEm, paraTodos, fluxo],
  );
}

/** HH:MM de 00:00 a 23:59. */
const horaValida = (h: unknown): boolean => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

function fusoValido(fuso: unknown): boolean {
  if (typeof fuso !== 'string' || fuso === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

/**
 * Caminho das telas: valida e grava. `manter`: campos que vieram do que já está gravado (a tela não mexeu neles) e
 * não são validados de novo, para um valor ruim que chegou pela nuvem não travar outro ajuste.
 */
export function salvarConfigLoja(db: SqlDriver, c: ConfigLojaSalva, manter: { desconto?: boolean; atacado?: boolean } = {}): void {
  const p = c.descontoMaximoPercentual;
  if (!manter.desconto && (!Number.isInteger(p) || p < 0 || p > 100)) throw new Error('Limite de desconto inválido');
  const a = c.atacado;
  if (!manter.atacado
    && ((a.modo !== 'sempre' && a.modo !== 'horario') || !horaValida(a.inicio) || !horaValida(a.fim) || !fusoValido(a.fuso))) {
    throw new Error('Horário de atacado inválido');
  }
  if (c.atacadoParaTodos !== undefined && typeof c.atacadoParaTodos !== 'boolean') throw new Error('Atacado para todos inválido');
  if (c.fluxoPedidos !== undefined && !fluxoValido(c.fluxoPedidos)) throw new Error('Caminho dos pedidos inválido');
  const atacado: ConfigAtacado = { modo: a.modo, inicio: a.inicio, fim: a.fim, fuso: a.fuso };
  const fluxo = c.fluxoPedidos === undefined ? null : JSON.stringify(normalizarFluxo(c.fluxoPedidos));
  gravarConfig(db, c.lojaId, p, JSON.stringify(atacado), c.atacadoParaTodos ?? null, c.atualizadoEm, fluxo);
}

/** Tela Configurar dos pedidos: grava só o caminho (o resto da config fica como está). */
export function salvarFluxoPedidos(db: SqlDriver, lojaId: string, fluxo: FluxoPedidos, atualizadoEm: string): void {
  const atual = lerConfigLoja(db, lojaId);
  salvarConfigLoja(db, { ...atual, fluxoPedidos: fluxo, atualizadoEm }, { desconto: true, atacado: true });
}

/** Configs alteradas depois de `iso` (estrito), de todas as lojas, como os cadastros. */
export function configsLojaAlteradasDesde(db: SqlDriver, iso: string): ConfigLojaSalva[] {
  return db.all<LinhaConfigLoja>('SELECT * FROM config_loja WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraConfig);
}

/** Config vinda da nuvem: gravada como veio, sem validar e sem lançar erro (`salvarConfigLoja` é o caminho das telas). */
export function receberConfigLoja(db: SqlDriver, c: ConfigLojaSalva): void {
  const paraTodos = typeof c.atacadoParaTodos === 'boolean' ? c.atacadoParaTodos : null;
  const fluxo = typeof c.fluxoPedidos === 'object' && c.fluxoPedidos !== null ? JSON.stringify(c.fluxoPedidos) : null;
  gravarConfig(db, c.lojaId, c.descontoMaximoPercentual ?? 0, JSON.stringify(c.atacado ?? {}), paraTodos, c.atualizadoEm, fluxo);
}
