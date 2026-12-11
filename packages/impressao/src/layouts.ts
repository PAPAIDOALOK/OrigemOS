import {
  CENTRO, DUPLA, ESQUERDA, NEGRITO_DESLIGA, NEGRITO_LIGA, NORMAL, Montador, codigoDoPedido, colunaDupla, colunas, quebrar, semAcentos,
  type Largura,
} from './escpos';
import type { EnderecoOnline, FormaPrevista } from '@origem/core';
import type { Imagem1Bit } from './imagem';

/** "Mesa 4 · Cartão 57" vira "MESA 4 / CARTAO 57" (maiúsculas, letra dupla). */
function tituloComanda(comanda: string): string {
  return semAcentos(comanda.replace(/\s*·\s*/g, ' / ')).toUpperCase();
}

function cabecalho(m: Montador, titulo: string, comanda: string, garcom: string, hora: string, max: number, numeroCozinha?: number): void {
  m.comando(CENTRO).linhas([titulo]);
  if (numeroCozinha !== undefined) m.comando(NEGRITO_LIGA).linhas([`Pedido ${numeroCozinha}`]).comando(NEGRITO_DESLIGA);
  m.comando(DUPLA).linhas(quebrar(tituloComanda(comanda), Math.floor(max / 2))).comando(NORMAL).comando(ESQUERDA);
  m.linhas([colunaDupla(`Garcom: ${garcom}`, hora, max)]).separador(max);
}

export interface PedidoCozinha {
  comanda: string;
  garcom: string;
  hora: string;
  /** número do pedido da cozinha: sai `Pedido N` no topo e o código de barras CODE128 (6 dígitos) no fim; ausente nos antigos */
  numeroCozinha?: number;
  /**
   * `removidos`: nomes do que o cliente tirou (cada um sai "- sem X" depois das escolhas); ausente = nenhum.
   * `sabores`: só combinação, um texto por unidade ("½ Batata + ½ Calabresa"), antes das escolhas; ausente = nenhum.
   * `peso`: só item por quilo ("0,679 kg × R$ 59,90/kg"), logo abaixo do item; ausente = nenhum
   */
  itens: { quantidade: number; nome: string; escolhas: string[]; removidos?: string[]; sabores?: string[]; peso?: string; observacao: string }[];
}

export function montarPedidoCozinha(p: PedidoCozinha, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  cabecalho(m, 'PEDIDO', p.comanda, p.garcom, p.hora, max, p.numeroCozinha);
  for (const i of p.itens) {
    m.comando(NEGRITO_LIGA).linhas(quebrar(`${i.quantidade}x ${i.nome}`, max)).comando(NEGRITO_DESLIGA);
    if (i.peso) m.linhas(quebrar(`- ${i.peso}`, max, '   '));
    for (const s of i.sabores ?? []) m.linhas(quebrar(`- ${s}`, max, '   '));
    for (const e of i.escolhas) m.linhas(quebrar(`- ${e}`, max, '   '));
    for (const r of i.removidos ?? []) m.linhas(quebrar(`- sem ${r}`, max, '   '));
    if (i.observacao) m.linhas(quebrar(`OBS: ${i.observacao}`, max, '   '));
    m.linhas(['']);
  }
  // o leitor da cozinha bipa este código para avançar o status (módulo mais largo no papel de 80 mm)
  if (p.numeroCozinha !== undefined) m.comando(CENTRO).codigoBarras(codigoDoPedido(p.numeroCozinha), largura === 80 ? 3 : 2).comando(ESQUERDA);
  return m.finalizar();
}

export interface Cancelamento {
  comanda: string;
  garcom: string;
  hora: string;
  item: string;
  /** só combinação: um texto por unidade cancelada ("½ Batata + ½ Calabresa"), "- ..." abaixo do item; ausente = nenhum */
  sabores?: string[];
  /** só item por quilo: o texto do peso, "- ..." abaixo do item; ausente = nenhum */
  peso?: string;
  motivo: string;
}

