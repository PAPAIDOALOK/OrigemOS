import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import {
  avisoDoTema, ErroComando, VERSAO_SITE_ONLINE, variaveisDoTema, balcaoAberto, FUSO_DA_LOJA, nomeDaCategoria, daParaMontar, numeroDoCodigo, totalDoItem, periodoDaLoja, type PeriodoPadrao, lerNfe, linkWhatsApp, mensagemCobranca, numerosDoCliente, validarCombo, validarProdutoPorQuilo, exigirCodigoBalancaLivre, type Autor, type Contexto, type Pessoa, type Produto,
} from '@origem/core';
import {
  acharCodigo, listarCodigosEan, aPagarPorFornecedor, custosBaseDaLoja, listarBalancas, salvarBalanca, arquivarFornecedor, estornarCompra, estornarPagamentoConta, fornecedorPorCnpj, lancarCompra, listarCompras,
  listarFornecedores, notaJaLancadaEm, pagarConta, perfilFornecedor, reativarFornecedor, salvarFornecedor, buscarFornecedorPorId,
  anonimizarCliente, arquivarCliente, devedores, exportarCliente, listarClientes, reativarCliente, recebimentosDoCliente, salvarCliente,
  categoriasCozinha, comandasAbertas, comandasFechadasDaSessao, definirCategoriasCozinha, executarComando, executarComandoCaixa, lerComanda,
  lerConfigLoja, metricasEstoque, listarImpressoras, listarMesas, listarPessoas, produzir as produzirNoBanco, salvarConfigLoja, registrarContagem, registrarEntrada, registrarPerda, registrarVenda,
  avancarPedido as avancarPedidoNoBanco, pedidos as pedidosDoQuadro, salvarFluxoPedidos as salvarFluxoNoBanco,
  aPagar, aReceber, buscarClientePorId, categoriasDoFinanceiro, listarLancamentosFinanceiros, criarRecorrente, lancarFinanceiroPorCategoria, encerrarRecorrente, estornarLancamento, estornarQuitacao, movimentosFinanceiros, pagos, quitarFinanceiro, recorrentes,
  resumoDoPeriodo, removerImpressora, repo, salvarImpressora, salvarMesa, salvarPessoa, sessaoAberta, simularVenda, type SqlDriver,
  nomesDoRelatorio, periodoDoRelatorio, relatorioFormas, relatorioPorProduto, relatorioVendas, relatorioFluxoDeCaixa,
  relatorioOperadores, relatorioMesas, relatorioCentralDeCustos, relatorioDescontos, relatorioTaxas, definirTaxasMaquininha,
  relatorioEstoqueParado, relatorioAjustes, relatorioConsumoInterno, relatorioDre,
  catalogoDoDono, configDaMinhaLoja, configurarMinhaLoja as configurarNoBanco, definirVisibilidade as definirVisibilidadeNoBanco,
  desempenhoBalcao as desempenhoBalcaoNoBanco, categoriasDaLoja as categoriasNoBanco, organizarCategorias as organizarNoBanco,
  renomearCategoria as renomearNoBanco, apagarCategoria as apagarNoBanco, registrarFotoTrocada, pedidosBalcaoAbertos as pedidosBalcaoAbertosNoBanco, tokensDasMesas, trocarTokensMesas,
  configurarTema, temaDaLojaNoBanco,
  produtosDoCadastro, desempenhoOnline as desempenhoOnlineNoBanco, pedidosOnlineDaLoja,
} from '@origem/db';
import { ABRIR_GAVETA, marcarVisto, reimprimir, transporteRede, transporteWindows, type Transporte } from '@origem/impressao';
import {
  ESTADO_SYNC_DESLIGADO, MSG_BLOQUEADO, MSG_CAIXA_SO_HOJE, MSG_DATA_NO_FUTURO, MSG_PAGO_NO_FUTURO, MSG_RESTAURANDO, type ApiCaixa, type ConteudoFila, type EstadoLeitorCelular, type EstadoSync, type ItemFila,
  type EstadoNuvem, type ResultadoConferir,
} from '../shared/api';
import {
  aparelhosAprovados, aparelhosPendentes, aprovarAparelho, chaveEntrar, chaveGerente, criarLimitador, entrarComPin, MSG_ENTRE,
  MSG_GERENTE, pinDeGerente, rejeitarAparelho, revogarAparelho,
} from './acesso';
import type { Atualizador } from './atualizacao';
import { buscarCep, localizarEndereco } from './cep';
import { htmlCartaz, htmlQrsMesas, nomeDoPdfCartaz, nomeDoPdfQrsMesas, nomeDoPngCartaz, textoWifi } from './cartaz';
import {
  ehLoopback, ErroLeitor, LEITURA_REPETIDA_MS, msgJaLido, MSG_SEM_OPERADOR_LEITOR, MSG_SEM_REDE, urlDoLeitor, type ChaveLeitor,
  type LeituraFeita,
} from './leitorCelular';
import { arquivoDoLogo, historicoDeLogos, lerCupom, logoComoDataUrl, salvarCupom, salvarLogo } from './marca';
import { cadastrarDoCatalogo as cadastrarNoBanco, codigosNaLoja, MSG_FOTO_NAO_COPIADA } from './cadastroDoCatalogo';
import { donoDoCodigo, insumosDaFicha } from './donoDoCodigo';
import { bytesDaFotoDoCatalogo, fotoDoCatalogo as fotoDoCatalogoEmDisco, lerCatalogo } from './catalogo';
import { fotoComoDataUrl, removerFoto as removerArquivoFoto, salvarFoto, temFoto } from './fotos';
import { MSG_CHAVES_TROCADAS, type ConexaoNuvem } from './nuvem/credenciais';
import { tipoDoErro } from './nuvem/remoto';
import type { ControleLicenca } from './licenca';
import { htmlRelatorio, nomeDoPdf } from './relatorioPdf';
import { comandaComConta, jaEntrou, pedirConferencia } from './servidor';
import { enfileirarViaEntrega } from './viaEntrega';
import { SQL_LOJA_ONLINE } from './sql0009';

export type { ApiCaixa, EstadoSync } from '../shared/api';

/** A ponte do caixa mais o que só o main usa (fora do IPC). */
export interface ApiDoCaixa extends ApiCaixa {
  /**
   * Leitura do celular (servidor HTTPS do leitor): avança o pedido do código em nome do operador logado no caixa, com
   * origem 'caixa'. Sem operador, recusa (não inventa uma pessoa).
   */
  avancarPeloLeitor(codigo: string, comandoId: string): Promise<LeituraFeita>;
}

/** O servidor do leitor no celular, como o main o vê agora. */
export interface SituacaoLeitor {
  chave: ChaveLeitor;
  /** o IP da rede agora (`ipLocal()`; 127.0.0.1 = sem rede) */
  ip: string;
  /** a porta do servidor no ar; null enquanto sobe ou se falhou */
  porta: number | null;
  /** a mensagem da aba quando o servidor não subiu */
  erro: string | null;
}

/** Preço promocional que chega pela ponte: as mesmas regras (e mensagens) das telas. */
function validarPromocao(p: Produto): void {
  const promo = p.promocao;
  if (!promo) return;
  if (!Number.isInteger(promo.precoCentavos) || promo.precoCentavos <= 0) throw new Error('Preço promocional inválido');
  if (promo.precoCentavos >= p.precoCentavos) throw new Error('O preço promocional precisa ser menor que o normal');
  const inicio = Date.parse(promo.inicio);
  const fim = Date.parse(promo.fim);
  if (Number.isNaN(inicio) || Number.isNaN(fim)) throw new Error('Datas da promoção inválidas');
  if (!(inicio < fim)) throw new Error('O fim deve ser depois do início');
}

