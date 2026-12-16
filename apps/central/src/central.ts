// Todo o acesso à central (Supabase) do painel do dono fica aqui; as telas só chamam estes métodos.
// O RLS da central deixa passar só o dono: quem não lê a própria linha em `donos` não é dono.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PeriodoDePagamento } from '@origem/core';

export type SupabaseLike = Pick<SupabaseClient, 'auth' | 'from' | 'rpc'>;

export const NAO_E_DONO = 'Esta conta não é de dono';
export const MSG_PLANO_EXISTE = 'Já existe um plano com esse nome';

export interface Plano {
  id: string; nome: string; ordem: number;
  precoMensal: number; precoSemestral: number; precoAnual: number;
  frase: string; itens: string[]; maisEscolhido: boolean;
}

export interface Loja {
  id: string; nome: string; planoId: string | null;
  situacaoManual: 'bloqueada' | 'vitalicia' | null;
  testeAte: string | null; pagoAte: string | null;
  ultimoContato: string | null; versaoApp: string | null; criadoEm: string;
}

export interface Pagamento { id: string; valorCentavos: number; periodo: PeriodoDePagamento; pagoEm: string; ate: string; criadoEm: string }
export interface Correcao { id: string; de: string | null; para: string | null; motivo: string; em: string }
export interface Aparelho { id: string; nome: string; ativadoEm: string; ultimoContato: string | null }

export interface Implementacao { titulo: string; texto: string; precoCentavos: number }
export interface ConfigCentral { whatsappVendas: string; implementacao: Implementacao | null }

export interface DetalheLoja { loja: Loja; pagamentos: Pagamento[]; correcoes: Correcao[]; aparelhos: Aparelho[] }

type Linha = Record<string, unknown>;
const txt = (x: unknown): string => (typeof x === 'string' ? x : '');
const txtOuNull = (x: unknown): string | null => (typeof x === 'string' ? x : null);
const num = (x: unknown): number => (typeof x === 'number' ? x : 0);

export class Central {
  constructor(private readonly sb: SupabaseLike) {}

  private async ler(tabela: string, filtros: [string, string][] = [], ordem?: string): Promise<Linha[]> {
    let q = this.sb.from(tabela).select('*');
    for (const [c, v] of filtros) q = q.eq(c, v);
    const r = await (ordem ? q.order(ordem) : q);
    if (r.error) throw new Error(r.error.message);
    return (r.data ?? []) as Linha[];
  }

  private async escrever(p: PromiseLike<{ error: { message: string } | null }>): Promise<void> {
    const r = await p;
    if (r.error) throw new Error(r.error.message);
  }

  private async chamar<T>(nome: string, args: Record<string, unknown>): Promise<T> {
    const r = await this.sb.rpc(nome, args);
    if (r.error) throw new Error(r.error.message);
    return r.data as T;
  }

  // ---------- sessão ----------

  /** O e-mail da sessão aberta, só se for de dono; `null` sem sessão. Lança `NAO_E_DONO` para outra conta. */
  async sessao(): Promise<string | null> {
    const { data } = await this.sb.auth.getSession();
    const email = data.session?.user.email?.toLowerCase();
    if (!email) return null;
    if (!(await this.eDono(email))) throw new Error(NAO_E_DONO);
    return email;
  }

  /** `false` só quando a linha não existe; erro de rede ou do servidor lança (a tela mostra o erro e não desloga). */
  private async eDono(email: string): Promise<boolean> {
    const r = await this.sb.from('donos').select('email').eq('email', email).maybeSingle();
    if (r.error) throw new Error(r.error.message);
    return r.data !== null;
  }

  async entrar(email: string, senha: string): Promise<string> {
    const limpo = email.trim().toLowerCase();
    const r = await this.sb.auth.signInWithPassword({ email: limpo, password: senha });
    if (r.error) throw new Error('E-mail ou senha incorretos');
    if (!(await this.eDono(limpo))) {
      await this.sb.auth.signOut();
      throw new Error(NAO_E_DONO);
    }
    return limpo;
  }

  async sair(): Promise<void> {
    await this.sb.auth.signOut();
  }

  // ---------- leitura ----------

  private static loja(l: Linha): Loja {
    const m = l['situacao_manual'];
    return {
      id: txt(l['id']), nome: txt(l['nome']), planoId: txtOuNull(l['plano_id']),
      situacaoManual: m === 'bloqueada' || m === 'vitalicia' ? m : null,
      testeAte: txtOuNull(l['teste_ate']), pagoAte: txtOuNull(l['pago_ate']),
      ultimoContato: txtOuNull(l['ultimo_contato']), versaoApp: txtOuNull(l['versao_app']), criadoEm: txt(l['criado_em']),
    };
  }

  async lojas(): Promise<Loja[]> {
    return (await this.ler('lojas_clientes', [], 'nome')).map(Central.loja);
  }

