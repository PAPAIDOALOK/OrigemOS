// Contrato da ponte main <-> preload <-> renderer. Só tipos e constantes: nada de Node aqui.
import type {
  Aviso, Balanca, Cliente, LancamentoFinanceiro, NovoLancamento, MovimentoFinanceiro, OcorrenciaRecorrente, PeriodoPadrao, Recorrente, ResumoPeriodo, Comando, ComandoCaixa, CompraResumo, CompraAPrazo, Fornecedor, FluxoPedidos, NotaLida, CompraCliente, Contado, Conta, Endereco, EstadoComanda, Insumo, Mesa, NumerosCliente,
  Pessoa, Produto, RegraLeveN, ResumoSessao, Saldo, StatusGravado, PeriodoEscolhido, PeriodoRelatorio, RelatorioVendas, FluxoDeCaixa,
  DefinicaoTaxas, Dre, PercentuaisMaquininha, ConfigMinhaLoja, DesempenhoBalcao, ParcialMinhaLoja, DepartamentoListado,
  EscolhaTema, ParcialTema, VariaveisTema, TipoOnline, ProdutoDoCatalogo, EstadoEfetivo,
} from '@origem/core';
import type {
  AReceber, ItemAPagar, ItemPago, NovoRecorrente, Quitacao, Avanco, CodigoInsumo, ConfigLoja, PedidoDoQuadro, ConfigLojaSalva, executarComandoCaixa, LancamentoCompra, pagarConta, PerfilFornecedor, FiltroMovimentos, Impressora, RecebimentoNoHistorico, registrarContagem, registrarEntrada,
  registrarPerda, registrarVenda, repo, ResultadoComando, simularVenda, MetricasEstoque, Producao, produzir, NomesRelatorio,
  relatorioFormas, relatorioPorProduto, relatorioOperadores, relatorioMesas, relatorioCentralDeCustos, relatorioDescontos,
  relatorioTaxas, relatorioEstoqueParado, relatorioAjustes, relatorioConsumoInterno, LinhaCatalogo, EscolhaTemaLida,
  desempenhoOnline, PedidoOnlineDaLoja,
} from '@origem/db';
import type { CadastroDoCatalogo } from '../main/cadastroDoCatalogo';
import type { ComprovanteAReceber, Imagem1Bit } from '@origem/impressao';

export interface EstadoSync {
  ativo: boolean;
  ultimo: string | null;
  erro: string | null;
  /** reinstalação: puxando cadastros e movimentos da nuvem; registros de estoque ficam bloqueados */
  restaurando: boolean;
}

export const ESTADO_SYNC_DESLIGADO: EstadoSync = { ativo: false, ultimo: null, erro: null, restaurando: false };
export const MSG_RESTAURANDO = 'Restaurando dados da nuvem…';
/** Licença bloqueada (vencida, bloqueada ou sem conferência): abrir caixa, vender e lançar são recusados com isto */
export const MSG_BLOQUEADO = 'O caixa está com o plano vencido';

/** A licença como a tela vê: o estado efetivo e a última conferência boa; nunca o token. */
export type EstadoDaLicenca = EstadoEfetivo & {
  conferidaEm: string | null;
  /** a central assinou a licença mais de 5 min à frente deste relógio: "Acerte o relógio do computador" */
  relogioAtrasado: boolean;
  /** desenvolvimento (`ORIGEM_SEM_LICENCA=1`): nada é conferido e vender fica liberado */
  semLicenca: boolean;
  /** há token guardado que o `safeStorage` deste computador não lê, ou há licença sem token: "Este computador precisa ser ativado de novo." */
  tokenIlegivel: boolean;
};
/** Pago com "Pago em" depois de hoje (a tela e o main recusam) */
export const MSG_PAGO_NO_FUTURO = 'A data do pagamento não pode ser depois de hoje.';
/** Receber ou pagar uma parcela com data depois de hoje (a tela e o main recusam) */
export const MSG_DATA_NO_FUTURO = 'A data não pode ser depois de hoje.';
/** "Dinheiro do caixa" no Pago com "Pago em" que não é hoje (a tela não oferece e o main recusa) */
export const MSG_CAIXA_SO_HOJE = 'Dinheiro do caixa só para pagamento de hoje.';

export interface PerfilCliente {
  cliente: Cliente;
  numeros: NumerosCliente;
  compras: CompraCliente[];
  /** `recebimentos`: todos, os estornados marcados, do mais antigo para o mais novo */
  fiado: { devidoCentavos: number; recebidoCentavos: number; comprasAPrazo: CompraAPrazo[]; recebimentos: RecebimentoNoHistorico[] };
  /** os A receber do Financeiro do cliente (quitados inclusive), do mais novo ao mais antigo; recebidos no Financeiro */
  aReceber: LancamentoFinanceiro[];
}

/** O período do Financeiro, calculado no main (relógio e dia de America/Sao_Paulo): [de, ate), os cards e a lista. */
export interface PeriodoFinanceiro { de: string; ate: string; resumo: ResumoPeriodo; movimentos: MovimentoFinanceiro[] }
export type RecorrenteAtivo = Recorrente & { proxima: OcorrenciaRecorrente | null };

export interface AparelhoPendente { id: string; nome: string; criadoEm: string }
export interface AparelhoAprovado { id: string; nome: string; criadoEm: string }
export interface EnderecoServidor { endereco: string; qrDataUrl: string }

/**
 * Aba LEITOR NO CELULAR: `pronto` traz o endereço com o token e o QR; `sem_qr` = já existe um QR, mas o texto do token
 * não está mais na memória (caixa reaberto) e só um QR novo mostra de novo; `abrindo` = o servidor do leitor ainda está
 * subindo; `fora` = não subiu (porta ocupada, por exemplo).
 */
