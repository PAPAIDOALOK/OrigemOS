import { calcularBaixa } from '../baixa';
import { formatarReais } from '../dinheiro';
import type { ConfigAtacado, Contexto, Produto, RegraLeveN } from '../tipos';
import { aplicarPagamento, brutoDaLinha, calcularConta, reducoesDoItem, type Conta, type LinhaConta } from './conta';
import { chaveNomeComanda, fatiaDoItem, type EstadoComanda, type ItemComanda } from './estado';
import { retratoDe } from '../promocao';
import { MSG_SABORES, saboresPorUnidade } from '../combinacao';
import { pesoPorValor } from '../balanca';
import { MSG_PEDIDO_CANCELADO, NOME_STATUS, STATUS_GRAVAVEIS, vaiParaCozinha, type StatusGravado } from './pedidos';
import { LIMITES_ONLINE, type DadosOnline } from '../lojaOnline/pedidoOnline';
import type { Devedor, EscolhaComponente, Evento, FormaPagamento, ItemLancado, ItemLancadoEntrada, LinhaFinal, Mesa, Pessoa } from './tipos';

/** `cliente`: o celular do cliente pelo QR (só `abrir` e `lancar`; o resto é do caixa) */
export type Origem = 'caixa' | 'celular' | 'cliente';

export type Comando =
  /**
   * `nome`: comanda por nome (1 a 40 letras, aparado); dá para abrir só com ele, sem mesa nem cartão.
   * `telefone`: só do cliente pelo QR (o `qr` do evento sai da origem, nunca do comando)
   * `online`: só do cliente da loja online (Entrega ou Retirada): sem mesa nem cartão, com o nome, e o evento leva estes dados
   */
  | { tipo: 'abrir'; comandaId: string; mesaId: string | null; cartao: number | null; balcao?: boolean; nome?: string | null; telefone?: string | null; online?: DadosOnline }
  | { tipo: 'renomear'; comandaId: string; nome: string }
  | { tipo: 'lancar'; comandaId: string; loteId: string; itens: ItemLancadoEntrada[] }
  | { tipo: 'cancelar_item'; comandaId: string; itemId: string; motivo: string }
  | { tipo: 'transferir'; comandaId: string; paraComandaId: string; itens: { itemId: string; quantidade: number; novoItemId: string }[] }
  | { tipo: 'juntar'; comandaId: string; paraComandaId: string; novosIds: Record<string, string> }
  | { tipo: 'trocar_mesa'; comandaId: string; mesaId: string | null }
  | { tipo: 'pagar'; comandaId: string; pagamentoId: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null; itens: { itemId: string; quantidade: number }[];
      /** obrigatório no fiado; ignorado nas outras formas */
      devedor?: Devedor }
  | { tipo: 'vincular_cliente'; comandaId: string; clienteId: string | null }
  | { tipo: 'estornar'; comandaId: string; pagamentoId: string; motivo: string }
  | { tipo: 'fechar'; comandaId: string }
  | { tipo: 'reabrir'; comandaId: string; motivo: string }
  | { tipo: 'cancelar_comanda'; comandaId: string; motivo: string }
  | { tipo: 'aplicar_desconto'; comandaId: string; descontoId: string; alvo: 'conta' | 'item'; itemId: string | null;
      modo: 'reais' | 'percentual'; valor: number; motivo: string }
  | { tipo: 'remover_desconto'; comandaId: string; descontoId: string; motivo: string }
  /** só o caixa: o pedido da cozinha (o lançamento `loteId` da comanda) vai para `status` (avançar ou voltar) */
  | { tipo: 'mudar_status_pedido'; comandaId: string; loteId: string; status: StatusGravado };

