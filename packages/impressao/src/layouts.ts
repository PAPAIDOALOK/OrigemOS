import {
  CENTRO, DUPLA, ESQUERDA, NEGRITO_DESLIGA, NEGRITO_LIGA, NORMAL, Montador, colunaDupla, colunas, quebrar, semAcentos,
  type Largura,
} from './escpos';

/** "Mesa 4 · Cartão 57" vira "MESA 4 / CARTAO 57" (maiúsculas, letra dupla). */
function tituloComanda(comanda: string): string {
  return semAcentos(comanda.replace(/\s*·\s*/g, ' / ')).toUpperCase();
}

function cabecalho(m: Montador, titulo: string, comanda: string, garcom: string, hora: string, max: number): void {
  m.comando(CENTRO).linhas([titulo]);
  m.comando(DUPLA).linhas(quebrar(tituloComanda(comanda), Math.floor(max / 2))).comando(NORMAL).comando(ESQUERDA);
  m.linhas([colunaDupla(`Garcom: ${garcom}`, hora, max)]).separador(max);
}

export interface PedidoCozinha {
  comanda: string;
  garcom: string;
  hora: string;
  itens: { quantidade: number; nome: string; escolhas: string[]; observacao: string }[];
}

export function montarPedidoCozinha(p: PedidoCozinha, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  cabecalho(m, 'PEDIDO', p.comanda, p.garcom, p.hora, max);
  for (const i of p.itens) {
    m.comando(NEGRITO_LIGA).linhas(quebrar(`${i.quantidade}x ${i.nome}`, max)).comando(NEGRITO_DESLIGA);
    for (const e of i.escolhas) m.linhas(quebrar(`- ${e}`, max, '   '));
    if (i.observacao) m.linhas(quebrar(`OBS: ${i.observacao}`, max, '   '));
    m.linhas(['']);
  }
  return m.finalizar();
}

export interface Cancelamento {
  comanda: string;
  garcom: string;
  hora: string;
  item: string;
  motivo: string;
}

export function montarCancelamento(p: Cancelamento, largura: Largura): Uint8Array {
  const max = colunas(largura);
  const m = new Montador();
  cabecalho(m, '*** CANCELADO ***', p.comanda, p.garcom, p.hora, max);
  m.comando(NEGRITO_LIGA).linhas(quebrar(p.item, max)).comando(NEGRITO_DESLIGA);
  m.linhas(quebrar(`Motivo: ${p.motivo}`, max));
  return m.finalizar();
}

export interface Conferencia {
  comanda: string;
  linhas: { quantidade: number; nome: string; totalCentavos: number }[];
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
  for (const l of p.linhas) m.linhas([colunaDupla(`${l.quantidade}x ${l.nome}`, reais(l.totalCentavos), max)]);
  m.separador(max);
  m.linhas([colunaDupla('Total', reais(p.totalCentavos), max), colunaDupla('Pago', reais(p.pagoCentavos), max)]);
  m.comando(NEGRITO_LIGA).linhas([colunaDupla('Restante', reais(p.restanteCentavos), max)]).comando(NEGRITO_DESLIGA);
  return m.finalizar();
}
