import type { Evento, FormaPagamento, ItemLancado, LinhaFinal, Mesa } from './tipos';
import type { DadosOnline } from '../lojaOnline/pedidoOnline';

export interface ItemComanda extends ItemLancado {
  pessoaId: string; lancadoEm: string; cancelado: boolean;
  origemIds: string[]; // ids anteriores do item, de transferências (para saber se já foi impresso)
  /** descontos por unidade, na ordem das unidades (um array por unidade; pagas são as primeiras) */
  reducoes: { descontoId: string; centavos: number }[][];
  /** `regraId`/`grupoId`: grupo Leve N da unidade na hora do pagamento (some depois que o grupo todo foi pago) */
  pagas: { quantidade: number; precoUnitarioCentavos: number; pagamentoId: string; regraId?: string; grupoId?: string }[];
}

export interface PagamentoComanda {
  id: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null;
  estornado: boolean; sessaoId: string;
}

export interface EstadoComanda {
  id: string; mesaId: string | null; cartao: number | null; balcao: boolean;
  situacao: 'aberta' | 'fechada' | 'cancelada';
  abertaEm: string; abertaPor: string; fechadaNaSessao: string | null;
  /** nome da comanda (aberta por nome ou renomeada); null sem nome (e em comandas antigas) */
  nome: string | null;
  /** número sequencial da comanda aberta por nome (o "C: 24"); null nas outras */
  numeroNome: number | null;
  /** aberta pelo cliente no celular (QR): do balcão ou da mesa; ausente nas outras */
  qr?: 'balcao' | 'mesa';
  /** aberta por um pedido da loja online (Entrega ou Retirada); ausente nas outras */
  online?: DadosOnline;
  /** o celular que o cliente deixou no pedido do QR; ausente se não deixou */
  telefone?: string;
  /** instante do último pedido de conferência (o cliente pediu a conta); null se não pediu */
  contaPedidaEm: string | null;
  /** cliente vinculado à comanda; null sem cliente (e em comandas antigas) */
  clienteId: string | null;
  itens: ItemComanda[]; pagamentos: PagamentoComanda[];
  /** valores gravados no fechamento; null enquanto aberta */
  final: { linhas: LinhaFinal[]; totalCentavos: number } | null;
  /** descontos dados nesta comanda (com o motivo), na ordem; os valores ficam nas `reducoes` dos itens */
  descontos: { id: string; alvo: 'conta' | 'item'; itemId: string | null; motivo: string }[];
}

/** Os campos do peso do item (só os que ele tem). */
export function pesoDoItem(item: Pick<ItemLancado, 'pesoGramas' | 'valorEtiquetaCentavos'>): Pick<ItemLancado, 'pesoGramas' | 'valorEtiquetaCentavos'> {
  return {
    ...(item.pesoGramas !== undefined ? { pesoGramas: item.pesoGramas } : {}),
    ...(item.valorEtiquetaCentavos !== undefined ? { valorEtiquetaCentavos: item.valorEtiquetaCentavos } : {}),
  };
}

/**
 * Parte de um item das unidades [inicio, fim): no combo, as escolhas dos componentes e os acréscimos só dessas unidades;
 * na combinação, os sabores e os preços base delas (para transferir ou devolver exatamente o que elas são). Produto comum
 * e retrato antigo: cópia sem cortar o acréscimo (e sem `sabores`). Item por quilo (quantidade 1, vai inteiro): leva o
 * peso e o valor da etiqueta.
 */
export function fatiaDoItem(
  item: Pick<ItemLancado, 'quantidade' | 'escolhasCombo' | 'retrato' | 'sabores' | 'pesoGramas' | 'valorEtiquetaCentavos'>,
  inicio: number, fim: number,
): { escolhasCombo: ItemLancado['escolhasCombo']; retrato: ItemLancado['retrato']; sabores?: string[] } & Pick<ItemLancado, 'pesoGramas' | 'valorEtiquetaCentavos'> {
  const escolhas = item.escolhasCombo ?? null;
  const retrato = structuredClone(item.retrato);
  const fatia: ReturnType<typeof fatiaDoItem> = {
    escolhasCombo: structuredClone(escolhas), retrato, ...pesoDoItem(item),
  };
  if (item.quantidade <= 0) return fatia;
  if (item.sabores) {
    const partes = item.sabores.length / item.quantidade;
    fatia.sabores = item.sabores.slice(inicio * partes, fim * partes);
    const precos = item.retrato?.precosBasePorUnidadeCentavos;
    if (precos) retrato.precosBasePorUnidadeCentavos = precos.slice(inicio, fim);
  }
  if (!escolhas || !item.retrato?.combo) return fatia;
  const porCombo = escolhas.length / item.quantidade;
  const acrescimos = item.retrato.acrescimosPorUnidadeCentavos;
  if (acrescimos) retrato.acrescimosPorUnidadeCentavos = acrescimos.slice(inicio, fim);
  fatia.escolhasCombo = structuredClone(escolhas.slice(inicio * porCombo, fim * porCombo));
  return fatia;
}

