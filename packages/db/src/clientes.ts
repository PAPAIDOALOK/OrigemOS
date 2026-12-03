import {
  anonimizar, comprasAPrazo, estadoComanda, formatarReais, nomeComanda, normalizarTelefone, saldoFiado, validarCliente,
  type Cliente, type CompraAPrazo, type CompraCliente, type Devedor, type Endereco, type Evento, type FormaRecebimento,
  type LancamentoFinanceiro, type SaldoFiado,
} from '@origem/core';
import { eventosDaComanda, eventosFiado } from './comandas';
import { aReceberDoCliente, aReceberPorCliente } from './financeiro';
import { listarMesas } from './pessoas';
import type { SqlDriver } from './driver';
import { repo } from './repo';

interface LinhaCliente {
  id: string; loja_id: string; nome: string; telefone: string; email: string | null;
  aniversario_dia: number | null; aniversario_mes: number | null; tipo_documento: Cliente['tipoDocumento'];
  documento: string | null; razao_social: string | null; inscricao_estadual: string | null; endereco: string | null;
  observacoes: string; atacado_liberado: number; arquivado: number; anonimizado: number; atualizado_em: string;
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

const paraCliente = (r: LinhaCliente): Cliente => ({
  id: r.id, lojaId: r.loja_id, nome: r.nome, telefone: r.telefone, email: r.email,
  aniversarioDia: r.aniversario_dia, aniversarioMes: r.aniversario_mes, tipoDocumento: r.tipo_documento,
  documento: r.documento, razaoSocial: r.razao_social, inscricaoEstadual: r.inscricao_estadual,
  endereco: lerEndereco(r.endereco), observacoes: r.observacoes, atacadoLiberado: r.atacado_liberado === 1,
  arquivado: r.arquivado === 1, anonimizado: r.anonimizado === 1, atualizadoEm: r.atualizado_em,
});

/** Grava a linha inteira; `sincronizado`: 1 só para o que veio da nuvem. */
function gravar(db: SqlDriver, c: Cliente, sincronizado: 0 | 1): void {
  db.run(
    `INSERT INTO clientes (id, loja_id, nome, telefone, email, aniversario_dia, aniversario_mes, tipo_documento, documento,
       razao_social, inscricao_estadual, endereco, observacoes, atacado_liberado, arquivado, anonimizado, atualizado_em, sincronizado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET loja_id = excluded.loja_id, nome = excluded.nome, telefone = excluded.telefone,
       email = excluded.email, aniversario_dia = excluded.aniversario_dia, aniversario_mes = excluded.aniversario_mes,
       tipo_documento = excluded.tipo_documento, documento = excluded.documento, razao_social = excluded.razao_social,
       inscricao_estadual = excluded.inscricao_estadual, endereco = excluded.endereco, observacoes = excluded.observacoes,
       atacado_liberado = excluded.atacado_liberado, arquivado = excluded.arquivado, anonimizado = excluded.anonimizado,
       atualizado_em = excluded.atualizado_em, sincronizado = excluded.sincronizado`,
    [c.id, c.lojaId, c.nome, c.telefone, c.email, c.aniversarioDia, c.aniversarioMes, c.tipoDocumento, c.documento,
      c.razaoSocial, c.inscricaoEstadual, c.endereco === null ? null : JSON.stringify(c.endereco), c.observacoes,
      c.atacadoLiberado ? 1 : 0, c.arquivado ? 1 : 0, c.anonimizado ? 1 : 0, c.atualizadoEm, sincronizado],
  );
}

/** O telefone já é de outro cliente não arquivado da loja: erro com o nome dele. */
function exigirTelefoneLivre(db: SqlDriver, lojaId: string, id: string, telefone: string): void {
  if (telefone === '') return;
  const outro = db.get<{ nome: string }>(
    'SELECT nome FROM clientes WHERE loja_id = ? AND telefone = ? AND arquivado = 0 AND id <> ? ORDER BY rowid LIMIT 1',
    [lojaId, telefone, id],
  );
  if (outro) throw new Error(`Já existe um cliente com esse telefone: ${outro.nome}`);
}

function exigirCliente(db: SqlDriver, lojaId: string, id: string): Cliente {
  const c = buscarClientePorId(db, lojaId, id);
  if (!c) throw new Error('Cliente não encontrado');
  return c;
}

/** Quem deve (fiado ou A receber do Financeiro) não pode ser arquivado nem anonimizado. */
function exigirSemDivida(db: SqlDriver, lojaId: string, id: string, acao: 'arquivar' | 'anonimizar'): void {
  const devido = saldoFiadoDe(db, lojaId, { tipo: 'cliente', id }).devidoCentavos + (aReceberPorCliente(db, lojaId).get(id) ?? 0);
  if (devido > 0) {
    throw new Error(`Este cliente ainda deve ${formatarReais(devido).replace(/\s/g, ' ')}. Receba antes de ${acao}.`);
  }
}

/**
 * Valida e grava o cadastro (telefone só em dígitos, sem o 55); telefone de outro cliente ativo da loja é recusado.
 * Arquivado e anonimizado não mudam por aqui (ficam os gravados; cliente novo: não): use arquivar, reativar e
 * anonimizar, que conferem a dívida. Cliente anonimizado não é editado (os dados pessoais não voltam).
 */
export function salvarCliente(db: SqlDriver, c: Cliente): void {
  db.transaction(() => {
    const atual = db.get<{ arquivado: number; anonimizado: number }>(
      'SELECT arquivado, anonimizado FROM clientes WHERE loja_id = ? AND id = ?', [c.lojaId, c.id],
    );
    if (atual?.anonimizado === 1) throw new Error('Cliente anonimizado não pode ser editado');
    validarCliente(c);
    const cliente: Cliente = {
      ...c, nome: c.nome.trim(), telefone: normalizarTelefone(c.telefone), arquivado: atual?.arquivado === 1, anonimizado: false,
    };
    if (!cliente.arquivado) exigirTelefoneLivre(db, cliente.lojaId, cliente.id, cliente.telefone);
    gravar(db, cliente, 0);
  });
}

export function buscarClientePorId(db: SqlDriver, lojaId: string, id: string): Cliente | undefined {
  const l = db.get<LinhaCliente>('SELECT * FROM clientes WHERE loja_id = ? AND id = ?', [lojaId, id]);
  return l ? paraCliente(l) : undefined;
}

const porNome = new Intl.Collator('pt-BR', { sensitivity: 'base' });

/**
 * Clientes da loja por nome, na ordem do português ("álvaro" antes de "Bruno", "Édson" junto dos "E"); o SQLite só
 * compara bytes. Empate: quem foi cadastrado antes. Padrão: só os ativos; `arquivados: true`: só os arquivados.
 */
export function listarClientes(db: SqlDriver, lojaId: string, opcoes: { arquivados?: boolean } = {}): Cliente[] {
  return db.all<LinhaCliente>(
    'SELECT * FROM clientes WHERE loja_id = ? AND arquivado = ? ORDER BY rowid', [lojaId, opcoes.arquivados ? 1 : 0],
  ).map(paraCliente).sort((a, b) => porNome.compare(a.nome, b.nome));
}

/** Arquiva (some da lista e da busca; compras e fiado ficam). Quem deve não é arquivado. */
export function arquivarCliente(db: SqlDriver, lojaId: string, id: string, em: string): void {
  db.transaction(() => {
    exigirCliente(db, lojaId, id);
    exigirSemDivida(db, lojaId, id, 'arquivar');
    db.run('UPDATE clientes SET arquivado = 1, atualizado_em = ?, sincronizado = 0 WHERE loja_id = ? AND id = ?', [em, lojaId, id]);
  });
}

/** Traz de volta um arquivado; recusa se o telefone dele já é de outro cliente ativo. */
export function reativarCliente(db: SqlDriver, lojaId: string, id: string, em: string): void {
  db.transaction(() => {
    const c = exigirCliente(db, lojaId, id);
    exigirTelefoneLivre(db, lojaId, id, c.telefone);
    db.run('UPDATE clientes SET arquivado = 0, atualizado_em = ?, sincronizado = 0 WHERE loja_id = ? AND id = ?', [em, lojaId, id]);
  });
}

/** LGPD: troca os dados pessoais (id, loja e livros ficam). Quem deve não é anonimizado. */
export function anonimizarCliente(db: SqlDriver, lojaId: string, id: string, em: string): void {
  db.transaction(() => {
    const c = exigirCliente(db, lojaId, id);
    exigirSemDivida(db, lojaId, id, 'anonimizar');
    gravar(db, anonimizar(c, em), 0);
  });
}

export function saldoFiadoDe(db: SqlDriver, lojaId: string, devedor: Devedor): SaldoFiado {
  return saldoFiado(eventosFiado(db, lojaId), devedor);
}

/**
 * Clientes devendo (devido > 0), do que mais deve para o que menos deve. `devidoCentavos` = o fiado das comandas + o
 * saldo em aberto dos A receber do Financeiro com o cliente (a parte de cada um: `saldoFiadoDe` e `aReceberPorCliente`).
 */
export function devedores(db: SqlDriver, lojaId: string): { clienteId: string; devidoCentavos: number }[] {
  const eventos = eventosFiado(db, lojaId);
  const financeiro = aReceberPorCliente(db, lojaId);
  const ids = new Set<string>();
  for (const e of eventos) {
    if ((e.tipo === 'pagamento' || e.tipo === 'fiado_recebido') && e.devedor?.tipo === 'cliente') ids.add(e.devedor.id);
  }
  for (const id of financeiro.keys()) ids.add(id);
  return [...ids]
    .map((clienteId) => ({
      clienteId,
      devidoCentavos: saldoFiado(eventos, { tipo: 'cliente', id: clienteId }).devidoCentavos + (financeiro.get(clienteId) ?? 0),
    }))
    .filter((d) => d.devidoCentavos > 0)
    .sort((a, b) => b.devidoCentavos - a.devidoCentavos);
}

/** Pagamentos em fiado não estornados desta comanda que ficaram para o cliente. */
function aPrazoDoCliente(eventos: Evento[], clienteId: string): boolean {
  const estornados = new Set(eventos.flatMap((e) => (e.tipo === 'pagamento_estornado' ? [e.pagamentoId] : [])));
  return eventos.some((e) => e.tipo === 'pagamento' && e.forma === 'fiado' && e.devedor?.tipo === 'cliente'
    && e.devedor.id === clienteId && !estornados.has(e.pagamentoId));
}

/** Um produto lançado em vários itens (vários lotes) vira uma linha só, na ordem do primeiro lançamento. */
function somarPorProduto(itens: CompraCliente['itens']): CompraCliente['itens'] {
  const porProduto = new Map<string, CompraCliente['itens'][number]>();
  for (const i of itens) {
    const ja = porProduto.get(i.produtoId);
    if (ja) ja.quantidade += i.quantidade;
    else porProduto.set(i.produtoId, { ...i });
  }
  return [...porProduto.values()];
}

/**
 * Compras do cliente, da mais nova para a mais antiga: comandas fechadas vinculadas a ele ou com pagamento a prazo
 * dele. Valor e itens pelo que foi gravado no fechamento (linhas finais), nunca recalculados.
 */
export function comprasDoCliente(db: SqlDriver, lojaId: string, clienteId: string): CompraCliente[] {
  const ids = db.all<{ comanda_id: string }>(
    `SELECT DISTINCT comanda_id FROM eventos WHERE loja_id = ? AND comanda_id IS NOT NULL AND (
       (tipo = 'cliente_vinculado' AND json_extract(dados, '$.clienteId') = ?)
       OR (tipo = 'pagamento' AND json_extract(dados, '$.forma') = 'fiado'
           AND json_extract(dados, '$.devedor.tipo') = 'cliente' AND json_extract(dados, '$.devedor.id') = ?))`,
    [lojaId, clienteId, clienteId],
  );
  const nomes = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p.nome]));
  const mesas = listarMesas(db, lojaId);
  const compras: CompraCliente[] = [];
  for (const { comanda_id } of ids) {
    const eventos = eventosDaComanda(db, lojaId, comanda_id);
    if (!eventos.some((e) => e.tipo === 'comanda_aberta')) continue;
    const c = estadoComanda(eventos);
    const aPrazo = aPrazoDoCliente(eventos, clienteId);
    if (c.situacao !== 'fechada' || (c.clienteId !== clienteId && !aPrazo)) continue;
    const fechamento = eventos.filter((e) => e.tipo === 'comanda_fechada').at(-1)!;
    const item = (itemId: string) => c.itens.find((i) => i.id === itemId);
    const itens = somarPorProduto(c.final
      ? c.final.linhas.flatMap((l) => {
          const i = item(l.itemId);
          return i && l.unidades.length > 0 ? [{ produtoId: i.produtoId, nome: nomes.get(i.produtoId) ?? i.produtoId, quantidade: l.unidades.length }] : [];
        })
      : c.itens.filter((i) => !i.cancelado).map((i) => ({ produtoId: i.produtoId, nome: nomes.get(i.produtoId) ?? i.produtoId, quantidade: i.quantidade })));
    const totalCentavos = c.final?.totalCentavos
      ?? c.pagamentos.filter((p) => !p.estornado).reduce((t, p) => t + p.valorCentavos, 0);
    const formas = [...new Set(c.pagamentos.filter((p) => !p.estornado).map((p) => p.forma))];
    compras.push({ comandaId: c.id, em: fechamento.criadoEm, totalCentavos, aPrazo, onde: nomeComanda(c, mesas), formas, itens });
  }
  return compras.sort((a, b) => (a.em < b.em ? 1 : a.em > b.em ? -1 : 0));
}

