import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ATACADO_PADRAO, normalizarFluxo, type Balanca, type FluxoPedidos, type Cliente, type Combo, type ConfigAtacado, type Embalagem, type Endereco, type FaixaPreco, type FichaTecnica, type Fornecedor, type Insumo, type Movimento,
  type Produto, type PromocaoProduto, type ReceitaInsumo, type RegraLeveN, type Tarja, type TipoMovimento, type Unidade,
} from '@origem/core';
import type { CodigoInsumo, LinhaEvento } from '@origem/db';
import { PAGINA_MOVIMENTOS, type ConfigLojaSalva, type Remoto } from './remoto';

export interface LinhaInsumo {
  id: string; loja_id: string; nome: string; unidade: Unidade; tipo: 'simples' | 'garrafa'; volume_ml: number | null;
  embalagens: Embalagem[]; estoque_minimo: number; ativo: boolean; atualizado_em: string;
  /** 0006; linha de antes da coluna pode vir sem */
  receita?: ReceitaInsumo | null; tarjas?: Tarja[];
}
export interface LinhaProduto {
  id: string; loja_id: string; nome: string; categoria: string; preco_centavos: number; codigo: string | null;
  faixas_preco: FaixaPreco[]; ficha: FichaTecnica; combo: Combo | null; promocao: PromocaoProduto | null; ativo: boolean;
  atualizado_em: string;
}
/** `dados` é a regra inteira em jsonb; id, loja e data valem pelas colunas. */
export interface LinhaRegra { id: string; loja_id: string; dados: RegraLeveN; atualizado_em: string }
export interface LinhaConfig {
  loja_id: string; desconto_maximo_percentual: number; atacado: ConfigAtacado; atacado_para_todos?: boolean; atualizado_em: string;
  /** 0008; null = nunca salvo (vale o padrão); ausente na nuvem sem a coluna */
  fluxo_pedidos?: FluxoPedidos | null;
}
export interface LinhaCliente {
  id: string; loja_id: string; nome: string; telefone: string; email: string | null; aniversario_dia: number | null;
  aniversario_mes: number | null; tipo_documento: Cliente['tipoDocumento']; documento: string | null; razao_social: string | null;
  inscricao_estadual: string | null; endereco: Endereco | null; observacoes: string; atacado_liberado: boolean; arquivado: boolean;
  anonimizado: boolean; atualizado_em: string;
}
export interface LinhaFornecedor {
  id: string; loja_id: string; nome: string; cnpj: string | null; telefone: string; celular: string; email: string | null;
  endereco: Endereco | null; observacoes: string; arquivado: boolean; atualizado_em: string;
}
export interface LinhaCodigo {
  id: string; loja_id: string; tipo: CodigoInsumo['tipo']; codigo: string; insumo_id: string | null; embalagem: string | null;
  atualizado_em: string;
}
export interface LinhaBalanca {
  id: string; loja_id: string; nome: string; marca: string; modelo: string; tipo: Balanca['tipo']; prefixo: string;
  digitos: number; ativo: boolean; atualizado_em: string;
}
export interface LinhaMovimento {
  id: string; loja_id: string; insumo_id: string; parte: 'principal' | 'aberta'; quantidade: number; tipo: TipoMovimento;
  custo_unitario_centavos: number | null; custo_total_centavos: number | null; referencia: string | null; aparelho: string;
  criado_em: string;
}

