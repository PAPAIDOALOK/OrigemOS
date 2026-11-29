import { calcularBaixa } from './baixa';
import type { Conta } from './comanda/preco';
import type { EscolhaComponente, RetratoPreco } from './comanda/tipos';
import type { Aviso, Combo, Contexto, Insumo, Movimento, Produto, Saldo } from './tipos';

export interface ItemCombo {
  produto: Produto;
  quantidade: number;
  /** uma entrada por unidade de componente, por unidade de combo, na ordem dos componentes */
  escolhasCombo: EscolhaComponente[];
  retrato: RetratoPreco;
}

/** Saldo depois dos movimentos (cópia; não altera o mapa de quem chamou). */
function aplicar(saldos: Map<string, Saldo>, movimentos: Movimento[]): Map<string, Saldo> {
  const novo = new Map([...saldos].map(([k, s]) => [k, { ...s }]));
  for (const m of movimentos) {
    let s = novo.get(m.insumoId);
    if (!s) {
      s = { insumoId: m.insumoId, principal: 0, abertaMl: 0 };
      novo.set(m.insumoId, s);
    }
    if (m.parte === 'principal') s.principal += m.quantidade;
    else s.abertaMl += m.quantidade;
  }
  return novo;
}

/**
 * Baixa de estoque de um combo vendido: usa a composição do retrato (o que foi vendido), baixa cada unidade de
 * componente com as escolhas dela e por fim os utensílios × quantidade. Cada unidade vê o saldo deixado pela
 * anterior (uma 2ª dose pode abrir outra garrafa). Estoque negativo gera aviso, nunca erro.
 */
export function calcularBaixaCombo(
  item: ItemCombo,
  produtos: Map<string, Produto>,
  insumos: Map<string, Insumo>,
  saldos: Map<string, Saldo>,
  referencia: string,
  ctx: Contexto,
): { movimentos: Movimento[]; avisos: Aviso[] } {
  const combo = item.retrato.combo;
  if (!combo) throw new Error('Retrato sem composição de combo');
  if (!Number.isInteger(item.quantidade) || item.quantidade <= 0) throw new Error(`Quantidade inválida: ${item.quantidade}`);
  const porCombo = combo.componentes.reduce((s, c) => s + c.quantidade, 0);
  if (item.escolhasCombo.length !== porCombo * item.quantidade) {
    throw new Error(`Escolhas do combo: esperadas ${porCombo * item.quantidade}, recebidas ${item.escolhasCombo.length}`);
  }

  const movimentos: Movimento[] = [];
  const avisos: Aviso[] = [];
  const aviso = (a: Aviso): void => {
    if (!avisos.some((x) => x.tipo === a.tipo && x.insumoId === a.insumoId)) avisos.push(a);
  };
  let atual = saldos;
  const baixar = (produto: Produto, escolhas: Record<string, string[]>, quantidade: number): void => {
    const r = calcularBaixa({ produto, quantidade, escolhas }, insumos, atual, referencia, ctx);
    movimentos.push(...r.movimentos);
    r.avisos.forEach(aviso);
    atual = aplicar(atual, r.movimentos);
  };

  let k = 0;
  for (let unidade = 0; unidade < item.quantidade; unidade++) {
    for (const componente of combo.componentes) {
      const produto = produtos.get(componente.produtoId);
      if (!produto) throw new Error(`Produto do combo não encontrado: ${componente.produtoId}`);
      for (let q = 0; q < componente.quantidade; q++) {
        const escolha = item.escolhasCombo[k++]!;
        if (escolha.produtoId !== componente.produtoId) {
          throw new Error(`Escolha ${k} é de ${escolha.produtoId}, esperado ${componente.produtoId}`);
        }
        baixar(produto, escolha.escolhas, 1);
      }
    }
  }

  // utensílios: uma ficha só com eles, vezes a quantidade de combos
  if (combo.utensilios.length > 0) {
    const utensilios: Produto = { ...item.produto, ficha: { fixos: combo.utensilios, grupos: [] } };
    baixar(utensilios, {}, item.quantidade);
  }
  return { movimentos, avisos };
}

/**
 * Quantos combos dá para montar com o saldo atual: o menor `saldo ÷ necessário` entre os insumos fixos dos
 * componentes (fichas sem escolha) e os utensílios. Escolhas de grupo não entram (dependem do cliente). Saldo
 * negativo ou insumo desconhecido conta como 0; um combo sem insumo nenhum não tem limite (Infinity).
 */
export function daParaMontar(
  combo: Combo,
  produtos: Map<string, Produto>,
  insumos: Map<string, Insumo>,
  saldos: Map<string, Saldo>,
): number {
  const precisa = new Map<string, number>();
  const soma = (insumoId: string, q: number): void => void precisa.set(insumoId, (precisa.get(insumoId) ?? 0) + q);
  for (const c of combo.componentes) {
    const produto = produtos.get(c.produtoId);
    if (!produto) return 0;
    for (const f of produto.ficha.fixos) soma(f.insumoId, f.quantidade * c.quantidade);
  }
  for (const u of combo.utensilios) soma(u.insumoId, u.quantidade);

  let minimo = Infinity;
  for (const [insumoId, necessario] of precisa) {
    if (!(necessario > 0)) continue;
    const insumo = insumos.get(insumoId);
    if (!insumo) return 0;
    const s = saldos.get(insumoId);
    const principal = Math.max(0, s?.principal ?? 0);
    const disponivel = insumo.tipo === 'garrafa'
      ? principal * (insumo.volumeMl ?? 0) + Math.max(0, s?.abertaMl ?? 0)
      : principal;
    minimo = Math.min(minimo, Math.floor(disponivel / necessario));
  }
  return minimo;
}

/** Quantos grupos Leve N fechados há na conta, por regra (para o produto que acompanha). Conta fechada não tem id: vazio. */
export function gruposLeveN(conta: Conta): Map<string, number> {
  const grupos = new Map<string, Set<string>>();
  for (const linha of conta.linhas) {
    for (const u of linha.unidades) {
      if (!u.regraId || !u.grupoId) continue;
      let ids = grupos.get(u.regraId);
      if (!ids) grupos.set(u.regraId, (ids = new Set()));
      ids.add(u.grupoId);
    }
  }
  return new Map([...grupos].map(([regraId, ids]) => [regraId, ids.size]));
}
