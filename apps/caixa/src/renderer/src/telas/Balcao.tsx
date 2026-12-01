import { useCallback, useEffect, useState } from 'react';
import type { Conta, EstadoComanda, ItemLancadoEntrada, Produto } from '@origem/core';
import { msgErro } from '@origem/ui';
import { useAtualizar, useComanda, useExecutor } from './comum';

/** Como a última venda terminou (para o aviso do carrinho vazio). */
export interface FimDaVenda { situacao: 'fechada' | 'cancelada'; totalCentavos: number }

export interface VendaBalcao {
  comandaId: string;
  /** a venda aberta; null antes do primeiro item (a comanda só nasce no primeiro lançamento) */
  estado: EstadoComanda | null;
  conta: Conta | null;
  /** abre a comanda de balcão se ainda não existe e lança; o erro do servidor sobe (quem chama mostra) */
  lancar(itens: ItemLancadoEntrada[]): Promise<void>;
  recarregar(): void;
  novaVenda(): void;
  /** a venda anterior acabou de fechar ou ser cancelada; some no próximo lançamento */
  fim: FimDaVenda | null;
}

/**
 * A venda de balcão: retoma a mais antiga aberta (em vez de deixá-la órfã), lança, e recomeça sozinha
 * depois de fechar ou cancelar. A comanda (sem mesa nem cartão) só é aberta no primeiro lançamento.
 */
export function useVendaBalcao(): VendaBalcao {
  const [comandaId, setComandaId] = useState<string>(() => crypto.randomUUID());
  const [fim, setFim] = useState<FimDaVenda | null>(null);
  const { dados, recarregar } = useComanda(comandaId);
  const ex = useExecutor(recarregar);

  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.comandasAbertas()).then((abertas) => {
      const antiga = abertas.filter((c) => c.balcao).sort((x, y) => x.abertaEm.localeCompare(y.abertaEm))[0];
      if (vivo && antiga) setComandaId(antiga.id);
    }, () => {});
    return () => { vivo = false; };
  }, []);

  // `dados` pode ainda ser da venda anterior logo depois de trocar o id
  const daVez = dados && dados.estado.id === comandaId ? dados : null;
  const situacao = daVez?.estado.situacao;
  useEffect(() => {
    if (!daVez || daVez.estado.situacao === 'aberta') return;
    setFim({ situacao: daVez.estado.situacao, totalCentavos: daVez.conta.totalCentavos });
    setComandaId(crypto.randomUUID());
  }, [situacao, comandaId]); // só quando a situação da venda da vez muda (o resto de `daVez` muda a cada leitura)

  const aberta = daVez && daVez.estado.situacao === 'aberta' ? daVez : null;

  async function lancar(itens: ItemLancadoEntrada[]) {
    setFim(null);
    if (!daVez) await ex.executarOuLancar(`abrir:${comandaId}`, () => ({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true }));
    await ex.executarOuLancar(`lancar:${itens.map((i) => i.id).join(',')}`, (loteId) => ({ tipo: 'lancar', comandaId, loteId, itens }));
  }

  const novaVenda = useCallback(() => { setComandaId(crypto.randomUUID()); setFim(null); }, []);

  return {
    comandaId, estado: aberta?.estado ?? null, conta: aberta?.conta ?? null, lancar,
    recarregar: () => void recarregar(), novaVenda, fim,
  };
}

/** Os produtos da loja (todos, inclusive os desativados, para mostrar o nome do que já foi lançado). */
export function useProdutosDaVenda(): { produtos: Map<string, Produto>; erro: string | null } {
  const [produtos, setProdutos] = useState<Map<string, Produto>>(new Map());
  const [erro, setErro] = useState<string | null>(null);
  useAtualizar(async () => {
    try {
      setProdutos(new Map((await window.api.listarProdutos()).map((p) => [p.id, p])));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, null);
  return { produtos, erro };
}