  async detalhe(id: string): Promise<DetalheLoja | null> {
    const [lojas, pags, cors, apars] = await Promise.all([
      this.ler('lojas_clientes', [['id', id]]),
      this.ler('pagamentos', [['loja_id', id]]),
      this.ler('correcoes', [['loja_id', id]]),
      this.ler('aparelhos', [['loja_id', id]]),
    ]);
    const l = lojas[0];
    if (!l) return null;
    const recentes = <T,>(xs: T[], chave: (x: T) => string): T[] => [...xs].sort((a, b) => chave(b).localeCompare(chave(a)));
    return {
      loja: Central.loja(l),
      pagamentos: recentes(pags.map((p) => ({
        id: txt(p['id']), valorCentavos: num(p['valor_centavos']), periodo: txt(p['periodo']) as PeriodoDePagamento,
        pagoEm: txt(p['pago_em']), ate: txt(p['ate']), criadoEm: txt(p['criado_em']),
      })), (p) => p.pagoEm + p.criadoEm),
      correcoes: recentes(cors.map((c) => ({
        id: txt(c['id']), de: txtOuNull(c['de']), para: txtOuNull(c['para']), motivo: txt(c['motivo']), em: txt(c['em']),
      })), (c) => c.em),
      aparelhos: apars.map((a) => ({
        id: txt(a['id']), nome: txt(a['nome']), ativadoEm: txt(a['ativado_em']), ultimoContato: txtOuNull(a['ultimo_contato']),
      })),
    };
  }

  async planos(): Promise<Plano[]> {
    return (await this.ler('planos', [], 'ordem')).map((p) => ({
      id: txt(p['id']), nome: txt(p['nome']), ordem: num(p['ordem']),
      precoMensal: num(p['preco_mensal']), precoSemestral: num(p['preco_semestral']), precoAnual: num(p['preco_anual']),
      frase: txt(p['frase']), itens: Array.isArray(p['itens']) ? p['itens'].filter((i): i is string => typeof i === 'string') : [],
      maisEscolhido: p['mais_escolhido'] === true,
    }));
  }

  async config(): Promise<ConfigCentral> {
    const c = (await this.ler('config'))[0];
    const i = c?.['implementacao'] as Partial<Implementacao> | null | undefined;
    return {
      whatsappVendas: txt(c?.['whatsapp_vendas']),
      implementacao: i && typeof i === 'object'
        ? { titulo: txt(i.titulo), texto: txt(i.texto), precoCentavos: num(i.precoCentavos) }
        : null,
    };
  }

  // ---------- escrita direta (RLS do dono) ----------

  /** Plano novo é inserido (um id que já existe dá `MSG_PLANO_EXISTE`, nunca sobrescreve); o que já existe é atualizado. */
  async salvarPlano(p: Plano, novo = false): Promise<void> {
    const linha = {
      id: p.id, nome: p.nome, ordem: p.ordem, preco_mensal: p.precoMensal, preco_semestral: p.precoSemestral,
      preco_anual: p.precoAnual, frase: p.frase, itens: p.itens, mais_escolhido: p.maisEscolhido,
    };
    if (!novo) return this.escrever(this.sb.from('planos').upsert(linha));
    const r = await this.sb.from('planos').insert(linha);
    if (r.error) throw new Error(r.error.code === '23505' ? MSG_PLANO_EXISTE : r.error.message);
  }

  salvarWhatsapp(whatsappVendas: string): Promise<void> {
    return this.escrever(this.sb.from('config').update({ whatsapp_vendas: whatsappVendas }).eq('id', true as never));
  }

  salvarImplementacao(i: Implementacao | null): Promise<void> {
    return this.escrever(this.sb.from('config').update({ implementacao: i }).eq('id', true as never));
  }

  /** "Mudar plano" não tem função: é um update direto, que o RLS do dono permite. */
  mudarPlano(lojaId: string, planoId: string): Promise<void> {
    return this.escrever(this.sb.from('lojas_clientes').update({ plano_id: planoId }).eq('id', lojaId));
  }

  // ---------- funções do dono ----------

  async novaLoja(nome: string, planoId: string | null, diasTeste: number): Promise<{ lojaId: string; codigo: string }> {
    const r = await this.chamar<{ loja_id: string; codigo: string }>('nova_loja', { p_nome: nome, p_plano_id: planoId, p_dias_teste: diasTeste });
    return { lojaId: r.loja_id, codigo: r.codigo };
  }

  novoCodigo(lojaId: string): Promise<string> {
    return this.chamar<string>('novo_codigo', { p_loja_id: lojaId });
  }

  async registrarPagamento(lojaId: string, valorCentavos: number, periodo: PeriodoDePagamento, pagoEm: string): Promise<void> {
    await this.chamar('registrar_pagamento', { p_loja_id: lojaId, p_valor_centavos: valorCentavos, p_periodo: periodo, p_pago_em: pagoEm });
  }

  async corrigirPagoAte(lojaId: string, data: string, motivo: string): Promise<void> {
    await this.chamar('corrigir_pago_ate', { p_loja_id: lojaId, p_data: data, p_motivo: motivo });
  }

  async bloquear(lojaId: string): Promise<void> { await this.chamar('bloquear', { p_loja_id: lojaId }); }
  async liberar(lojaId: string): Promise<void> { await this.chamar('liberar', { p_loja_id: lojaId }); }
  async vitalicia(lojaId: string, ligar: boolean): Promise<void> { await this.chamar('vitalicia', { p_loja_id: lojaId, p_ligar: ligar }); }
}

export const criarCentral = (sb: SupabaseLike): Central => new Central(sb);