export type EstadoLeitorCelular =
  | { estado: 'pronto'; url: string; qrDataUrl: string }
  | { estado: 'sem_qr' }
  | { estado: 'abrindo' }
  | { estado: 'fora'; erro: string };

/** `sabores`: só combinação, um texto por unidade ("½ Batata + ½ Calabresa") */
interface ItemImpresso { produto: string; quantidade: number; escolhas: string[]; removidos?: string[]; sabores?: string[]; peso?: string; observacao: string }
/** O que a linha da fila imprime (JSON guardado no banco; os bytes ESC/POS são montados na hora de imprimir). */
export type ConteudoFila =
  | { tipo: 'pedido'; comanda: string; garcom: string; hora: string; itens: ItemImpresso[] }
  | { tipo: 'cancelamento'; comanda: string; garcom: string; hora: string; itens: ItemImpresso[]; motivo: string }
  | { tipo: 'conferencia'; comanda: string; linhas: { quantidade: number; nome: string; totalCentavos: number; removidos?: string[]; sabores?: string[]; peso?: string }[];
      totalCentavos: number; pagoCentavos: number; restanteCentavos: number }
  | { tipo: 'via_entrega'; numeroCozinha?: number; numeroOnline: number; nome: string }
  | { tipo: 'comprovante_fiado'; cliente: string; devidoCentavos: number;
      compras: { comandaId: string; em: string; valorCentavos: number; quitadoCentavos: number }[];
      recebimentos: { em: string; valorCentavos: number; forma: string }[] }
  | ({ tipo: 'comprovante_a_receber' } & ComprovanteAReceber);
export interface ItemFila {
  id: string; papel: 'cozinha' | 'caixa'; estado: 'pendente' | 'impresso' | 'erro'; visto: boolean; jaImpresso: boolean;
  tentativas: number; erro: string | null; impressoraId: string | null; criadoEm: string; conteudo: ConteudoFila | null;
}

/** Evento que o main manda para a janela quando comandas mudam (do celular ou do próprio caixa). */
/**
 * O que vai para o PDF de uma aba dos Relatórios (tudo já formatado na tela): o nome da aba, o período por extenso, os
 * cards e a tabela visível. O main monta o HTML (`htmlRelatorio`) e imprime.
 */
export interface TabelaPdf {
  titulo: string; subtitulo: string; colunas: string[]; linhas: string[][];
  /** as linhas riscadas (estornadas), na mesma ordem */
  riscadas?: boolean[];
  /** "N registro(s)" e o total já formatado */
  registros: string; total: string;
}
export interface RelatorioPdf {
  aba: string;
  /** "Este mês · 01/12/2026 – 31/12/2026" */
  periodo: string;
  cards: { rotulo: string; valor: string; nota?: string }[];
  tabela: TabelaPdf;
  /** seções a mais, depois da tabela (ex.: Previsto do Fluxo de caixa, Cancelado depois de pronto das Mesas) */
  outrasTabelas?: TabelaPdf[];
}
export type RelatorioVendasComNomes = RelatorioVendas & { nomes: NomesRelatorio };
export type RelatorioFormasComNomes = ReturnType<typeof relatorioFormas> & { nomes: NomesRelatorio };
export type RelatorioOperadoresComNomes = ReturnType<typeof relatorioOperadores> & { nomes: NomesRelatorio };
export type RelatorioMesas = ReturnType<typeof relatorioMesas>;
export type RelatorioCentralDeCustos = ReturnType<typeof relatorioCentralDeCustos>;
/** Descontos com o vendido do período (para "% do vendido"), o Nº de cada venda (por comanda) e os nomes. */
export type RelatorioDescontosComNomes = ReturnType<typeof relatorioDescontos> & {
  vendidoCentavos: number; numeros: Record<string, number>; nomes: NomesRelatorio;
};
export type RelatorioTaxas = ReturnType<typeof relatorioTaxas>;
export type RelatorioEstoqueParado = ReturnType<typeof relatorioEstoqueParado>;
export type RelatorioAjustes = ReturnType<typeof relatorioAjustes>;
export type RelatorioConsumoComNomes = ReturnType<typeof relatorioConsumoInterno> & { nomes: NomesRelatorio };

/**
 * A tela Minha loja › Balcão: a configuração, o status do horário e os QRs do balcão (o main gera, com o endereço do
 * servidor da loja). `endereco`, `urlBalcao` e `qrBalcao` ficam null se o servidor não subiu (porta ocupada).
 */
export interface MinhaLojaDados {
  config: ConfigMinhaLoja;
  /** "Balcão aberto · hoje 24 horas" / "Balcão fechado agora" */
  status: { aberto: boolean; texto: string };
  /** o endereço do servidor da loja (`http://<ip>:<porta>`) */
  endereco: string | null;
  /** o que o QR do balcão abre (`<endereco>/cardapio/`) */
  urlBalcao: string | null;
  qrBalcao: string | null;
  /** o QR do Wi-Fi (só com rede e senha em Personalizar) */
  qrWifi: string | null;
  /** o último endereço impresso difere do atual: os QRs impressos deixaram de abrir */
  enderecoMudou: boolean;
}
export interface QrMesa { mesaId: string; nome: string; url: string; qrDataUrl: string }
export type ItemCatalogoBalcao = LinhaCatalogo & { temFoto: boolean };
/** Minha loja › Categorias: os departamentos, quantas categorias estão vazias e os produtos (nome e categoria, ativos ou não). */
export interface CategoriasDaLoja {
  departamentos: DepartamentoListado[];
  vazias: number;
  produtos: { nome: string; categoria: string }[];
}
/** Minha loja › Galeria: um produto ativo e se ele tem foto no caixa. */
export interface ItemGaleria { produtoId: string; nome: string; categoria: string; temFoto: boolean }

