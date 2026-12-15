import type { Combo, PromocaoProduto } from '../tipos';
import type { FormaPagamentoCompra, ItemCompra, NotaDaCompra, Parcela } from '../compra';
import type { DadosOnline } from '../lojaOnline/pedidoOnline';
import type { ParcialMinhaLoja } from '../minhaLoja/config';
import type { ParcialTema } from '../tema/tema';
import type { ComprovanteLancamento, ItemFinanceiro, NaturezaLancamento } from '../financeiro';

export type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado';

/** Para quem fica a conta a prazo: um cliente, alguém da equipe ou a própria loja (consumo da casa, não vira dívida). */
export type Devedor = { tipo: 'cliente' | 'equipe'; id: string } | { tipo: 'loja'; id: null };

/** Formas em que o caixa recebe o que foi pendurado. */
export type FormaRecebimento = Exclude<FormaPagamento, 'fiado'>;

export interface Pessoa {
  id: string; lojaId: string; nome: string; gerente: boolean; ativo: boolean; atualizadoEm: string; // PIN fica só no db
}

export interface Mesa {
  id: string; lojaId: string; numero: number; nome: string | null; ativo: boolean; atualizadoEm: string;
}

/** Preço do item como era na hora do lançamento; editar produto/combo/promoção depois não muda o item. */
export interface RetratoPreco {
  precoBaseCentavos: number; promocao: PromocaoProduto | null; combo: Combo | null;
  /** acréscimo por unidade das escolhas do próprio produto (no combo: só as do combo, sem as dos componentes) */
  acrescimoCentavos: number;
  /**
   * Só combo: acréscimo de cada unidade de combo (soma das escolhas dos componentes dela), uma entrada por unidade, na
   * ordem de `escolhasCombo`. null em produto comum; ausente em retratos antigos (aí `acrescimoCentavos` já traz tudo).
   */
  acrescimosPorUnidadeCentavos?: number[] | null;
  /**
   * Só combinação: o preço base de cada unidade, pelos sabores dela (a parte mais cara ou a média dos `precoCentavos` de
   * balcão), uma entrada por unidade, na ordem de `sabores`. Substitui `precoBaseCentavos` (que fica o do produto, 0);
   * os opcionais continuam em `acrescimoCentavos`, e a unidade não tem promoção nem atacado. Ausente nos outros itens.
   * Item por quilo: uma entrada só, o preço do peso (o valor da etiqueta de preço, ou o preço do quilo — o da promoção
   * vigente, que fica em `promocao` — × gramas ÷ 1000); sem atacado nem Leve N.
   */
  precosBasePorUnidadeCentavos?: number[];
}
/** Escolhas de uma unidade de componente de combo (uma entrada por unidade de componente). */
export interface EscolhaComponente { produtoId: string; escolhas: Record<string, string[]> }

export interface ItemLancado {
  id: string; produtoId: string; quantidade: number; escolhas: Record<string, string[]>; observacao: string;
  escolhasCombo: EscolhaComponente[] | null; retrato: RetratoPreco;
  /** insumoIds que o cliente pediu "sem" (só os `removiveis` da ficha); ausente = nenhum (e em eventos antigos) */
  removidos?: string[];
  /**
   * Só combinação: os produtoIds dos sabores, `partes` por unidade (partes × quantidade), na ordem unidade a unidade;
   * ausente nos itens comuns e nos eventos antigos.
   */
  sabores?: string[];
  /** Só produto por quilo: quanto pesou, em gramas (inteiro > 0; `quantidade` é sempre 1). Ausente nos outros itens. */
  pesoGramas?: number;
  /**
   * Só item por quilo lido de uma etiqueta de preço: o valor da etiqueta (centavos), que é o que se cobra; aí o peso é
   * derivado (valor ÷ preço do quilo × 1000). Ausente nos outros itens.
   */
  valorEtiquetaCentavos?: number;
}
/** O que o aparelho envia: o retrato é preenchido pelo servidor antes de decidir. */
export type ItemLancadoEntrada = Omit<ItemLancado, 'retrato'>;

/**
 * Valor final gravado por unidade no fechamento (a comanda fechada é lida daqui, nunca recalculada).
 * Todas as unidades do item, pagas primeiro. `reducaoCentavos` = desconto da unidade (ausente = 0).
 */
export interface LinhaFinal {
  itemId: string;
  /** `regraId`/`grupoId`: só nas unidades de um grupo Leve N (pagas e abertas); ausentes em fechamentos antigos */
  unidades: { precoCentavos: number; reducaoCentavos?: number; regra: string; regraId?: string; grupoId?: string }[];
}