export interface OpcoesApi {
  /** comandas alteradas por um comando do caixa (o main avisa os celulares, a janela e roda a fila de impressão) */
  aoMudar?: (comandaIds: string[]) => void;
  /** algo entrou (ou voltou) na fila de impressão */
  aoImprimir?: () => void;
  /** endereço do servidor da loja para o garçom, ou null se ele não subiu */
  endereco?: () => string | null;
  /** aparelho revogado no caixa (o main derruba o WebSocket dele) */
  aoRevogar?: (aparelhoId: string) => void;
  /** transporte de cada impressora (padrão: `transportesDaLoja`); usado para abrir a gaveta */
  transportes?: (impressoraId: string) => Transporte | null;
  /** abre uma URL no navegador padrão (o main injeta `shell.openExternal`) */
  abrirExterno?: (url: string) => Promise<void>;
  /** `fetch` da consulta de CEP (padrão: o global) */
  fetch?: typeof fetch;
  /** servidor do leitor no celular (sem ele, a aba diz que o leitor não abriu) */
  leitor?: () => SituacaoLeitor;
  /** imprime o HTML em PDF A4 e salva onde o dono escolher (o main injeta `salvarRelatorioPdf`); o caminho ou null */
  salvarPdf?: (html: string, nomeSugerido: string) => Promise<string | null>;
  /** fotografa o HTML (A4) em PNG e salva onde o dono escolher (o main injeta); o caminho ou null */
  salvarPng?: (html: string, nomeSugerido: string) => Promise<string | null>;
  /** a pasta das fotos dos produtos (`userData/fotos`); sem ela, a Galeria diz que não dá para guardar */
  pastaFotos?: string;
  /** a pasta do catálogo Origem (`resources/catalogo`: catalogo.json e fotos/<código>.jpg); sem ela, o catálogo fica indisponível */
  pastaCatalogo?: string;
  /** a pasta dos logos da loja (`userData/marca`); sem ela, o tema fica sem logos e o envio diz que não dá para guardar */
  pastaMarca?: string;
  /** o tema foi salvo: o main avisa os celulares e o painel (que só ouvem quem já entrou) */
  aoTemaMudou?: () => void;
  /** o QR de um texto, como data URL (padrão: o pacote `qrcode`); os testes injetam um falso */
  qr?: (texto: string) => Promise<string>;
  /** a loja online: a ligação com a nuvem (as chaves ficam no main) e o estado dos laços */
  nuvem?: {
    conexao: ConexaoNuvem;
    estado(): EstadoNuvem;
    /** a nuvem acabou de ser conectada (o main publica e confere logo) */
    aoConectar?(): void;
    /** a pasta do site montado no build (`out/cardapio-online`), que "Preparar o site" copia */
    pastaSite?: string;
    /** a escolha de pasta do "Preparar o site" (o main abre o diálogo); null = desistiu */
    escolherPasta?(): Promise<string | null>;
  };
  /**
   * Fechar o caixa passa por aqui: o main puxa os pedidos online e tira a loja do ar antes de rodar `fechar` (sem ele,
   * fecha direto).
   */
  aoFecharCaixa?: <T>(fechar: () => T) => Promise<T>;
  /** a Minha loja mudou (ligar a loja online, horário) ou o caixa abriu ou fechou: o main manda o batimento na hora */
  aoMudarSituacaoOnline?: () => void;
  /**
   * A licença do caixa: bloqueada, recusa abrir o caixa, vender e lançar (receber e fechar seguem). Sem ela (testes
   * antigos), vender fica liberado e a tela de licença diz que ela não está disponível.
   */
  licenca?: Pick<ControleLicenca, 'resumo' | 'ativar' | 'conferir' | 'podeVender'>;
  /** a atualização automática (só existe no main de verdade; sem ela, o estado é sempre "nada") */
  atualizacao?: Pick<Atualizador, 'estado' | 'instalarAgora'>;
  /** a versão do programa (`app.getVersion()`) */
  versao?: string;
}

/** Nome da pasta que "Preparar o site" cria dentro da pasta escolhida. */
export const PASTA_DO_SITE = 'site-loja-online';
const MSG_SEM_NUVEM = 'Conecte à nuvem primeiro';
export const MSG_CONFIRA_O_BANCO = 'Confira o banco (passo 3) antes de preparar o site';
const MSG_ERRO_NUVEM: Record<ReturnType<typeof tipoDoErro>, string> = {
  sem_internet: 'Sem internet: os pedidos esperam na nuvem',
  sem_tabelas: 'Falta preparar o banco (passo 3)',
  chave_invalida: 'Chave inválida: confira o passo 2',
};

/** Nome da loja na mensagem de cobrança: a loja ainda não tem nome na configuração. */
const NOME_LOJA = 'Origem';

const diaCompleto = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

