import { calcularBaixa } from '../baixa';
import { formatarReais } from '../dinheiro';
import type { Contexto, Produto } from '../tipos';
import { aplicarPagamento, calcularConta } from './conta';
import type { EstadoComanda, ItemComanda } from './estado';
import { retratoDe } from '../promocao';
import type { Evento, FormaPagamento, ItemLancadoEntrada, LinhaFinal, Mesa, Pessoa } from './tipos';

export type Origem = 'caixa' | 'celular';

export type Comando =
  | { tipo: 'abrir'; comandaId: string; mesaId: string | null; cartao: number | null; balcao?: boolean }
  | { tipo: 'lancar'; comandaId: string; loteId: string; itens: ItemLancadoEntrada[] }
  | { tipo: 'cancelar_item'; comandaId: string; itemId: string; motivo: string }
  | { tipo: 'transferir'; comandaId: string; paraComandaId: string; itens: { itemId: string; quantidade: number; novoItemId: string }[] }
  | { tipo: 'juntar'; comandaId: string; paraComandaId: string; novosIds: Record<string, string> }
  | { tipo: 'trocar_mesa'; comandaId: string; mesaId: string | null }
  | { tipo: 'pagar'; comandaId: string; pagamentoId: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null; itens: { itemId: string; quantidade: number }[] }
  | { tipo: 'estornar'; comandaId: string; pagamentoId: string; motivo: string }
  | { tipo: 'fechar'; comandaId: string }
  | { tipo: 'reabrir'; comandaId: string; motivo: string }
  | { tipo: 'cancelar_comanda'; comandaId: string; motivo: string };

export interface Situacao {
  comandas: Map<string, EstadoComanda>; // as comandas envolvidas no comando
  abertasPorCartao: Map<number, string>; mesas: Map<string, Mesa>; produtos: Map<string, Produto>;
  sessaoAberta: string | null; itensImpressos: Set<string>;
  /** ids de item (lançados ou criados por transferência) que já existem na loja, entre os que o comando quer criar */
  itensExistentes: Set<string>;
}

export interface Autor { pessoa: Pessoa; gerente: Pessoa | null; origem: Origem; aparelho: string }

export class ErroComando extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroComando';
  }
}

type CampoBase = 'id' | 'lojaId' | 'comandaId' | 'sessaoId' | 'pessoaId' | 'aparelho' | 'criadoEm';
export type Corpo = Evento extends infer E ? (E extends Evento ? Omit<E, CampoBase> : never) : never;
type ItemTransferido = Extract<Evento, { tipo: 'itens_transferidos' }>['itens'][number];

const SO_CAIXA = 'Só o caixa pode fazer isso';
const PRECISA_GERENTE = 'Precisa do PIN de um gerente';

export function exigirCaixa(autor: Autor): void {
  if (autor.origem !== 'caixa') throw new ErroComando(SO_CAIXA);
}

function exigirGerente(autor: Autor): Pessoa {
  const g = autor.gerente;
  if (!g || g.gerente !== true || !g.ativo) throw new ErroComando(PRECISA_GERENTE);
  return g;
}

function exigirMotivo(motivo: string): void {
  if (!motivo || motivo.trim() === '') throw new ErroComando('Informe o motivo');
}

function comandaDe(s: Situacao, id: string): EstadoComanda {
  const c = s.comandas.get(id);
  if (!c) throw new ErroComando('Comanda não encontrada');
  return c;
}

function comandaAberta(s: Situacao, id: string): EstadoComanda {
  const c = comandaDe(s, id);
  if (c.situacao !== 'aberta') throw new ErroComando('Comanda não está aberta');
  return c;
}

function destinoAberto(s: Situacao, origem: EstadoComanda, id: string): EstadoComanda {
  const d = s.comandas.get(id);
  if (!d || d.situacao !== 'aberta' || d.id === origem.id) throw new ErroComando('Comanda de destino não está aberta');
  if (d.balcao) throw new ErroComando('Não dá para transferir para o balcão');
  return d;
}

/**
 * Confere que cada id novo de item é inédito: nem já existe na loja, nem nas comandas envolvidas, nem repete no
 * próprio comando (o id vem do aparelho; repetido, duas linhas teriam o mesmo id).
 */
function exigirIdsNovos(s: Situacao, ids: string[]): void {
  const usados = new Set([...s.comandas.values()].flatMap((c) => c.itens.flatMap((i) => [i.id, ...i.origemIds])));
  for (const id of ids) {
    if (s.itensExistentes.has(id) || usados.has(id)) throw new ErroComando('Item repetido');
    usados.add(id);
  }
}

