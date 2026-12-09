import { estadoComanda, type EstadoComanda, type ItemComanda } from '../comanda/estado';
import type { Evento, ItemLancado } from '../comanda/tipos';
import { promocaoVigente } from '../promocao';
import { partilharVenda, type VendaRelatorio } from './vendas';

// ---------------------------------------------------------------- Mesas: Salão e Garçons

/** "PRATO ESPERANDO NO BALCÃO": pronto até `finalizado` acima disto (estritamente maior). */
export const ESPERA_MAXIMA_MINUTOS = 10;
/** "Pico": só com pelo menos tantas comandas de mesa no período. */
export const MINIMO_COMANDAS_PICO = 20;

const MINUTO = 60_000;
const ms = (iso: string): number => new Date(iso).getTime();
const minutos = (de: string, ate: string): number => (ms(ate) - ms(de)) / MINUTO;
/** A média em minutos inteiros (arredondada); null sem dado. */
const media = (valores: readonly number[]): number | null =>
  valores.length === 0 ? null : Math.round(valores.reduce((t, v) => t + v, 0) / valores.length);

const fmtHora = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' });
/** A hora (0–23) de um instante no fuso da loja. */
export const horaDaLoja = (iso: string): number => Number(fmtHora.format(new Date(iso)));

type Lancados = Extract<Evento, { tipo: 'itens_lancados' }>;
type Status = Extract<Evento, { tipo: 'pedido_status' }>;

export interface PratoEsperando {
  comandaId: string; mesaId: string | null; loteId: string; numeroCozinha: number;
  itens: { itemId: string; produtoId: string; quantidade: number }[];
  prontoEm: string; finalizadoEm: string; esperaMinutos: number;
}

export interface CanceladoDepoisDePronto {
  comandaId: string; mesaId: string | null; loteId: string; itemId: string; produtoId: string; quantidade: number;
  motivo: string; gerenteId: string | null; canceladoEm: string;
  /** o preço de tabela do item (retrato: base ou promoção vigente, mais acréscimos) × quantidade */
  valorCentavos: number;
}

export interface Salao {
  /** OS TRÊS TEMPOS: médias em minutos (inteiros), null sem dado */
  tempos: { cozinhaMinutos: number | null; balcaoMinutos: number | null; mesaMinutos: number | null };
  /** O MOVIMENTO (só comandas de mesa): mesas diferentes, comandas, comandas ÷ mesas (uma casa decimal) e o vendido */
  movimento: { mesas: number; clientes: number; giro: number | null; giradoCentavos: number };
  /** "Pico: das HHh às HHh" e as comandas abertas por hora; null antes de 20 comandas */
  pico: { deHora: number; ateHora: number; porHora: { hora: number; comandas: number }[] } | null;
  /** RITMO DA MESA: o tempo médio entre um lançamento e o seguinte da mesma comanda (minutos), null sem dado */
  ritmoMinutos: number | null;
  pratosEsperando: PratoEsperando[];
  canceladosDepoisDePronto: CanceladoDepoisDePronto[];
}

/** O preço de tabela de uma unidade do item (sem atacado nem Leve N): por etiqueta, o valor dela. */
function precoDeTabela(i: Pick<ItemLancado, 'retrato' | 'valorEtiquetaCentavos'> & { lancadoEm: string }, indice: number): number {
  if (i.valorEtiquetaCentavos !== undefined) return i.valorEtiquetaCentavos;
  const r = i.retrato;
  const base = r.precosBasePorUnidadeCentavos?.[indice]
    ?? (r.promocao && promocaoVigente(r.promocao, i.lancadoEm) ? r.promocao.precoCentavos : r.precoBaseCentavos);
  return base + r.acrescimoCentavos + (r.acrescimosPorUnidadeCentavos?.[indice] ?? 0);
}

const valorDeTabela = (i: ItemComanda): number =>
  Array.from({ length: i.quantidade }, (_, k) => precoDeTabela(i, k)).reduce((t, v) => t + v, 0);