/** O tema da loja para a aba Temas: a escolha salva, as variáveis dos dois modos, os logos e o histórico. */
export interface TemaDaLoja {
  escolha: EscolhaTemaLida;
  variaveis: { claro: VariaveisTema; escuro: VariaveisTema };
  aviso: string | null;
  /** data URL do logo em uso (ou null: vale o logo Origem) */
  logos: { claro: string | null; escuro: string | null };
  historico: { id: string; imagem: string }[];
  cupom: Imagem1Bit | null;
}

// ---- loja online (a ligação com a nuvem fica no main; as chaves nunca chegam aqui) ----
/** o que deu errado na última conversa com a nuvem, em linguagem da aba */
export type ErroDaNuvem = 'sem_internet' | 'sem_tabelas' | 'chave_invalida';
/** "Conferir": a nuvem respondeu e tem as tabelas da 0009? */
export type ResultadoConferir = 'ok' | ErroDaNuvem;
export interface EstadoNuvem {
  /** a nuvem está conectada (as chaves foram salvas neste computador) */
  conectado: boolean;
  /** quando o cardápio foi publicado pela última vez (desde que o caixa abriu) */
  publicadoEm: string | null;
  /** quando chegou o último pedido online */
  ultimoPedidoEm: string | null;
  erro: ErroDaNuvem | null;
}
/** o estado para a aba: o da nuvem mais o endereço do site (o link e o QR), nunca as chaves */
/** `siteDesatualizado`: o site no ar foi preparado por uma versão anterior do programa ("Atualize o site"). */
export type EstadoDaLojaOnline = EstadoNuvem & { site: string | null; siteDesatualizado: boolean };
export interface VisitasOnline { total: number; porOrigem: { de: string; visitas: number }[] }
/** pedido online aceito: main → janela, para o aviso "Pedido online N · Entrega · <bairro>" */
export const EVENTO_PEDIDO_ONLINE = 'pedido-online:novo';
/** o main avisa a janela quando a atualização começa a baixar ou fica pronta */
export const EVENTO_ATUALIZACAO = 'atualizacao:mudou';
export type EstadoAtualizacao = { tipo: 'nada' } | { tipo: 'baixando'; versao: string } | { tipo: 'pronta'; versao: string };
export interface AvisoPedidoOnline { numero: number; tipo: TipoOnline; bairro: string | null }

export const EVENTO_COMANDAS_MUDOU = 'comandas:mudou';
/** pedido de mesa feito pelo QR: main → janela, com o número da mesa */
export const EVENTO_PEDIDO_QR = 'pedido-qr:mesa';

type Venda = { produtoId: string; quantidade: number; escolhas: Record<string, string[]>; removidos?: string[] };

export interface ApiCaixa {
  listarInsumos(): Promise<Insumo[]>;
  salvarInsumo(i: Insumo): Promise<void>;
  listarProdutos(): Promise<Produto[]>;
  salvarProduto(p: Produto): Promise<void>;
  buscarProduto(id: string): Promise<Produto | undefined>;
  saldos(insumoIds?: string[]): Promise<Saldo[]>; // só dados simples (JSON): nada de Map/Set/Date
  listarMovimentos(filtro?: FiltroMovimentos): Promise<ReturnType<typeof repo.listarMovimentos>>;
  registrarVenda(venda: Venda & { id: string }): Promise<ReturnType<typeof registrarVenda>>;
  simularVenda(venda: Venda): Promise<ReturnType<typeof simularVenda>>;
  registrarEntrada(e: Parameters<typeof registrarEntrada>[1]): Promise<ReturnType<typeof registrarEntrada>>;
  registrarPerda(p: Parameters<typeof registrarPerda>[1]): Promise<ReturnType<typeof registrarPerda>>;
  registrarContagem(itens: { insumoId: string; contado: Contado }[]): Promise<ReturnType<typeof registrarContagem>>;
  /**
   * Produz um insumo com receita (exige o operador): `agora` baixa os ingredientes, `ja_tinha` só dá a entrada.
   * `producaoId` é a chave de idempotência: a tela gera uma vez e repete na nova tentativa.
   */
  produzir(p: Producao): Promise<ReturnType<typeof produzir>>;
  /** custo por unidade base (garrafa: por ml) de cada insumo, em centavos */
  custosBase(): Promise<Record<string, number>>;
  estadoSync(): Promise<EstadoSync>;
  /** vendas por produto e curva ABC das comandas fechadas em [de, ate) (ISO); só com operador */
  metricasEstoque(de: string, ate: string): Promise<MetricasEstoque>;

  // ---- comandas e caixa (origem 'caixa'; exigem o operador que entrou com PIN) ----
  /** Operador do caixa: fica na memória do main até outro PIN. 5 PINs errados em 5 min bloqueiam por 5 min. */
  /** `exigirGerente`: se o PIN não for de gerente, recusa e mantém o operador atual */
  entrarOperador(pin: string, opcoes?: { exigirGerente?: boolean }): Promise<Pessoa>;
  operadorAtual(): Promise<Pessoa | null>;
  executarComando(cmd: Comando, gerentePin?: string, comandoId?: string): Promise<ResultadoComando>;
  /**
   * `comandoId`: chave de idempotência de sangria, suprimento e fechamento (repetir o mesmo não duplica).
   * `gerentePin`: o gerente que autoriza (estornar recebimento de fiado), conferido como no executarComando.
   */
  executarComandoCaixa(cmd: ComandoCaixa, comandoId?: string, gerentePin?: string): Promise<ReturnType<typeof executarComandoCaixa>>;
  comandasAbertas(): Promise<EstadoComanda[]>;
  /** comandas fechadas na sessão de caixa aberta (para reabrir); vazio sem caixa aberto */
  comandasFechadasDaSessao(): Promise<EstadoComanda[]>;
  lerComanda(id: string): Promise<EstadoComanda | undefined>;
  contaDe(id: string): Promise<Conta>;
  sessaoAberta(): Promise<ResumoSessao | null>;
  pedirConferencia(id: string): Promise<void>;

