// Painel do dono (web, /painel/ no Wi-Fi da loja): um retrato da loja agora, só leitura.
// Os números vêm das mesmas funções do caixa; nada aqui grava no banco.
import { nomeComanda, type Devedor, type FormaPagamento, type FormaRecebimento, type Mesa, type Unidade } from '@origem/core';
import { comandasAbertas, contaComanda, lerComanda, listarMesas, listarPessoas, repo, sessaoAberta, type SqlDriver } from '@origem/db';

// o nome da comanda mora no core (o histórico do cliente usa o mesmo); exportado daqui para o servidor
export { nomeComanda };

export interface ComandaPainel {
  id: string; nome: string; abertaEm: string; itens: number; totalCentavos: number; restanteCentavos: number;
}
export interface EstoqueBaixo { id: string; nome: string; unidade: Unidade; saldo: number; minimo: number }
export type CaixaPainel =
  | { aberto: false }
  | {
    aberto: true; abertaEm: string; operador: string; trocoCentavos: number;
    porForma: Record<FormaPagamento, number>;
    /** vendas da sessão, sem o consumo da loja (fiado da casa não é venda) */
    recebidoCentavos: number;
    /** recebido de fiado nesta sessão (não é venda; o em dinheiro entra no esperado) */
    recebimentosFiadoPorForma: Record<FormaRecebimento, number>;
    sangriasCentavos: number; suprimentosCentavos: number; esperadoDinheiroCentavos: number;
  };

export interface PagamentoPainel { id: string; em: string; comanda: string; forma: FormaPagamento; valorCentavos: number }
export interface VendasDia {
  /** pagamentos recebidos hoje (hora local do caixa), sem os estornados; fiado de cliente conta como venda, consumo da loja não */
  totalCentavos: number;
  /** comandas que receberam algum pagamento hoje */
  comandas: number;
  ticketMedioCentavos: number;
  /** 24 posições: total recebido em cada hora do dia */
  porHora: number[];
  /** os 8 últimos pagamentos de hoje, o mais novo primeiro */
  ultimos: PagamentoPainel[];
}

export interface ResumoPainel {
  geradoEm: string;
  caixa: CaixaPainel;
  comandas: ComandaPainel[];
  /** soma do que falta pagar nas comandas abertas */
  abertoCentavos: number;
  mesas: { total: number; ocupadas: number };
  estoqueBaixo: EstoqueBaixo[];
  produtosAtivos: number;
  vendas: VendasDia;
}

export function resumoPainel(db: SqlDriver, lojaId: string, agoraIso: string): ResumoPainel {
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
  const mesas = listarMesas(db, lojaId);
  const abertas = comandasAbertas(db, lojaId).map((estado) => ({ estado, conta: contaComanda(db, lojaId, estado, produtos) }));
  const comandas: ComandaPainel[] = abertas
    .map(({ estado, conta }) => ({
      id: estado.id, nome: nomeComanda(estado, mesas), abertaEm: estado.abertaEm,
      itens: estado.itens.filter((i) => !i.cancelado).reduce((s, i) => s + i.quantidade, 0),
      totalCentavos: conta.totalCentavos, restanteCentavos: conta.restanteCentavos,
    }))
    .sort((a, b) => a.abertaEm.localeCompare(b.abertaEm));

  const ocupadas = new Set(abertas.flatMap(({ estado }) => (estado.mesaId === null ? [] : [estado.mesaId])));
  const mesasAtivas = mesas.filter((m) => m.ativo);

  const insumos = repo.listarInsumos(db, lojaId).filter((i) => i.ativo && i.estoqueMinimo > 0);
  const saldos = repo.saldos(db, lojaId, insumos.map((i) => i.id));
  const estoqueBaixo = insumos
    .map((i) => ({ id: i.id, nome: i.nome, unidade: i.unidade, saldo: saldos.get(i.id)?.principal ?? 0, minimo: i.estoqueMinimo }))
    .filter((i) => i.saldo < i.minimo)
    .sort((a, b) => a.saldo / a.minimo - b.saldo / b.minimo || a.nome.localeCompare(b.nome));

  return {
    geradoEm: agoraIso,
    caixa: caixaPainel(db, lojaId),
    comandas,
    abertoCentavos: comandas.reduce((s, c) => s + c.restanteCentavos, 0),
    mesas: { total: mesasAtivas.length, ocupadas: mesasAtivas.filter((m) => ocupadas.has(m.id)).length },
    estoqueBaixo,
    produtosAtivos: [...produtos.values()].filter((p) => p.ativo).length,
    vendas: vendasDoDia(db, lojaId, new Date(agoraIso), mesas),
  };
}

