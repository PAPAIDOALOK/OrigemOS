// Painel do dono (web, /painel/ no Wi-Fi da loja): um retrato da loja agora, só leitura.
// Os números vêm das mesmas funções do caixa; nada aqui grava no banco.
import { calcularConta, type EstadoComanda, type FormaPagamento, type Mesa, type Unidade } from '@origem/core';
import { comandasAbertas, listarMesas, listarPessoas, repo, sessaoAberta, type SqlDriver } from '@origem/db';

/** "Mesa 3 (Varanda) · Cartão 12", "Cartão 7" ou "Balcão". */
export function nomeComanda(c: EstadoComanda, mesas: Mesa[]): string {
  const partes: string[] = [];
  const mesa = c.mesaId === null ? undefined : mesas.find((m) => m.id === c.mesaId);
  if (mesa) partes.push(mesa.nome ? `Mesa ${mesa.numero} (${mesa.nome})` : `Mesa ${mesa.numero}`);
  if (c.cartao !== null) partes.push(`Cartão ${c.cartao}`);
  if (partes.length === 0) partes.push('Balcão');
  return partes.join(' · ');
}

export interface ComandaPainel {
  id: string; nome: string; abertaEm: string; itens: number; totalCentavos: number; restanteCentavos: number;
}
export interface EstoqueBaixo { id: string; nome: string; unidade: Unidade; saldo: number; minimo: number }
export type CaixaPainel =
  | { aberto: false }
  | {
    aberto: true; abertaEm: string; operador: string; trocoCentavos: number;
    porForma: Record<FormaPagamento, number>; recebidoCentavos: number;
    sangriasCentavos: number; suprimentosCentavos: number; esperadoDinheiroCentavos: number;
  };

export interface ResumoPainel {
  geradoEm: string;
  caixa: CaixaPainel;
  comandas: ComandaPainel[];
  /** soma do que falta pagar nas comandas abertas */
  abertoCentavos: number;
  mesas: { total: number; ocupadas: number };
  estoqueBaixo: EstoqueBaixo[];
  produtosAtivos: number;
}

export function resumoPainel(db: SqlDriver, lojaId: string, agoraIso: string): ResumoPainel {
  const produtos = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
  const mesas = listarMesas(db, lojaId);
  const abertas = comandasAbertas(db, lojaId).map((estado) => ({ estado, conta: calcularConta(estado, produtos, []) }));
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
  };
}

function caixaPainel(db: SqlDriver, lojaId: string): CaixaPainel {
  const s = sessaoAberta(db, lojaId);
  if (!s) return { aberto: false };
  const operador = listarPessoas(db, lojaId).find((p) => p.id === s.operadorId)?.nome ?? '—';
  return {
    aberto: true, abertaEm: s.abertaEm, operador, trocoCentavos: s.trocoCentavos, porForma: s.porForma,
    recebidoCentavos: Object.values(s.porForma).reduce((a, b) => a + b, 0),
    sangriasCentavos: s.sangriasCentavos, suprimentosCentavos: s.suprimentosCentavos,
    esperadoDinheiroCentavos: s.esperadoDinheiroCentavos,
  };
}