  // ---- servidor da loja e impressão ----
  aparelhosPendentes(): Promise<AparelhoPendente[]>;
  aprovarAparelho(id: string, nome: string): Promise<void>;
  /** apaga um pedido de acesso ainda não aprovado */
  rejeitarAparelho(id: string): Promise<void>;
  aparelhosAprovados(): Promise<AparelhoAprovado[]>;
  /** tira o acesso de um aparelho aprovado: o celular leva 403 e precisa pedir acesso de novo */
  revogarAparelho(id: string): Promise<void>;
  enderecoServidor(): Promise<EnderecoServidor>;
  filaImpressao(): Promise<ItemFila[]>;
  reimprimir(id: string): Promise<void>;
  marcarVisto(id: string): Promise<void>;
  /** manda o pulso da gaveta (ESC p) para a impressora do caixa com gaveta; exige o operador */
  abrirGaveta(): Promise<void>;

  // ---- cadastros (lojaId vem do caixa). Com algum gerente ativo, só o operador gerente altera cadastros
  //      (também aprovar/rejeitar/revogar aparelho e salvarProduto); sem gerente ainda, liberado para criar o primeiro. ----
  listarPessoas(): Promise<Pessoa[]>;
  /** `pin`: 4 a 6 números, ou null para manter o atual */
  salvarPessoa(p: Pessoa, pin: string | null): Promise<void>;
  listarMesas(): Promise<Mesa[]>;
  salvarMesa(m: Mesa): Promise<void>;
  listarImpressoras(): Promise<Impressora[]>;
  /** manda uma página de teste para a fila do papel (cozinha ou caixa) da impressora */
  imprimirTeste(impressoraId: string): Promise<void>;
  salvarImpressora(i: Impressora): Promise<void>;
  /** a impressora some da lista e para de imprimir (salvar de novo a traz de volta) */
  removerImpressora(id: string): Promise<void>;
  categoriasCozinha(): Promise<string[]>;
  definirCategoriasCozinha(categorias: string[]): Promise<void>;
  lerConfigLoja(): Promise<ConfigLoja>;
  /** muda só o que vier (o resto da config fica como está); a loja e a data vêm do caixa */
  salvarConfigLoja(mudancas: Partial<Omit<ConfigLojaSalva, 'lojaId' | 'atualizadoEm'>>): Promise<void>;

  // ---- promoções (a loja vem do caixa) ----
  /** todas as regras Leve N da loja (ativas ou não), na ordem de cadastro */
  listarRegrasLeveN(): Promise<RegraLeveN[]>;
  /** só o operador gerente (como os cadastros); o que vai junto não pode ter grupos de escolha nem ser combo */
  salvarRegraLeveN(r: RegraLeveN): Promise<void>;
  /** quantos combos dá para montar com o estoque; null = sem controle (o combo não usa insumo nenhum) */
  daParaMontar(produtoId: string): Promise<number | null>;

  // ---- clientes e fiado (a loja vem do caixa) ----
  /** padrão: só os ativos; `arquivados: true`: só os arquivados */
  listarClientes(opcoes?: { arquivados?: boolean }): Promise<Cliente[]>;
  salvarCliente(c: Cliente): Promise<void>;
  /** quem deve não é arquivado nem anonimizado */
  arquivarCliente(id: string): Promise<void>;
  reativarCliente(id: string): Promise<void>;
  /** LGPD, permanente: só o operador gerente */
  anonimizarCliente(id: string): Promise<void>;
  /** tudo o que a loja tem do cliente, em JSON (texto) */
  exportarCliente(id: string): Promise<string>;
  perfilCliente(id: string): Promise<PerfilCliente>;
  devedores(): Promise<{ clienteId: string; devidoCentavos: number }[]>;
  /** ViaCEP, 5 s de limite; só o CEP vai na consulta */
  buscarCep(cep: string): Promise<Endereco>;
  /** o endereço (ou CEP) da loja como ponto no mapa (ViaCEP + Nominatim); null se não achou */
  localizarEndereco(texto: string): Promise<{ lat: number; lng: number; rotulo: string } | null>;
  /** abre o WhatsApp Web/app do navegador padrão com a cobrança pronta; nada é enviado sozinho */
  abrirWhatsApp(clienteId: string): Promise<void>;
  /** põe o comprovante do fiado do cliente na fila do papel do caixa */
  imprimirComprovanteFiado(clienteId: string): Promise<void>;