export interface RecebimentoFiado { recebimentoId: string; em: string; valorCentavos: number; forma: FormaRecebimento; observacao: string }

export interface ExportacaoCliente {
  cliente: Cliente;
  compras: CompraCliente[];
  fiado: SaldoFiado & { comprasAPrazo: CompraAPrazo[]; recebimentos: RecebimentoFiado[] };
  /** "A receber (Financeiro)": os A receber do cliente que valem, do mais novo ao mais antigo (recebidos no Financeiro) */
  aReceber: LancamentoFinanceiro[];
}

export interface RecebimentoNoHistorico extends RecebimentoFiado { estornado: boolean }

/** Todos os recebimentos de fiado do cliente, estornados inclusive, do mais antigo para o mais novo. */
function historicoDe(eventos: Evento[], clienteId: string): RecebimentoNoHistorico[] {
  const estornados = new Set(eventos.flatMap((e) => (e.tipo === 'fiado_recebimento_estornado' ? [e.recebimentoId] : [])));
  return eventos.flatMap((e) => (e.tipo === 'fiado_recebido' && e.devedor.tipo === 'cliente' && e.devedor.id === clienteId
    ? [{
        recebimentoId: e.recebimentoId, em: e.criadoEm, valorCentavos: e.valorCentavos, forma: e.forma, observacao: e.observacao,
        estornado: estornados.has(e.recebimentoId),
      }]
    : []));
}

