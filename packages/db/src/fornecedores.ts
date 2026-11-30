import {
  contasAPagar, formatarReais, normalizarTelefone, validarFornecedor, type Endereco, type Fornecedor,
} from '@origem/core';
import { eventosCompras } from './compras';
import type { SqlDriver } from './driver';

interface LinhaFornecedor {
  id: string; loja_id: string; nome: string; cnpj: string | null; telefone: string; celular: string; email: string | null;
  endereco: string | null; observacoes: string; arquivado: number; atualizado_em: string;
}

function lerEndereco(json: string | null): Endereco | null {
  if (json === null) return null;
  try {
    const e = JSON.parse(json) as unknown;
    return typeof e === 'object' && e !== null ? (e as Endereco) : null;
  } catch {
    return null;
  }
}

const paraFornecedor = (r: LinhaFornecedor): Fornecedor => ({
  id: r.id, lojaId: r.loja_id, nome: r.nome, cnpj: r.cnpj, telefone: r.telefone, celular: r.celular, email: r.email,
  endereco: lerEndereco(r.endereco), observacoes: r.observacoes, arquivado: r.arquivado === 1, atualizadoEm: r.atualizado_em,
});

/** Grava a linha inteira; `sincronizado`: 1 só para o que veio da nuvem. */
function gravar(db: SqlDriver, f: Fornecedor, sincronizado: 0 | 1): void {
  db.run(
    `INSERT INTO fornecedores (id, loja_id, nome, cnpj, telefone, celular, email, endereco, observacoes, arquivado, atualizado_em, sincronizado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, cnpj = excluded.cnpj,
       telefone = excluded.telefone, celular = excluded.celular, email = excluded.email, endereco = excluded.endereco,
       observacoes = excluded.observacoes, arquivado = excluded.arquivado, atualizado_em = excluded.atualizado_em,
       sincronizado = excluded.sincronizado`,
    [f.id, f.lojaId, f.nome, f.cnpj, f.telefone, f.celular, f.email, f.endereco === null ? null : JSON.stringify(f.endereco),
      f.observacoes, f.arquivado ? 1 : 0, f.atualizadoEm, sincronizado],
  );
}

/** O CNPJ já é de outro fornecedor não arquivado da loja: erro com o nome dele. */
function exigirCnpjLivre(db: SqlDriver, lojaId: string, id: string, cnpj: string | null): void {
  if (cnpj === null) return;
  const outro = db.get<{ nome: string }>(
    'SELECT nome FROM fornecedores WHERE loja_id = ? AND cnpj = ? AND arquivado = 0 AND id <> ? ORDER BY rowid LIMIT 1',
    [lojaId, cnpj, id],
  );
  if (outro) throw new Error(`Já existe um fornecedor com esse CNPJ: ${outro.nome}`);
}

function exigirFornecedor(db: SqlDriver, lojaId: string, id: string): Fornecedor {
  const f = buscarFornecedorPorId(db, lojaId, id);
  if (!f) throw new Error('Fornecedor não encontrado');
  return f;
}

const soDigitos = (t: string): string => t.replace(/\D/g, '');

/**
 * Valida e grava o cadastro (CNPJ só em dígitos, telefones sem o 55, referência do endereço sempre vazia); CNPJ de
 * outro fornecedor ativo da loja é recusado. Arquivado não muda por aqui (fica o gravado; novo: não): use arquivar e reativar.
 */
export function salvarFornecedor(db: SqlDriver, f: Fornecedor): void {
  db.transaction(() => {
    validarFornecedor(f);
    const atual = db.get<{ arquivado: number }>('SELECT arquivado FROM fornecedores WHERE loja_id = ? AND id = ?', [f.lojaId, f.id]);
    const cnpj = f.cnpj ? soDigitos(f.cnpj) : '';
    const fornecedor: Fornecedor = {
      ...f, nome: f.nome.trim(), cnpj: cnpj === '' ? null : cnpj,
      telefone: normalizarTelefone(f.telefone), celular: normalizarTelefone(f.celular),
      endereco: f.endereco === null ? null : { ...f.endereco, referencia: '' },
      arquivado: atual?.arquivado === 1,
    };
    if (!fornecedor.arquivado) exigirCnpjLivre(db, fornecedor.lojaId, fornecedor.id, fornecedor.cnpj);
    gravar(db, fornecedor, 0);
  });
}

export function buscarFornecedorPorId(db: SqlDriver, lojaId: string, id: string): Fornecedor | undefined {
  const l = db.get<LinhaFornecedor>('SELECT * FROM fornecedores WHERE loja_id = ? AND id = ?', [lojaId, id]);
  return l ? paraFornecedor(l) : undefined;
}

const porNome = new Intl.Collator('pt-BR', { sensitivity: 'base' });

