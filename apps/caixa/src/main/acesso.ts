// Quem pode falar com o servidor da loja: aparelho aprovado no caixa + pessoa que entrou com PIN.
// Tokens são 32 bytes aleatórios e só o hash (sha256) fica guardado. Nada daqui vai para o log.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pessoa } from '@origem/core';
import { conferirPin, type SqlDriver } from '@origem/db';
import type { AparelhoAprovado, AparelhoPendente } from '../shared/api';

export const MSG_AGUARDANDO = 'Aparelho aguardando aprovação no caixa';
export const MSG_DESCONHECIDO = 'Aparelho não cadastrado: peça acesso de novo';
export const MSG_ENTRE = 'Entre com seu PIN';
export const MSG_PIN = 'PIN inválido';
export const MSG_GERENTE = 'Precisa do PIN de um gerente';
export const MSG_MUITAS = 'Muitas tentativas. Aguarde 5 minutos.';
export const MSG_MUITOS_PEDIDOS = 'Muitos pedidos de acesso pendentes';
export const MAX_PENDENTES = 20;

/** Erro de acesso com o status HTTP que o servidor devolve (no IPC vale só a mensagem). */
export class ErroAcesso extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
    this.name = 'ErroAcesso';
  }
}

export const novoToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

function mesmoHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

// ---------- aparelhos ----------

/** Celular pedindo acesso: fica pendente até aprovarem no caixa. O token só sai daqui uma vez. */
export function pedirAcesso(db: SqlDriver, lojaId: string, nome: string, agoraIso: string): { aparelhoId: string; token: string } {
  const pendentes = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM aparelhos WHERE loja_id = ? AND aprovado = 0', [lojaId])?.n ?? 0;
  if (pendentes >= MAX_PENDENTES) throw new ErroAcesso(429, MSG_MUITOS_PEDIDOS);
  const aparelhoId = randomUUID();
  const token = novoToken();
  db.run('INSERT INTO aparelhos (id, loja_id, nome, token_hash, aprovado, criado_em) VALUES (?, ?, ?, ?, 0, ?)',
    [aparelhoId, lojaId, nome, hashToken(token), agoraIso]);
  return { aparelhoId, token };
}

export function situacaoAparelho(db: SqlDriver, lojaId: string, id: string, token: string): 'aprovado' | 'pendente' | 'desconhecido' {
  const l = db.get<{ token_hash: string; aprovado: number }>(
    'SELECT token_hash, aprovado FROM aparelhos WHERE id = ? AND loja_id = ?', [id, lojaId],
  );
  if (!l || !mesmoHash(l.token_hash, hashToken(token))) return 'desconhecido';
  return l.aprovado === 1 ? 'aprovado' : 'pendente';
}

export function aparelhosPendentes(db: SqlDriver, lojaId: string): AparelhoPendente[] {
  return db.all<{ id: string; nome: string; criado_em: string }>(
    'SELECT id, nome, criado_em FROM aparelhos WHERE loja_id = ? AND aprovado = 0 ORDER BY criado_em, rowid', [lojaId],
  ).map((l) => ({ id: l.id, nome: l.nome, criadoEm: l.criado_em }));
}

/** Aparelhos já aprovados (os que podem falar com o servidor da loja), na ordem do pedido. */
export function aparelhosAprovados(db: SqlDriver, lojaId: string): AparelhoAprovado[] {
  return db.all<{ id: string; nome: string; criado_em: string }>(
    'SELECT id, nome, criado_em FROM aparelhos WHERE loja_id = ? AND aprovado = 1 ORDER BY criado_em, rowid', [lojaId],
  ).map((l) => ({ id: l.id, nome: l.nome, criadoEm: l.criado_em }));
}

/**
 * Tira o acesso de um aparelho aprovado (celular perdido, garçom que saiu): o cadastro e o hash do token são
 * apagados, então a próxima chamada dele dá 403 e ele precisa pedir acesso de novo. Os eventos já gravados ficam.
 */
export function revogarAparelho(db: SqlDriver, lojaId: string, id: string): void {
  if (db.run('DELETE FROM aparelhos WHERE id = ? AND loja_id = ? AND aprovado = 1', [id, lojaId]) === 0) {
    throw new Error('Aparelho não encontrado');
  }
}

export function aprovarAparelho(db: SqlDriver, lojaId: string, id: string, nome: string): void {
  if (!db.get('SELECT 1 FROM aparelhos WHERE id = ? AND loja_id = ?', [id, lojaId])) throw new Error('Aparelho não encontrado');
  db.run('UPDATE aparelhos SET aprovado = 1, nome = ? WHERE id = ? AND loja_id = ?', [nome, id, lojaId]);
}

