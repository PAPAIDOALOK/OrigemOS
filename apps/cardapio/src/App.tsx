import { useEffect, useMemo, useRef, useState } from 'react';
import type { ItemLancadoEntrada, ProdutoCardapio } from '@origem/core';
import { itemSemEscolhas, Logo, temEscolhas } from '@origem/ui';
import { Acompanhar, esquecerPedido, lembrarPedido, pedidoLembrado, type PedidoLembrado } from './Acompanhar';
import { useTema } from './tema';
import { criarApi, ErroApi, type Buscar, type RespostaCardapio } from './api';
import { Sacola, totalDaSacola, type LinhaSacola } from './Sacola';
import { erroDeUnidades, FILTRO_INICIAL, FolhaDoProduto, juntarNaSacola, sacolaAtualizada, useProdutos, Vitrine, type Filtro } from './vitrine';

const fotoDoCaixa = (p: ProdutoCardapio): string | null => (p.temFoto ? `/cardapio/fotos/${encodeURIComponent(p.id)}.jpg` : null);

export function App({ buscar, token }: { buscar?: Buscar; token?: string | null } = {}) {
  const m = token !== undefined ? token : new URLSearchParams(location.search).get('m');
  const api = useMemo(() => criarApi(buscar ?? ((u, i) => fetch(u, i)), m), [buscar, m]);
  const marca = useTema(api);
  const [dados, setDados] = useState<RespostaCardapio | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_INICIAL);
  const [sacola, setSacola] = useState<LinhaSacola[]>([]);
  const [aberto, setAberto] = useState<ProdutoCardapio | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [lembrado, setLembrado] = useState<PedidoLembrado | null>(() => pedidoLembrado(m));
  const [mesaEnviada, setMesaEnviada] = useState(false);
  const pedidoId = useRef<string | null>(null);

  useEffect(() => {
    let vivo = true;
    api.cardapio().then((d) => { if (vivo) setDados(d); }, (e: unknown) => {
      if (vivo) setRecusa(e instanceof Error ? e.message : 'Não foi possível abrir o cardápio');
    });
    return () => { vivo = false; };
  }, [api]);

  // a sacola mudou: o próximo envio é outro pedido (o mesmo id só se repete numa nova tentativa igual)
  useEffect(() => { pedidoId.current = null; }, [sacola]);

  const produtos = useProdutos(dados?.cardapio ?? null);

  if (recusa) {
    return (
      <main className="app">
        <header className="topo"><Logo className="logo-topo" imagem={marca.imagem} /></header>
        <p className="recusa" role="alert">{recusa}</p>
      </main>
    );
  }
  if (!dados) return <main className="app"><header className="topo"><Logo className="logo-topo" imagem={marca.imagem} /></header><p className="carregando">Carregando o cardápio…</p></main>;

  const { alvo } = dados;
  const podePedir = dados.aberto && dados.aceitaPedidos;

  function pôrNaSacola(p: ProdutoCardapio, item: ItemLancadoEntrada) {
    const erro = erroDeUnidades(sacola, item.quantidade);
    setErroEnvio(erro);
    if (!erro) setSacola((atual) => juntarNaSacola(atual, p, item, produtos));
  }

  function adicionar(p: ProdutoCardapio) {
    if (p.esgotado) return;
    const { porId } = produtos;
    if (temEscolhas(porId.get(p.id)!, porId)) setAberto(p);
    else pôrNaSacola(p, itemSemEscolhas(porId.get(p.id)!, porId));
  }

  async function enviar(contato: { nome: string; telefone: string }) {
    if (enviando) return;
    pedidoId.current ??= crypto.randomUUID();
    setEnviando(true);
    setErroEnvio(null);
    try {
      const r = await api.enviar({
        pedidoId: pedidoId.current,
        itens: sacola.map((l) => ({
          produtoId: l.item.produtoId, quantidade: l.item.quantidade, precoVistoCentavos: l.unitCentavos,
          ...(l.item.observacao ? { observacao: l.item.observacao.trim() } : {}),
          escolhas: l.item.escolhas,
          ...(l.item.escolhasCombo ? { escolhasCombo: l.item.escolhasCombo } : {}),
          ...(l.item.sabores ? { sabores: l.item.sabores } : {}),
          ...(l.item.removidos ? { removidos: l.item.removidos } : {}),
        })),
        totalVistoCentavos: totalDaSacola(sacola),
        ...(alvo.tipo === 'balcao' ? { nome: contato.nome, ...(contato.telefone ? { telefone: contato.telefone } : {}) } : {}),
      });
      setSacola([]);
      if (alvo.tipo === 'balcao') {
        const p = { pedidoId: r.pedidoId, numero: r.numero, token: m, em: Date.now() };
        lembrarPedido(p);
        setLembrado(p);
      } else setMesaEnviada(true);
    } catch (e) {
      let msg = e instanceof ErroApi || e instanceof Error ? e.message : 'Não foi possível enviar o pedido';
      if (e instanceof ErroApi && e.status === 422) {
        // o cardápio mudou desde que a página abriu: busca de novo, refaz os preços e tira o que acabou
        try {
          const novo = await api.cardapio();
          setDados(novo);
          setSacola((atual) => sacolaAtualizada(atual, novo.cardapio));
          msg = `${msg}. Sacola atualizada: confira e envie de novo`;
        } catch { /* sem rede: fica a mensagem do servidor */ }
      }
      setErroEnvio(msg);
    } finally {
      setEnviando(false);
    }
  }

  const titulo = alvo.tipo === 'balcao' ? 'Balcão' : `Mesa ${alvo.numero}`;
  const cabeca = (
    <header className="topo">
      <Logo className="logo-topo" imagem={marca.imagem} />
      <div className="topo-info">
        <h1>{titulo}</h1>
        <p className={`situacao ${dados.aberto ? 'aberto' : 'fechado'}`}>{dados.textoStatus}</p>
      </div>
    </header>
  );

  if (alvo.tipo === 'balcao' && lembrado) {
    return (
      <main className="app">
        {cabeca}
        <Acompanhar api={api} pedido={lembrado} aoNovo={() => { esquecerPedido(); setLembrado(null); }} />
      </main>
    );
  }
  if (mesaEnviada && alvo.tipo === 'mesa') {
    return (
      <main className="app">
        {cabeca}
        <section className="acompanhar">
          <h2>Pedido enviado para a cozinha. Mesa {alvo.numero}</h2>
          <button type="button" className="primario" onClick={() => setMesaEnviada(false)}>Fazer outro pedido</button>
        </section>
      </main>
    );
  }

  if (aberto) {
    return (
      <main className="app">
        {cabeca}
        <FolhaDoProduto produto={aberto} produtos={produtos} aoPor={pôrNaSacola} aoVoltar={() => setAberto(null)} />
      </main>
    );
  }

  return (
    <main className="app">
      {cabeca}
      <Vitrine cardapio={dados.cardapio} produtos={produtos} podePedir={podePedir} fotoDe={fotoDoCaixa} aoAdicionar={adicionar}
        filtro={filtro} aoFiltrar={setFiltro} />
      {podePedir && <Sacola linhas={sacola} alvo={alvo} enviando={enviando} erro={erroEnvio} aoMudar={setSacola} aoEnviar={(c) => void enviar(c)} />}
    </main>
  );
}
