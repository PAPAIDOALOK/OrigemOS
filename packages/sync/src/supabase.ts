import { createClient } from '@supabase/supabase-js';
import type { Embalagem, FaixaPreco, FichaTecnica, Insumo, Movimento, Produto, TipoMovimento, Unidade } from '@origem/core';
import type { Remoto } from './remoto';

export interface LinhaInsumo {
  id: string; loja_id: string; nome: string; unidade: Unidade; tipo: 'simples' | 'garrafa'; volume_ml: number | null;
  embalagens: Embalagem[]; estoque_minimo: number; ativo: boolean; atualizado_em: string;
}
export interface LinhaProduto {
  id: string; loja_id: string; nome: string; categoria: string; preco_centavos: number; codigo: string | null;
  faixas_preco: FaixaPreco[]; ficha: FichaTecnica; ativo: boolean; atualizado_em: string;
}
export interface LinhaMovimento {
  id: string; loja_id: string; insumo_id: string; parte: 'principal' | 'aberta'; quantidade: number; tipo: TipoMovimento;
  custo_unitario_centavos: number | null; referencia: string | null; aparelho: string; criado_em: string;
}

export const insumoParaLinha = (i: Insumo): LinhaInsumo => ({
  id: i.id, loja_id: i.lojaId, nome: i.nome, unidade: i.unidade, tipo: i.tipo, volume_ml: i.volumeMl,
  embalagens: i.embalagens, estoque_minimo: i.estoqueMinimo, ativo: i.ativo, atualizado_em: i.atualizadoEm,
});
export const linhaParaInsumo = (l: LinhaInsumo): Insumo => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, unidade: l.unidade, tipo: l.tipo, volumeMl: l.volume_ml,
  embalagens: l.embalagens, estoqueMinimo: l.estoque_minimo, ativo: l.ativo, atualizadoEm: l.atualizado_em,
});
export const produtoParaLinha = (p: Produto): LinhaProduto => ({
  id: p.id, loja_id: p.lojaId, nome: p.nome, categoria: p.categoria, preco_centavos: p.precoCentavos, codigo: p.codigo,
  faixas_preco: p.faixasPreco, ficha: p.ficha, ativo: p.ativo, atualizado_em: p.atualizadoEm,
});
export const linhaParaProduto = (l: LinhaProduto): Produto => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, categoria: l.categoria, precoCentavos: l.preco_centavos, codigo: l.codigo,
  faixasPreco: l.faixas_preco, ficha: l.ficha, ativo: l.ativo, atualizadoEm: l.atualizado_em,
});
export const movimentoParaLinha = (m: Movimento): LinhaMovimento => ({
  id: m.id, loja_id: m.lojaId, insumo_id: m.insumoId, parte: m.parte, quantidade: m.quantidade, tipo: m.tipo,
  custo_unitario_centavos: m.custoUnitarioCentavos, referencia: m.referencia, aparelho: m.aparelho, criado_em: m.criadoEm,
});

export function remotoSupabase(url: string, chave: string): Remoto {
  const cliente = createClient(url, chave);
  const conferir = (erro: { message: string } | null): void => {
    if (erro) throw new Error(erro.message);
  };
  return {
    async enviarMovimentos(ms) {
      if (ms.length === 0) return;
      // insert-only: sem UPDATE em movimentos (RLS); duplicados são ignorados
      const { error } = await cliente.from('movimentos').upsert(ms.map(movimentoParaLinha), { onConflict: 'id', ignoreDuplicates: true });
      conferir(error);
    },
    async enviarCadastros(c) {
      if (c.insumos.length > 0) {
        const { error } = await cliente.from('insumos').upsert(c.insumos.map(insumoParaLinha), { onConflict: 'id' });
        conferir(error);
      }
      if (c.produtos.length > 0) {
        const { error } = await cliente.from('produtos').upsert(c.produtos.map(produtoParaLinha), { onConflict: 'id' });
        conferir(error);
      }
    },
    async buscarCadastrosDesde(iso) {
      const ins = await cliente.from('insumos').select('*').gt('atualizado_em', iso);
      conferir(ins.error);
      const pro = await cliente.from('produtos').select('*').gt('atualizado_em', iso);
      conferir(pro.error);
      return {
        insumos: ((ins.data ?? []) as LinhaInsumo[]).map(linhaParaInsumo),
        produtos: ((pro.data ?? []) as LinhaProduto[]).map(linhaParaProduto),
      };
    },
  };
}