export const insumoParaLinha = (i: Insumo): LinhaInsumo => ({
  id: i.id, loja_id: i.lojaId, nome: i.nome, unidade: i.unidade, tipo: i.tipo, volume_ml: i.volumeMl,
  embalagens: i.embalagens, estoque_minimo: i.estoqueMinimo, ativo: i.ativo, atualizado_em: i.atualizadoEm,
  // sempre enviados (null / []): tirar a receita no aparelho também tira na nuvem. Exige a 0006 aplicada.
  receita: i.receita ?? null, tarjas: i.tarjas ?? [],
});
// receita e tarjas só entram quando existem, como no repo
export const linhaParaInsumo = (l: LinhaInsumo): Insumo => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, unidade: l.unidade, tipo: l.tipo, volumeMl: l.volume_ml,
  embalagens: l.embalagens, estoqueMinimo: l.estoque_minimo, ativo: l.ativo, atualizadoEm: l.atualizado_em,
  ...(l.receita == null ? {} : { receita: l.receita }),
  ...(l.tarjas && l.tarjas.length > 0 ? { tarjas: l.tarjas } : {}),
});
export const produtoParaLinha = (p: Produto): LinhaProduto => ({
  id: p.id, loja_id: p.lojaId, nome: p.nome, categoria: p.categoria, preco_centavos: p.precoCentavos, codigo: p.codigo,
  faixas_preco: p.faixasPreco, ficha: p.ficha, combo: p.combo ?? null, promocao: p.promocao ?? null, ativo: p.ativo,
  atualizado_em: p.atualizadoEm,
});
export const linhaParaProduto = (l: LinhaProduto): Produto => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, categoria: l.categoria, precoCentavos: l.preco_centavos, codigo: l.codigo,
  faixasPreco: l.faixas_preco, ficha: l.ficha, combo: l.combo ?? null, promocao: l.promocao ?? null, ativo: l.ativo,
  atualizadoEm: l.atualizado_em,
});
export const regraParaLinha = (r: RegraLeveN): LinhaRegra => ({ id: r.id, loja_id: r.lojaId, dados: r, atualizado_em: r.atualizadoEm });
// sem normalizar nem validar aqui: isso é do `repo.receberRegraLeveN`
export const linhaParaRegra = (l: LinhaRegra): RegraLeveN => ({
  ...(typeof l.dados === 'object' && l.dados !== null ? l.dados : ({} as RegraLeveN)), id: l.id, lojaId: l.loja_id, atualizadoEm: l.atualizado_em,
});
// `atacado_para_todos` e `fluxo_pedidos` ausentes (config sem o campo, ou nuvem sem a coluna) não são enviados nem
// lidos: o valor guardado fica. `fluxo_pedidos` exige a 0008 aplicada quando o caixa já salvou um caminho.
export const configParaLinha = (c: ConfigLojaSalva): LinhaConfig => ({
  loja_id: c.lojaId, desconto_maximo_percentual: c.descontoMaximoPercentual, atacado: c.atacado,
  ...(typeof c.atacadoParaTodos === 'boolean' ? { atacado_para_todos: c.atacadoParaTodos } : {}),
  ...(c.fluxoPedidos ? { fluxo_pedidos: c.fluxoPedidos } : {}), atualizado_em: c.atualizadoEm,
});
export const linhaParaConfig = (l: LinhaConfig): ConfigLojaSalva => ({
  lojaId: l.loja_id, descontoMaximoPercentual: l.desconto_maximo_percentual, atacado: { ...ATACADO_PADRAO, ...l.atacado },
  ...(typeof l.atacado_para_todos === 'boolean' ? { atacadoParaTodos: l.atacado_para_todos } : {}),
  ...(typeof l.fluxo_pedidos === 'object' && l.fluxo_pedidos !== null ? { fluxoPedidos: normalizarFluxo(l.fluxo_pedidos) } : {}),
  atualizadoEm: l.atualizado_em,
});
export const clienteParaLinha = (c: Cliente): LinhaCliente => ({
  id: c.id, loja_id: c.lojaId, nome: c.nome, telefone: c.telefone, email: c.email, aniversario_dia: c.aniversarioDia,
  aniversario_mes: c.aniversarioMes, tipo_documento: c.tipoDocumento, documento: c.documento, razao_social: c.razaoSocial,
  inscricao_estadual: c.inscricaoEstadual, endereco: c.endereco, observacoes: c.observacoes, atacado_liberado: c.atacadoLiberado,
  arquivado: c.arquivado, anonimizado: c.anonimizado, atualizado_em: c.atualizadoEm,
});
// sem validar aqui: isso é do `receberCliente`, que grava o que a nuvem mandar
export const linhaParaCliente = (l: LinhaCliente): Cliente => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, telefone: l.telefone, email: l.email, aniversarioDia: l.aniversario_dia,
  aniversarioMes: l.aniversario_mes, tipoDocumento: l.tipo_documento, documento: l.documento, razaoSocial: l.razao_social,
  inscricaoEstadual: l.inscricao_estadual, endereco: l.endereco, observacoes: l.observacoes, atacadoLiberado: l.atacado_liberado,
  arquivado: l.arquivado, anonimizado: l.anonimizado, atualizadoEm: l.atualizado_em,
});
export const fornecedorParaLinha = (f: Fornecedor): LinhaFornecedor => ({
  id: f.id, loja_id: f.lojaId, nome: f.nome, cnpj: f.cnpj, telefone: f.telefone, celular: f.celular, email: f.email,
  endereco: f.endereco, observacoes: f.observacoes, arquivado: f.arquivado, atualizado_em: f.atualizadoEm,
});
// sem validar aqui: isso é do `receberFornecedor`, que grava o que a nuvem mandar
export const linhaParaFornecedor = (l: LinhaFornecedor): Fornecedor => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, cnpj: l.cnpj, telefone: l.telefone, celular: l.celular, email: l.email,
  endereco: l.endereco, observacoes: l.observacoes, arquivado: l.arquivado, atualizadoEm: l.atualizado_em,
});
export const codigoParaLinha = (c: CodigoInsumo): LinhaCodigo => ({
  id: c.id, loja_id: c.lojaId, tipo: c.tipo, codigo: c.codigo, insumo_id: c.insumoId, embalagem: c.embalagem, atualizado_em: c.atualizadoEm,
});
export const linhaParaCodigo = (l: LinhaCodigo): CodigoInsumo => ({
  id: l.id, lojaId: l.loja_id, tipo: l.tipo, codigo: l.codigo, insumoId: l.insumo_id, embalagem: l.embalagem, atualizadoEm: l.atualizado_em,
});
export const balancaParaLinha = (b: Balanca): LinhaBalanca => ({
  id: b.id, loja_id: b.lojaId, nome: b.nome, marca: b.marca, modelo: b.modelo, tipo: b.tipo, prefixo: b.prefixo,
  digitos: b.digitos, ativo: b.ativo, atualizado_em: b.atualizadoEm,
});
// sem validar aqui: isso é do `receberBalanca`, que grava o que a nuvem mandar
export const linhaParaBalanca = (l: LinhaBalanca): Balanca => ({
  id: l.id, lojaId: l.loja_id, nome: l.nome, marca: l.marca, modelo: l.modelo, tipo: l.tipo, prefixo: l.prefixo,
  digitos: l.digitos as Balanca['digitos'], ativo: l.ativo, atualizadoEm: l.atualizado_em,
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
  async function buscarTabela<L extends { recebido_em: string }>(
    tabela: 'insumos' | 'produtos' | 'regras_leve_n' | 'config_loja' | 'clientes' | 'fornecedores' | 'codigos_insumo' | 'balancas', cursor: string,
  ): Promise<L[]> {
    const todas: L[] = [];
    for (let de = 0; ; de += PAGINA) {
      let q = cliente
        .from(tabela).select('*').gt('recebido_em', comMargem(cursor))
        .order('recebido_em', { ascending: true }).order('loja_id', { ascending: true });
      if (tabela !== 'config_loja') q = q.order('id', { ascending: true }); // config_loja: uma linha por loja, sem id
      const { data, error } = await q.range(de, de + PAGINA - 1);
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
      if (c.regrasLeveN.length > 0) {
        const { error } = await cliente.from('regras_leve_n').upsert(c.regrasLeveN.map(regraParaLinha), { onConflict: 'loja_id,id' });
        conferir(error);
      }
      if (c.configsLoja.length > 0) {
        const { error } = await cliente.from('config_loja').upsert(c.configsLoja.map(configParaLinha), { onConflict: 'loja_id' });
        conferir(error);
      }
      if (c.clientes.length > 0) {
        const { error } = await cliente.from('clientes').upsert(c.clientes.map(clienteParaLinha), { onConflict: 'loja_id,id' });
        conferir(error);
      }
      if (c.fornecedores.length > 0) {
        const { error } = await cliente.from('fornecedores').upsert(c.fornecedores.map(fornecedorParaLinha), { onConflict: 'loja_id,id' });
        conferir(error);
      }
      if (c.codigosInsumo.length > 0) {
        // o mesmo código aprendido offline em dois aparelhos tem ids diferentes: conflita pela chave natural, não pelo id
        // (0005: o trigger mantém o id da nuvem e a edição mais nova)
        const { error } = await cliente.from('codigos_insumo').upsert(c.codigosInsumo.map(codigoParaLinha), { onConflict: 'loja_id,tipo,codigo' });
        conferir(error);
      }
      if (c.balancas && c.balancas.length > 0) {
        // exige a 0007 aplicada
        const { error } = await cliente.from('balancas').upsert(c.balancas.map(balancaParaLinha), { onConflict: 'loja_id,id' });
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
      const reg = await buscarTabela<LinhaRegra & { recebido_em: string }>('regras_leve_n', cursor);
      const cfg = await buscarTabela<LinhaConfig & { recebido_em: string }>('config_loja', cursor);
      const cli = await buscarTabela<LinhaCliente & { recebido_em: string }>('clientes', cursor);
      const forn = await buscarTabela<LinhaFornecedor & { recebido_em: string }>('fornecedores', cursor);
      const cod = await buscarTabela<LinhaCodigo & { recebido_em: string }>('codigos_insumo', cursor);
      const bal = await buscarTabela<LinhaBalanca & { recebido_em: string }>('balancas', cursor);
      let maior = cursor; // nunca anda para trás
      for (const l of [...ins, ...pro, ...reg, ...cfg, ...cli, ...forn, ...cod, ...bal]) if (l.recebido_em > maior) maior = l.recebido_em;
      return {
        insumos: ins.map(linhaParaInsumo), produtos: pro.map(linhaParaProduto),
        regrasLeveN: reg.map(linhaParaRegra), configsLoja: cfg.map(linhaParaConfig),
        clientes: cli.map(linhaParaCliente), fornecedores: forn.map(linhaParaFornecedor),
        codigosInsumo: cod.map(linhaParaCodigo), balancas: bal.map(linhaParaBalanca), cursor: maior,
      };
    },
  };
}
