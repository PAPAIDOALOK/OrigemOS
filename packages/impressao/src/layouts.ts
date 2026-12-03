import {
  CENTRO, DUPLA, ESQUERDA, NEGRITO_DESLIGA, NEGRITO_LIGA, NORMAL, Montador, codigoDoPedido, colunaDupla, colunas, quebrar, semAcentos,
  type Largura,
} from './escpos';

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
}

const reais = (centavos: number): string => `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`;

export function montarConferencia(p: Conferencia, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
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

export interface ComprovanteFiado {
  cliente: string;
  /** `data` já formatada ("29/11/26"), no fuso do aparelho */
  compras: { data: string; valorCentavos: number; quitadoCentavos: number }[];
  recebimentos: { data: string; valorCentavos: number; forma: string }[];
  devidoCentavos: number;
}

const NOME_FORMA: Record<string, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Debito', credito: 'Credito' };

export function montarComprovanteFiado(p: ComprovanteFiado, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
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