export type Evento = {
  id: string; lojaId: string; comandaId: string | null; sessaoId: string | null;
  pessoaId: string; aparelho: string; criadoEm: string;
} & (
  /** `nome`/`numero`: só na comanda aberta por nome (número sequencial da loja, o "C: 24"); ausentes em eventos antigos */
  /** `qr`: aberta pelo cliente no celular (balcão ou mesa); `telefone`: o celular que ele deixou (só com `qr`) */
  /** `online`: aberta por um pedido da loja online (Entrega ou Retirada) */
  | { tipo: 'comanda_aberta'; mesaId: string | null; cartao: number | null; balcao?: boolean; nome?: string; numero?: number; qr?: 'balcao' | 'mesa'; telefone?: string; online?: DadosOnline }
  | { tipo: 'comanda_renomeada'; nome: string }
  /** a conferência da comanda foi pedida (o cliente pediu a conta) */
  | { tipo: 'conta_pedida' }
  /**
   * `numeroCozinha`: só no lançamento com item da cozinha (sequencial da loja, dado pelo caixa); `itensPedido`: os ids
   * dos itens que foram para a cozinha (o pedido é só eles, gravado na hora). Os dois ausentes nos eventos antigos
   */
  | { tipo: 'itens_lancados'; loteId: string; itens: ItemLancado[]; numeroCozinha?: number; itensPedido?: string[] }
  /** o pedido da cozinha (o lançamento `loteId` desta comanda) mudou de status; o atual é o do último evento */
  | { tipo: 'pedido_status'; loteId: string; status: 'novo' | 'em_preparo' | 'em_entrega' | 'finalizado' }
  | { tipo: 'item_cancelado'; itemId: string; motivo: string; gerenteId: string | null }
  | { tipo: 'itens_transferidos'; itens: { itemId: string; quantidade: number; novoItemId: string; item: ItemLancado & { pessoaId: string; lancadoEm: string; origemIds: string[]; reducoes: { descontoId: string; centavos: number }[][] } }[]; paraComandaId: string }
  | { tipo: 'mesa_trocada'; mesaId: string | null }
  | { tipo: 'cliente_vinculado'; clienteId: string | null }
  | { tipo: 'pagamento'; pagamentoId: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null;
      itens: { itemId: string; quantidade: number; precoUnitarioCentavos: number; regraId?: string; grupoId?: string }[];
      /** só no fiado; ausente em eventos antigos (fiado antigo sem devedor não conta para ninguém) */
      devedor?: Devedor;
      /** só no consumo da loja (devedor 'loja'): o gerente que autorizou */
      gerenteId?: string }
  | { tipo: 'pagamento_estornado'; pagamentoId: string; motivo: string }
  | { tipo: 'desconto_aplicado'; descontoId: string; alvo: 'conta' | 'item'; itemId: string | null; motivo: string;
      gerenteId: string | null; reducoes: { itemId: string; centavosPorUnidade: number[] }[] }
  | { tipo: 'desconto_removido'; descontoId: string; motivo: string }
  | { tipo: 'comanda_fechada'; linhasFinais: LinhaFinal[]; totalCentavos: number }
  | { tipo: 'comanda_reaberta'; motivo: string; gerenteId: string }
  | { tipo: 'comanda_cancelada'; motivo: string; gerenteId: string }
  | { tipo: 'caixa_aberto'; trocoCentavos: number }
  | { tipo: 'sangria' | 'suprimento'; valorCentavos: number; motivo: string }
  | { tipo: 'caixa_fechado'; contadoDinheiroCentavos: number }
  | { tipo: 'fiado_recebido'; recebimentoId: string; devedor: Devedor; valorCentavos: number; forma: FormaRecebimento; observacao: string }
  /** leva devedor, forma e valor do recebimento: a sessão que estorna desconta sem precisar do evento original */
  | { tipo: 'fiado_recebimento_estornado'; recebimentoId: string; motivo: string; gerenteId: string;
      devedor: Devedor; forma: FormaRecebimento; valorCentavos: number }
  /** compras e contas a pagar: eventos da loja (comandaId e sessaoId null) */
  | { tipo: 'compra_lancada'; compraId: string; fornecedorId: string | null; numeroPedido: string | null; nota: NotaDaCompra | null;
      dataEntrada: string; itens: ItemCompra[]; totalCentavos: number; parcelas: Parcela[] }
  | { tipo: 'compra_estornada'; compraId: string; motivo: string; gerenteId: string }
  | { tipo: 'conta_paga'; pagamentoId: string; compraId: string; parcela: number; valorCentavos: number;
      forma: FormaPagamentoCompra; pagoEm: string }
  | { tipo: 'conta_pagamento_estornado'; pagamentoId: string; motivo: string; gerenteId: string }
  /**
   * Financeiro: eventos da loja (comandaId e sessaoId null). `natureza` é o tipo do lançamento (o campo `tipo` é o do
   * evento). `parcelas`: A receber e A pagar (no Pago, vazio); `forma`/`pagoEm`: só no Pago.
   */
  | { tipo: 'financeiro_lancado'; lancamentoId: string; natureza: NaturezaLancamento; itens: ItemFinanceiro[];
      clienteId: string | null; fornecedorId: string | null; fornecedorNome: string | null; emitidoEm: string;
      parcelas: Parcela[]; forma: FormaPagamentoCompra | null; pagoEm: string | null; observacao: string;
      comprovante: ComprovanteLancamento | null; totalCentavos: number }
  /** receber (A receber) ou pagar (A pagar e ocorrência recorrente, `lancamentoId` = `recorrente:<id>:<AAAA-MM>`); `em` AAAA-MM-DD */
  | { tipo: 'financeiro_quitado'; quitacaoId: string; lancamentoId: string; parcela: number; valorCentavos: number;
      forma: FormaPagamentoCompra; em: string }
  | { tipo: 'financeiro_quitacao_estornada'; quitacaoId: string; motivo: string; gerenteId: string }
  | { tipo: 'financeiro_estornado'; lancamentoId: string; motivo: string; gerenteId: string }
  /** `desde`: AAAA-MM, o primeiro mês; `dia`: 1–31 (31 cai no último dia do mês) */
  | { tipo: 'financeiro_recorrente_criado'; recorrenteId: string; descricao: string; categoria: string; valorCentavos: number;
      dia: number; fornecedorId: string | null; fornecedorNome: string | null; forma: FormaPagamentoCompra | null; desde: string }
  /** `em`: AAAA-MM-DD; o mês do encerramento ainda tem ocorrência, os seguintes não */
  | { tipo: 'financeiro_recorrente_encerrado'; recorrenteId: string; em: string }
  /**
   * Relatórios: as taxas da maquininha (evento da loja, comandaId e sessaoId null). `percentuais` em centésimos de ponto
   * percentual, inteiros (1,99% = 199); `desde` AAAA-MM-DD, o primeiro dia (da loja) em que valem. Vale a última gravada.
   * `gerenteId`: o gerente que liberou (editar as taxas exige PIN de gerente).
   */
  | { tipo: 'taxas_maquininha_definidas'; definicaoId: string; gerenteId: string; percentuais: PercentuaisMaquininha; desde: string }
  /**
   * Minha loja (eventos da loja, comandaId e sessaoId null; vale a última definição). `parcial`: só os campos que mudaram,
   * juntados com os anteriores na leitura (`configMinhaLoja`). `gerenteId`: o gerente que liberou, quando o campo pede.
   */
  | { tipo: 'minha_loja_configurada'; configId: string; gerenteId: string | null; parcial: ParcialMinhaLoja }
  /**
   * A primeira vez que o caixa com licença abriu (evento da loja, só acrescentado): começa o prazo de ativação. Fica no
   * banco além do `licenca.json`, e vale a mais antiga das duas: apagar ou mexer no arquivo não dá prazo novo.
   */
  | { tipo: 'licenca_primeira_vez'; em: string }
  /** O tema da loja (evento da loja; vale o último, campo a campo): a paleta, o modo, os logos e a tela de entrada. `gerenteId`: quem liberou o Salvar. */
  | { tipo: 'tema_configurado'; configId: string; gerenteId: string; parcial: ParcialTema }
  /** os QRs das mesas: um token (16 bytes, base64url) por mesa; o último evento que cita a mesa vale; `trocar` = foi "Trocar os QRs" */
  | { tipo: 'tokens_mesas_definidos'; trocaId: string; gerenteId: string | null; tokens: { mesaId: string; token: string }[] }
  /** o produto no cardápio do balcão e/ou da loja online (ausente = não mudou; o padrão é ligado) */
  | { tipo: 'cardapio_visibilidade'; visId: string; produtoId: string; balcao?: boolean; online?: boolean }
  /** a lista de Categorias: a ordem dos departamentos e das categorias e as criadas vazias */
  | { tipo: 'categorias_organizadas'; orgId: string; departamentos: { nome: string; categorias: string[] }[]; vazias: string[] }
  /** a foto do produto (o arquivo fica só no caixa) foi trocada ou removida */
  | { tipo: 'foto_produto_trocada'; fotoId: string; produtoId: string; removida: boolean }
);

/** Taxas da maquininha em centésimos de ponto percentual (1,99% = 199). */
export interface PercentuaisMaquininha { debito: number; credito: number; pix: number }
