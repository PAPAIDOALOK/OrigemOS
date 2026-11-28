export type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado';

export interface Pessoa {
  id: string; lojaId: string; nome: string; gerente: boolean; ativo: boolean; atualizadoEm: string; // PIN fica só no db
}

export interface Mesa {
  id: string; lojaId: string; numero: number; nome: string | null; ativo: boolean; atualizadoEm: string;
}

export interface ItemLancado {
  id: string; produtoId: string; quantidade: number; escolhas: Record<string, string[]>; observacao: string;
}

export type Evento = {
  id: string; lojaId: string; comandaId: string | null; sessaoId: string | null;
  pessoaId: string; aparelho: string; criadoEm: string;
} & (
  | { tipo: 'comanda_aberta'; mesaId: string | null; cartao: number | null; balcao?: boolean }
  | { tipo: 'itens_lancados'; loteId: string; itens: ItemLancado[] }
  | { tipo: 'item_cancelado'; itemId: string; motivo: string; gerenteId: string | null }
  | { tipo: 'itens_transferidos'; itens: { itemId: string; quantidade: number; novoItemId: string; item: ItemLancado & { pessoaId: string; lancadoEm: string; origemIds: string[] } }[]; paraComandaId: string }
  | { tipo: 'mesa_trocada'; mesaId: string | null }
  | { tipo: 'pagamento'; pagamentoId: string; forma: FormaPagamento; valorCentavos: number; recebidoCentavos: number | null;
      itens: { itemId: string; quantidade: number; precoUnitarioCentavos: number }[] }
  | { tipo: 'pagamento_estornado'; pagamentoId: string; motivo: string }
  | { tipo: 'comanda_fechada' }
  | { tipo: 'comanda_reaberta'; motivo: string; gerenteId: string }
  | { tipo: 'comanda_cancelada'; motivo: string; gerenteId: string }
  | { tipo: 'caixa_aberto'; trocoCentavos: number }
  | { tipo: 'sangria' | 'suprimento'; valorCentavos: number; motivo: string }
  | { tipo: 'caixa_fechado'; contadoDinheiroCentavos: number }
);
