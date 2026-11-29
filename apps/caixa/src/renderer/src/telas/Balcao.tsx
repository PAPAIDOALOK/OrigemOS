import { useEffect, useState } from 'react';
import type { ItemLancadoEntrada, Pessoa, Produto } from '@origem/core';
import { ComandaView, LancarItem, msgErro, reais } from '@origem/ui';
import { Fechamento } from './Fechamento';
import { ClienteDaComanda } from './clientes/ParaQuemFicaAConta';
import { PedirDados, useAtualizar, useComanda, useExecutor } from './comum';
import './telas.css';

/** Venda de balcão: lança e recebe na mesma tela. A comanda (sem mesa nem cartão) só é aberta no primeiro envio. */
export function Balcao() {
  const [comandaId, setComandaId] = useState<string>(() => crypto.randomUUID());
  const [produtos, setProdutos] = useState<Map<string, Produto>>(new Map());
  const [pessoas, setPessoas] = useState<Map<string, Pessoa>>(new Map());
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [erroCadastro, setErroCadastro] = useState<string | null>(null);
  const { dados, recarregar } = useComanda(comandaId);
  const ex = useExecutor(recarregar);

  // retoma a venda de balcão que ficou aberta (a mais antiga), em vez de deixá-la órfã
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.comandasAbertas()).then((abertas) => {
      const antiga = abertas.filter((c) => c.balcao).sort((x, y) => x.abertaEm.localeCompare(y.abertaEm))[0];
      if (vivo && antiga) setComandaId(antiga.id);
    }, () => {});
    return () => { vivo = false; };
  }, []);

  useAtualizar(async () => {
    try {
      const [ps, pe] = await Promise.all([window.api.listarProdutos(), window.api.listarPessoas()]);
      setProdutos(new Map(ps.map((p) => [p.id, p])));
      setPessoas(new Map(pe.map((p) => [p.id, p])));
      setErroCadastro(null);
    } catch (e) {
      setErroCadastro(msgErro(e));
    }
  }, null);

  async function lancar(itens: ItemLancadoEntrada[]) {
    if (!dados) await ex.executarOuLancar('abrir', () => ({ tipo: 'abrir', comandaId, mesaId: null, cartao: null, balcao: true }));
    await ex.executarOuLancar(`lancar:${itens.map((i) => i.id).join(',')}`, (loteId) => ({ tipo: 'lancar', comandaId, loteId, itens }));
  }

  const encerrada = dados !== null && dados.estado.situacao !== 'aberta';
  const novaVenda = () => { setComandaId(crypto.randomUUID()); setCancelando(null); ex.limparErro(); };

  return (
    <div className="tela balcao">
      {erroCadastro && <p className="erro" role="alert">{erroCadastro}</p>}
      {dados && <ClienteDaComanda estado={dados.estado} recarregar={recarregar} />}
      {dados && (
        <ComandaView estado={dados.estado} conta={dados.conta} produtos={produtos} pessoas={pessoas}
          acoes={dados.estado.situacao === 'aberta' ? { cancelar: (itemId) => { ex.limparErro(); setCancelando(itemId); } } : {}} />
      )}
      {cancelando && (
        <PedirDados titulo="Cancelar item" motivo pin ocupado={ex.ocupado} aoVoltar={() => setCancelando(null)}
          aoConfirmar={(d) => void ex.executar(`cancelar_item:${cancelando}`,
            () => ({ tipo: 'cancelar_item', comandaId, itemId: cancelando, motivo: d.motivo }), d.pin).then((id) => { if (id) setCancelando(null); })} />
      )}
      {ex.erro && <p className="erro" role="alert">{ex.erro}</p>}
      {!encerrada && (
        <section>
          <h3>Lançar itens</h3>
          <LancarItem produtos={[...produtos.values()].filter((p) => p.ativo)} aoLancar={lancar} />
        </section>
      )}
      {dados && <Fechamento estado={dados.estado} conta={dados.conta} produtos={produtos} recarregar={recarregar} />}
      {encerrada && dados && (
        <div className="painel">
          <p className="ok">{dados.estado.situacao === 'fechada' ? 'Venda concluída' : 'Venda cancelada'}</p>
          {dados.estado.situacao === 'fechada' && <p>Total {reais(dados.conta.totalCentavos)}</p>}
          <button type="button" className="primario" onClick={novaVenda}>Nova venda</button>
        </div>
      )}
    </div>
  );
}