export function montarCancelamento(p: Cancelamento, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  cabecalho(m, '*** CANCELADO ***', p.comanda, p.garcom, p.hora, max);
  m.comando(NEGRITO_LIGA).linhas(quebrar(p.item, max)).comando(NEGRITO_DESLIGA);
  if (p.peso) m.linhas(quebrar(`- ${p.peso}`, max, '   '));
  for (const s of p.sabores ?? []) m.linhas(quebrar(`- ${s}`, max, '   '));
  m.linhas(quebrar(`Motivo: ${p.motivo}`, max));
  return m.finalizar();
}

export interface Conferencia {
  comanda: string;
  /**
   * valor bruto de cada linha (antes dos descontos); `removidos`: o que o cliente tirou, "- sem X" abaixo da linha;
   * `sabores`: só combinação, um texto por unidade, "- ½ A + ½ B" abaixo da linha; `peso`: só item por quilo,
   * "- 0,679 kg × R$ 59,90/kg" abaixo da linha
   */
  linhas: { quantidade: number; nome: string; totalCentavos: number; removidos?: string[]; sabores?: string[]; peso?: string }[];
  /** soma dos descontos; sai numa linha `Desconto` (linhas − desconto = total). Ausente ou 0: sem a linha */
  descontoCentavos?: number;
  totalCentavos: number;
  pagoCentavos: number;
  restanteCentavos: number;
  /** logo já escalado para o papel; sai centralizado antes do título */
  logo?: Imagem1Bit;
}

/** Logo já escalado, centralizado, seguido de uma linha em branco; sem logo não escreve nada. */
function logoNoTopo(m: Montador, logo: Imagem1Bit | undefined): void {
  if (logo) m.comando(CENTRO).imagem(logo).comando(ESQUERDA).linhas(['']);
}

const reais = (centavos: number): string => `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`;

export function montarConferencia(p: Conferencia, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  logoNoTopo(m, p.logo);
  m.comando(CENTRO).linhas(['CONFERENCIA']);
  m.comando(DUPLA).linhas(quebrar(tituloComanda(p.comanda), Math.floor(max / 2))).comando(NORMAL).comando(ESQUERDA);
  m.separador(max);
  for (const l of p.linhas) {
    m.linhas([colunaDupla(`${l.quantidade}x ${l.nome}`, reais(l.totalCentavos), max)]);
    if (l.peso) m.linhas(quebrar(`- ${l.peso}`, max, '   '));
    for (const s of l.sabores ?? []) m.linhas(quebrar(`- ${s}`, max, '   '));
    for (const r of l.removidos ?? []) m.linhas(quebrar(`- sem ${r}`, max, '   '));
  }
  if (p.descontoCentavos) m.linhas([colunaDupla('Desconto', `-${reais(p.descontoCentavos)}`, max)]);
  m.separador(max);
  m.linhas([colunaDupla('Total', reais(p.totalCentavos), max), colunaDupla('Pago', reais(p.pagoCentavos), max)]);
  m.comando(NEGRITO_LIGA).linhas([colunaDupla('Restante', reais(p.restanteCentavos), max)]).comando(NEGRITO_DESLIGA);
  return m.finalizar();
}

/** A via que acompanha o entregador: quem recebe, onde, o que levar e como o cliente vai pagar. */
export interface ViaEntrega {
  /** o número do pedido da cozinha (o do quadro): sai no título e no código de barras que o leitor Kanban lê. Sem item da cozinha, ausente: sem código de barras */
  numeroCozinha?: number;
  /** o número que o cliente vê no site: sai no título se não há `numeroCozinha`, e numa linha "Pedido online N" se há */
  numeroOnline: number;
  nome: string;
  /** só dígitos, com DDD (10 ou 11); sai como (11) 91234-5678 */
  telefone: string;
  endereco: EnderecoOnline | null;
  itens: { quantidade: number; nome: string; totalCentavos: number }[];
  taxaCentavos: number;
  /** o total da comanda (itens e taxa), de onde sai o troco */
  totalCentavos: number;
  pagamento: { forma: FormaPrevista; trocoParaCentavos: number | null };
  /** logo já escalado para o papel; sai centralizado antes do título */
  logo?: Imagem1Bit;
}