  // ---- fornecedores, nota e compras (a loja e a data vêm do caixa) ----
  /** padrão: só os ativos; `arquivados: true`: só os arquivados */
  listarFornecedores(opcoes?: { arquivados?: boolean }): Promise<Fornecedor[]>;
  salvarFornecedor(f: Fornecedor): Promise<void>;
  arquivarFornecedor(id: string): Promise<void>;
  reativarFornecedor(id: string): Promise<void>;
  perfilFornecedor(id: string): Promise<PerfilFornecedor>;
  aPagarPorFornecedor(): Promise<{ fornecedorId: string; saldoCentavos: number; vencida: boolean }[]>;
  /** abre o WhatsApp do fornecedor (celular, senão telefone), sem texto; nada é enviado sozinho */
  abrirWhatsAppFornecedor(id: string): Promise<void>;
  /** lê o XML (texto) e junta o que o caixa já sabe: fornecedor, ligações por item (ean, senão 'cnpj:cProd') e se a nota já foi lançada */
  conferirNota(xml: string): Promise<{
    nota: NotaLida; fornecedor: Fornecedor | null; ligacoes: (CodigoInsumo | null)[]; jaLancadaEm: string | null;
  }>;
  acharCodigoBarras(codigo: string): Promise<CodigoInsumo | null>;
  /** o catálogo Origem embutido e os códigos que a loja já tem (produto ativo ou embalagem); null se o arquivo falta ou está corrompido */
  catalogo(): Promise<{ produtos: ProdutoDoCatalogo[]; naLoja: string[] } | null>;
  /** a foto do catálogo (data URL) do código, ou null se o produto não tem foto */
  fotoDoCatalogo(codigo: string): Promise<string | null>;
  /**
   * Cadastra um produto do catálogo numa transação só (insumo, produto, códigos de barras e a entrada de estoque, se houver):
   * código inválido ou já de outro produto, ou falha na entrada, e nada é gravado. Pede gerente como `salvarProduto`.
   * Depois do commit copia a foto do catálogo (`codigoFoto`); se falhar, o cadastro fica e volta o `aviso`.
   */
  cadastrarDoCatalogo(c: CadastroDoCatalogo, codigoFoto: string | null): Promise<{ aviso: string | null }>;
  lancarCompra(l: LancamentoCompra): Promise<{ compra: CompraResumo; avisos: Aviso[] }>;
  listarCompras(): Promise<CompraResumo[]>;
  pagarConta(p: Parameters<typeof pagarConta>[1]): Promise<void>;
  /** só com o PIN de um gerente */
  estornarCompra(compraId: string, motivo: string, gerentePin: string): Promise<{ avisos: Aviso[] }>;
  estornarPagamentoConta(pagamentoId: string, motivo: string, gerentePin: string): Promise<void>;

  // ---- financeiro (a loja, o relógio e o dia vêm do caixa; tudo exige o operador) ----
  /** o período escolhido (o main calcula as datas), os 5 cards e o que entrou e saiu, do mais novo ao mais antigo */
  financeiroPeriodo(periodo: PeriodoPadrao): Promise<PeriodoFinanceiro>;
  /** o fiado por devedor (só leitura) e as parcelas em aberto dos A receber do Financeiro */
  financeiroAReceber(): Promise<AReceber>;
  /** contas de fornecedor, A pagar do Financeiro e ocorrências recorrentes em aberto, por vencimento */
  financeiroAPagar(): Promise<ItemAPagar[]>;
  financeiroPagos(periodo: PeriodoPadrao): Promise<ItemPago[]>;
  financeiroRecorrentes(): Promise<RecorrenteAtivo[]>;
  /** recebe (A receber) ou paga (A pagar e recorrente) no todo ou em parte; `quitacaoId` é a chave de idempotência */
  quitarFinanceiro(q: Quitacao): Promise<void>;
  /** só com o PIN de um gerente */
  estornarQuitacaoFinanceiro(quitacaoId: string, motivo: string, gerentePin: string): Promise<void>;
  /** só com o PIN de um gerente; recusa enquanto houver recebimentos ou pagamentos que valem */
  estornarLancamentoFinanceiro(lancamentoId: string, motivo: string, gerentePin: string): Promise<void>;
  /** encerra hoje (o mês de hoje ainda tem a ocorrência); só com o PIN de um gerente */
  encerrarRecorrente(recorrenteId: string, gerentePin: string): Promise<void>;
  /** as categorias: as padrão e as já usadas em lançamentos e recorrentes */
  categoriasFinanceiro(): Promise<string[]>;
  /**
   * Lança A receber, A pagar ou Pago numa transação (A pagar e Pago: um lançamento por categoria). `lancamentoId` é a
   * chave de idempotência. Pago: `pagoEm` não pode passar de hoje (dia de São Paulo do main).
   */
  lancarFinanceiro(l: NovoLancamento): Promise<{ lancamentos: LancamentoFinanceiro[]; avisos: Aviso[] }>;
  /** põe o comprovante do A receber (itens, bloco "A prazo", assinatura na 1ª via) na fila do papel do caixa */
  imprimirComprovanteAReceber(lancamentoId: string, duasVias: boolean): Promise<void>;
  /** cria o recorrente (pago todo mês); `recorrenteId` é a chave de idempotência */
  criarRecorrente(r: NovoRecorrente): Promise<void>;

  // ---- balanças (a loja vem do caixa) ----
  /** padrão: só as ativas; `arquivadas: true`: só as arquivadas */
  listarBalancas(opcoes?: { arquivadas?: boolean }): Promise<Balanca[]>;
  /** só o operador gerente (como os cadastros); arquivar é salvar com `ativo: false` */
  salvarBalanca(b: Balanca): Promise<void>;