/** Os lotes da cozinha da comanda (com `numeroCozinha`) e, de cada um, quando ficou pronto e quando foi finalizado. */
function lotesDaCozinha(eventos: readonly Evento[], c: EstadoComanda) {
  const status = eventos.filter((e): e is Status => e.tipo === 'pedido_status' && e.comandaId === c.id);
  return eventos.filter((e): e is Lancados => e.tipo === 'itens_lancados' && e.comandaId === c.id && typeof e.numeroCozinha === 'number')
    .map((l) => {
      const dele = status.filter((s) => s.loteId === l.loteId);
      // pronto: o 1º status depois de em_preparo (em_entrega ou finalizado)
      const pronto = dele.find((s) => s.status === 'em_entrega' || s.status === 'finalizado') ?? null;
      const finalizado = dele.find((s) => s.status === 'finalizado') ?? null;
      return { lote: l, prontoEm: pronto?.criadoEm ?? null, finalizadoEm: finalizado?.criadoEm ?? null };
    });
}

const comAbertura = (comandas: readonly (readonly Evento[])[]) => comandas.filter((e) => e.some((x) => x.tipo === 'comanda_aberta'));

/**
 * A aba Mesas › Salão. `comandas`: os eventos das comandas fechadas no período (a mesma seleção das vendas); `vendas`:
 * as vendas delas (`vendasDoPeriodo`). Os tempos da cozinha e do balcão, o prato esperando e o cancelado depois de
 * pronto valem para todos os lotes que foram para a cozinha (`numeroCozinha`); o tempo da mesa, o movimento, o pico e
 * o ritmo, só para as comandas de mesa.
 */
export function salao(comandas: readonly (readonly Evento[])[], vendas: readonly VendaRelatorio[]): Salao {
  const cozinha: number[] = [];
  const balcao: number[] = [];
  const mesa: number[] = [];
  const ritmo: number[] = [];
  const pratosEsperando: PratoEsperando[] = [];
  const canceladosDepoisDePronto: CanceladoDepoisDePronto[] = [];
  const vendasDeMesa = vendas.filter((v) => v.tipo === 'mesa');
  const deMesa = new Set(vendasDeMesa.map((v) => v.comandaId));
  const aberturas: string[] = [];

  for (const eventos of comAbertura(comandas)) {
    const c = estadoComanda([...eventos]);
    for (const { lote, prontoEm, finalizadoEm } of lotesDaCozinha(eventos, c)) {
      if (prontoEm === null) continue;
      cozinha.push(minutos(lote.criadoEm, prontoEm));
      if (finalizadoEm !== null) {
        const espera = minutos(prontoEm, finalizadoEm);
        balcao.push(espera);
        if (espera > ESPERA_MAXIMA_MINUTOS) {
          const ids = new Set(lote.itensPedido ?? lote.itens.map((i) => i.id));
          pratosEsperando.push({
            comandaId: c.id, mesaId: c.mesaId, loteId: lote.loteId, numeroCozinha: lote.numeroCozinha!,
            itens: lote.itens.filter((i) => ids.has(i.id)).map((i) => ({ itemId: i.id, produtoId: i.produtoId, quantidade: i.quantidade })),
            prontoEm, finalizadoEm, esperaMinutos: Math.round(espera),
          });
        }
      }
      const doPedido = new Set(lote.itensPedido ?? lote.itens.map((i) => i.id));
      for (const e of eventos) {
        if (e.tipo !== 'item_cancelado' || e.comandaId !== c.id || !doPedido.has(e.itemId) || e.criadoEm < prontoEm) continue;
        const i = c.itens.find((x) => x.id === e.itemId);
        if (!i) continue;
        canceladosDepoisDePronto.push({
          comandaId: c.id, mesaId: c.mesaId, loteId: lote.loteId, itemId: i.id, produtoId: i.produtoId, quantidade: i.quantidade,
          motivo: e.motivo, gerenteId: e.gerenteId, canceladoEm: e.criadoEm, valorCentavos: valorDeTabela(i),
        });
      }
    }
    if (!deMesa.has(c.id)) continue;
    const fechamento = [...eventos].reverse().find((e) => e.tipo === 'comanda_fechada' && e.comandaId === c.id);
    if (fechamento) mesa.push(minutos(c.abertaEm, fechamento.criadoEm));
    aberturas.push(c.abertaEm);
    const lancamentos = eventos.filter((e) => e.tipo === 'itens_lancados' && e.comandaId === c.id).map((e) => e.criadoEm).sort();
    for (let k = 1; k < lancamentos.length; k++) ritmo.push(minutos(lancamentos[k - 1]!, lancamentos[k]!));
  }

  const mesas = new Set(vendasDeMesa.map((v) => v.mesaId)).size;
  const clientes = vendasDeMesa.length;
  let pico: Salao['pico'] = null;
  if (clientes >= MINIMO_COMANDAS_PICO) {
    const porHora = new Map<number, number>();
    for (const a of aberturas) porHora.set(horaDaLoja(a), (porHora.get(horaDaLoja(a)) ?? 0) + 1);
    const lista = [...porHora].map(([hora, comandas]) => ({ hora, comandas })).sort((a, b) => a.hora - b.hora);
    // empate: a hora mais cedo
    const maior = lista.reduce((m, h) => (h.comandas > m.comandas ? h : m), lista[0]!);
    pico = { deHora: maior.hora, ateHora: (maior.hora + 1) % 24, porHora: lista };
  }
  const ordem = (a: { prontoEm: string } | { canceladoEm: string }, b: typeof a) => {
    const x = 'prontoEm' in a ? a.prontoEm : a.canceladoEm;
    const y = 'prontoEm' in b ? b.prontoEm : b.canceladoEm;
    return x < y ? -1 : x > y ? 1 : 0;
  };
  return {
    tempos: { cozinhaMinutos: media(cozinha), balcaoMinutos: media(balcao), mesaMinutos: media(mesa) },
    movimento: {
      mesas, clientes, giro: mesas === 0 ? null : Math.round((clientes * 10) / mesas) / 10,
      giradoCentavos: vendasDeMesa.reduce((t, v) => t + v.vendidoCentavos, 0),
    },
    pico, ritmoMinutos: media(ritmo),
    pratosEsperando: pratosEsperando.sort(ordem), canceladosDepoisDePronto: canceladosDepoisDePronto.sort(ordem),
  };
}

