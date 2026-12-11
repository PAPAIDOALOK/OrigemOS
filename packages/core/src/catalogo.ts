// Tipos do catálogo Origem: o arquivo que vem embutido no instalador do caixa.
export interface ProdutoDoCatalogo {
  codigo: string;
  nome: string;
  marca: string;
  volume: string;
  teorAlcoolico: number | null;
  setor: string;
  categoria: string;
  /** Pacote de N unidades; o código do pacote pode não existir. */
  pacote: { quantidade: number; codigo: string | null } | null;
  /** Existe fotos/<código>.jpg ao lado do catálogo. */
  foto: boolean;
  fonte: 'prints' | 'off';
}

export interface ArquivoCatalogo {
  versao: number;
  geradoEm: string;
  produtos: ProdutoDoCatalogo[];
}