  // ---- pedidos da cozinha (quadro Pedidos & Delivery; a loja vem do caixa) ----
  /**
   * Os pedidos do quadro: os em aberto das últimas 24 h, e os finalizados e cancelados de hoje (meia-noite em
   * America/Sao_Paulo, calculada no main).
   */
  listarPedidos(): Promise<PedidoDoQuadro[]>;
  /** põe o pedido no status (arrastar no quadro; pode voltar). Exige o operador; `comandoId` é a chave de idempotência */
  mudarStatusPedido(p: { comandaId: string; loteId: string; status: StatusGravado; comandoId: string }): Promise<void>;
  /**
   * o próximo status do caminho do tipo; pelo número (ou o texto lido do código) ou pelo loteId. Exige o operador.
   * `leitura`: veio do leitor Kanban; o mesmo número lido de novo em 3 s (de qualquer leitor) é recusado.
   */
  avancarPedido(p: { numero?: number | string; loteId?: string; comandoId: string; leitura?: boolean }): Promise<Avanco>;
  /** põe o papel da cozinha do pedido de volta na fila de impressão */
  reimprimirPedido(loteId: string): Promise<void>;
  /** põe a via do entregador da comanda de Entrega na fila do caixa de novo; exige o operador */
  reimprimirVia(comandaId: string): Promise<void>;
  /** o caminho dos pedidos por tipo de venda; só o operador gerente (como os cadastros) */
  salvarFluxoPedidos(fluxo: FluxoPedidos): Promise<void>;
  /** a aba LEITOR NO CELULAR; na primeira vez gera o QR. Exige o operador */
  leitorCelular(): Promise<EstadoLeitorCelular>;
  /** gera um QR novo: o token anterior deixa de valer e os celulares ligados recebem 401. Exige o operador */
  recarregarLeitorCelular(): Promise<EstadoLeitorCelular>;

  // ---- relatórios (o main resolve o período no relógio e no dia da loja; tudo exige o operador) ----
  /** o período escolhido em instantes e dias (para o seletor mostrar o intervalo) */
  relatorioPeriodo(p: PeriodoEscolhido): Promise<PeriodoRelatorio>;
  /** Vendas detalhadas: cards, porta e as vendas (Nº na história da loja), com os nomes */
  relatorioVendas(p: PeriodoEscolhido): Promise<RelatorioVendasComNomes>;
  relatorioPorProduto(p: PeriodoEscolhido): Promise<ReturnType<typeof relatorioPorProduto>>;
  /** um total por forma e os pagamentos das vendas (estornados marcados), com os nomes */
  relatorioFormas(p: PeriodoEscolhido): Promise<RelatorioFormasComNomes>;
  /** Fluxo de caixa: Entradas · Saídas · Saldo do Financeiro, os dias com o acumulado e o Previsto */
  relatorioFluxoDeCaixa(p: PeriodoEscolhido): Promise<FluxoDeCaixa>;
  /** Operador de caixa: uma linha por abertura de caixa no período e os cards, com os nomes */
  relatorioOperadores(p: PeriodoEscolhido): Promise<RelatorioOperadoresComNomes>;
  /** Mesas: Salão (tempos, movimento, pico, ritmo, prato esperando, cancelado depois de pronto) e Garçons, com os nomes */
  relatorioMesas(p: PeriodoEscolhido): Promise<RelatorioMesas>;
  /** Central de custos: as saídas do Financeiro por categoria, com a % e os lançamentos de cada uma */
  relatorioCentralDeCustos(p: PeriodoEscolhido): Promise<RelatorioCentralDeCustos>;
  /** Descontos dados nas vendas do período, agrupados por motivo e por gerente, com o vendido, os Nº e os nomes */
  relatorioDescontos(p: PeriodoEscolhido): Promise<RelatorioDescontosComNomes>;
  /** Taxas estimadas da maquininha no período e a definição atual */
  relatorioTaxas(p: PeriodoEscolhido): Promise<RelatorioTaxas>;
  /**
   * Define as taxas da maquininha (centésimos de ponto percentual), valendo de hoje (dia da loja) em diante. Exige o
   * PIN de um gerente; repetir o mesmo `definicaoId` não grava de novo.
   */
  definirTaxasMaquininha(t: { definicaoId: string; percentuais: PercentuaisMaquininha }, gerentePin: string): Promise<DefinicaoTaxas>;
  /** Estoque parado: o que tem saldo e não saiu por venda no período, com o valor parado */
  relatorioEstoqueParado(p: PeriodoEscolhido): Promise<RelatorioEstoqueParado>;
  /** Ajustes de estoque: perdas, ajustes de contagem e aberturas de garrafa do período */
  relatorioAjustes(p: PeriodoEscolhido): Promise<RelatorioAjustes>;
  /** Consumo interno (casa e equipe) ao preço e ao custo, com os nomes */
  relatorioConsumoInterno(p: PeriodoEscolhido): Promise<RelatorioConsumoComNomes>;
  /** DRE do período sobre o vendido */
  relatorioDre(p: PeriodoEscolhido): Promise<Dre>;
  /** gera o PDF A4 da aba e salva onde o dono escolher; o caminho, ou null se ele cancelou */
  exportarPdfRelatorio(r: RelatorioPdf): Promise<string | null>;