/** Recebimentos de fiado do cliente que valem (não estornados), do mais antigo para o mais novo. */
function recebimentosDe(eventos: Evento[], clienteId: string): RecebimentoFiado[] {
  return historicoDe(eventos, clienteId).flatMap(({ estornado, ...r }) => (estornado ? [] : [r]));
}

/** Para o perfil: todos os recebimentos de fiado do cliente, com os estornados marcados (o estorno pede o recebimentoId). */
export function recebimentosDoCliente(db: SqlDriver, lojaId: string, clienteId: string): RecebimentoNoHistorico[] {
  return historicoDe(eventosFiado(db, lojaId), clienteId);
}

/** LGPD: tudo o que a loja tem do cliente (cadastro, compras e fiado), pronto para virar JSON. */
export function exportarCliente(db: SqlDriver, lojaId: string, id: string): ExportacaoCliente {
  const cliente = exigirCliente(db, lojaId, id);
  const eventos = eventosFiado(db, lojaId);
  const devedor: Devedor = { tipo: 'cliente', id };
  return {
    cliente,
    compras: comprasDoCliente(db, lojaId, id),
    fiado: { ...saldoFiado(eventos, devedor), comprasAPrazo: comprasAPrazo(eventos, devedor), recebimentos: recebimentosDe(eventos, id) },
    aReceber: aReceberDoCliente(db, lojaId, id),
  };
}

