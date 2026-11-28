import type { Evento, FormaPagamento, ItemLancado } from './tipos';

export interface ItemComanda extends ItemLancado {
  pessoaId: string; lancadoEm: string; cancelado: boolean;
  pagas: { quantidade: number; precoUnitarioCentavos: number; pagamentoId: string }[];
}

export interface PagamentoComanda {
  id: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null;
  estornado: boolean; sessaoId: string;
}

export interface EstadoComanda {
  id: string; mesaId: string | null; cartao: number | null; balcao: boolean;
  situacao: 'aberta' | 'fechada' | 'cancelada';
  abertaEm: string; abertaPor: string; fechadaNaSessao: string | null;
  itens: ItemComanda[]; pagamentos: PagamentoComanda[];
}

/**
 * Reduz os eventos (em ordem de gravação) ao estado de UMA comanda.
 * Eventos de outra comanda são ignorados, exceto `itens_transferidos` cujo
 * `paraComandaId` é esta comanda: cria itens copiando o item de origem, se o
 * lançamento dele estiver entre os eventos recebidos.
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
    fechadaNaSessao: null, itens: [], pagamentos: [],
  };
  // itens de qualquer comanda, só para copiar dados numa transferência recebida
  const conhecidos = new Map<string, { item: ItemLancado; pessoaId: string }>();

  for (const e of eventos) {
    if (e.tipo === 'itens_lancados') {
      for (const i of e.itens) conhecidos.set(i.id, { item: i, pessoaId: e.pessoaId });
    }
    if (e.tipo === 'itens_transferidos' && e.paraComandaId === id && e.comandaId !== id) {
      for (const t of e.itens) {
        const origem = conhecidos.get(t.itemId);
        if (!origem) continue;
        const novo = { ...origem.item, id: t.novoItemId, quantidade: t.quantidade };
        conhecidos.set(novo.id, { item: novo, pessoaId: origem.pessoaId });
        estado.itens.push({ ...novo, escolhas: { ...novo.escolhas }, pessoaId: origem.pessoaId,
          lancadoEm: e.criadoEm, cancelado: false, pagas: [] });
      }
      continue;
    }
    if (e.comandaId !== id) continue;

    switch (e.tipo) {
      case 'itens_lancados':
        for (const i of e.itens) {
          estado.itens.push({ ...i, pessoaId: e.pessoaId, lancadoEm: e.criadoEm, cancelado: false, pagas: [] });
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
          item.quantidade -= t.quantidade;
          if (item.quantidade <= 0) estado.itens.splice(estado.itens.indexOf(item), 1);
        }
        break;
      case 'mesa_trocada':
        estado.mesaId = e.mesaId;
        break;
      case 'pagamento':
        estado.pagamentos.push({ id: e.pagamentoId, forma: e.forma, valorCentavos: e.valorCentavos,
          recebidoCentavos: e.recebidoCentavos, estornado: false, sessaoId: e.sessaoId ?? '' });
        for (const p of e.itens) {
          const item = estado.itens.find((i) => i.id === p.itemId);
          item?.pagas.push({ quantidade: p.quantidade, precoUnitarioCentavos: p.precoUnitarioCentavos,
            pagamentoId: e.pagamentoId });
        }
        break;
      case 'pagamento_estornado': {
        const pg = estado.pagamentos.find((p) => p.id === e.pagamentoId);
        if (pg) pg.estornado = true;
        for (const i of estado.itens) i.pagas = i.pagas.filter((p) => p.pagamentoId !== e.pagamentoId);
        break;
      }
      case 'comanda_fechada':
        estado.situacao = 'fechada';
        estado.fechadaNaSessao = e.sessaoId;
        break;
      case 'comanda_reaberta':
        estado.situacao = 'aberta';
        estado.fechadaNaSessao = null;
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