  // ---- minha loja › balcão (a loja, o relógio e o endereço do servidor vêm do main; tudo exige o operador) ----
  minhaLoja(): Promise<MinhaLojaDados>;
  /**
   * Grava só os campos de `parcial`. Wi-Fi, horário e aceitar pedidos pedem o PIN de um gerente (`gerentePin`); o resto,
   * o operador. `configId` é a chave de idempotência. Devolve a configuração nova.
   */
  configurarMinhaLoja(c: { configId: string; parcial: ParcialMinhaLoja }, gerentePin?: string): Promise<ConfigMinhaLoja>;
  /** os QRs das mesas ativas, com o token de cada uma */
  qrsDasMesas(): Promise<QrMesa[]>;
  /** só com o PIN de um gerente: tokens novos para todas as mesas; os QRs impressos deixam de valer */
  trocarQrsDasMesas(trocaId: string, gerentePin: string): Promise<void>;
  /** os produtos ativos, com o que está ligado no balcão e na loja online */
  catalogoBalcao(): Promise<ItemCatalogoBalcao[]>;
  /** liga ou desliga o produto no cardápio do balcão e/ou da loja online; `visId` é a chave de idempotência */
  definirVisibilidade(v: { visId: string; produtoId: string; balcao?: boolean; online?: boolean }): Promise<void>;
  /** o desempenho do QR do balcão no período (resolvido no dia da loja) */
  desempenhoBalcao(p: PeriodoEscolhido): Promise<DesempenhoBalcao>;
  /** quantos pedidos do QR do balcão estão abertos agora (o "N no balcão" do menu) */
  pedidosBalcaoAbertos(): Promise<number>;
  /** as categorias da loja em departamentos, com os produtos (para a busca e para a lista aberta) */
  categoriasDaLoja(): Promise<CategoriasDaLoja>;
  /** grava a ordem dos departamentos e das categorias e as categorias criadas vazias (operador); `orgId` é a chave de idempotência */
  organizarCategorias(o: { orgId: string; departamentos: { nome: string; categorias: string[] }[]; vazias: string[] }): Promise<void>;
  /** muda a categoria de todos os produtos dela (operador); devolve quantos produtos mudaram */
  renomearCategoria(r: { de: string; para: string; comandoId: string }): Promise<number>;
  /** apaga categorias vazias, só com o PIN de um gerente */
  apagarCategorias(a: { categorias: string[]; comandoId: string }, gerentePin: string): Promise<void>;
  /** os produtos ativos da Galeria de imagens, com `temFoto` */
  galeria(): Promise<ItemGaleria[]>;
  /** a foto do produto como data URL, ou null se não tem */
  fotoDoProduto(produtoId: string): Promise<string | null>;
  /** salva a foto (JPG já reduzido, até 5 MB) e registra a troca; `fotoId` é a chave de idempotência */
  enviarFoto(f: { fotoId: string; produtoId: string; bytes: Uint8Array }): Promise<void>;
  /** apaga a foto do produto e registra a remoção */
  removerFoto(f: { fotoId: string; produtoId: string }): Promise<void>;
  /** o tema da loja (lê mesmo sem operador: o caixa pinta a tela antes do PIN) */
  tema(): Promise<TemaDaLoja>;
  /** salva o tema (só o PIN de um gerente); `configId` é a chave de idempotência */
  salvarTema(c: { configId: string; parcial: ParcialTema }, gerentePin: string): Promise<void>;
  /** guarda o logo (PNG ou JPG, até 2 MB, já reduzido) no histórico; devolve o id (só vale depois de `salvarTema` apontar para ele) */
  enviarLogo(bytes: Uint8Array): Promise<string>;
  /** guarda o logo do cupom já em 1 bit; devolve o id */
  enviarLogoCupom(img: Imagem1Bit): Promise<string>;
  /** as variáveis de cor de uma escolha, só para a prévia (nada é gravado nem avisado; não pede operador) */
  variaveisDaPrevia(e: EscolhaTema): Promise<{ claro: VariaveisTema; escuro: VariaveisTema; aviso: string | null }>;
  /** abre o cardápio do balcão no navegador padrão */
  abrirCardapioBalcao(): Promise<void>;
  /** o cartaz A4 em PDF (salvo onde o dono escolher) e grava o endereço impresso; o caminho ou null */
  imprimirCartaz(): Promise<string | null>;
  /** os QRs das mesas em A4, 6 por folha, e grava o endereço impresso; o caminho ou null */
  imprimirQrsDasMesas(): Promise<string | null>;
  /** o cartaz em PNG, salvo onde o dono escolher; o caminho ou null */
  baixarCartaz(): Promise<string | null>;

  // ---- loja online (a service_role nunca sai do main) ----
  /** o estado da ligação com a nuvem e o endereço do site; nunca as chaves */
  nuvemEstado(): Promise<EstadoDaLojaOnline>;
  /** guarda a Project URL e as chaves (criptografadas neste computador) com o PIN de um gerente; devolve a conferência */
  conectarNuvem(c: { url: string; anon: string; servico: string }, gerentePin: string): Promise<ResultadoConferir>;
  /** confere se a nuvem responde e já tem as tabelas da loja online (passo 3) */
  conferirNuvem(): Promise<ResultadoConferir>;
  /** o texto da migração `0009_loja_online.sql`, para "Copiar o SQL" */
  sqlDaLojaOnline(): Promise<string>;
  /**
   * Com o PIN de um gerente: o dono escolhe a pasta (o diálogo é do main; a tela nunca manda caminho) e o site é copiado
   * para `<pasta>/site-loja-online` com o `config.json` (endereço do projeto e chave anon). Devolve a pasta do site, ou
   * null se o dono desistiu.
   */
  prepararSite(gerentePin: string): Promise<string | null>;
  /** o endereço que o Cloudflare deu (https://), com o PIN de um gerente: vira o link e o QR */
  definirEnderecoSite(url: string, gerentePin: string): Promise<void>;
  /** as visitas do site no período (dias da loja); sem nuvem, zero */
  visitasOnline(p: PeriodoEscolhido): Promise<VisitasOnline>;
  /** o desempenho dos pedidos online no período, pelas comandas do caixa */
  desempenhoOnline(p: PeriodoEscolhido): Promise<ReturnType<typeof desempenhoOnline>>;
  /** os pedidos online dos últimos 30 dias, do mais novo ao mais velho */
  pedidosOnline(): Promise<PedidoOnlineDaLoja[]>;
  /** o QR (PNG em data URL) de um endereço https (sem usuário e senha, até 300 letras), para o link da loja online */
  qrDoLink(url: string): Promise<string>;
  /** abre no navegador padrão um link do assistente (WhatsApp, Supabase, Cloudflare); outros endereços são recusados */
  abrirLinkExterno(url: string): Promise<void>;