const FORMA_NA_ENTREGA: Record<FormaPrevista, string> = { dinheiro: 'Dinheiro', cartao: 'Cartão', pix: 'Pix' };

function celular(telefone: string): string {
  const d = telefone.replace(/\D/g, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return telefone;
}

/** O "·" não existe no papel (só ASCII): o título sai "ENTREGA - Pedido N". */
export function montarViaEntrega(p: ViaEntrega, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  logoNoTopo(m, p.logo);
  m.comando(CENTRO).comando(DUPLA).linhas(quebrar(`ENTREGA - Pedido ${p.numeroCozinha ?? p.numeroOnline}`, Math.floor(max / 2))).comando(NORMAL).comando(ESQUERDA);
  if (p.numeroCozinha !== undefined) m.comando(CENTRO).linhas([`Pedido online ${p.numeroOnline}`]).comando(ESQUERDA);
  m.separador(max);
  m.comando(NEGRITO_LIGA).linhas(quebrar(p.nome, max)).comando(NEGRITO_DESLIGA);
  m.linhas([celular(p.telefone)]);
  const e = p.endereco;
  if (e) {
    m.linhas(quebrar(`${e.rua}, ${e.numero}${e.complemento ? ` - ${e.complemento}` : ''}`, max));
    m.linhas(quebrar(`${e.bairro} - ${e.cidade}`, max));
    m.linhas([`CEP ${e.cep.length === 8 ? `${e.cep.slice(0, 5)}-${e.cep.slice(5)}` : e.cep}`]);
    if (e.referencia) m.linhas(quebrar(`Ref: ${e.referencia}`, max));
  }
  m.separador(max);
  for (const i of p.itens) m.linhas([colunaDupla(`${i.quantidade}x ${i.nome}`, reais(i.totalCentavos), max)]);
  if (p.taxaCentavos > 0) m.linhas([colunaDupla('Taxa de entrega', reais(p.taxaCentavos), max)]);
  m.separador(max);
  m.comando(NEGRITO_LIGA).linhas([colunaDupla('Total', reais(p.totalCentavos), max)]).comando(NEGRITO_DESLIGA);
  m.linhas([`Pagamento: ${FORMA_NA_ENTREGA[p.pagamento.forma]} na entrega`]);
  const trocoPara = p.pagamento.trocoParaCentavos;
  if (trocoPara !== null && trocoPara > p.totalCentavos) {
    m.comando(NEGRITO_LIGA).linhas(quebrar(`Levar troco para ${reais(trocoPara)} (troco ${reais(trocoPara - p.totalCentavos)})`, max)).comando(NEGRITO_DESLIGA);
  }
  if (p.numeroCozinha !== undefined) m.comando(CENTRO).codigoBarras(codigoDoPedido(p.numeroCozinha), largura === 80 ? 3 : 2).comando(ESQUERDA);
  return m.finalizar();
}

export interface ComprovanteFiado {
  cliente: string;
  /** `data` já formatada ("29/11/26"), no fuso do aparelho */
  compras: { data: string; valorCentavos: number; quitadoCentavos: number }[];
  recebimentos: { data: string; valorCentavos: number; forma: string }[];
  devidoCentavos: number;
  /** logo já escalado para o papel; sai centralizado antes do título */
  logo?: Imagem1Bit;
}

const NOME_FORMA: Record<string, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Debito', credito: 'Credito' };

export function montarComprovanteFiado(p: ComprovanteFiado, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  logoNoTopo(m, p.logo);
  m.comando(CENTRO).linhas(['COMPROVANTE DE FIADO']);
  m.comando(DUPLA).linhas(quebrar(semAcentos(p.cliente).toUpperCase(), Math.floor(max / 2))).comando(NORMAL).comando(ESQUERDA);
  m.separador(max);
  if (p.compras.length > 0) {
    m.linhas(['Compras a prazo']);
    for (const c of p.compras) {
      m.linhas([colunaDupla(c.data, reais(c.valorCentavos), max)]);
      if (c.quitadoCentavos > 0) m.linhas([colunaDupla('  ja pago', reais(c.quitadoCentavos), max)]);
    }
    m.separador(max);
  }
  if (p.recebimentos.length > 0) {
    m.linhas(['Recebimentos']);
    for (const r of p.recebimentos) m.linhas([colunaDupla(`${r.data} ${NOME_FORMA[r.forma] ?? r.forma}`, reais(r.valorCentavos), max)]);
    m.separador(max);
  }
  m.comando(NEGRITO_LIGA).linhas([colunaDupla('Deve', reais(p.devidoCentavos), max)]).comando(NEGRITO_DESLIGA);
  return m.finalizar();
}

export interface ComprovanteAReceber {
  /** já formatado ("02/12/26 15:30"), no fuso do aparelho */
  emitidoEm: string;
  /** null: sem cliente (Outros a receber) */
  cliente: string | null;
  itens: { quantidade: number; descricao: string; totalCentavos: number }[];
  totalCentavos: number;
  /** `vencimento` já formatado ("09/12/26") */
  parcelas: { numero: number; vencimento: string; valorCentavos: number }[];
  /** ausente ou vazia: sem a linha */
  observacao?: string;
  /** true: sai duas vezes, "1ª via — loja" (com a assinatura) e "2ª via — cliente", cada uma com o seu corte */
  duasVias: boolean;
  /** logo já escalado para o papel; sai centralizado antes do título, em cada via */
  logo?: Imagem1Bit;
}

function viaAReceber(p: ComprovanteAReceber, largura: Largura, via: 1 | 2 | null): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  logoNoTopo(m, p.logo);
  m.comando(CENTRO).comando(NEGRITO_LIGA).linhas(['COMPROVANTE A RECEBER']).comando(NEGRITO_DESLIGA);
  if (via !== null) m.linhas([via === 1 ? '1ª via — loja' : '2ª via — cliente']);
  m.comando(ESQUERDA).linhas([`Emitido em ${p.emitidoEm}`]);
  if (p.cliente) m.linhas(quebrar(`Cliente: ${p.cliente}`, max));
  m.separador(max);
  for (const i of p.itens) m.linhas([colunaDupla(`${i.quantidade}x ${i.descricao}`, reais(i.totalCentavos), max)]);
  m.separador(max);
  m.comando(NEGRITO_LIGA).linhas([colunaDupla('Total', reais(p.totalCentavos), max)]).comando(NEGRITO_DESLIGA);
  m.separador(max);
  m.comando(NEGRITO_LIGA).linhas(['A prazo']).comando(NEGRITO_DESLIGA);
  const n = p.parcelas.length;
  for (const parcela of p.parcelas) {
    m.linhas([colunaDupla(`${parcela.numero}/${n}  vence ${parcela.vencimento}`, reais(parcela.valorCentavos), max)]);
  }
  if (p.observacao) m.linhas(quebrar(`Obs: ${p.observacao}`, max));
  // a via da loja leva a assinatura de quem vai pagar
  if (via !== 2) {
    m.linhas(['', '', '-'.repeat(max)]).comando(CENTRO).linhas([p.cliente ? p.cliente : 'Assinatura']).comando(ESQUERDA);
  }
  return m.finalizar();
}

/** Comprovante do A receber: itens, total, o bloco "A prazo" com as parcelas e a assinatura na 1ª via. */
export function montarComprovanteAReceber(p: ComprovanteAReceber, largura: Largura): Uint8Array {
  if (!p.duasVias) return viaAReceber(p, largura, null);
  const loja = viaAReceber(p, largura, 1);
  const cliente = viaAReceber(p, largura, 2);
  const tudo = new Uint8Array(loja.length + cliente.length);
  tudo.set(loja);
  tudo.set(cliente, loja.length);
  return tudo;
}