export interface LinhaGarcom {
  pessoaId: string;
  /** os itens que lançou e foram vendidos (não cancelados): unidades das linhas finais e o preço delas antes dos descontos */
  itensUnidades: number; itensCentavos: number;
  /** lotes em que marcou `em_entrega` ou `finalizado` (cada lote uma vez) */
  pedidosLevados: number;
  /** as vendas que fechou (o último fechamento) e o vendido delas */
  comandasFechadas: number; fechadoCentavos: number;
}

/**
 * A aba Mesas › Garçons: uma linha por pessoa, de quem lançou mais (R$) para quem lançou menos. `comandas` e `vendas`:
 * como em `salao`. O lançado inclui a parte paga como consumo interno (é o que a pessoa lançou).
 */
export function garcons(comandas: readonly (readonly Evento[])[], vendas: readonly VendaRelatorio[]): LinhaGarcom[] {
  const linhas = new Map<string, LinhaGarcom>();
  const de = (pessoaId: string): LinhaGarcom => {
    let l = linhas.get(pessoaId);
    if (!l) {
      l = { pessoaId, itensUnidades: 0, itensCentavos: 0, pedidosLevados: 0, comandasFechadas: 0, fechadoCentavos: 0 };
      linhas.set(pessoaId, l);
    }
    return l;
  };
  for (const eventos of comAbertura(comandas)) {
    const c = estadoComanda([...eventos]);
    for (const u of partilharVenda(eventos, c, [])?.unidades ?? []) {
      const l = de(u.item.pessoaId);
      l.itensUnidades += 1;
      l.itensCentavos += u.precoCentavos;
    }
    const levados = new Set<string>();
    for (const e of eventos) {
      if (e.tipo !== 'pedido_status' || e.comandaId !== c.id || (e.status !== 'em_entrega' && e.status !== 'finalizado')) continue;
      const chave = `${e.pessoaId}\u0000${e.loteId}`;
      if (levados.has(chave)) continue;
      levados.add(chave);
      de(e.pessoaId).pedidosLevados += 1;
    }
  }
  for (const v of vendas) {
    const l = de(v.fechadaPor);
    l.comandasFechadas += 1;
    l.fechadoCentavos += v.vendidoCentavos;
  }
  return [...linhas.values()].sort((a, b) => b.itensCentavos - a.itensCentavos || b.fechadoCentavos - a.fechadoCentavos
    || b.pedidosLevados - a.pedidosLevados || (a.pessoaId < b.pessoaId ? -1 : a.pessoaId > b.pessoaId ? 1 : 0));
}