/** Formas que o caixa recebe hoje; `fiado` existe no tipo, mas só entra na parte 3. */
const FORMAS_ACEITAS: readonly FormaPagamento[] = ['dinheiro', 'pix', 'debito', 'credito'];

const quantidadeValida = (q: number): boolean => Number.isInteger(q) && q > 0;
const pagoDe = (i: ItemComanda): number => i.pagas.reduce((t, p) => t + p.quantidade, 0);
const temPagamentoValido = (c: EstadoComanda): boolean => c.pagamentos.some((p) => !p.estornado);

function instantaneo(item: ItemComanda, quantidade: number, novoItemId: string): ItemTransferido {
  return {
    itemId: item.id, quantidade, novoItemId,
    item: {
      id: item.id, produtoId: item.produtoId, quantidade,
      escolhas: Object.fromEntries(Object.entries(item.escolhas).map(([k, v]) => [k, [...v]])),
      observacao: item.observacao, escolhasCombo: structuredClone(item.escolhasCombo ?? null), retrato: structuredClone(item.retrato),
      pessoaId: item.pessoaId, lancadoEm: item.lancadoEm, origemIds: [...item.origemIds],
      // reduções ficam nos slots das unidades abertas (os últimos); as pagas vêm primeiro
      reducoes: structuredClone(item.reducoes.slice(item.reducoes.length - quantidade)),
    },
  };
}

export function montarEvento(ctx: Contexto, autor: Autor, sessaoId: string | null, comandaId: string | null, corpo: Corpo): Evento {
  return {
    id: ctx.novoId(), lojaId: ctx.lojaId, comandaId, sessaoId,
    pessoaId: autor.pessoa.id, aparelho: autor.aparelho, criadoEm: ctx.agora, ...corpo,
  } as Evento;
}