/**
 * Reduz os eventos (em ordem de gravação) ao estado de UMA comanda.
 * Eventos de outra comanda são ignorados. `itens_transferidos` com
 * `paraComandaId` igual a esta comanda cria itens a partir do snapshot do evento;
 * com `comandaId` igual a esta (origem) tira a quantidade.
 */
export function estadoComanda(eventos: Evento[]): EstadoComanda {
  const abertura = eventos.find((e) => e.tipo === 'comanda_aberta');
  if (!abertura || abertura.tipo !== 'comanda_aberta' || !abertura.comandaId) {
    throw new Error('estadoComanda: eventos sem comanda_aberta');
  }
  const id = abertura.comandaId;
  const estado: EstadoComanda = {
    id, mesaId: abertura.mesaId, cartao: abertura.cartao, balcao: abertura.balcao ?? false,
    situacao: 'aberta', abertaEm: abertura.criadoEm, abertaPor: abertura.pessoaId,
    nome: abertura.nome ?? null, numeroNome: abertura.numero ?? null, contaPedidaEm: null,
    fechadaNaSessao: null, clienteId: null, itens: [], pagamentos: [], final: null, descontos: [],
    ...(abertura.qr ? { qr: abertura.qr } : {}), ...(abertura.telefone ? { telefone: abertura.telefone } : {}), ...(abertura.online ? { online: abertura.online } : {}),
  };
  for (const e of eventos) {
    // destino: cada cópia do evento é autossuficiente (snapshot do item de origem)
    if (e.tipo === 'itens_transferidos' && e.paraComandaId === id) {
      for (const t of e.itens) {
        const { item } = t;
        estado.itens.push({ id: t.novoItemId, produtoId: item.produtoId, quantidade: t.quantidade,
          escolhas: Object.fromEntries(Object.entries(item.escolhas).map(([k, v]) => [k, [...v]])),
          observacao: item.observacao, ...(item.removidos ? { removidos: [...item.removidos] } : {}),
          ...(item.sabores ? { sabores: [...item.sabores] } : {}), ...pesoDoItem(item),
          escolhasCombo: structuredClone(item.escolhasCombo ?? null), retrato: structuredClone(item.retrato),
          pessoaId: item.pessoaId, lancadoEm: item.lancadoEm, cancelado: false, pagas: [],
          origemIds: [...item.origemIds, item.id], reducoes: item.reducoes ? structuredClone(item.reducoes) : Array.from({ length: t.quantidade }, () => []) });
      }
      continue;
    }
    if (e.comandaId !== id) continue;

    switch (e.tipo) {
      case 'itens_lancados':
        for (const i of e.itens) {
          estado.itens.push({ ...i, escolhasCombo: i.escolhasCombo ?? null, pessoaId: e.pessoaId, lancadoEm: e.criadoEm, cancelado: false, pagas: [], origemIds: [],
            reducoes: Array.from({ length: i.quantidade }, () => []) });
        }
        break;
      case 'item_cancelado': {
        const item = estado.itens.find((i) => i.id === e.itemId);
        if (item) item.cancelado = true;
        break;
      }
      case 'itens_transferidos':
        for (const t of e.itens) {
          const item = estado.itens.find((i) => i.id === t.itemId);
          if (!item) continue;
          // as escolhas do combo das unidades que saíram vão com elas
          Object.assign(item, fatiaDoItem(item, 0, item.quantidade - t.quantidade));
          item.quantidade -= t.quantidade;
          // só as unidades abertas (as últimas) são transferidas
          item.reducoes.splice(item.quantidade, t.quantidade);
          if (item.quantidade <= 0) estado.itens.splice(estado.itens.indexOf(item), 1);
        }
        break;
      case 'mesa_trocada':
        estado.mesaId = e.mesaId;
        break;
      case 'comanda_renomeada':
        estado.nome = e.nome;
        break;
      case 'conta_pedida':
        estado.contaPedidaEm = e.criadoEm;
        break;
      case 'cliente_vinculado':
        estado.clienteId = e.clienteId;
        break;
      case 'pagamento':
        estado.pagamentos.push({ id: e.pagamentoId, forma: e.forma, valorCentavos: e.valorCentavos,
          recebidoCentavos: e.recebidoCentavos, estornado: false, sessaoId: e.sessaoId ?? '' });
        for (const p of e.itens) {
          const item = estado.itens.find((i) => i.id === p.itemId);
          item?.pagas.push({ quantidade: p.quantidade, precoUnitarioCentavos: p.precoUnitarioCentavos,
            pagamentoId: e.pagamentoId, ...(p.regraId && p.grupoId ? { regraId: p.regraId, grupoId: p.grupoId } : {}) });
        }
        break;
      case 'pagamento_estornado': {
        const pg = estado.pagamentos.find((p) => p.id === e.pagamentoId);
        if (pg) pg.estornado = true;
        for (const i of estado.itens) {
          // as posições pagas seguem a ordem de pagas: as do estorno saem do bloco pago e vão para a frente das
          // abertas, levando as suas reduções (cada unidade continua com o seu slot)
          const donos = i.pagas.flatMap((p) => Array<string>(p.quantidade).fill(p.pagamentoId));
          if (!donos.includes(e.pagamentoId)) continue;
          const slot = (k: number) => i.reducoes[k] ?? [];
          const ficam = donos.flatMap((d, k) => (d === e.pagamentoId ? [] : [slot(k)]));
          const voltam = donos.flatMap((d, k) => (d === e.pagamentoId ? [slot(k)] : []));
          i.reducoes = [...ficam, ...voltam, ...i.reducoes.slice(donos.length)];
          i.pagas = i.pagas.filter((p) => p.pagamentoId !== e.pagamentoId);
        }
        break;
      }
      case 'desconto_aplicado':
        estado.descontos.push({ id: e.descontoId, alvo: e.alvo, itemId: e.itemId, motivo: e.motivo });
        for (const r of e.reducoes) {
          const item = estado.itens.find((i) => i.id === r.itemId);
          if (!item) continue;
          // as unidades abertas são as últimas (as pagas vêm primeiro)
          const inicio = item.quantidade - r.centavosPorUnidade.length;
          r.centavosPorUnidade.forEach((centavos, k) => {
            if (centavos > 0) item.reducoes[inicio + k]?.push({ descontoId: e.descontoId, centavos });
          });
        }
        break;
      case 'desconto_removido':
        // só das abertas: a unidade paga fica com o desconto que já levou (o preço dela está congelado)
        for (const i of estado.itens) {
          const pagas = i.pagas.reduce((t, p) => t + p.quantidade, 0);
          i.reducoes = i.reducoes.map((u, k) => (k < pagas ? u : u.filter((r) => r.descontoId !== e.descontoId)));
        }
        break;
      case 'comanda_fechada':
        estado.situacao = 'fechada';
        estado.fechadaNaSessao = e.sessaoId;
        // eventos antigos (sem linhasFinais) não têm valores gravados
        estado.final = e.linhasFinais ? { linhas: structuredClone(e.linhasFinais), totalCentavos: e.totalCentavos } : null;
        break;
      case 'comanda_reaberta':
        estado.situacao = 'aberta';
        estado.fechadaNaSessao = null;
        estado.final = null;
        break;
      case 'comanda_cancelada':
        estado.situacao = 'cancelada';
        for (const i of estado.itens) i.cancelado = true;
        break;
      default:
        break;
    }
  }
  return estado;
}