/** Recusa um pedido de acesso que ainda não foi aprovado (some da lista; aprovado não se apaga por aqui). */
export function rejeitarAparelho(db: SqlDriver, lojaId: string, id: string): void {
  if (db.run('DELETE FROM aparelhos WHERE id = ? AND loja_id = ? AND aprovado = 0', [id, lojaId]) === 0) {
    throw new Error('Pedido de acesso não encontrado');
  }
}

// ---------- sessões do garçom (em memória: reiniciar o caixa pede o PIN de novo) ----------

export const DURACAO_SESSAO_MS = 12 * 3600_000;

export interface Sessoes {
  criar(pessoaId: string, aparelhoId: string): string;
  /** pessoaId da sessão, se o token vale para este aparelho e não expirou */
  ler(token: string, aparelhoId: string): string | null;
}

export function criarSessoes(agora: () => number = Date.now): Sessoes {
  const porHash = new Map<string, { pessoaId: string; aparelhoId: string; expira: number }>();
  return {
    criar(pessoaId, aparelhoId) {
      const token = novoToken();
      const t = agora();
      for (const [h, s] of porHash) if (s.expira <= t) porHash.delete(h);
      porHash.set(hashToken(token), { pessoaId, aparelhoId, expira: t + DURACAO_SESSAO_MS });
      return token;
    },
    ler(token, aparelhoId) {
      const h = hashToken(token);
      const s = porHash.get(h);
      if (!s) return null;
      if (s.expira <= agora()) {
        porHash.delete(h);
        return null;
      }
      return s.aparelhoId === aparelhoId ? s.pessoaId : null;
    },
  };
}

// ---------- limite de tentativas de PIN ----------

export const MAX_TENTATIVAS = 5;
export const JANELA_TENTATIVAS_MS = 5 * 60_000;
export const BLOQUEIO_MS = 5 * 60_000;

export interface Limitador {
  /** lança 429 se a chave (aparelho, ou o caixa) está bloqueada */
  conferir(chave: string): void;
  falhou(chave: string): void;
}

/**
 * 5 falhas da mesma chave em 5 minutos: recusa tudo (até o PIN certo) por 5 minutos. Acertar não zera a conta:
 * as falhas só saem quando passam da janela (senão um PIN certo no meio liberaria tentativas sem fim).
 */
export function criarLimitador(agora: () => number = Date.now): Limitador {
  const erros = new Map<string, number[]>();
  const bloqueio = new Map<string, number>();
  return {
    conferir(chave) {
      const ate = bloqueio.get(chave);
      if (ate === undefined) return;
      if (agora() < ate) throw new ErroAcesso(429, MSG_MUITAS);
      bloqueio.delete(chave);
    },
    falhou(chave) {
      const t = agora();
      const recentes = (erros.get(chave) ?? []).filter((x) => t - x < JANELA_TENTATIVAS_MS);
      recentes.push(t);
      if (recentes.length >= MAX_TENTATIVAS) {
        bloqueio.set(chave, t + BLOQUEIO_MS);
        erros.delete(chave);
      } else {
        erros.set(chave, recentes);
      }
    },
  };
}

function resolverPin(
  db: SqlDriver, lojaId: string, lim: Limitador, chave: string, pin: unknown,
  valida: (p: Pessoa) => boolean, erro: () => ErroAcesso,
): Pessoa {
  lim.conferir(chave);
  const p = typeof pin === 'string' ? conferirPin(db, lojaId, pin) : null;
  if (!p || !valida(p)) {
    lim.falhou(chave);
    throw erro();
  }
  return p;
}

/** Chaves do limitador: cada finalidade conta à parte (entrar e PIN de gerente). */
export const chaveEntrar = (origem: string): string => `entrar:${origem}`;
export const chaveGerente = (origem: string): string => `gerente:${origem}`;

/** A pessoa dona do PIN; errado → 401 `PIN inválido` (conta tentativa). */
export function entrarComPin(db: SqlDriver, lojaId: string, lim: Limitador, chave: string, pin: unknown): Pessoa {
  return resolverPin(db, lojaId, lim, chave, pin, () => true, () => new ErroAcesso(401, MSG_PIN));
}

/** O gerente dono do PIN; PIN errado ou de quem não é gerente → 403 `Precisa do PIN de um gerente` (conta tentativa). */
export function pinDeGerente(db: SqlDriver, lojaId: string, lim: Limitador, chave: string, pin: unknown): Pessoa {
  return resolverPin(db, lojaId, lim, chave, pin, (p) => p.gerente, () => new ErroAcesso(403, MSG_GERENTE));
}