export interface Situacao {
  comandas: Map<string, EstadoComanda>; // as comandas envolvidas no comando
  abertasPorCartao: Map<number, string>; mesas: Map<string, Mesa>; produtos: Map<string, Produto>;
  sessaoAberta: string | null; itensImpressos: Set<string>;
  /** ids de item (lançados ou criados por transferência) que já existem na loja, entre os que o comando quer criar */
  itensExistentes: Set<string>;
  /** regras Leve N da loja (lidas ao vivo) */
  regras: RegraLeveN[];
  /** acima deste % do valor em aberto do alvo, o desconto pede PIN de gerente (0 = sempre pede) */
  descontoMaximoPercentual: number;
  /** maior `numero` já usado num comanda_aberta da loja (comanda por nome); ausente = 0. Só precisa no abrir */
  maiorNumeroComanda?: number;
  /** nomes das comandas abertas da loja (pela `chaveNomeComanda`) → id da comanda; ausente = nenhum. Abrir e renomear */
  nomesAbertos?: Map<string, string>;
  /** quando a faixa de atacado vale (config da loja); ausente = sempre */
  atacado?: ConfigAtacado;
  /** o cliente da comanda pode ter preço de atacado; ausente = pode */
  atacadoPermitido?: boolean;
  /** categorias de produto da cozinha; ausente = nenhuma (o lançamento não vira pedido). Só precisa no lançar */
  cozinha?: Set<string>;
  /** maior `numeroCozinha` já usado na loja; ausente = 0. Só precisa no lançar */
  maiorNumeroCozinha?: number;
  /** pedidos da cozinha da comanda do comando, por loteId; ausente = nenhum. Só precisa no mudar_status_pedido */
  pedidosDaComanda?: Map<string, { numero: number; cancelado: boolean; caminho: StatusGravado[] }>;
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

export const SO_CAIXA = 'Só o caixa pode fazer isso';
export const MSG_TELEFONE = 'Confira o número do celular';
/** O que o cliente pelo QR pode fazer; todo outro comando é do caixa (ou do garçom, onde já era). */
const COMANDOS_DO_CLIENTE: readonly Comando['tipo'][] = ['abrir', 'lancar'];
const PRECISA_GERENTE = 'Precisa do PIN de um gerente';

export function exigirCaixa(autor: Autor): void {
  if (autor.origem !== 'caixa') throw new ErroComando(SO_CAIXA);
}

export function exigirGerente(autor: Autor): Pessoa {
  const g = autor.gerente;
  if (!g || g.gerente !== true || !g.ativo) throw new ErroComando(PRECISA_GERENTE);
  return g;
}

export function exigirMotivo(motivo: string): void {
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

const FORMAS_ACEITAS: readonly FormaPagamento[] = ['dinheiro', 'pix', 'debito', 'credito', 'fiado'];

/** Confere o devedor de um fiado (vindo do aparelho) e devolve uma cópia limpa. */
export function exigirDevedor(d: Devedor | undefined | null): Devedor {
  if (d && d.tipo === 'loja' && d.id === null) return { tipo: 'loja', id: null };
  if (d && (d.tipo === 'cliente' || d.tipo === 'equipe') && typeof d.id === 'string' && d.id.trim() !== '') {
    return { tipo: d.tipo, id: d.id };
  }
  throw new ErroComando('Escolha para quem fica a conta');
}

export const MSG_NOME_COMANDA = 'O nome deve ter de 1 a 40 letras';

/** Nome de comanda vindo do aparelho: aparado, de 1 a 40 letras e diferente do de outra comanda aberta. */
/** `max`: 40 letras; a comanda da loja online guarda o nome inteiro do pedido (60, contadas como `validarPedidoOnline`). */
function nomeValido(s: Situacao, nome: unknown, comandaId: string, repetidoVale = false, online = false): string {
  const limpo = typeof nome === 'string' ? nome.trim().replace(/\s+/g, ' ') : '';
  if (limpo.length < 1 || (online ? limpo.length > LIMITES_ONLINE.nome : [...limpo].length > 40)) throw new ErroComando(MSG_NOME_COMANDA);
  const dono = s.nomesAbertos?.get(chaveNomeComanda(limpo));
  if (!repetidoVale && dono !== undefined && dono !== comandaId) throw new ErroComando('Já existe uma comanda aberta com esse nome');
  return limpo;
}

/** Celular do cliente: ausente ou vazio vira null; senão 8 a 20 caracteres de telefone (dígitos, + ( ) - e espaço). */
function telefoneValido(t: unknown): string | null {
  if (t === undefined || t === null) return null;
  const limpo = typeof t === 'string' ? t.trim().replace(/\s+/g, ' ') : '';
  if (limpo === '') return null;
  if (!/^[0-9+()\- ]{8,20}$/.test(limpo)) throw new ErroComando(MSG_TELEFONE);
  return limpo;
}

const quantidadeValida = (q: number): boolean => Number.isInteger(q) && q > 0;
const pagoDe = (i: ItemComanda): number => i.pagas.reduce((t, p) => t + p.quantidade, 0);
const temPagamentoValido = (c: EstadoComanda): boolean => c.pagamentos.some((p) => !p.estornado);

function instantaneo(item: ItemComanda, quantidade: number, novoItemId: string): ItemTransferido {
  return {
    itemId: item.id, quantidade, novoItemId,
    item: {
      id: item.id, produtoId: item.produtoId, quantidade,
      escolhas: Object.fromEntries(Object.entries(item.escolhas).map(([k, v]) => [k, [...v]])),
      observacao: item.observacao,
      ...(item.removidos ? { removidos: [...item.removidos] } : {}),
      // as unidades transferidas são as últimas: levam só as escolhas e os acréscimos do combo delas
      ...fatiaDoItem(item, item.quantidade - quantidade, item.quantidade),
      pessoaId: item.pessoaId, lancadoEm: item.lancadoEm, origemIds: [...item.origemIds],
      // reduções ficam nos slots das unidades abertas (os últimos); as pagas vêm primeiro
      reducoes: structuredClone(item.reducoes.slice(item.reducoes.length - quantidade)),
    },
  };
}

/** Sequência esperada de componentes de um combo: uma entrada por unidade de componente, repetida por combo. */
function componentesEsperados(produto: Produto, quantidade: number): string[] {
  const umCombo = (produto.combo?.componentes ?? []).flatMap((c) => Array<string>(c.quantidade).fill(c.produtoId));
  return Array.from({ length: quantidade }, () => umCombo).flat();
}

/** Valida as escolhas de cada unidade de componente do combo (lança ErroEscolha); produto comum não tem escolhas de combo. */
function validarEscolhasCombo(s: Situacao, produto: Produto, item: ItemLancadoEntrada, loteId: string, ctx: Contexto): void {
  const escolhas: EscolhaComponente[] = item.escolhasCombo ?? [];
  if (!produto.combo) {
    if (escolhas.length > 0) throw new ErroComando('Escolhas do combo não conferem');
    return;
  }
  const esperados = componentesEsperados(produto, item.quantidade);
  if (!item.escolhasCombo || escolhas.length !== esperados.length
      || escolhas.some((e, k) => e?.produtoId !== esperados[k] || typeof e.escolhas !== 'object' || e.escolhas === null)) {
    throw new ErroComando('Escolhas do combo não conferem');
  }
  for (const e of escolhas) {
    const componente = s.produtos.get(e.produtoId);
    if (!componente) throw new ErroComando('Produto não encontrado');
    calcularBaixa({ produto: componente, quantidade: 1, escolhas: e.escolhas }, new Map(), new Map(), loteId, ctx);
  }
}

export const MSG_REMOVIDO = 'Não dá para tirar esse ingrediente';

/**
 * Os removidos que vêm do aparelho: cada um tem de estar nos `removiveis` da ficha. Devolve sem repetir; ausente ou
 * vazio vira undefined (o evento fica sem o campo, como nos itens antigos).
 */
function removidosValidos(produto: Produto, removidos: unknown): string[] | undefined {
  if (removidos === undefined) return undefined;
  if (!Array.isArray(removidos)) throw new ErroComando(MSG_REMOVIDO);
  const pode = produto.ficha.removiveis ?? [];
  for (const r of removidos) if (typeof r !== 'string' || !pode.includes(r)) throw new ErroComando(MSG_REMOVIDO);
  const unicos = [...new Set(removidos as string[])];
  return unicos.length > 0 ? unicos : undefined;
}

/**
 * Os sabores que vêm do aparelho. Combinação: `partes` × quantidade produtoIds, cada um ativo, de uma categoria marcada,
 * nem combo nem combinação, e sem repetir dentro da mesma unidade. Produto comum: sem sabores (lista vazia vira undefined).
 */
function saboresValidos(s: Situacao, produto: Produto, item: ItemLancadoEntrada): string[] | undefined {
  const sabores: unknown = item.sabores;
  const c = produto.ficha.combinacao;
  if (!c) {
    if (sabores === undefined || (Array.isArray(sabores) && sabores.length === 0)) return undefined;
    throw new ErroComando(MSG_SABORES);
  }
  if (!Array.isArray(sabores) || sabores.length !== c.partes * item.quantidade) throw new ErroComando(MSG_SABORES);
  for (const id of sabores) {
    const sabor = typeof id === 'string' ? s.produtos.get(id) : undefined;
    if (!sabor || !sabor.ativo || !c.categorias.includes(sabor.categoria) || sabor.combo || sabor.ficha.combinacao) {
      throw new ErroComando(MSG_SABORES);
    }
  }
  const lista = sabores as string[];
  for (const bloco of saboresPorUnidade(lista, item.quantidade)) {
    if (new Set(bloco).size !== bloco.length) throw new ErroComando(MSG_SABORES);
  }
  return [...lista];
}

export const MSG_PESO = 'Informe quanto pesou';
export const MSG_NAO_E_POR_PESO = 'Este produto não é vendido por peso';

const inteiroPositivo = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;

/**
 * O peso que vem do aparelho. Produto por quilo: `quantidade` 1 e `pesoGramas` inteiro > 0; com `valorEtiquetaCentavos`
 * (etiqueta de preço, inteiro > 0) o peso é derivado dele pelo preço do quilo de balcão (o que veio em `pesoGramas` é
 * ignorado). Produto comum com peso ou etiqueta é recusado. Devolve só os campos que o item leva.
 */
function pesoValido(produto: Produto, item: ItemLancadoEntrada): { pesoGramas?: number; valorEtiquetaCentavos?: number } {
  const peso: unknown = item.pesoGramas;
  const etiqueta: unknown = item.valorEtiquetaCentavos;
  if (!produto.ficha.porQuilo) {
    if (peso === undefined && etiqueta === undefined) return {};
    throw new ErroComando(MSG_NAO_E_POR_PESO);
  }
  if (item.quantidade !== 1) throw new ErroComando(MSG_PESO);
  if (etiqueta !== undefined) {
    if (!inteiroPositivo(etiqueta) || !(produto.precoCentavos > 0)) throw new ErroComando(MSG_PESO);
    return { pesoGramas: pesoPorValor(etiqueta, produto.precoCentavos), valorEtiquetaCentavos: etiqueta };
  }
  if (!inteiroPositivo(peso)) throw new ErroComando(MSG_PESO);
  return { pesoGramas: peso };
}

const liquido = (u: { precoCentavos: number; reducaoCentavos: number }): number => u.precoCentavos - u.reducaoCentavos;

/**
 * Reparte `centavos` entre as unidades abertas das linhas, proporcional ao valor líquido de cada uma,
 * arredondando para baixo, com o resto na última unidade da última linha. Uma unidade nunca recebe mais
 * que o seu valor: o que não cabe volta para as anteriores (exige centavos ≤ soma dos valores).
 */
function repartirDesconto(linhas: LinhaConta[], centavos: number): { itemId: string; centavosPorUnidade: number[] }[] {
  const valores = linhas.map((l) => l.unidades.map(liquido));
  const total = valores.flat().reduce((t, v) => t + v, 0);
  const partes = valores.map((vs) => vs.map((v) => (total > 0 ? Math.floor((centavos * v) / total) : 0)));
  let resto = centavos - partes.flat().reduce((t, v) => t + v, 0);
  for (let i = partes.length - 1; i >= 0 && resto > 0; i--) {
    const parte = partes[i]!;
    const valor = valores[i]!;
    for (let k = parte.length - 1; k >= 0 && resto > 0; k--) {
      const cabe = Math.min(resto, valor[k]! - parte[k]!);
      parte[k]! += cabe;
      resto -= cabe;
    }
  }
  return linhas.map((l, i) => ({ itemId: l.itemId, centavosPorUnidade: partes[i]! }));
}

/** Soma das reduções de uma posição do item. */
const reducaoDoSlot = (item: ItemComanda, k: number): number =>
  Math.max(0, (item.reducoes[k] ?? []).reduce((t, r) => t + r.centavos, 0));

/**
 * Linhas finais do fechamento: todas as unidades de cada item não cancelado, pagas primeiro. A paga grava o
 * preço cheio (o pago mais a redução que levou) e a redução, assim o líquido é o preço congelado.
 */
function linhasFinaisDe(c: EstadoComanda, conta: Conta): LinhaFinal[] {
  return conta.linhas.map((l) => {
    const item = c.itens.find((i) => i.id === l.itemId)!;
    const pagas = item.pagas.flatMap((p) => Array<number>(p.quantidade).fill(p.precoUnitarioCentavos));
    return { itemId: l.itemId, unidades: [
      ...pagas.map((preco, k) => {
        const reducaoCentavos = reducaoDoSlot(item, k);
        const g = l.pagasEmGrupo?.[k];
        return { precoCentavos: preco + reducaoCentavos, reducaoCentavos, regra: 'Pago', ...(g ? { regraId: g.regraId, grupoId: g.grupoId } : {}) };
      }),
      ...l.unidades.map((u) => ({ precoCentavos: u.precoCentavos, reducaoCentavos: u.reducaoCentavos, regra: u.regra,
        ...(u.regraId && u.grupoId ? { regraId: u.regraId, grupoId: u.grupoId } : {}) })),
    ] };
  });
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

  if (autor.origem === 'cliente' && !COMANDOS_DO_CLIENTE.includes(cmd.tipo)) throw new ErroComando(SO_CAIXA);

  switch (cmd.tipo) {
    case 'abrir': {
      const temNome = typeof cmd.nome === 'string' && cmd.nome.trim() !== '';
      const doCliente = autor.origem === 'cliente';
      if (cmd.online !== undefined && (!doCliente || cmd.mesaId != null || cmd.cartao != null || cmd.balcao)) throw new ErroComando(SO_CAIXA);
      if (doCliente && cmd.online !== undefined) {
        // loja online: só o nome (o `online` identifica a comanda); o nome repetido vale
        if (!temNome) throw new ErroComando(MSG_NOME_COMANDA);
      } else if (doCliente) {
        // balcão (com o nome) ou mesa, nunca os dois nem cartão; o nome repetido vale (o número da comanda separa)
        if (cmd.cartao != null || Boolean(cmd.balcao) === (cmd.mesaId != null)) throw new ErroComando(SO_CAIXA);
      } else if (cmd.balcao) exigirCaixa(autor);
      else if (cmd.mesaId == null && cmd.cartao == null && !temNome) throw new ErroComando('Informe a mesa, o cartão ou o nome');
      if (cmd.mesaId != null && !s.mesas.get(cmd.mesaId)) throw new ErroComando('Mesa não encontrada');
      if (cmd.cartao != null && s.abertasPorCartao.has(cmd.cartao)) {
        throw new ErroComando(`Cartão ${cmd.cartao} já está aberto`);
      }
      // a mesa do cliente não leva nome: quem pede é a mesa
      const nome = doCliente && cmd.mesaId != null ? null
        : temNome || (doCliente && cmd.balcao) ? nomeValido(s, cmd.nome, cmd.comandaId, doCliente, cmd.online !== undefined) : null;
      const telefone = doCliente ? telefoneValido(cmd.telefone) : null;
      return [evento(cmd.comandaId, {
        tipo: 'comanda_aberta', mesaId: cmd.mesaId, cartao: cmd.cartao, ...(cmd.balcao ? { balcao: true } : {}),
        ...(nome !== null ? { nome, numero: (s.maiorNumeroComanda ?? 0) + 1 } : {}),
        ...(doCliente && cmd.online === undefined ? { qr: cmd.mesaId != null ? 'mesa' as const : 'balcao' as const } : {}),
        ...(telefone !== null ? { telefone } : {}),
        ...(doCliente && cmd.online !== undefined ? { online: cmd.online } : {}),
      })];
    }

    case 'renomear': {
      comandaAberta(s, cmd.comandaId);
      return [evento(cmd.comandaId, { tipo: 'comanda_renomeada', nome: nomeValido(s, cmd.nome, cmd.comandaId) })];
    }

    case 'lancar': {
      comandaAberta(s, cmd.comandaId);
      if (cmd.itens.length === 0) throw new ErroComando('Nenhum item para lançar');
      exigirIdsNovos(s, cmd.itens.map((i) => i.id));
      const extras = cmd.itens.map((item) => {
        if (!quantidadeValida(item.quantidade)) throw new ErroComando('Quantidade inválida');
        const produto = s.produtos.get(item.produtoId);
        if (!produto) throw new ErroComando('Produto não encontrado');
        // reusa a validação de escolhas da baixa (lança ErroEscolha); sem insumos nem saldos
        calcularBaixa({ produto, quantidade: item.quantidade, escolhas: item.escolhas }, new Map(), new Map(), cmd.loteId, ctx);
        validarEscolhasCombo(s, produto, item, cmd.loteId, ctx);
        return { removidos: removidosValidos(produto, item.removidos), sabores: saboresValidos(s, produto, item), peso: pesoValido(produto, item) };
      });
      // o retrato do preço é tirado aqui, na hora do lançamento (o aparelho não o envia); os removidos não mudam o preço
      const itens: ItemLancado[] = cmd.itens.map(({ removidos: _removidos, sabores: _sabores, pesoGramas: _peso, valorEtiquetaCentavos: _etiqueta, ...i }, k) => {
        const { removidos, sabores, peso } = extras[k]!;
        return {
          ...i, ...(removidos ? { removidos } : {}), ...(sabores ? { sabores } : {}), ...peso,
          retrato: retratoDe(s.produtos.get(i.produtoId)!, i.escolhas, i.escolhasCombo, s.produtos, ctx.agora, sabores, peso),
        };
      });
      // pedido da cozinha: o lançamento com algum item dela ganha o próximo número da loja
      const cozinha = s.cozinha ?? new Set<string>();
      const itensPedido = itens.filter((i) => vaiParaCozinha(i, s.produtos, cozinha)).map((i) => i.id);
      return [evento(cmd.comandaId, {
        tipo: 'itens_lancados', loteId: cmd.loteId, itens,
        ...(itensPedido.length > 0 ? { numeroCozinha: (s.maiorNumeroCozinha ?? 0) + 1, itensPedido } : {}),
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
      if (cmd.mesaId == null && c.cartao == null && !c.balcao && !c.nome) throw new ErroComando('Informe a mesa, o cartão ou o nome');
      return [evento(cmd.comandaId, { tipo: 'mesa_trocada', mesaId: cmd.mesaId })];
    }

    case 'pagar': {
      exigirCaixa(autor);
      if (!s.sessaoAberta) throw new ErroComando('Abra o caixa antes de receber');
      if (!FORMAS_ACEITAS.includes(cmd.forma)) throw new ErroComando('Forma de pagamento inválida');
      const c = comandaAberta(s, cmd.comandaId);
      const devedor = cmd.forma === 'fiado' ? exigirDevedor(cmd.devedor) : null;
      // consumo da loja: fica gravado quem autorizou
      const gerenteId = devedor?.tipo === 'loja' ? exigirGerente(autor).id : null;
      const conta = calcularConta(c, s.produtos, s.regras, { atacado: s.atacado, atacadoPermitido: s.atacadoPermitido });
      if (conta.restanteCentavos <= 0) throw new ErroComando('Nada a pagar');

      if (!Number.isInteger(cmd.valorCentavos) ||
          (cmd.recebidoCentavos != null && !Number.isInteger(cmd.recebidoCentavos))) {
        throw new ErroComando('Valor inválido');
      }

      const pagas: { itemId: string; quantidade: number; precoUnitarioCentavos: number; regraId?: string; grupoId?: string }[] = [];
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
          // as próximas unidades abertas, na ordem do motor; cada uma paga o seu preço (já com o desconto)
          for (const u of linha.unidades.slice(total - p.quantidade, total)) {
            soma += liquido(u);
            pagas.push({ itemId: p.itemId, quantidade: 1, precoUnitarioCentavos: liquido(u),
              ...(u.regraId && u.grupoId ? { regraId: u.regraId, grupoId: u.grupoId } : {}) });
          }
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
        recebidoCentavos: cmd.forma === 'dinheiro' ? cmd.recebidoCentavos : null, itens: pagas, ...(devedor ? { devedor } : {}),
        ...(gerenteId ? { gerenteId } : {}),
      })];
    }

    case 'vincular_cliente': {
      exigirCaixa(autor);
      comandaAberta(s, cmd.comandaId);
      if (cmd.clienteId !== null && (typeof cmd.clienteId !== 'string' || cmd.clienteId.trim() === '')) {
        throw new ErroComando('Cliente inválido');
      }
      return [evento(cmd.comandaId, { tipo: 'cliente_vinculado', clienteId: cmd.clienteId })];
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
      const conta = calcularConta(c, s.produtos, s.regras, { atacado: s.atacado, atacadoPermitido: s.atacadoPermitido });
      if (conta.restanteCentavos > 0) throw new ErroComando(`Ainda falta ${formatarReais(conta.restanteCentavos)}`);
      if (conta.creditoCentavos > 0) {
        throw new ErroComando(`Há crédito de ${formatarReais(conta.creditoCentavos)}: estorne a diferença`);
      }
      return [evento(cmd.comandaId, { tipo: 'comanda_fechada', linhasFinais: linhasFinaisDe(c, conta), totalCentavos: conta.totalCentavos })];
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
      // o nome dela pode ter sido usado por outra comanda enquanto estava fechada
      if (c.nome) nomeValido(s, c.nome, c.id);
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

    case 'aplicar_desconto': {
      exigirCaixa(autor);
      const c = comandaAberta(s, cmd.comandaId);
      exigirMotivo(cmd.motivo);
      const conta = calcularConta(c, s.produtos, s.regras, { atacado: s.atacado, atacadoPermitido: s.atacadoPermitido });
      const alvo = cmd.alvo === 'conta' ? conta.linhas
        : cmd.alvo === 'item' ? conta.linhas.filter((l) => l.itemId === cmd.itemId) : [];
      if (alvo.length === 0) throw new ErroComando('Item não está nesta comanda');
      const linhas = alvo.filter((l) => l.unidades.length > 0);
      const aberto = linhas.reduce((t, l) => t + l.unidades.reduce((u, x) => u + liquido(x), 0), 0);
      if (aberto === 0) throw new ErroComando('Desconto maior que o valor em aberto');

      const v = cmd.valor;
      let centavos: number;
      if (cmd.modo === 'reais' && Number.isInteger(v) && v > 0) centavos = v;
      else if (cmd.modo === 'percentual' && Number.isFinite(v) && v > 0) centavos = Math.floor((aberto * v) / 100);
      else throw new ErroComando('Valor inválido');
      if (centavos > aberto) throw new ErroComando('Desconto maior que o valor em aberto');
      // depois de pagamentos sem itens, o desconto não pode virar crédito
      if (centavos > conta.restanteCentavos) throw new ErroComando('Desconto maior que o restante');
      if (centavos <= 0) throw new ErroComando('Valor inválido');
      // limite: o desconto acumulado no alvo (os que ele já tem + este), em % do valor bruto do alvo (conta: a comanda
      // toda; item: aquele item), pagas inclusive; descontos em sequência não passam do limite sem o gerente
      const itemDe = (l: LinhaConta) => c.itens.find((i) => i.id === l.itemId)!;
      const bruto = alvo.reduce((t, l) => t + brutoDaLinha(itemDe(l), l), 0);
      const jaTem = alvo.reduce((t, l) => t + reducoesDoItem(itemDe(l)), 0);
      const gerenteId = (jaTem + centavos) * 100 > s.descontoMaximoPercentual * bruto ? exigirGerente(autor).id : null;
      return [evento(cmd.comandaId, {
        tipo: 'desconto_aplicado', descontoId: cmd.descontoId, alvo: cmd.alvo, itemId: cmd.alvo === 'item' ? cmd.itemId : null,
        motivo: cmd.motivo, gerenteId, reducoes: repartirDesconto(linhas, centavos),
      })];
    }

    case 'remover_desconto': {
      exigirCaixa(autor);
      const c = comandaAberta(s, cmd.comandaId);
      exigirMotivo(cmd.motivo);
      // só as abertas perdem o desconto ao remover (as pagas ficam com o seu)
      const existe = c.itens.some((i) => !i.cancelado
        && i.reducoes.slice(pagoDe(i)).some((u) => u.some((r) => r.descontoId === cmd.descontoId)));
      if (!existe) throw new ErroComando('Desconto não encontrado');
      return [evento(cmd.comandaId, { tipo: 'desconto_removido', descontoId: cmd.descontoId, motivo: cmd.motivo })];
    }

    case 'mudar_status_pedido': {
      exigirCaixa(autor);
      comandaDe(s, cmd.comandaId);
      if (!STATUS_GRAVAVEIS.includes(cmd.status)) throw new ErroComando('Status inválido');
      const pedido = s.pedidosDaComanda?.get(cmd.loteId);
      if (!pedido) throw new ErroComando('Pedido não encontrado');
      if (pedido.cancelado) throw new ErroComando(MSG_PEDIDO_CANCELADO);
      // Novo e Finalizado valem para todo tipo; os do meio, só se o caminho do tipo passa por eles
      if (cmd.status !== 'novo' && cmd.status !== 'finalizado' && !pedido.caminho.includes(cmd.status)) {
        throw new ErroComando(`Este pedido não passa por ${NOME_STATUS[cmd.status]}`);
      }
      return [evento(cmd.comandaId, { tipo: 'pedido_status', loteId: cmd.loteId, status: cmd.status })];
    }
  }
}