/** Um desconto como a tela mostra: quanto ele tira hoje (itens não cancelados) e se ainda está em alguma unidade aberta. */
export interface DescontoNaComanda { descontoId: string; motivo: string; centavos: number; removivel: boolean }

/**
 * Os descontos da comanda, na ordem em que foram dados, somando as reduções de cada um nos itens não cancelados
 * (pagas inclusive). `removivel`: alguma unidade aberta ainda tem esse desconto (`remover_desconto` só tira das
 * abertas). Desconto que chegou por transferência não tem o motivo nesta comanda: aparece como `Desconto`.
 */
export function descontosDaComanda(c: EstadoComanda): DescontoNaComanda[] {
  const porId = new Map<string, DescontoNaComanda>();
  for (const d of c.descontos ?? []) {
    if (!porId.has(d.id)) porId.set(d.id, { descontoId: d.id, motivo: d.motivo, centavos: 0, removivel: false });
  }
  for (const i of c.itens) {
    if (i.cancelado) continue;
    const pagas = i.pagas.reduce((t, p) => t + p.quantidade, 0);
    (i.reducoes ?? []).forEach((slot, k) => {
      for (const r of slot) {
        let d = porId.get(r.descontoId);
        if (!d) {
          d = { descontoId: r.descontoId, motivo: 'Desconto', centavos: 0, removivel: false };
          porId.set(r.descontoId, d);
        }
        d.centavos += r.centavos;
        if (k >= pagas) d.removivel = true;
      }
    });
  }
  return [...porId.values()].filter((d) => d.centavos > 0);
}

/**
 * "Mesa 3 (Varanda) · Cartão 12", "Cartão 7", "walter cavalo", "Mesa 3 · walter" ou "Balcão" (painel do dono,
 * histórico do cliente, impressões).
 */
export function nomeComanda(c: EstadoComanda, mesas: Mesa[]): string {
  const partes: string[] = [];
  const mesa = c.mesaId === null ? undefined : mesas.find((m) => m.id === c.mesaId);
  if (mesa) partes.push(mesa.nome ? `Mesa ${mesa.numero} (${mesa.nome})` : `Mesa ${mesa.numero}`);
  if (c.cartao !== null) partes.push(`Cartão ${c.cartao}`);
  if (c.nome) partes.push(c.nome);
  if (partes.length === 0) partes.push('Balcão');
  return partes.join(' · ');
}

/** Chave para comparar nomes de comanda: aparado, sem acento, minúsculo e com espaços simples ("  José  Silva" = "jose silva"). */
export function chaveNomeComanda(nome: string): string {
  return nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
}