/** Clientes alterados depois de `iso` (estrito), de todas as lojas, como os cadastros. */
export function clientesAlteradosDesde(db: SqlDriver, iso: string): Cliente[] {
  return db.all<LinhaCliente>('SELECT * FROM clientes WHERE atualizado_em > ? ORDER BY rowid', [iso]).map(paraCliente);
}

/** `atualizado_em` do cliente local (para "última edição vence"), ou undefined se não existe. */
export function clienteAtualizadoEm(db: SqlDriver, lojaId: string, id: string): string | undefined {
  return db.get<{ atualizado_em: string }>('SELECT atualizado_em FROM clientes WHERE loja_id = ? AND id = ?', [lojaId, id])?.atualizado_em;
}

/** Marca como sincronizados os clientes enviados, só se não mudaram depois do envio. */
export function marcarClientesSincronizados(db: SqlDriver, clientes: Pick<Cliente, 'id' | 'atualizadoEm'>[]): void {
  db.transaction(() => {
    for (const c of clientes) db.run('UPDATE clientes SET sincronizado = 1 WHERE id = ? AND atualizado_em = ?', [c.id, c.atualizadoEm]);
  });
}

const texto = (v: unknown, padrao: string): string => (typeof v === 'string' ? v : padrao);
const textoOuNulo = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const inteiroOuNulo = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null);

