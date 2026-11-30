import { normalize } from './busca';
import { cnpjValido, normalizarTelefone, type Endereco } from './cliente';

export interface Fornecedor {
  id: string;
  lojaId: string;
  nome: string;
  /** 14 dígitos, sem pontuação. */
  cnpj: string | null;
  /** '' ou só dígitos, sem o 55 do país. */
  telefone: string;
  celular: string;
  email: string | null;
  /** `referencia` fica sempre ''. */
  endereco: Endereco | null;
  observacoes: string;
  arquivado: boolean;
  atualizadoEm: string;
}

const soDigitos = (t: string): string => t.replace(/\D/g, '');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function telefoneInvalido(t: string): boolean {
  const d = normalizarTelefone(t);
  return d !== '' && (d.length < 10 || d.length > 11);
}

/** Lança Error com a mensagem em pt-BR quando o cadastro não pode ser salvo. */
export function validarFornecedor(f: Fornecedor): void {
  if (!f.nome.trim()) throw new Error('Nome é obrigatório');
  if (f.cnpj && !cnpjValido(f.cnpj)) throw new Error('CNPJ inválido');
  if (telefoneInvalido(f.telefone)) throw new Error('Telefone inválido');
  if (telefoneInvalido(f.celular)) throw new Error('Celular inválido');
  if (f.email && !EMAIL.test(f.email.trim())) throw new Error('E-mail inválido');
}

/** '11222333000181' → '11.222.333/0001-81'; qualquer outro tamanho volta igual. */
export function formatarCnpj(d: string): string {
  if (!/^\d{14}$/.test(d)) return d;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/**
 * Busca sem acento nem maiúscula. Nome e e-mail: todas as palavras digitadas,
 * em qualquer ordem e por pedaço. CNPJ: pelos dígitos digitados. Arquivados
 * ficam de fora; resultado em ordem alfabética pt-BR.
 */
export function buscarFornecedores(lista: Fornecedor[], texto: string): Fornecedor[] {
  const ativos = lista
    .filter((f) => !f.arquivado)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const palavras = normalize(texto).split(' ').filter(Boolean);
  if (!palavras.length) return ativos;

  const digitos = soDigitos(texto);
  const soNumeros = /^[\d\s().+/-]+$/.test(texto.trim());

  return ativos.filter((f) => {
    const alvo = normalize(`${f.nome} ${f.email ?? ''}`);
    if (palavras.every((p) => alvo.includes(p))) return true;
    return soNumeros && digitos !== '' && soDigitos(f.cnpj ?? '').includes(digitos);
  });
}