const fmtDataHora = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});
/** "03/12/26 12:00": o instante no relógio da loja (America/Sao_Paulo), para o comprovante */
const dataHoraDaLoja = (iso: string): string => fmtDataHora.format(new Date(iso)).replace(',', '');
/** "10/12/26" a partir de AAAA-MM-DD */
const diaCurto = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(2, 4)}`;

interface LinhaFila {
  id: string; papel: ItemFila['papel']; estado: ItemFila['estado']; visto: number; ja_impresso: number;
  tentativas: number; erro: string | null; impressora_id: string | null; criado_em: string; conteudo: Uint8Array;
}

function lerConteudo(bytes: Uint8Array): ConteudoFila | null {
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as ConteudoFila;
  } catch {
    return null;
  }
}

export function criarApi(
  db: SqlDriver,
  ctxBase: { lojaId: string; aparelho: string },
  lerEstadoSync: () => EstadoSync = () => ({ ...ESTADO_SYNC_DESLIGADO }),
  opcoes: OpcoesApi = {},
): ApiDoCaixa {
  // enquanto a reinstalação puxa os dados da nuvem, nada de gravar movimentos (a tela também desabilita)
  const liberado = (): void => {
    if (lerEstadoSync().restaurando) throw new Error(MSG_RESTAURANDO);
  };
  // licença bloqueada: nada novo entra (abrir caixa, venda, comanda nova, lançamento); receber e fechar seguem
  const podeVender = (): void => {
    if (opcoes.licenca && !opcoes.licenca.podeVender()) throw new Error(MSG_BLOQUEADO);
  };
  const licenca = (): NonNullable<OpcoesApi['licenca']> => {
    if (!opcoes.licenca) throw new Error('A licença não está disponível');
    return opcoes.licenca;
  };
  const ctx = (): Contexto => ({ ...ctxBase, agora: new Date().toISOString(), novoId: () => randomUUID() });
  // async: qualquer erro síncrono dos serviços vira Promise rejeitada com a mesma mensagem
  const { lojaId } = ctxBase;
  // operador do caixa: só na memória do main; trocar de operador = digitar outro PIN
  let operador: Pessoa | null = null;
  /** o último "Conferir" da nuvem nesta sessão (null: ainda não conferiu desde que o caixa abriu) */
  let conferido: ResultadoConferir | null = null;
  const limitador = criarLimitador();
  const operadorAtivo = (): Pessoa | undefined =>
    operador ? listarPessoas(db, lojaId).find((p) => p.id === operador!.id && p.ativo) : undefined;
  const autor = (gerentePin?: string): Autor => {
    const atual = operadorAtivo();
    if (!atual) throw new Error(MSG_ENTRE);
    const gerente = gerentePin === undefined ? null : pinDeGerente(db, lojaId, limitador, chaveGerente('caixa'), gerentePin);
    return { pessoa: atual, gerente, origem: 'caixa', aparelho: ctxBase.aparelho };
  };
  // data local (AAAA-MM-DD, America/Sao_Paulo) do mesmo relógio do contexto
  const hoje = (): string => diaCompleto.format(new Date(ctx().agora));
  const exigirOperador = (): void => {
    if (!operadorAtivo()) throw new Error(MSG_ENTRE);
  };
  /** o PIN tem de ser de um gerente (estornos e encerrar recorrente do Financeiro) */
  const autorGerente = (gerentePin: string): Autor => {
    const a = autor(gerentePin);
    if (!a.gerente) throw new Error(MSG_GERENTE);
    return a;
  };
  /** [de, ate) do período do Financeiro, no dia de São Paulo do relógio do main */
  const periodo = (p: PeriodoPadrao): { de: string; ate: string } => periodoDaLoja(p, hoje());
  // cadastros: só o operador gerente; enquanto a loja não tem gerente ativo, liberado (para criar o primeiro)
  const gerenteNoCaixa = (): void => {
    if (!listarPessoas(db, lojaId).some((p) => p.ativo && p.gerente)) return;
    if (!operadorAtivo()?.gerente) throw new Error(MSG_GERENTE);
  };
  // leitores (Kanban e celulares): o mesmo pedido lido de novo em até 3 s, de qualquer aparelho, é ignorado (o papel
  // passou duas vezes na frente do leitor, ou dois leitores leram juntos). O clique no quadro não passa por aqui.
  const lidosAgora = new Map<number, number>();
  const conferirLeitura = (numero: number): void => {
    const t = Date.parse(ctx().agora);
    for (const [k, em] of lidosAgora) if (t - em >= LEITURA_REPETIDA_MS || t < em) lidosAgora.delete(k);
    if (lidosAgora.has(numero)) throw new ErroLeitor(msgJaLido(numero));
  };
  const lida = (numero: number): void => { lidosAgora.set(numero, Date.parse(ctx().agora)); };

  /** a aba LEITOR NO CELULAR; `novo` troca o token (os celulares com o anterior recebem 401) */
  const estadoLeitor = async (novo: boolean): Promise<EstadoLeitorCelular> => {
    const l = opcoes.leitor?.();
    if (!l) return { estado: 'fora', erro: 'Não foi possível abrir o leitor no celular' };
    if (l.erro) return { estado: 'fora', erro: l.erro };
    if (l.porta === null) return { estado: 'abrindo' };
    // sem rede o QR levaria a 127.0.0.1, que o celular não alcança
    if (ehLoopback(l.ip)) return { estado: 'fora', erro: MSG_SEM_REDE };
    const base = `https://${l.ip}:${l.porta}`;
    let token = novo ? null : l.chave.tokenAtual();
    if (!token) {
      // caixa reaberto com um QR já em uso: não troca sozinho (desligaria os celulares); a aba oferece recarregar
      if (!novo && l.chave.temChave()) return { estado: 'sem_qr' };
      token = l.chave.gerar();
    }
    const url = urlDoLeitor(base, token);
    return { estado: 'pronto', url, qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 256 }) };
  };
  const gerarQr = opcoes.qr ?? ((texto: string) => QRCode.toDataURL(texto, { margin: 1, width: 512 }));
  /** o endereço do servidor da loja, ou recusa (sem ele os QRs não levam a lugar nenhum) */
  const enderecoNoAr = (): string => {
    const e = opcoes.endereco?.() ?? null;
    if (!e) throw new Error('Servidor da loja não está no ar');
    return e;
  };
  /** grava o último endereço impresso (a aba Balcão avisa quando o do caixa muda) */
  const gravarEnderecoImpresso = (endereco: string): void => {
    configurarNoBanco(db, { configId: randomUUID(), parcial: { enderecoImpresso: endereco } }, autor(), ctx());
  };
  const cartazDaLoja = async (): Promise<{ html: string; endereco: string }> => {
    const endereco = enderecoNoAr();
    const { balcao } = configDaMinhaLoja(db, lojaId);
    return {
      endereco,
      html: htmlCartaz({
        titulo: balcao.cartaz.titulo, subtitulo: balcao.cartaz.subtitulo, qrBalcao: await gerarQr(`${endereco}/cardapio/`),
        qrWifi: balcao.wifi ? await gerarQr(textoWifi(balcao.wifi.rede, balcao.wifi.senha)) : null, rede: balcao.wifi?.rede ?? null,
      }),
    };
  };
  /** as mesas ativas, por número, com o QR do cardápio de cada uma (`?m=<token>`) */
  const qrsDeMesas = async (endereco: string): Promise<{ mesaId: string; nome: string; url: string; qrDataUrl: string }[]> => {
    const tokens = tokensDasMesas(db, lojaId, ctx());
    const mesas = listarMesas(db, lojaId).filter((m) => m.ativo && tokens.has(m.id)).sort((a, b) => a.numero - b.numero);
    return Promise.all(mesas.map(async (m) => {
      const url = `${endereco}/cardapio/?m=${encodeURIComponent(tokens.get(m.id)!)}`;
      return { mesaId: m.id, nome: `Mesa ${m.numero}`, url, qrDataUrl: await gerarQr(url) };
    }));
  };
  return {
    async listarInsumos() { return repo.listarInsumos(db, lojaId); },
    async salvarInsumo(i) { repo.salvarInsumo(db, { ...i, lojaId }); },
    async listarProdutos() { return repo.listarProdutos(db, lojaId); },
    async salvarProduto(p) {
      gerenteNoCaixa();
      // só valida o que mudou: um combo ou uma promoção ruim que veio da nuvem não trava salvar outro campo
      const antes = repo.buscarProduto(db, lojaId, p.id);
      const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
      if (p.combo && !igual(p.combo, antes?.combo)) validarCombo(p, new Map(repo.listarProdutos(db, lojaId).map((x) => [x.id, x])));
      // o preço conta: o motor cobra qualquer promoção dentro da janela, então baixar o preço abaixo dela é recusado
      if (p.promocao && (!igual(p.promocao, antes?.promocao) || p.precoCentavos !== antes?.precoCentavos)) validarPromocao(p);
      // por quilo não é combo nem combinação (confere quando um dos três muda)
      if (p.ficha.porQuilo && !(igual(p.ficha.porQuilo, antes?.ficha.porQuilo) && igual(p.combo, antes?.combo)
        && igual(p.ficha.combinacao, antes?.ficha.combinacao))) validarProdutoPorQuilo(p);
      // por quilo: o código da balança é único entre os por quilo ativos. Confere só quando o código ou o ativo muda,
      // para um repetido que veio da nuvem não travar salvar outro campo do produto
      if (p.ficha.porQuilo && p.ativo && !(antes?.ativo && igual(p.ficha.porQuilo.codigoBalanca, antes.ficha.porQuilo?.codigoBalanca))) {
        exigirCodigoBalancaLivre({ ...p, lojaId }, repo.listarProdutos(db, lojaId));
      }
      // código de barras repetido: confere só quando o código muda ou o produto volta a ficar ativo (um repetido da nuvem não trava outro campo)
      // o código sem espaços nas pontas; em branco vale como sem código
      const codigo = p.codigo?.trim() || null;
      if (codigo && p.ativo && !(antes?.ativo && antes.codigo === codigo)) {
        const dono = donoDoCodigo(repo.listarProdutos(db, lojaId), listarCodigosEan(db, lojaId), codigo, p.id, insumosDaFicha(p));
        if (dono) throw new ErroComando(`Esse código já é de ${dono.nome}`);
      }
      repo.salvarProduto(db, { ...p, codigo, lojaId });
    },
    async buscarProduto(id) { return repo.buscarProduto(db, lojaId, id); },
    async saldos(ids) { return [...repo.saldos(db, lojaId, ids).values()]; },
    async listarMovimentos(f = {}) { return repo.listarMovimentos(db, { ...f, lojaId }); },
    async registrarVenda(v) { liberado(); podeVender(); return registrarVenda(db, v, ctx()); },
    async simularVenda(v) { return simularVenda(db, v, ctx()); },
    async registrarEntrada(e) { liberado(); return registrarEntrada(db, e, ctx()); },
    async registrarPerda(p) { liberado(); return registrarPerda(db, p, ctx()); },
    async registrarContagem(itens) { liberado(); return registrarContagem(db, itens, ctx()); },
    async produzir(p) { liberado(); exigirOperador(); return produzirNoBanco(db, p, ctx()); },
    async custosBase() { return Object.fromEntries(custosBaseDaLoja(db, lojaId)); },
    async estadoSync() { return lerEstadoSync(); },
    async metricasEstoque(de, ate) { exigirOperador(); return metricasEstoque(db, lojaId, de, ate); },

    async entrarOperador(pin, opcoes) {
      const pessoa = entrarComPin(db, lojaId, limitador, chaveEntrar('caixa'), pin);
      if (opcoes?.exigirGerente && !pessoa.gerente) throw new Error('Este PIN não é de gerente');
      operador = pessoa;
      return operador;
    },
    async operadorAtual() { return operador; },
    async executarComando(cmd, gerentePin, comandoId) {
      liberado();
      // a repetição de um comando que já entrou antes do bloqueio passa
      if (!jaEntrou(db, lojaId, cmd)) podeVender();
      const r = executarComando(db, cmd, autor(gerentePin), ctx(), comandoId);
      if (r.comandasAlteradas.length > 0) opcoes.aoMudar?.(r.comandasAlteradas);
      return r;
    },
    async executarComandoCaixa(cmd, comandoId, gerentePin) {
      liberado();
      if (cmd.tipo === 'abrir_caixa') podeVender();
      const a = autor(gerentePin);
      const executar = () => executarComandoCaixa(db, cmd, a, ctx(), comandoId);
      // fechar o caixa: antes tira a loja do ar e puxa os pedidos online
      const r = cmd.tipo === 'fechar_caixa' && opcoes.aoFecharCaixa && sessaoAberta(db, lojaId) ? await opcoes.aoFecharCaixa(executar) : executar();
      // abriu ou fechou: a loja online entra ou sai do ar sem esperar o próximo batimento
      if (cmd.tipo === 'abrir_caixa' || cmd.tipo === 'fechar_caixa') opcoes.aoMudarSituacaoOnline?.();
      return r;
    },
    async comandasAbertas() { return comandasAbertas(db, lojaId); },
    async comandasFechadasDaSessao() {
      const s = sessaoAberta(db, lojaId);
      return s ? comandasFechadasDaSessao(db, lojaId, s.sessaoId) : [];
    },
    async lerComanda(id) { return lerComanda(db, lojaId, id); },
    async contaDe(id) { return comandaComConta(db, lojaId, id).conta; },
    async sessaoAberta() { return sessaoAberta(db, lojaId); },
    async pedirConferencia(id) {
      // com operador (e fora da restauração) fica gravado que a comanda pediu a conta
      const atual = lerEstadoSync().restaurando ? undefined : operadorAtivo();
      const gravou = pedirConferencia(db, lojaId, id, new Date().toISOString(),
        atual ? { pessoaId: atual.id, aparelho: ctxBase.aparelho } : undefined);
      // aoMudar já roda a fila de impressão
      if (gravou) opcoes.aoMudar?.([id]);
      else opcoes.aoImprimir?.();
    },

    async aparelhosPendentes() { return aparelhosPendentes(db, lojaId); },
    async aprovarAparelho(id, nome) { gerenteNoCaixa(); aprovarAparelho(db, lojaId, id, nome); },
    async rejeitarAparelho(id) { gerenteNoCaixa(); rejeitarAparelho(db, lojaId, id); },
    async aparelhosAprovados() { return aparelhosAprovados(db, lojaId); },
    async revogarAparelho(id) {
      gerenteNoCaixa();
      revogarAparelho(db, lojaId, id);
      opcoes.aoRevogar?.(id);
    },
    async enderecoServidor() {
      const endereco = opcoes.endereco?.() ?? null;
      if (!endereco) throw new Error('Servidor da loja não está no ar');
      return { endereco, qrDataUrl: await QRCode.toDataURL(endereco, { margin: 1, width: 256 }) };
    },
    async filaImpressao() {
      return db.all<LinhaFila>(
        `SELECT id, papel, estado, visto, ja_impresso, tentativas, erro, impressora_id, criado_em, conteudo
         FROM fila_impressao WHERE loja_id = ? ORDER BY criado_em DESC, rowid DESC LIMIT 200`, [lojaId],
      ).map((l) => ({
        id: l.id, papel: l.papel, estado: l.estado, visto: l.visto === 1, jaImpresso: l.ja_impresso === 1,
        tentativas: l.tentativas, erro: l.erro, impressoraId: l.impressora_id, criadoEm: l.criado_em, conteudo: lerConteudo(l.conteudo),
      }));
    },
    async reimprimir(id) {
      reimprimir(db, id);
      opcoes.aoImprimir?.();
    },
    async marcarVisto(id) { marcarVisto(db, id); },
    async abrirGaveta() {
      autor(); // só com operador
      const impressora = listarImpressoras(db, lojaId).find((i) => i.papel === 'caixa' && i.gaveta);
      const transporte = impressora ? (opcoes.transportes ?? transportesDaLoja(db, lojaId))(impressora.id) : null;
      if (!transporte) throw new Error('Nenhuma impressora do caixa com gaveta');
      await transporte.enviar(Uint8Array.from(ABRIR_GAVETA));
    },

    async listarPessoas() { return listarPessoas(db, lojaId); },
    async salvarPessoa(p, pin) { gerenteNoCaixa(); salvarPessoa(db, { ...p, lojaId }, pin); },
    async listarMesas() { return listarMesas(db, lojaId); },
    async salvarMesa(m) { gerenteNoCaixa(); salvarMesa(db, { ...m, lojaId }); },
    async listarImpressoras() { return listarImpressoras(db, lojaId); },
    async salvarImpressora(i) { gerenteNoCaixa(); salvarImpressora(db, { ...i, lojaId }); },
    async removerImpressora(id) { gerenteNoCaixa(); removerImpressora(db, lojaId, id); },
    async imprimirTeste(impressoraId) {
      const i = listarImpressoras(db, lojaId).find((x) => x.id === impressoraId);
      if (!i) throw new Error('Impressora não encontrada');
      const agora = new Date().toISOString();
      const teste: ConteudoFila = {
        tipo: 'pedido', comanda: 'TESTE', garcom: i.nome, hora: agora,
        itens: [{ produto: 'Teste de impressão', quantidade: 1, escolhas: [], observacao: '' }],
      };
      db.run(
        "INSERT INTO fila_impressao (id, loja_id, papel, impressora_id, conteudo, itens, criado_em) VALUES (?, ?, ?, ?, ?, '[]', ?)",
        [randomUUID(), lojaId, i.papel, i.id, new TextEncoder().encode(JSON.stringify(teste)), agora],
      );
      opcoes.aoImprimir?.();
    },
    async categoriasCozinha() { return categoriasCozinha(db, lojaId); },
    async definirCategoriasCozinha(categorias) { gerenteNoCaixa(); definirCategoriasCozinha(db, lojaId, categorias); },
    async lerConfigLoja() { return lerConfigLoja(db, lojaId); },
    async salvarConfigLoja(mudancas) {
      gerenteNoCaixa();
      const { descontoMaximoPercentual, atacado, atacadoParaTodos } = { ...lerConfigLoja(db, lojaId), ...mudancas };
      // o que não veio fica como está gravado, sem validar de novo (um valor ruim da nuvem não trava outro ajuste)
      salvarConfigLoja(db, { lojaId, descontoMaximoPercentual, atacado, atacadoParaTodos, atualizadoEm: new Date().toISOString() },
        { desconto: mudancas.descontoMaximoPercentual === undefined, atacado: mudancas.atacado === undefined });
    },

    async listarRegrasLeveN() { return repo.listarRegrasLeveN(db, lojaId); },
    async salvarRegraLeveN(r) {
      gerenteNoCaixa();
      if (r.acompanha) {
        const junto = repo.buscarProduto(db, lojaId, r.acompanha.produtoId);
        if (!junto) throw new Error('Produto não encontrado');
        if (junto.combo || junto.ficha.combinacao || junto.ficha.grupos.length > 0) throw new Error('O que vai junto não pode ter escolhas nem ser combo');
        // o acompanha baixa os fixos × quantidade (sem peso): por quilo sairia 1 kg por grupo
        if (junto.ficha.porQuilo) throw new Error('O que vai junto não pode ser vendido por peso');
      }
      repo.salvarRegraLeveN(db, { ...r, lojaId });
    },
    async daParaMontar(produtoId) {
      const combo = repo.buscarProduto(db, lojaId, produtoId);
      if (!combo) throw new Error('Produto não encontrado');
      if (!combo.combo) throw new Error('Produto não é combo');
      const produtos = new Map(repo.listarProdutos(db, lojaId).map((p) => [p.id, p]));
      const insumos = new Map(repo.listarInsumos(db, lojaId).map((i) => [i.id, i]));
      const n = daParaMontar(combo.combo, produtos, insumos, repo.saldos(db, lojaId));
      return Number.isFinite(n) ? n : null;
    },

    async listarClientes(o) { exigirOperador(); return listarClientes(db, lojaId, o); },
    async salvarCliente(c) { exigirOperador(); salvarCliente(db, { ...c, lojaId }); },
    async arquivarCliente(id) { exigirOperador(); arquivarCliente(db, lojaId, id, new Date().toISOString()); },
    async reativarCliente(id) { exigirOperador(); reativarCliente(db, lojaId, id, new Date().toISOString()); },
    async anonimizarCliente(id) {
      // irreversível: sempre o operador gerente (não vale o "sem gerente ainda, liberado" dos cadastros)
      if (!operadorAtivo()?.gerente) throw new Error(MSG_GERENTE);
      anonimizarCliente(db, lojaId, id, new Date().toISOString());
    },
    async exportarCliente(id) { exigirOperador(); return JSON.stringify(exportarCliente(db, lojaId, id), null, 2); },
    async perfilCliente(id) {
      exigirOperador();
      const { cliente, compras, fiado, aReceber: doFinanceiro } = exportarCliente(db, lojaId, id);
      return {
        cliente, compras, numeros: numerosDoCliente(compras),
        fiado: {
          devidoCentavos: fiado.devidoCentavos, recebidoCentavos: fiado.recebidoCentavos, comprasAPrazo: fiado.comprasAPrazo,
          recebimentos: recebimentosDoCliente(db, lojaId, id),
        },
        aReceber: doFinanceiro,
      };
    },
    async devedores() { exigirOperador(); return devedores(db, lojaId); },
    async buscarCep(cep) { return buscarCep(cep, opcoes.fetch); },
    async localizarEndereco(texto) { exigirOperador(); return localizarEndereco(texto, opcoes.fetch); },
    async abrirWhatsApp(clienteId) {
      exigirOperador();
      const { cliente, fiado } = exportarCliente(db, lojaId, clienteId);
      if (!cliente.telefone) throw new Error('Este cliente não tem telefone');
      if (fiado.devidoCentavos <= 0) throw new Error('Este cliente não tem nada em aberto');
      if (!opcoes.abrirExterno) throw new Error('Não foi possível abrir o WhatsApp');
      await opcoes.abrirExterno(linkWhatsApp(cliente.telefone, mensagemCobranca(cliente, fiado.devidoCentavos, NOME_LOJA)));
    },
    async imprimirComprovanteFiado(clienteId) {
      exigirOperador();
      const { cliente, fiado } = exportarCliente(db, lojaId, clienteId);
      // só o que ainda está em aberto e os recebimentos desde a compra em aberto mais antiga (o passado quitado fica de fora)
      const abertas = fiado.comprasAPrazo.filter((c) => c.quitadoCentavos < c.valorCentavos);
      const desde = abertas[0]?.em;
      const comprovante: ConteudoFila = {
        tipo: 'comprovante_fiado', cliente: cliente.nome, devidoCentavos: fiado.devidoCentavos,
        compras: abertas.map((c) => ({ comandaId: c.comandaId, em: c.em, valorCentavos: c.valorCentavos, quitadoCentavos: c.quitadoCentavos })),
        recebimentos: desde === undefined ? [] : fiado.recebimentos
          .filter((r) => r.em >= desde).map((r) => ({ em: r.em, valorCentavos: r.valorCentavos, forma: r.forma })),
      };
      db.run(
        "INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, ?, 'caixa', ?, '[]', ?)",
        [randomUUID(), lojaId, new TextEncoder().encode(JSON.stringify(comprovante)), new Date().toISOString()],
      );
      opcoes.aoImprimir?.();
    },

    async listarBalancas(o) { return listarBalancas(db, lojaId, o); },
    async salvarBalanca(b) { gerenteNoCaixa(); salvarBalanca(db, { ...b, lojaId }); },

    async listarPedidos() {
      // finalizados e cancelados só do dia da loja (America/Sao_Paulo, UTC-3 o ano todo desde 2019), no relógio do main
      return pedidosDoQuadro(db, lojaId, { desde: new Date(`${hoje()}T00:00:00-03:00`).toISOString() });
    },
    async mudarStatusPedido({ comandaId, loteId, status, comandoId }) {
      liberado();
      const r = executarComando(db, { tipo: 'mudar_status_pedido', comandaId, loteId, status }, autor(), ctx(), comandoId);
      if (r.comandasAlteradas.length > 0) opcoes.aoMudar?.(r.comandasAlteradas);
    },
    async avancarPedido({ numero, loteId, comandoId, leitura }) {
      liberado();
      let alvo: number | string;
      if (loteId !== undefined) alvo = loteId;
      else {
        const n = typeof numero === 'string' ? numeroDoCodigo(numero) : numero;
        if (n === null || n === undefined) throw new Error(`Pedido ${numero ?? ''} não encontrado`);
        alvo = n;
      }
      const quem = autor();
      if (leitura && typeof alvo === 'number') conferirLeitura(alvo);
      const a = avancarPedidoNoBanco(db, lojaId, alvo, quem, ctx(), comandoId);
      if (leitura) lida(a.pedido.numero);
      if (!a.jaExecutado) opcoes.aoMudar?.([a.pedido.comandaId]);
      return a;
    },
    async reimprimirPedido(loteId) {
      liberado();
      exigirOperador();
      // o papel da cozinha do pedido é a linha da fila com o id do lote
      if (!db.get("SELECT 1 FROM fila_impressao WHERE loja_id = ? AND id = ? AND papel = 'cozinha'", [lojaId, loteId])) {
        throw new Error('Papel do pedido não encontrado');
      }
      reimprimir(db, loteId);
      opcoes.aoImprimir?.();
    },
    async reimprimirVia(comandaId) {
      liberado();
      exigirOperador();
      enfileirarViaEntrega(db, lojaId, comandaId, new Date().toISOString());
      opcoes.aoImprimir?.();
    },
    async salvarFluxoPedidos(fluxo) { gerenteNoCaixa(); salvarFluxoNoBanco(db, lojaId, fluxo, new Date().toISOString()); },
    async avancarPeloLeitor(codigo, comandoId) {
      if (lerEstadoSync().restaurando) throw new ErroLeitor(MSG_RESTAURANDO);
      const pessoa = operadorAtivo();
      if (!pessoa) throw new ErroLeitor(MSG_SEM_OPERADOR_LEITOR);
      const n = numeroDoCodigo(codigo);
      if (n === null) throw new ErroLeitor(`Pedido ${codigo} não encontrado`);
      conferirLeitura(n);
      const quem: Autor = { pessoa, gerente: null, origem: 'caixa', aparelho: ctxBase.aparelho };
      const a = avancarPedidoNoBanco(db, lojaId, n, quem, ctx(), comandoId);
      lida(a.pedido.numero);
      if (!a.jaExecutado) opcoes.aoMudar?.([a.pedido.comandaId]);
      return { numero: a.pedido.numero, de: a.de, para: a.para };
    },
    async leitorCelular() { exigirOperador(); return estadoLeitor(false); },
    async recarregarLeitorCelular() { exigirOperador(); return estadoLeitor(true); },

    async listarFornecedores(o) { exigirOperador(); return listarFornecedores(db, lojaId, o); },
    async salvarFornecedor(f) { exigirOperador(); salvarFornecedor(db, { ...f, lojaId }); },
    async arquivarFornecedor(id) { exigirOperador(); arquivarFornecedor(db, lojaId, id, ctx().agora); },
    async reativarFornecedor(id) { exigirOperador(); reativarFornecedor(db, lojaId, id, ctx().agora); },
    async perfilFornecedor(id) { exigirOperador(); return perfilFornecedor(db, lojaId, id, hoje()); },
    async aPagarPorFornecedor() { exigirOperador(); return aPagarPorFornecedor(db, lojaId, hoje()); },
    async abrirWhatsAppFornecedor(id) {
      exigirOperador();
      const f = buscarFornecedorPorId(db, lojaId, id);
      if (!f) throw new Error('Fornecedor não encontrado');
      const numero = f.celular || f.telefone;
      if (!numero) throw new Error('Fornecedor sem telefone');
      if (!opcoes.abrirExterno) throw new Error('Não foi possível abrir o WhatsApp');
      await opcoes.abrirExterno(linkWhatsApp(numero, '').replace(/\?text=$/, ''));
    },
    async conferirNota(xml) {
      exigirOperador();
      const nota = lerNfe(xml);
      const fornecedor = fornecedorPorCnpj(db, lojaId, nota.emitente.cnpj) ?? null;
      const ligacoes = nota.itens.map((item) =>
        (item.ean === null ? undefined : acharCodigo(db, lojaId, 'ean', item.ean))
        ?? (nota.emitente.cnpj === '' ? undefined : acharCodigo(db, lojaId, 'fornecedor', `${nota.emitente.cnpj}:${item.codigo}`)) ?? null);
      return { nota, fornecedor, ligacoes, jaLancadaEm: notaJaLancadaEm(db, lojaId, nota.chave) };
    },
    async acharCodigoBarras(codigo) { exigirOperador(); return acharCodigo(db, lojaId, 'ean', codigo) ?? null; },
    async catalogo() {
      exigirOperador();
      const arquivo = opcoes.pastaCatalogo === undefined ? null : lerCatalogo(opcoes.pastaCatalogo);
      if (arquivo === null) return null;
      // "já na loja": o código de produto ativo e os de embalagem de insumo usado por produto ativo (desativado não conta)
      return { produtos: arquivo.produtos, naLoja: codigosNaLoja(db, lojaId, listarCodigosEan(db, lojaId)) };
    },
    async fotoDoCatalogo(codigo) {
      exigirOperador();
      return opcoes.pastaCatalogo === undefined ? null : fotoDoCatalogoEmDisco(opcoes.pastaCatalogo, codigo);
    },
    async cadastrarDoCatalogo(c, codigoFoto) {
      liberado();
      gerenteNoCaixa();
      const quem = autor();
      cadastrarNoBanco(db, lojaId, c, ctx());
      // a foto vem depois do commit: se falhar, o cadastro fica
      if (codigoFoto === null) return { aviso: null };
      try {
        if (opcoes.pastaFotos === undefined || opcoes.pastaCatalogo === undefined) throw new Error('sem pasta');
        const bytes = bytesDaFotoDoCatalogo(opcoes.pastaCatalogo, codigoFoto);
        if (bytes === null) return { aviso: null };
        salvarFoto(opcoes.pastaFotos, c.produto.id, bytes);
        registrarFotoTrocada(db, { fotoId: randomUUID(), produtoId: c.produto.id, removida: false }, quem, ctx());
        return { aviso: null };
      } catch {
        return { aviso: MSG_FOTO_NAO_COPIADA };
      }
    },
    async lancarCompra(l) {
      liberado();
      const { compra, avisos } = lancarCompra(db, l, autor(), ctx());
      return { compra, avisos };
    },
    async listarCompras() { exigirOperador(); return listarCompras(db, lojaId); },
    async pagarConta(p) { liberado(); pagarConta(db, p, autor(), ctx()); },
    async estornarCompra(compraId, motivo, gerentePin) { liberado(); return estornarCompra(db, compraId, motivo, autor(gerentePin), ctx()); },
    async estornarPagamentoConta(pagamentoId, motivo, gerentePin) {
      liberado();
      estornarPagamentoConta(db, pagamentoId, motivo, autor(gerentePin), ctx());
    },

    async financeiroPeriodo(p) {
      exigirOperador();
      const { de, ate } = periodo(p);
      return { de, ate, resumo: resumoDoPeriodo(db, lojaId, de, ate), movimentos: movimentosFinanceiros(db, lojaId, de, ate) };
    },
    async financeiroAReceber() { exigirOperador(); return aReceber(db, lojaId, hoje()); },
    async financeiroAPagar() { exigirOperador(); return aPagar(db, lojaId, hoje()); },
    async financeiroPagos(p) {
      exigirOperador();
      const { de, ate } = periodo(p);
      return pagos(db, lojaId, de, ate);
    },
    async financeiroRecorrentes() { exigirOperador(); return recorrentes(db, lojaId, hoje()); },
    async quitarFinanceiro(q) {
      liberado();
      const a = autor();
      if (typeof q.em === 'string' && q.em > hoje()) throw new Error(MSG_DATA_NO_FUTURO);
      quitarFinanceiro(db, q, a, ctx());
    },
    async estornarQuitacaoFinanceiro(quitacaoId, motivo, gerentePin) {
      liberado();
      estornarQuitacao(db, quitacaoId, motivo, autorGerente(gerentePin), ctx());
    },
    async estornarLancamentoFinanceiro(lancamentoId, motivo, gerentePin) {
      liberado();
      estornarLancamento(db, lancamentoId, motivo, autorGerente(gerentePin), ctx());
    },
    async encerrarRecorrente(recorrenteId, gerentePin) {
      liberado();
      encerrarRecorrente(db, recorrenteId, hoje(), autorGerente(gerentePin), ctx());
    },
    async categoriasFinanceiro() { exigirOperador(); return categoriasDoFinanceiro(db, lojaId); },
    async lancarFinanceiro(l) {
      liberado();
      const a = autor();
      if (l.natureza === 'pago' && typeof l.pagoEm === 'string' && l.pagoEm > hoje()) throw new Error(MSG_PAGO_NO_FUTURO);
      if (l.natureza === 'pago' && l.forma === 'dinheiro_caixa' && l.pagoEm !== hoje()) throw new Error(MSG_CAIXA_SO_HOJE);
      const { lancamentos, avisos } = lancarFinanceiroPorCategoria(db, l, a, ctx());
      return { lancamentos, avisos };
    },
    async imprimirComprovanteAReceber(lancamentoId, duasVias) {
      exigirOperador();
      const l = listarLancamentosFinanceiros(db, lojaId).find((x) => x.lancamentoId === lancamentoId && x.natureza === 'a_receber');
      if (!l) throw new Error('Lançamento não encontrado');
      const cliente = l.clienteId ? buscarClientePorId(db, lojaId, l.clienteId)?.nome ?? null : null;
      const comprovante: ConteudoFila = {
        tipo: 'comprovante_a_receber', emitidoEm: dataHoraDaLoja(l.criadoEm), cliente,
        itens: l.itens.map((i) => ({ quantidade: i.quantidade, descricao: i.descricao, totalCentavos: totalDoItem(i) })),
        totalCentavos: l.totalCentavos,
        parcelas: l.parcelas.map((p) => ({ numero: p.numero, vencimento: diaCurto(p.vencimento), valorCentavos: p.valorCentavos })),
        observacao: l.observacao, duasVias,
      };
      db.run(
        "INSERT INTO fila_impressao (id, loja_id, papel, conteudo, itens, criado_em) VALUES (?, ?, 'caixa', ?, '[]', ?)",
        [randomUUID(), lojaId, new TextEncoder().encode(JSON.stringify(comprovante)), new Date().toISOString()],
      );
      opcoes.aoImprimir?.();
    },
    async criarRecorrente(r) { liberado(); criarRecorrente(db, r, autor(), ctx()); },

    // relatórios: o período no relógio do main e no dia da loja (como o Financeiro)
    async relatorioPeriodo(p) { exigirOperador(); return periodoDoRelatorio(db, lojaId, p, ctx().agora); },
    async relatorioVendas(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioVendas(db, lojaId, de, ate);
    },
    async relatorioPorProduto(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioPorProduto(db, lojaId, de, ate);
    },
    async relatorioFormas(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return { ...relatorioFormas(db, lojaId, de, ate), nomes: nomesDoRelatorio(db, lojaId) };
    },
    async relatorioFluxoDeCaixa(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioFluxoDeCaixa(db, lojaId, de, ate);
    },
    async relatorioOperadores(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return { ...relatorioOperadores(db, lojaId, de, ate), nomes: nomesDoRelatorio(db, lojaId) };
    },
    async relatorioMesas(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioMesas(db, lojaId, de, ate);
    },
    async relatorioCentralDeCustos(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioCentralDeCustos(db, lojaId, de, ate);
    },
    async relatorioDescontos(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      const { vendas, resumo, nomes } = relatorioVendas(db, lojaId, de, ate);
      return {
        ...relatorioDescontos(db, lojaId, de, ate), vendidoCentavos: resumo.vendidoCentavos,
        numeros: Object.fromEntries(vendas.map((v) => [v.comandaId, v.numero])), nomes,
      };
    },
    async relatorioTaxas(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioTaxas(db, lojaId, de, ate);
    },
    async definirTaxasMaquininha(t, gerentePin) {
      liberado();
      // a definição vale de hoje (dia da loja) em diante
      return definirTaxasMaquininha(db, { definicaoId: t.definicaoId, percentuais: t.percentuais, desde: hoje() }, autorGerente(gerentePin), ctx())
        .definicao;
    },
    async relatorioEstoqueParado(p) {
      exigirOperador();
      const agora = ctx().agora;
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, agora);
      return relatorioEstoqueParado(db, lojaId, de, ate, agora);
    },
    async relatorioAjustes(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioAjustes(db, lojaId, de, ate);
    },
    async relatorioConsumoInterno(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return { ...relatorioConsumoInterno(db, lojaId, de, ate), nomes: nomesDoRelatorio(db, lojaId) };
    },
    async relatorioDre(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return relatorioDre(db, lojaId, de, ate);
    },
    async exportarPdfRelatorio(r) {
      exigirOperador();
      if (!opcoes.salvarPdf) throw new Error('Não foi possível gerar o PDF');
      return opcoes.salvarPdf(htmlRelatorio(r), nomeDoPdf(r));
    },

    // minha loja › balcão: o operador vê e muda o que não é Wi-Fi, horário nem aceitar pedidos (esses pedem o gerente)
    async minhaLoja() {
      exigirOperador();
      const config = configDaMinhaLoja(db, lojaId);
      const endereco = opcoes.endereco?.() ?? null;
      const urlBalcao = endereco ? `${endereco}/cardapio/` : null;
      const wifi = config.balcao.wifi;
      return {
        config, status: balcaoAberto(config.balcao.horario, ctx().agora, FUSO_DA_LOJA), endereco, urlBalcao,
        qrBalcao: urlBalcao ? await gerarQr(urlBalcao) : null,
        qrWifi: wifi ? await gerarQr(textoWifi(wifi.rede, wifi.senha)) : null,
        enderecoMudou: endereco !== null && config.enderecoImpresso !== '' && config.enderecoImpresso !== endereco,
      };
    },
    async configurarMinhaLoja(c, gerentePin) {
      liberado();
      const config = configurarNoBanco(db, c, autor(gerentePin), ctx()).config;
      // ligar ou desligar a loja online (ou mudar o horário) vale para o site já
      opcoes.aoMudarSituacaoOnline?.();
      return config;
    },
    async qrsDasMesas() { exigirOperador(); return qrsDeMesas(enderecoNoAr()); },
    async trocarQrsDasMesas(trocaId, gerentePin) {
      liberado();
      trocarTokensMesas(db, { trocaId }, autorGerente(gerentePin), ctx());
    },
    async catalogoBalcao() {
      exigirOperador();
      const pasta = opcoes.pastaFotos;
      return catalogoDoDono(db, lojaId).map((i) => ({ ...i, temFoto: pasta !== undefined && temFoto(pasta, i.produtoId) }));
    },
    async definirVisibilidade(v) {
      liberado();
      definirVisibilidadeNoBanco(db, v, autor(), ctx());
    },
    async desempenhoBalcao(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return desempenhoBalcaoNoBanco(db, lojaId, de, ate);
    },
    async categoriasDaLoja() {
      exigirOperador();
      const { departamentos, vazias } = categoriasNoBanco(db, lojaId);
      const produtos = produtosDoCadastro(db, lojaId).map((p) => ({ nome: p.nome, categoria: nomeDaCategoria(p.categoria) }));
      return { departamentos, vazias, produtos };
    },
    async organizarCategorias(o) {
      liberado();
      organizarNoBanco(db, o, autor(), ctx());
    },
    async renomearCategoria(r) {
      liberado();
      return renomearNoBanco(db, r, autor(), ctx()).produtos;
    },
    async apagarCategorias(a, gerentePin) {
      liberado();
      const quem = autorGerente(gerentePin);
      db.transaction(() => {
        a.categorias.forEach((categoria, k) => apagarNoBanco(db, { categoria, comandoId: `${a.comandoId}:${k}` }, quem, ctx()));
      });
    },
    async galeria() {
      exigirOperador();
      const pasta = opcoes.pastaFotos;
      return repo.listarProdutos(db, lojaId).filter((p) => p.ativo)
        .map((p) => ({ produtoId: p.id, nome: p.nome, categoria: nomeDaCategoria(p.categoria), temFoto: pasta !== undefined && temFoto(pasta, p.id) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async fotoDoProduto(produtoId) {
      exigirOperador();
      return opcoes.pastaFotos === undefined ? null : fotoComoDataUrl(opcoes.pastaFotos, produtoId);
    },
    async enviarFoto(f) {
      liberado();
      const quem = autor();
      if (opcoes.pastaFotos === undefined) throw new Error('Não foi possível guardar a foto');
      if (!repo.buscarProduto(db, lojaId, f.produtoId)) throw new Error('Produto não encontrado');
      salvarFoto(opcoes.pastaFotos, f.produtoId, Buffer.from(f.bytes));
      registrarFotoTrocada(db, { fotoId: f.fotoId, produtoId: f.produtoId, removida: false }, quem, ctx());
    },
    async removerFoto(f) {
      liberado();
      const quem = autor();
      if (opcoes.pastaFotos === undefined) throw new Error('Não foi possível guardar a foto');
      if (!repo.buscarProduto(db, lojaId, f.produtoId)) throw new Error('Produto não encontrado');
      removerArquivoFoto(opcoes.pastaFotos, f.produtoId);
      registrarFotoTrocada(db, { fotoId: f.fotoId, produtoId: f.produtoId, removida: true }, quem, ctx());
    },
    async tema() {
      // sem operador: o caixa pinta a tela (e a do PIN) antes de alguém entrar; é o que a rede já serve em /api/tema,
      // mais os logos em data URL, o histórico e o logo do cupom, só para a tela deste caixa
      const escolha = temaDaLojaNoBanco(db, lojaId);
      const pasta = opcoes.pastaMarca;
      const logo = (id: string | null): string | null => (pasta === undefined ? null : logoComoDataUrl(pasta, id));
      return {
        escolha,
        variaveis: { claro: variaveisDoTema(escolha, 'claro'), escuro: variaveisDoTema(escolha, 'escuro') },
        aviso: avisoDoTema(escolha),
        logos: { claro: logo(escolha.logos.claro), escuro: logo(escolha.logos.escuro) },
        historico: pasta === undefined ? [] : historicoDeLogos(pasta).flatMap((id) => {
          const imagem = logoComoDataUrl(pasta, id);
          return imagem === null ? [] : [{ id, imagem }];
        }),
        cupom: pasta === undefined ? null : lerCupom(pasta, escolha.logos.cupom),
      };
    },
    async salvarTema(c, gerentePin) {
      liberado();
      const quem = autorGerente(gerentePin);
      // o tema só aponta para logo que existe na pasta (senão o app cairia no logo Origem sem aviso)
      const l = c.parcial.logos;
      const pasta = opcoes.pastaMarca;
      const falta = (id: string | null | undefined, existe: (p: string, i: string) => unknown): boolean =>
        typeof id === 'string' && (pasta === undefined || !existe(pasta, id));
      if (falta(l?.claro, arquivoDoLogo) || falta(l?.escuro, arquivoDoLogo) || falta(l?.cupom, lerCupom)) throw new ErroComando('Logo não encontrado');
      const r = configurarTema(db, c, quem, ctx());
      if (!r.jaExecutado) opcoes.aoTemaMudou?.();
    },
    async enviarLogo(bytes) {
      liberado();
      exigirOperador();
      if (opcoes.pastaMarca === undefined) throw new Error('Não foi possível guardar o logo');
      const { logos } = temaDaLojaNoBanco(db, lojaId);
      const emUso = [logos.claro, logos.escuro].filter((i): i is string => i !== null);
      return salvarLogo(opcoes.pastaMarca, Buffer.from(bytes), new Set(emUso));
    },
    async enviarLogoCupom(img) {
      liberado();
      exigirOperador();
      if (opcoes.pastaMarca === undefined) throw new Error('Não foi possível guardar o logo');
      const emUso = temaDaLojaNoBanco(db, lojaId).logos.cupom;
      return salvarCupom(opcoes.pastaMarca, img, new Set(emUso === null ? [] : [emUso]));
    },
    async variaveisDaPrevia(e) {
      // só um cálculo de cores, sem dado da loja: não pede operador
      return { claro: variaveisDoTema(e, 'claro'), escuro: variaveisDoTema(e, 'escuro'), aviso: avisoDoTema(e) };
    },
    async pedidosBalcaoAbertos() { exigirOperador(); return pedidosBalcaoAbertosNoBanco(db, lojaId); },
    async abrirCardapioBalcao() {
      exigirOperador();
      if (!opcoes.abrirExterno) throw new Error('Não foi possível abrir o cardápio');
      await opcoes.abrirExterno(`${enderecoNoAr()}/cardapio/`);
    },
    async imprimirCartaz() {
      liberado();
      exigirOperador();
      if (!opcoes.salvarPdf) throw new Error('Não foi possível gerar o PDF');
      const { html, endereco } = await cartazDaLoja();
      const caminho = await opcoes.salvarPdf(html, nomeDoPdfCartaz);
      if (caminho !== null) gravarEnderecoImpresso(endereco);
      return caminho;
    },
    async imprimirQrsDasMesas() {
      liberado();
      exigirOperador();
      if (!opcoes.salvarPdf) throw new Error('Não foi possível gerar o PDF');
      const endereco = enderecoNoAr();
      const mesas = await qrsDeMesas(endereco);
      if (mesas.length === 0) throw new Error('Nenhuma mesa ativa para imprimir');
      const caminho = await opcoes.salvarPdf(htmlQrsMesas(mesas), nomeDoPdfQrsMesas);
      if (caminho !== null) gravarEnderecoImpresso(endereco);
      return caminho;
    },
    async baixarCartaz() {
      liberado();
      exigirOperador();
      if (!opcoes.salvarPng) throw new Error('Não foi possível gerar a imagem');
      const { html, endereco } = await cartazDaLoja();
      const caminho = await opcoes.salvarPng(html, nomeDoPngCartaz);
      if (caminho !== null) gravarEnderecoImpresso(endereco);
      return caminho;
    },

    async nuvemEstado() {
      const n = opcoes.nuvem;
      if (!n) return { conectado: false, publicadoEm: null, ultimoPedidoEm: null, erro: null, site: null, siteDesatualizado: false };
      // só os campos de estado: as chaves nunca saem do main
      const { conectado, publicadoEm, ultimoPedidoEm, erro } = n.estado();
      const site = n.conexao.site();
      // o site no ar foi preparado por uma versão anterior (ou antes de haver versão): "Atualize o site"
      const siteDesatualizado = site !== null && (n.conexao.sitePreparado() ?? 0) < VERSAO_SITE_ONLINE;
      return { conectado, publicadoEm, ultimoPedidoEm, erro, site, siteDesatualizado };
    },
    async conectarNuvem(c, gerentePin) {
      autorGerente(gerentePin);
      const n = opcoes.nuvem;
      if (!n) throw new Error('A loja online não está disponível');
      conferido = null;
      n.conexao.conectar(c);
      n.aoConectar?.();
      conferido = await n.conexao.remoto()!.conferir();
      return conferido;
    },
    async conferirNuvem() {
      exigirOperador();
      const r = opcoes.nuvem?.conexao.remoto();
      if (!r) throw new Error(MSG_SEM_NUVEM);
      conferido = await r.conferir();
      return conferido;
    },
    async sqlDaLojaOnline() {
      exigirOperador();
      return SQL_LOJA_ONLINE;
    },
    async prepararSite(gerentePin) {
      autorGerente(gerentePin);
      const conexao = opcoes.nuvem?.conexao;
      const cred = conexao?.credenciais();
      const remoto = conexao?.remoto();
      if (!conexao || !cred || !remoto) throw new Error(MSG_SEM_NUVEM);
      // a anon vai para um site público: com as chaves trocadas, seria a service_role
      if (!conexao.chavesNoLugar()) throw new Error(MSG_CHAVES_TROCADAS);
      // o caixa acabou de abrir: confere agora; senão vale o último "Conferir" (o passo 3)
      conferido ??= await remoto.conferir();
      if (conferido !== 'ok') throw new Error(MSG_CONFIRA_O_BANCO);
      const origem = opcoes.nuvem?.pastaSite;
      if (!origem || !existsSync(join(origem, 'index.html'))) throw new Error('O site da loja online não veio nesta versão do programa');
      // a pasta vem sempre do diálogo do main (um caminho vindo da tela não é aceito)
      if (!opcoes.nuvem?.escolherPasta) throw new Error('Não foi possível escolher a pasta');
      const base = await opcoes.nuvem.escolherPasta();
      if (!base) return null;
      // copia por cima (nunca apaga nada da pasta do dono); o config.json leva só o que é público
      const destino = join(base, PASTA_DO_SITE);
      mkdirSync(destino, { recursive: true });
      cpSync(origem, destino, { recursive: true, force: true });
      writeFileSync(join(destino, 'config.json'), `${JSON.stringify({ url: cred.url, anon: cred.anon, loja: lojaId, versaoSite: VERSAO_SITE_ONLINE }, null, 2)}\n`, 'utf8');
      // o "Atualize o site" some até a próxima versão do site
      conexao.marcarSitePreparado(VERSAO_SITE_ONLINE);
      return destino;
    },
    async definirEnderecoSite(url, gerentePin) {
      autorGerente(gerentePin);
      const n = opcoes.nuvem;
      if (!n) throw new Error('A loja online não está disponível');
      n.conexao.definirSite(url);
    },
    async visitasOnline(p) {
      exigirOperador();
      const r = opcoes.nuvem?.conexao.remoto();
      if (!r) return { total: 0, porOrigem: [] };
      const { diaDe, diaAte } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      try {
        return await r.visitas(lojaId, diaDe, diaAte);
      } catch (e) {
        throw new Error(MSG_ERRO_NUVEM[tipoDoErro(e)]);
      }
    },
    async desempenhoOnline(p) {
      exigirOperador();
      const { de, ate } = periodoDoRelatorio(db, lojaId, p, ctx().agora);
      return desempenhoOnlineNoBanco(db, lojaId, { de, ate });
    },
    async pedidosOnline() {
      exigirOperador();
      const desde = new Date(Date.parse(ctx().agora) - 30 * 24 * 3600_000).toISOString();
      return pedidosOnlineDaLoja(db, lojaId, desde).reverse();
    },
    async qrDoLink(url) {
      exigirOperador();
      if (!linkParaQrValido(url)) throw new Error('Endereço inválido');
      return gerarQr(url);
    },
    async abrirLinkExterno(url) {
      exigirOperador();
      if (!linkExternoPermitido(url)) throw new Error('Este endereço não pode ser aberto por aqui');
      if (!opcoes.abrirExterno) throw new Error('Não foi possível abrir o link');
      await opcoes.abrirExterno(url);
    },

    async licencaEstado() { return licenca().resumo(); },
    async ativarLicenca(codigo) { return licenca().ativar(codigo); },
    async conferirLicencaAgora() { return licenca().conferir(); },

    async atualizacaoEstado() { return opcoes.atualizacao?.estado() ?? { tipo: 'nada' }; },
    async instalarAtualizacaoAgora() {
      if (!opcoes.atualizacao) throw new Error('Nenhuma versão nova pronta');
      await opcoes.atualizacao.instalarAgora();
    },
    async versaoDoPrograma() { return opcoes.versao ?? '0.0.0'; },
  };
}

/** O que `qrDoLink` aceita: https, sem usuário e senha no endereço, até 300 letras. */
export function linkParaQrValido(url: unknown): boolean {
  if (typeof url !== 'string' || url.length > 300) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.username === '' && u.password === '';
  } catch { return false; }
}

/** Os endereços que o assistente da loja online abre fora do programa: WhatsApp (`wa.me`), Supabase e Cloudflare, só por https. */
export function linkExternoPermitido(url: unknown): boolean {
  if (typeof url !== 'string' || url.length > 2000) return false;
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '') return false;
  const h = u.hostname.toLowerCase();
  return h === 'wa.me' || h === 'supabase.com' || h.endsWith('.supabase.com') || h === 'cloudflare.com' || h.endsWith('.cloudflare.com');
}

/** Transporte de cada impressora cadastrada: rede → `host[:porta]` (padrão 9100); windows → nome da impressora. */
export function transportesDaLoja(db: SqlDriver, lojaId: string): (impressoraId: string) => Transporte | null {
  return (id) => {
    const i = listarImpressoras(db, lojaId).find((x) => x.id === id);
    if (!i) return null;
    if (i.tipo === 'windows') return transporteWindows(i.endereco);
    const m = /^(.+):(\d+)$/.exec(i.endereco.trim());
    return m ? transporteRede(m[1]!, Number(m[2])) : transporteRede(i.endereco.trim());
  };
}

/** Carrega o cardápio na primeira execução. Devolve quantos produtos salvou (0 se já havia). */
export function semearCardapio(db: SqlDriver, produtos: Produto[], lojaId = 'origem'): number {
  return db.transaction(() => {
    if (repo.listarProdutos(db, lojaId).length > 0) return 0;
    for (const p of produtos) repo.salvarProduto(db, p);
    return produtos.length;
  });
}