function caixaPainel(db: SqlDriver, lojaId: string): CaixaPainel {
  const s = sessaoAberta(db, lojaId);
  if (!s) return { aberto: false };
  const operador = listarPessoas(db, lojaId).find((p) => p.id === s.operadorId)?.nome ?? '—';
  return {
    aberto: true, abertaEm: s.abertaEm, operador, trocoCentavos: s.trocoCentavos, porForma: s.porForma,
    recebidoCentavos: Object.values(s.porForma).reduce((a, b) => a + b, 0) - consumoDaLojaNaSessao(db, lojaId, s.sessaoId),
    recebimentosFiadoPorForma: s.recebimentosFiadoPorForma,
    sangriasCentavos: s.sangriasCentavos, suprimentosCentavos: s.suprimentosCentavos,
    esperadoDinheiroCentavos: s.esperadoDinheiroCentavos,
  };
}

const daLoja = (d: { devedor?: Devedor }): boolean => d.devedor?.tipo === 'loja';

/**
 * Quanto do fiado em `porForma` da sessão é consumo da loja, do mesmo jeito que o resumo da sessão conta: os
 * lançados nela e não estornados, menos os de outra sessão estornados nela.
 */
function consumoDaLojaNaSessao(db: SqlDriver, lojaId: string, sessaoId: string): number {
  const pagamentos = db.all<{ sessao_id: string | null; dados: string }>(
    `SELECT sessao_id, dados FROM eventos WHERE loja_id = ? AND tipo = 'pagamento' AND json_extract(dados, '$.devedor.tipo') = 'loja'`,
    [lojaId],
  ).map((l) => ({ sessaoId: l.sessao_id, ...(JSON.parse(l.dados) as { pagamentoId: string; valorCentavos: number }) }));
  if (pagamentos.length === 0) return 0;
  const estornadosAqui = new Set(db.all<{ dados: string }>(
    "SELECT dados FROM eventos WHERE loja_id = ? AND sessao_id = ? AND tipo = 'pagamento_estornado'", [lojaId, sessaoId],
  ).map((l) => (JSON.parse(l.dados) as { pagamentoId: string }).pagamentoId));
  const daSessao = new Set(pagamentos.flatMap((p) => (p.sessaoId === sessaoId ? [p.pagamentoId] : [])));
  let total = 0;
  for (const p of pagamentos) {
    if (p.sessaoId === sessaoId) total += estornadosAqui.has(p.pagamentoId) ? 0 : p.valorCentavos;
    else if (estornadosAqui.has(p.pagamentoId) && !daSessao.has(p.pagamentoId)) {
      total -= p.valorCentavos;
      daSessao.add(p.pagamentoId); // cada estorno desconta uma vez só
    }
  }
  return total;
}

/** Meia-noite (hora local da máquina do caixa) do dia de `agora`. */
export function inicioDoDia(agora: Date): Date {
  return new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
}

function vendasDoDia(db: SqlDriver, lojaId: string, agora: Date, mesas: Mesa[]): VendasDia {
  const inicio = inicioDoDia(agora);
  const fim = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 1);
  const linhas = db.all<{ comanda_id: string; tipo: string; dados: string; criado_em: string }>(
    `SELECT comanda_id, tipo, dados, criado_em FROM eventos
      WHERE loja_id = ? AND tipo IN ('pagamento', 'pagamento_estornado') AND criado_em >= ? AND criado_em < ?
      ORDER BY seq, rowid`,
    [lojaId, inicio.toISOString(), fim.toISOString()],
  );
  const estornados = new Set(linhas.filter((l) => l.tipo === 'pagamento_estornado')
    .map((l) => (JSON.parse(l.dados) as { pagamentoId: string }).pagamentoId));
  const pagos = linhas.filter((l) => l.tipo === 'pagamento').flatMap((l) => {
    const d = JSON.parse(l.dados) as { pagamentoId: string; forma: FormaPagamento; valorCentavos: number; devedor?: Devedor };
    // consumo da loja (fiado da casa) não é venda
    return estornados.has(d.pagamentoId) || daLoja(d) ? [] : [{ ...d, comandaId: l.comanda_id, em: l.criado_em }];
  });
  const porHora = Array.from({ length: 24 }, () => 0);
  for (const p of pagos) porHora[new Date(p.em).getHours()]! += p.valorCentavos;
  const totalCentavos = pagos.reduce((s, p) => s + p.valorCentavos, 0);
  const comandas = new Set(pagos.map((p) => p.comandaId)).size;
  const nomes = new Map<string, string>();
  const nome = (id: string): string => {
    if (!nomes.has(id)) {
      const c = lerComanda(db, lojaId, id);
      nomes.set(id, c ? nomeComanda(c, mesas) : 'Comanda');
    }
    return nomes.get(id)!;
  };
  return {
    totalCentavos, comandas, ticketMedioCentavos: comandas === 0 ? 0 : Math.round(totalCentavos / comandas), porHora,
    ultimos: pagos.slice(-8).reverse().map((p) => ({
      id: p.pagamentoId, em: p.em, comanda: nome(p.comandaId), forma: p.forma, valorCentavos: p.valorCentavos,
    })),
  };
}
