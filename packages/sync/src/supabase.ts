import type { SupabaseClient } from '@supabase/supabase-js';
import type { Embalagem, FaixaPreco, FichaTecnica, Insumo, Movimento, Produto, TipoMovimento, Unidade } from '@origem/core';
import type { LinhaEvento } from '@origem/db';
import { PAGINA_MOVIMENTOS, type Remoto } from './remoto';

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
  custo_unitario_centavos: number | null; custo_total_centavos: number | null; referencia: string | null; aparelho: string;
  criado_em: string;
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
  faixasPreco: l.faixas_preco, ficha: l.ficha, combo: null, promocao: null, ativo: l.ativo, atualizadoEm: l.atualizado_em,
});
export const movimentoParaLinha = (m: Movimento): LinhaMovimento => ({
  id: m.id, loja_id: m.lojaId, insumo_id: m.insumoId, parte: m.parte, quantidade: m.quantidade, tipo: m.tipo,
  custo_unitario_centavos: m.custoUnitarioCentavos, custo_total_centavos: m.custoTotalCentavos,
  referencia: m.referencia, aparelho: m.aparelho, criado_em: m.criadoEm,
});
export const linhaParaMovimento = (l: LinhaMovimento): Movimento => ({
  id: l.id, lojaId: l.loja_id, insumoId: l.insumo_id, parte: l.parte, quantidade: l.quantidade, tipo: l.tipo,
  custoUnitarioCentavos: l.custo_unitario_centavos, custoTotalCentavos: l.custo_total_centavos ?? null,
  referencia: l.referencia, aparelho: l.aparelho, criadoEm: l.criado_em,
});

const PAGINA = 1000;
const MARGEM_MS = 5 * 60 * 1000;

// busca um pouco antes do cursor: transações que confirmam tarde podem ter recebido_em anterior a ele.
// Reler é inofensivo (a aplicação por última edição é idempotente).
export function comMargem(cursor: string): string {
  return new Date(new Date(cursor).getTime() - MARGEM_MS).toISOString();
}

export function remotoSupabase(cliente: SupabaseClient): Remoto {
  const conferir = (erro: { message: string } | null): void => {
    if (erro) throw new Error(erro.message);
  };
  // pagina por recebido_em (cursor do servidor) até uma página curta; PostgREST limita 1000 linhas por resposta
  async function buscarTabela<L extends { recebido_em: string }>(tabela: 'insumos' | 'produtos', cursor: string): Promise<L[]> {
    const todas: L[] = [];
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await cliente
        .from(tabela).select('*').gt('recebido_em', comMargem(cursor))
        .order('recebido_em', { ascending: true }).order('loja_id', { ascending: true }).order('id', { ascending: true })
        .range(de, de + PAGINA - 1);
      conferir(error);
      const pagina = (data ?? []) as L[];
      todas.push(...pagina);
      if (pagina.length < PAGINA) return todas;
    }
  }
  return {
    async enviarMovimentos(ms) {
      if (ms.length === 0) return;
      // insert-only: sem UPDATE em movimentos (RLS); duplicados são ignorados
      const { error } = await cliente.from('movimentos').upsert(ms.map(movimentoParaLinha), { onConflict: 'loja_id,id', ignoreDuplicates: true });
      conferir(error);
    },
    async enviarCadastros(c) {
      if (c.insumos.length > 0) {
        const { error } = await cliente.from('insumos').upsert(c.insumos.map(insumoParaLinha), { onConflict: 'loja_id,id' });
        conferir(error);
      }
      if (c.produtos.length > 0) {
        const { error } = await cliente.from('produtos').upsert(c.produtos.map(produtoParaLinha), { onConflict: 'loja_id,id' });
        conferir(error);
      }
    },
    async buscarMovimentos(desde, pagina) {
      let q = cliente.from('movimentos').select('*');
      if (desde !== null) q = q.gt('criado_em', desde);
      const de = pagina * PAGINA_MOVIMENTOS;
      const { data, error } = await q
        .order('criado_em', { ascending: true }).order('id', { ascending: true })
        .range(de, de + PAGINA_MOVIMENTOS - 1);
      conferir(error);
      return ((data ?? []) as LinhaMovimento[]).map(linhaParaMovimento);
    },
    async enviarEventos(linhas) {
      if (linhas.length === 0) return;
      // insert-only: sem UPDATE em eventos (RLS); duplicados são ignorados. `dados` sobe como jsonb.
      const { error } = await cliente.from('eventos')
        .upsert(linhas.map((l) => ({ ...l, dados: JSON.parse(l.dados) })), { onConflict: 'loja_id,id', ignoreDuplicates: true });
      conferir(error);
    },
    async baixarEventos(lojaId, pagina, tamanho) {
      const de = pagina * tamanho;
      const { data, error } = await cliente.from('eventos').select('*').eq('loja_id', lojaId)
        .order('criado_em', { ascending: true }).order('seq', { ascending: true })
        .range(de, de + tamanho - 1);
      conferir(error);
      return ((data ?? []) as (Omit<LinhaEvento, 'dados'> & { dados: unknown })[]).map((l) => ({
        id: l.id, seq: Number(l.seq), loja_id: l.loja_id, comanda_id: l.comanda_id, sessao_id: l.sessao_id, tipo: l.tipo,
        dados: JSON.stringify(l.dados), pessoa_id: l.pessoa_id, aparelho: l.aparelho, criado_em: l.criado_em,
      }));
    },
    async buscarCadastrosDesde(cursor) {
      const ins = await buscarTabela<LinhaInsumo & { recebido_em: string }>('insumos', cursor);
      const pro = await buscarTabela<LinhaProduto & { recebido_em: string }>('produtos', cursor);
      let maior = cursor; // nunca anda para trás
      for (const l of [...ins, ...pro]) if (l.recebido_em > maior) maior = l.recebido_em;
      return { insumos: ins.map(linhaParaInsumo), produtos: pro.map(linhaParaProduto), cursor: maior };
    },
  };
}