  // ---- licença (o token nunca sai do main) ----
  licencaEstado(): Promise<EstadoDaLicenca>;
  /** ativa este caixa com o código `ORIG-XXXX-XXXX` da central; erros: "Código inválido", "Sem internet: confira a conexão" */
  ativarLicenca(codigo: string): Promise<EstadoEfetivo>;
  /** confere a licença na central agora */
  conferirLicencaAgora(): Promise<EstadoEfetivo>;
  /** a atualização automática: nada, baixando ou pronta para instalar */
  atualizacaoEstado(): Promise<EstadoAtualizacao>;
  /** fecha o programa e instala a versão pronta (recusa com caixa ou comandas abertos) */
  instalarAtualizacaoAgora(): Promise<void>;
  /** a versão do programa (`app.getVersion()`) */
  versaoDoPrograma(): Promise<string>;
}

/** Nomes expostos pelo preload e registrados no main como `api:<nome>`. */
export const NOMES_API = [
  'listarInsumos', 'salvarInsumo', 'listarProdutos', 'salvarProduto', 'buscarProduto', 'saldos', 'listarMovimentos',
  'registrarVenda', 'simularVenda', 'registrarEntrada', 'registrarPerda', 'registrarContagem', 'produzir', 'custosBase', 'estadoSync',
  'entrarOperador', 'operadorAtual', 'executarComando', 'executarComandoCaixa', 'comandasAbertas', 'comandasFechadasDaSessao', 'lerComanda', 'contaDe',
  'sessaoAberta', 'pedirConferencia', 'aparelhosPendentes', 'aprovarAparelho', 'rejeitarAparelho', 'aparelhosAprovados',
  'revogarAparelho', 'enderecoServidor', 'filaImpressao', 'reimprimir', 'marcarVisto', 'abrirGaveta', 'listarPessoas',
  'salvarPessoa', 'listarMesas', 'salvarMesa', 'listarImpressoras', 'salvarImpressora', 'removerImpressora', 'imprimirTeste',
  'categoriasCozinha', 'definirCategoriasCozinha', 'lerConfigLoja', 'salvarConfigLoja', 'listarClientes', 'salvarCliente', 'arquivarCliente', 'reativarCliente',
  'anonimizarCliente', 'exportarCliente', 'perfilCliente', 'devedores', 'buscarCep', 'localizarEndereco', 'abrirWhatsApp', 'imprimirComprovanteFiado',
  'listarFornecedores', 'salvarFornecedor', 'arquivarFornecedor', 'reativarFornecedor', 'perfilFornecedor', 'aPagarPorFornecedor',
  'abrirWhatsAppFornecedor', 'conferirNota', 'acharCodigoBarras', 'catalogo', 'fotoDoCatalogo', 'cadastrarDoCatalogo', 'lancarCompra', 'listarCompras', 'pagarConta', 'estornarCompra',
  'estornarPagamentoConta', 'metricasEstoque', 'listarRegrasLeveN', 'salvarRegraLeveN', 'daParaMontar',
  'listarBalancas', 'salvarBalanca', 'listarPedidos', 'mudarStatusPedido', 'avancarPedido', 'reimprimirPedido', 'reimprimirVia', 'salvarFluxoPedidos',
  'leitorCelular', 'recarregarLeitorCelular', 'financeiroPeriodo', 'financeiroAReceber', 'financeiroAPagar', 'financeiroPagos',
  'financeiroRecorrentes', 'quitarFinanceiro', 'estornarQuitacaoFinanceiro', 'estornarLancamentoFinanceiro', 'encerrarRecorrente',
  'categoriasFinanceiro', 'lancarFinanceiro', 'imprimirComprovanteAReceber', 'criarRecorrente',
  'relatorioPeriodo', 'relatorioVendas', 'relatorioPorProduto', 'relatorioFormas', 'relatorioFluxoDeCaixa', 'relatorioOperadores', 'relatorioMesas',
  'exportarPdfRelatorio', 'relatorioCentralDeCustos', 'relatorioDescontos', 'relatorioTaxas', 'definirTaxasMaquininha',
  'relatorioEstoqueParado', 'relatorioAjustes', 'relatorioConsumoInterno', 'relatorioDre',
  'minhaLoja', 'configurarMinhaLoja', 'qrsDasMesas', 'trocarQrsDasMesas', 'catalogoBalcao', 'definirVisibilidade', 'desempenhoBalcao',
  'categoriasDaLoja', 'organizarCategorias', 'renomearCategoria', 'apagarCategorias', 'galeria', 'fotoDoProduto', 'enviarFoto', 'removerFoto',
  'pedidosBalcaoAbertos', 'abrirCardapioBalcao', 'imprimirCartaz', 'imprimirQrsDasMesas', 'baixarCartaz',
  'tema', 'salvarTema', 'enviarLogo', 'enviarLogoCupom', 'variaveisDaPrevia',
  'nuvemEstado', 'conectarNuvem', 'conferirNuvem', 'sqlDaLojaOnline', 'prepararSite', 'definirEnderecoSite', 'visitasOnline',
  'desempenhoOnline', 'pedidosOnline', 'qrDoLink', 'abrirLinkExterno',
  'licencaEstado', 'ativarLicenca', 'conferirLicencaAgora', 'atualizacaoEstado', 'instalarAtualizacaoAgora', 'versaoDoPrograma',
] as const satisfies readonly (keyof ApiCaixa)[];

// falha na compilação se algum método da ApiCaixa ficar fora da lista
type Faltando = Exclude<keyof ApiCaixa, (typeof NOMES_API)[number]>;
const _todos: [Faltando] extends [never] ? true : Faltando = true;
void _todos;