/** Fornecedores da loja por nome (ordem do português); empate: quem foi cadastrado antes. Padrão: só os ativos. */
export function listarFornecedores(db: SqlDriver, lojaId: string, opcoes: { arquivados?: boolean } = {}): Fornecedor[] {
  return db.all<LinhaFornecedor>(
    'SELECT * FROM fornecedores WHERE loja_id = ? AND arquivado = ? ORDER BY rowid', [lojaId, opcoes.arquivados ? 1 : 0],
  ).map(paraFornecedor).sort((a, b) => porNome.compare(a.nome, b.nome));
}

/** Fornecedor pelo CNPJ (só dígitos ou com pontuação), arquivados inclusive; havendo os dois, o ativo. */
export function fornecedorPorCnpj(db: SqlDriver, lojaId: string, cnpj: string): Fornecedor | undefined {
  const d = soDigitos(cnpj);
  if (d === '') return undefined;
  const l = db.get<LinhaFornecedor>(
    'SELECT * FROM fornecedores WHERE loja_id = ? AND cnpj = ? ORDER BY arquivado, rowid LIMIT 1', [lojaId, d],
  );
  return l ? paraFornecedor(l) : undefined;
}

/** Arquiva (some da lista; compras ficam). Quem tem conta a pagar em aberto não é arquivado. */
export function arquivarFornecedor(db: SqlDriver, lojaId: string, id: string, agora: string): void {
  db.transaction(() => {
    exigirFornecedor(db, lojaId, id);
    const saldo = contasAPagar(eventosCompras(db, lojaId))
      .filter((c) => c.fornecedorId === id).reduce((t, c) => t + c.saldoCentavos, 0);
    if (saldo > 0) {
      throw new Error(`Este fornecedor tem ${formatarReais(saldo).replace(/\s/g, ' ')} a pagar. Pague antes de arquivar.`);
    }
    db.run('UPDATE fornecedores SET arquivado = 1, atualizado_em = ?, sincronizado = 0 WHERE loja_id = ? AND id = ?', [agora, lojaId, id]);
  });
}

/** Traz de volta um arquivado; recusa se o CNPJ dele já é de outro fornecedor ativo. */
export function reativarFornecedor(db: SqlDriver, lojaId: string, id: string, agora: string): void {
  db.transaction(() => {
    const f = exigirFornecedor(db, lojaId, id);
    exigirCnpjLivre(db, lojaId, id, f.cnpj);
    db.run('UPDATE fornecedores SET arquivado = 0, atualizado_em = ?, sincronizado = 0 WHERE loja_id = ? AND id = ?', [agora, lojaId, id]);
  });
}

/** Fornecedores alterados depois de `iso` (estrito), de todas as lojas. */
export function fornecedoresAlteradosDesde(db: SqlDriver, iso: string): Fornecedor[] {
  return db.all<LinhaFornecedor>('SELECT * FROM fornecedores WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraFornecedor);
}

/** `atualizado_em` do fornecedor local (para "última edição vence"), ou undefined se não existe. */
export function fornecedorAtualizadoEm(db: SqlDriver, lojaId: string, id: string): string | undefined {
  return db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM fornecedores WHERE loja_id = ? AND id = ?', [lojaId, id])?.atualizado_em;
}

/** Marca como sincronizados os fornecedores enviados, só se não mudaram depois do envio. */
export function marcarFornecedoresSincronizados(db: SqlDriver, lista: Pick<Fornecedor, 'id' | 'atualizadoEm'>[]): void {
  db.transaction(() => {
    for (const f of lista) db.run('UPDATE fornecedores SET sincronizado = 1 WHERE id = ? AND atualizado_em = ?', [f.id, f.atualizadoEm]);
  });
}

const texto = (v: unknown, padrao: string): string => (typeof v === 'string' ? v : padrao);
const textoOuNulo = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * Fornecedor vindo da nuvem: grava como veio (CNPJ em dígitos, telefones normalizados), sem validar nem conferir CNPJ
 * repetido, já como sincronizado. Nunca lança: sem id, loja ou data devolve false.
 */
export function receberFornecedor(db: SqlDriver, f: Fornecedor): boolean {
  try {
    if (typeof f?.id !== 'string' || typeof f.lojaId !== 'string' || typeof f.atualizadoEm !== 'string') return false;
    const cnpj = typeof f.cnpj === 'string' ? soDigitos(f.cnpj) : '';
    gravar(db, {
      id: f.id, lojaId: f.lojaId, nome: texto(f.nome, ''), cnpj: cnpj === '' ? null : cnpj,
      telefone: normalizarTelefone(texto(f.telefone, '')), celular: normalizarTelefone(texto(f.celular, '')),
      email: textoOuNulo(f.email),
      endereco: typeof f.endereco === 'object' && f.endereco !== null ? { ...f.endereco, referencia: '' } : null,
      observacoes: texto(f.observacoes, ''), arquivado: f.arquivado === true, atualizadoEm: f.atualizadoEm,
    }, 1);
    return true;
  } catch {
    return false;
  }
}
