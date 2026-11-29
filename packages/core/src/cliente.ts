import { normalize } from './busca';
import type { FormaPagamento } from './comanda/tipos';
import { formatarReais } from './dinheiro';

export interface Endereco {
  cep: string;
  rua: string;
  numero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  uf: string;
  referencia: string;
}

export interface Cliente {
  id: string;
  lojaId: string;
  nome: string;
  /** Só dígitos, sem o 55 do país. */
  telefone: string;
  email: string | null;
  aniversarioDia: number | null;
  aniversarioMes: number | null;
  tipoDocumento: 'cpf' | 'cnpj' | null;
  documento: string | null;
  razaoSocial: string | null;
  inscricaoEstadual: string | null;
  endereco: Endereco | null;
  observacoes: string;
  atacadoLiberado: boolean;
  arquivado: boolean;
  anonimizado: boolean;
  atualizadoEm: string;
}

const soDigitos = (t: string): string => t.replace(/\D/g, '');

/** Só dígitos; tira o 55 do país quando sobra um número de 10 ou 11 dígitos. */
export function normalizarTelefone(t: string): string {
  const d = soDigitos(t);
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d.slice(2);
  return d;
}

function digitoVerificador(base: number[], pesos: number[]): number {
  const soma = base.reduce((acc, n, i) => acc + n * pesos[i]!, 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cpfValido(documento: string): boolean {
  const d = soDigitos(documento);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const n = [...d].map(Number);
  const d1 = digitoVerificador(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digitoVerificador(n.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
  return n[9] === d1 && n[10] === d2;
}

export function cnpjValido(documento: string): boolean {
  const d = soDigitos(documento);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const n = [...d].map(Number);
  const d1 = digitoVerificador(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = digitoVerificador(n.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return n[12] === d1 && n[13] === d2;
}

const DIAS_DO_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lança Error com a mensagem em pt-BR quando o cadastro não pode ser salvo. */
export function validarCliente(c: Cliente): void {
  if (!c.nome.trim()) throw new Error('Nome é obrigatório');

  const telefone = normalizarTelefone(c.telefone);
  if (!telefone) throw new Error('Telefone é obrigatório');
  if (telefone.length < 10 || telefone.length > 11) throw new Error('Telefone inválido');

  if (c.documento && c.tipoDocumento === 'cpf' && !cpfValido(c.documento)) throw new Error('CPF inválido');
  if (c.documento && c.tipoDocumento === 'cnpj' && !cnpjValido(c.documento)) throw new Error('CNPJ inválido');

  if (c.email && !EMAIL.test(c.email.trim())) throw new Error('E-mail inválido');

  const { aniversarioDia: dia, aniversarioMes: mes } = c;
  if (dia !== null) {
    const limite = mes === null ? 0 : (DIAS_DO_MES[mes - 1] ?? 0);
    if (!Number.isInteger(dia) || dia < 1 || dia > limite) throw new Error('Aniversário inválido');
  }
  if (mes !== null && (!Number.isInteger(mes) || mes < 1 || mes > 12)) throw new Error('Aniversário inválido');
}

/**
 * Busca sem acento nem maiúscula. Nome e e-mail: todas as palavras digitadas,
 * em qualquer ordem e por pedaço. Telefone e documento: pelos dígitos digitados.
 * Arquivados ficam de fora.
 */
export function buscarClientes(lista: Cliente[], texto: string): Cliente[] {
  const ativos = lista.filter((c) => !c.arquivado);
  const palavras = normalize(texto).split(' ').filter(Boolean);
  if (!palavras.length) return ativos;

  const digitos = soDigitos(texto);
  const soNumeros = /^[\d\s().+/-]+$/.test(texto.trim());

  return ativos.filter((c) => {
    const alvo = normalize(`${c.nome} ${c.email ?? ''}`);
    if (palavras.every((p) => alvo.includes(p))) return true;
    if (!soNumeros || !digitos) return false;
    const procurados = [digitos, normalizarTelefone(digitos)];
    const documento = soDigitos(c.documento ?? '');
    return procurados.some((p) => (c.telefone !== '' && c.telefone.includes(p)) || (documento !== '' && documento.includes(p)));
  });
}

/** Clientes que fazem aniversário no mês (1–12), ordenados por dia. */
export function aniversariantes(lista: Cliente[], mes: number): Cliente[] {
  return lista
    .filter((c) => !c.arquivado && c.aniversarioMes === mes)
    .sort((a, b) => (a.aniversarioDia ?? 32) - (b.aniversarioDia ?? 32));
}

export interface CompraCliente {
  comandaId: string;
  em: string;
  totalCentavos: number;
  aPrazo: boolean;
  /** onde foi a venda, como nomeComanda dá: "Mesa 3", "Cartão 12", "Balcão" */
  onde: string;
  /** formas dos pagamentos que valem (não estornados), sem repetir, na ordem em que entraram */
  formas: FormaPagamento[];
  itens: { produtoId: string; nome: string; quantidade: number }[];
}

export interface NumerosCliente {
  totalGastoCentavos: number;
  ticketMedioCentavos: number;
  ultimaCompra: string | null;
  /** Média de dias entre compras seguidas; null com menos de 2 compras. */
  frequenciaDias: number | null;
  /** Os 5 produtos mais comprados. */
  topProdutos: { produtoId: string; nome: string; quantidade: number }[];
  itemFavorito: string | null;
}

const MS_POR_DIA = 86_400_000;
const diaCalendario = (iso: string): number => Date.parse(iso.slice(0, 10));

export function numerosDoCliente(compras: CompraCliente[]): NumerosCliente {
  const porData = [...compras].sort((a, b) => a.em.localeCompare(b.em));
  const total = porData.reduce((soma, c) => soma + c.totalCentavos, 0);

  let frequenciaDias: number | null = null;
  if (porData.length >= 2) {
    const intervalos = porData.slice(1).map((c, i) => (diaCalendario(c.em) - diaCalendario(porData[i]!.em)) / MS_POR_DIA);
    frequenciaDias = Math.round(intervalos.reduce((soma, n) => soma + n, 0) / intervalos.length);
  }

  const somados = new Map<string, { produtoId: string; nome: string; quantidade: number }>();
  for (const compra of porData)
    for (const item of compra.itens) {
      const atual = somados.get(item.produtoId);
      if (atual) atual.quantidade += item.quantidade;
      else somados.set(item.produtoId, { ...item });
    }
  const topProdutos = [...somados.values()]
    .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome))
    .slice(0, 5);

  return {
    totalGastoCentavos: total,
    ticketMedioCentavos: porData.length ? Math.round(total / porData.length) : 0,
    ultimaCompra: porData.length ? porData[porData.length - 1]!.em : null,
    frequenciaDias,
    topProdutos,
    itemFavorito: topProdutos[0]?.nome ?? null,
  };
}

export function mensagemCobranca(c: Cliente, devidoCentavos: number, loja: string): string {
  const primeiroNome = c.nome.trim().split(/\s+/)[0] ?? '';
  const valor = formatarReais(devidoCentavos).replace(/ /g, ' ');
  return `Olá, ${primeiroNome}! Aqui é da ${loja}. Consta em aberto na sua ficha ${valor}. Quando puder, passe aqui ou me chame para combinarmos. Obrigado!`;
}

export function linkWhatsApp(telefone: string, mensagem: string): string {
  return `https://wa.me/55${normalizarTelefone(telefone)}?text=${encodeURIComponent(mensagem)}`;
}

/** Remove os dados pessoais, mantendo id e loja para que os valores dos livros continuem ligados. */
export function anonimizar(c: Cliente, em: string): Cliente {
  return {
    ...c,
    nome: 'Cliente anonimizado',
    telefone: '',
    email: null,
    aniversarioDia: null,
    aniversarioMes: null,
    tipoDocumento: null,
    documento: null,
    razaoSocial: null,
    inscricaoEstadual: null,
    endereco: null,
    observacoes: '',
    anonimizado: true,
    atualizadoEm: em,
  };
}