/**
 * Cliente vindo da nuvem: grava como veio (telefone normalizado), sem validar nem conferir telefone repetido, já como
 * sincronizado. Nunca lança: sem id, loja ou data não há como gravar, e devolve false (também quando o cliente local já
 * está anonimizado e a versão recebida não).
 */
export function receberCliente(db: SqlDriver, c: Cliente): boolean {
  try {
    if (typeof c?.id !== 'string' || typeof c.lojaId !== 'string' || typeof c.atualizadoEm !== 'string') return false;
    // anonimizar é permanente (LGPD): uma versão da nuvem com dados pessoais não desfaz
    if (c.anonimizado !== true
      && db.get<{ a: number }>('SELECT anonimizado AS a FROM clientes WHERE loja_id = ? AND id = ?', [c.lojaId, c.id])?.a === 1) return false;
    const tipo = c.tipoDocumento === 'cpf' || c.tipoDocumento === 'cnpj' ? c.tipoDocumento : null;
    gravar(db, {
      id: c.id, lojaId: c.lojaId, nome: texto(c.nome, ''), telefone: normalizarTelefone(texto(c.telefone, '')),
      email: textoOuNulo(c.email), aniversarioDia: inteiroOuNulo(c.aniversarioDia), aniversarioMes: inteiroOuNulo(c.aniversarioMes),
      tipoDocumento: tipo, documento: textoOuNulo(c.documento), razaoSocial: textoOuNulo(c.razaoSocial),
      inscricaoEstadual: textoOuNulo(c.inscricaoEstadual),
      endereco: typeof c.endereco === 'object' && c.endereco !== null ? c.endereco : null,
      observacoes: texto(c.observacoes, ''), atacadoLiberado: c.atacadoLiberado === true, arquivado: c.arquivado === true,
      anonimizado: c.anonimizado === true, atualizadoEm: c.atualizadoEm,
    }, 1);
    return true;
  } catch {
    return false;
  }
}