/** Valida o comando contra a situação atual e devolve os eventos a gravar. Não faz I/O. */
export function decidir(cmd: Comando, s: Situacao, autor: Autor, ctx: Contexto): Evento[] {
  const evento = (comandaId: string | null, corpo: Corpo): Evento => montarEvento(ctx, autor, s.sessaoAberta, comandaId, corpo);

  switch (cmd.tipo) {
    case 'abrir': {
      if (cmd.balcao) exigirCaixa(autor);
      else if (cmd.mesaId == null && cmd.cartao == null) throw new ErroComando('Informe a mesa ou o cartão');
      if (cmd.mesaId != null && !s.mesas.get(cmd.mesaId)) throw new ErroComando('Mesa não encontrada');
      if (cmd.cartao != null && s.abertasPorCartao.has(cmd.cartao)) {
        throw new ErroComando(`Cartão ${cmd.cartao} já está aberto`);
      }
      return [evento(cmd.comandaId, {
        tipo: 'comanda_aberta', mesaId: cmd.mesaId, cartao: cmd.cartao, ...(cmd.balcao ? { balcao: true } : {}),
      })];
    }

    case 'lancar': {
      comandaAberta(s, cmd.comandaId);
      if (cmd.itens.length === 0) throw new ErroComando('Nenhum item para lançar');
      exigirIdsNovos(s, cmd.itens.map((i) => i.id));
      for (const item of cmd.itens) {
        if (!quantidadeValida(item.quantidade)) throw new ErroComando('Quantidade inválida');
        const produto = s.produtos.get(item.produtoId);
        if (!produto) throw new ErroComando('Produto não encontrado');
        // reusa a validação de escolhas da baixa (lança ErroEscolha); sem insumos nem saldos
        calcularBaixa({ produto, quantidade: item.quantidade, escolhas: item.escolhas }, new Map(), new Map(), cmd.loteId, ctx);
      }
      return [evento(cmd.comandaId, {
        tipo: 'itens_lancados', loteId: cmd.loteId,
        // o retrato do preço é tirado aqui, na hora do lançamento (o aparelho não o envia)
        itens: cmd.itens.map((i) => ({ ...i, retrato: retratoDe(s.produtos.get(i.produtoId)!, i.escolhas, i.escolhasCombo, s.produtos, ctx.agora) })),
      })];
    }

    case 'cancelar_item': {
      const c = comandaAberta(s, cmd.comandaId);
      exigirMotivo(cmd.motivo);
      const item = c.itens.find((i) => i.id === cmd.itemId && !i.cancelado);
      if (!item) throw new ErroComando('Item não está nesta comanda');
      if (pagoDe(item) > 0) throw new ErroComando('Estorne o pagamento antes de cancelar');
      const impresso = [item.id, ...item.origemIds].some((id) => s.itensImpressos.has(id));
      const gerenteId = impresso ? exigirGerente(autor).id : null;
      return [evento(cmd.comandaId, { tipo: 'item_cancelado', itemId: item.id, motivo: cmd.motivo, gerenteId })];
    }

    case 'transferir': {
      const origem = comandaAberta(s, cmd.comandaId);
      const destino = destinoAberto(s, origem, cmd.paraComandaId);
      if (cmd.itens.length === 0) throw new ErroComando('Nenhum item para transferir');
      exigirIdsNovos(s, cmd.itens.map((t) => t.novoItemId));
      const usado = new Map<string, number>();
      const itens = cmd.itens.map((t) => {
        const item = origem.itens.find((i) => i.id === t.itemId && !i.cancelado);
        if (!item) throw new ErroComando('Item não está nesta comanda');
        if (!quantidadeValida(t.quantidade)) throw new ErroComando('Quantidade inválida');
        const total = (usado.get(item.id) ?? 0) + t.quantidade;
        usado.set(item.id, total);
        if (total > item.quantidade) throw new ErroComando('Quantidade inválida');
        if (total > item.quantidade - pagoDe(item)) throw new ErroComando('Itens pagos não podem ser transferidos');
        return instantaneo(item, t.quantidade, t.novoItemId);
      });
      return [
        evento(origem.id, { tipo: 'itens_transferidos', itens, paraComandaId: destino.id }),
        evento(destino.id, { tipo: 'itens_transferidos', itens: structuredClone(itens), paraComandaId: destino.id }),
      ];
    }

    case 'juntar': {
      exigirCaixa(autor);
      const origem = comandaAberta(s, cmd.comandaId);
      const destino = destinoAberto(s, origem, cmd.paraComandaId);
      if (temPagamentoValido(origem)) throw new ErroComando('Estorne os pagamentos antes de juntar');
      const itens = origem.itens.filter((i) => !i.cancelado && i.quantidade > 0).map((item) => {
        const novoItemId = cmd.novosIds[item.id];
        if (!novoItemId) throw new ErroComando('Item não está nesta comanda');
        return instantaneo(item, item.quantidade, novoItemId);
      });
      exigirIdsNovos(s, itens.map((t) => t.novoItemId));
      const eventos: Evento[] = [];
      if (itens.length > 0) {
        eventos.push(
          evento(origem.id, { tipo: 'itens_transferidos', itens, paraComandaId: destino.id }),
          evento(destino.id, { tipo: 'itens_transferidos', itens: structuredClone(itens), paraComandaId: destino.id }),
        );
      }
      eventos.push(evento(origem.id, { tipo: 'comanda_fechada', linhasFinais: [], totalCentavos: 0 }));
      return eventos;
    }

    case 'trocar_mesa': {
      const c = comandaAberta(s, cmd.comandaId);
      if (cmd.mesaId != null && !s.mesas.get(cmd.mesaId)) throw new ErroComando('Mesa não encontrada');
      if (cmd.mesaId == null && c.cartao == null && !c.balcao) throw new ErroComando('Informe a mesa ou o cartão');
      return [evento(cmd.comandaId, { tipo: 'mesa_trocada', mesaId: cmd.mesaId })];
    }

    case 'pagar': {
      exigirCaixa(autor);
      if (!s.sessaoAberta) throw new ErroComando('Abra o caixa antes de receber');
      if (!FORMAS_ACEITAS.includes(cmd.forma)) throw new ErroComando('Forma de pagamento inválida');
      const c = comandaAberta(s, cmd.comandaId);
      const conta = calcularConta(c, s.produtos, []);
      if (conta.restanteCentavos <= 0) throw new ErroComando('Nada a pagar');

      if (!Number.isInteger(cmd.valorCentavos) ||
          (cmd.recebidoCentavos != null && !Number.isInteger(cmd.recebidoCentavos))) {
        throw new ErroComando('Valor inválido');
      }

      const pagas: { itemId: string; quantidade: number; precoUnitarioCentavos: number }[] = [];
      if (cmd.itens.length > 0) {
        const usado = new Map<string, number>();
        let soma = 0;
        for (const p of cmd.itens) {
          const linha = conta.linhas.find((l) => l.itemId === p.itemId);
          if (!linha) throw new ErroComando('Item não está nesta comanda');
          if (!quantidadeValida(p.quantidade)) throw new ErroComando('Quantidade inválida');
          const total = (usado.get(p.itemId) ?? 0) + p.quantidade;
          usado.set(p.itemId, total);
          if (total > linha.quantidadeAberta) throw new ErroComando('Quantidade maior que a aberta');
          soma += p.quantidade * linha.precoUnitarioCentavos;
          pagas.push({ itemId: p.itemId, quantidade: p.quantidade, precoUnitarioCentavos: linha.precoUnitarioCentavos });
        }
        if (cmd.valorCentavos !== soma) throw new ErroComando('Valor diferente dos itens escolhidos');
      }

      let aplicado: { valorCentavos: number };
      try {
        aplicado = aplicarPagamento(conta.restanteCentavos, cmd.forma, cmd.valorCentavos, cmd.recebidoCentavos);
      } catch (e) {
        throw new ErroComando(e instanceof Error ? e.message : String(e));
      }
      if (aplicado.valorCentavos <= 0) throw new ErroComando('Nada a pagar');
      return [evento(cmd.comandaId, {
        tipo: 'pagamento', pagamentoId: cmd.pagamentoId, forma: cmd.forma, valorCentavos: aplicado.valorCentavos,
        recebidoCentavos: cmd.forma === 'dinheiro' ? cmd.recebidoCentavos : null, itens: pagas,
      })];
    }

    case 'estornar': {
      exigirCaixa(autor);
      if (!s.sessaoAberta) throw new ErroComando('Abra o caixa antes de estornar');
      const c = comandaAberta(s, cmd.comandaId);
      exigirMotivo(cmd.motivo);
      if (!c.pagamentos.some((p) => p.id === cmd.pagamentoId && !p.estornado)) {
        throw new ErroComando('Pagamento não encontrado');
      }
      return [evento(cmd.comandaId, { tipo: 'pagamento_estornado', pagamentoId: cmd.pagamentoId, motivo: cmd.motivo })];
    }

    case 'fechar': {
      exigirCaixa(autor);
      if (!s.sessaoAberta) throw new ErroComando('Abra o caixa antes de fechar');
      const c = comandaAberta(s, cmd.comandaId);
      const conta = calcularConta(c, s.produtos, []);
      if (conta.restanteCentavos > 0) throw new ErroComando(`Ainda falta ${formatarReais(conta.restanteCentavos)}`);
      if (conta.creditoCentavos > 0) {
        throw new ErroComando(`Há crédito de ${formatarReais(conta.creditoCentavos)}: estorne a diferença`);
      }
      const linhasFinais: LinhaFinal[] = conta.linhas.map((l) => {
        const item = c.itens.find((i) => i.id === l.itemId)!;
        return { itemId: l.itemId, unidades: [
          ...item.pagas.flatMap((p) => Array.from({ length: p.quantidade }, () => ({ precoCentavos: p.precoUnitarioCentavos, regra: 'pago' }))),
          ...Array.from({ length: l.quantidadeAberta }, () => ({ precoCentavos: l.precoUnitarioCentavos, regra: 'normal' })),
        ] };
      });
      return [evento(cmd.comandaId, { tipo: 'comanda_fechada', linhasFinais, totalCentavos: conta.totalCentavos })];
    }

    case 'reabrir': {
      exigirCaixa(autor);
      const gerente = exigirGerente(autor);
      exigirMotivo(cmd.motivo);
      if (!s.sessaoAberta) throw new ErroComando('Abra o caixa antes de reabrir');
      const c = comandaDe(s, cmd.comandaId);
      if (c.situacao !== 'fechada') throw new ErroComando('Comanda não está fechada');
      // fechada ao juntar (os itens foram para outra comanda): reabrir daria uma comanda vazia
      if (!c.itens.some((i) => !i.cancelado)) throw new ErroComando('Comanda sem itens');
      if (c.fechadaNaSessao !== s.sessaoAberta) throw new ErroComando('O caixa em que ela fechou já foi fechado');
      return [evento(cmd.comandaId, { tipo: 'comanda_reaberta', motivo: cmd.motivo, gerenteId: gerente.id })];
    }

    case 'cancelar_comanda': {
      exigirCaixa(autor);
      const gerente = exigirGerente(autor);
      exigirMotivo(cmd.motivo);
      const c = comandaAberta(s, cmd.comandaId);
      if (temPagamentoValido(c)) throw new ErroComando('Estorne os pagamentos antes de cancelar');
      return [evento(cmd.comandaId, { tipo: 'comanda_cancelada', motivo: cmd.motivo, gerenteId: gerente.id })];
    }
  }
}
