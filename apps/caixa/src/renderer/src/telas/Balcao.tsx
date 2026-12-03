import { useCallback, useEffect, useRef, useState } from 'react';
import type { Balanca, Conta, EstadoComanda, ItemLancadoEntrada, Produto } from '@origem/core';
import { msgErro } from '@origem/ui';
import { useAtualizar, useComanda, useExecutor } from './comum';

/** Como a última venda terminou (para o aviso do carrinho vazio). */
export interface FimDaVenda { situacao: 'fechada' | 'cancelada'; totalCentavos: number }

export interface VendaBalcao {
  comandaId: string;
  /** a venda aberta; null antes do primeiro item (a comanda só nasce no primeiro lançamento) */
  estado: EstadoComanda | null;
  conta: Conta | null;
  /** abre a comanda de balcão se ainda não existe e lança, na fila (um lançamento por vez); o erro do servidor sobe (quem chama mostra) */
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
  const [comandaId, setComandaIdState] = useState<string>(() => crypto.randomUUID());
  const [fim, setFim] = useState<FimDaVenda | null>(null);
  const { dados, recarregar } = useComanda(comandaId);
  const ex = useExecutor(recarregar);
  /** a venda da vez já, sem esperar o React renderizar (o `lancar` que esperava a retomada usa este) */
  const idAtual = useRef(comandaId);
  /** comandas que sabemos que já existem (a retomada e as que este hook abriu): não se abre de novo */
  const existentes = useRef(new Set<string>());
  /** a procura da venda aberta; `lancar` espera ela terminar, para um bipe logo ao abrir cair na venda retomada */
  const retomada = useRef<Promise<void>>(Promise.resolve());
  const trocarVenda = useCallback((id: string) => { idAtual.current = id; setComandaIdState(id); }, []);

  useEffect(() => {
    let vivo = true;
    retomada.current = Promise.resolve().then(() => window.api.comandasAbertas()).then((abertas) => {
      const antiga = abertas.filter((c) => c.balcao).sort((x, y) => x.abertaEm.localeCompare(y.abertaEm))[0];
      if (vivo && antiga) { existentes.current.add(antiga.id); trocarVenda(antiga.id); }
    }, () => {});
    return () => { vivo = false; };
  }, [trocarVenda]);

  // `dados` pode ainda ser da venda anterior logo depois de trocar o id
  const daVez = dados && dados.estado.id === comandaId ? dados : null;
  const situacao = daVez?.estado.situacao;
  useEffect(() => {
    if (!daVez || daVez.estado.situacao === 'aberta') return;
    setFim({ situacao: daVez.estado.situacao, totalCentavos: daVez.conta.totalCentavos });
    trocarVenda(crypto.randomUUID());
  }, [situacao, comandaId]); // só quando a situação da venda da vez muda (o resto de `daVez` muda a cada leitura)

  const aberta = daVez && daVez.estado.situacao === 'aberta' ? daVez : null;

  if (daVez) existentes.current.add(comandaId);

  async function lancarJa(itens: ItemLancadoEntrada[]) {
    await retomada.current;
    const id = idAtual.current;
    if (!existentes.current.has(id)) {
      await ex.executarOuLancar(`abrir:${id}`, () => ({ tipo: 'abrir', comandaId: id, mesaId: null, cartao: null, balcao: true }));
      existentes.current.add(id);
    }
    await ex.executarOuLancar(`lancar:${itens.map((i) => i.id).join(',')}`, (loteId) => ({ tipo: 'lancar', comandaId: id, loteId, itens }));
  }

  /** os lançamentos em fila, um depois do outro: um bipe ou toque com outro em andamento espera a vez (não falha com "Aguarde…") */
  const fila = useRef<Promise<void>>(Promise.resolve());
  function lancar(itens: ItemLancadoEntrada[]): Promise<void> {
    setFim(null);
    const vez = fila.current.then(() => lancarJa(itens));
    fila.current = vez.catch(() => {}); // um que falhou não trava os seguintes
    return vez;
  }

  const novaVenda = useCallback(() => { trocarVenda(crypto.randomUUID()); setFim(null); }, [trocarVenda]);

  return {
    comandaId, estado: aberta?.estado ?? null, conta: aberta?.conta ?? null, lancar,
    recarregar: () => void recarregar(), novaVenda, fim,
  };
}

/** Os produtos da loja (todos, inclusive os desativados, para mostrar o nome do que já foi lançado). */
export function useProdutosDaVenda(): { produtos: Map<string, Produto>; balancas: Balanca[]; erro: string | null } {
  const [produtos, setProdutos] = useState<Map<string, Produto>>(new Map());
  const [balancas, setBalancas] = useState<Balanca[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  useAtualizar(async () => {
    try {
      setProdutos(new Map((await window.api.listarProdutos()).map((p) => [p.id, p])));
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
    // as balanças ativas, para ler as etiquetas no bipe; sem elas, o bipe só acha produto pelo código (nunca trava a venda)
    try {
      setBalancas(await window.api.listarBalancas());
    } catch {
      setBalancas((b) => (b.length === 0 ? b : []));
    }
  }, null);
  return { produtos, balancas, erro };
}
