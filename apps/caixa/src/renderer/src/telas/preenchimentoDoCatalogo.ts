/** O que a página "Do catálogo Origem" entrega ao cadastro de produto: tudo vem preenchido, e o dono confere e muda antes de salvar. */
export interface PreenchimentoDoCatalogo {
  nome: string;
  /** o nome da categoria no catálogo; o cadastro troca pela da loja de mesmo nome (sem diferenciar acento e maiúscula) */
  categoria: string;
  /** o código da unidade, que vira o código do produto */
  codigo: string;
  /** produto só do Open Food Facts: o código pode não ser dele, então o campo pede conferência com a embalagem */
  conferirCodigo: boolean;
  /** "Pacote de N" como embalagem de compra, com o código do pacote quando se sabe; null = sem pacote */
  pacote: { quantidade: number; codigo: string | null } | null;
  /** "Levar a unidade" marcado: a entrada de estoque é em unidades (senão, em pacotes) */
  levarUnidade: boolean;
  /** o código da foto do catálogo, copiada para o produto só depois de salvar; null = sem foto */
  codigoFoto: string | null;
}

export const nomeDoPacote = (quantidade: number): string => `Pacote de ${quantidade}`;
