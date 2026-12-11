// O site da loja online (`vite build --mode online`): o mesmo cardápio e a mesma sacola do QR, com o cardápio publicado
// na nuvem, o Finalizar (entrega ou retirada, pagamento na entrega) e o acompanhamento pelo `#p=<codigo>`.
import { useEffect, useMemo, useState } from 'react';
import type { ItemLancadoEntrada, ProdutoCardapio } from '@origem/core';
import { itemSemEscolhas, Logo, reais, temaValido, temEscolhas } from '@origem/ui';
import type { Buscar } from '../api';
import { Sacola, totalDaSacola, type LinhaSacola } from '../Sacola';
import { useTema } from '../tema';
import { erroDeUnidades, FILTRO_INICIAL, FolhaDoProduto, juntarNaSacola, sacolaAtualizada, useProdutos, Vitrine, type Filtro } from '../vitrine';
import { AcompanharOnline } from './AcompanharOnline';
import { criarApiOnline, ErroOnline, lerConfig, type ApiOnline, type DadosOnline } from './apiOnline';
import { Finalizar, type DadosDoPedido } from './Finalizar';

export const MSG_LOJA_FECHADA = 'Loja fechada agora';
/** as recusas do banco que pedem o cardápio de novo (o preço mudou ou o item saiu) */
const MUDOU_O_CARDAPIO = ['O preço de um item mudou', 'Um item não está mais disponível'];

const CHAVE_VISITANTE = 'origem.loja.visitante';
const CHAVE_DIA_DA_VISITA = 'origem.loja.visita';

/** De onde o cliente veio (`?de=whatsapp|instagram|qr|...`); sem o parâmetro, "direto". */
export function origemDaVisita(busca: string): string {
  const de = (new URLSearchParams(busca).get('de') ?? '').trim().slice(0, 60);
  return de === '' ? 'direto' : de;
}

/** O dia de hoje na loja (Brasília), como a nuvem conta a visita. */
const hoje = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/** Conta a visita uma vez por dia neste aparelho, com um id aleatório guardado no navegador (nada pessoal). */
function contarVisitaDoDia(api: ApiOnline, de: string): void {
  try {
    const dia = hoje();
    if (localStorage.getItem(CHAVE_DIA_DA_VISITA) === dia) return;
    let id = localStorage.getItem(CHAVE_VISITANTE);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(CHAVE_VISITANTE, id);
    }
    localStorage.setItem(CHAVE_DIA_DA_VISITA, dia);
    void api.contarVisita(id, de).catch(() => { /* a visita não atrapalha o cardápio */ });
  } catch { /* sem Storage: não conta */ }
}

const codigoDoHash = (): string | null => {
  const m = /^#p=([^&]+)/.exec(location.hash);
  return m ? decodeURIComponent(m[1]!) : null;
};

export function AppOnline({ buscar: buscarDado }: { buscar?: Buscar } = {}) {
  const buscar = useMemo<Buscar>(() => buscarDado ?? ((u, i) => fetch(u, i)), [buscarDado]);
  const [api, setApi] = useState<ApiOnline | null>(null);
  const [dados, setDados] = useState<DadosOnline | null>(null);
  const [recusa, setRecusa] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>(FILTRO_INICIAL);
  const [sacola, setSacola] = useState<LinhaSacola[]>([]);
  const [aberto, setAberto] = useState<ProdutoCardapio | null>(null);
  const [finalizando, setFinalizando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [codigo, setCodigo] = useState<string | null>(codigoDoHash);
  const [numeroFeito, setNumeroFeito] = useState<number | null>(null);

  const fonteDoTema = useMemo(() => ({ tema: async () => (dados && temaValido(dados.tema) ? dados.tema : null) }), [dados]);
  const marca = useTema(fonteDoTema);
  const produtos = useProdutos(dados?.cardapio ?? null);
  const nomes = useMemo(() => new Map([...produtos.porId.values()].map((p) => [p.id, p.nome])), [produtos.porId]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const cfg = await lerConfig(buscar);
      const a = criarApiOnline(buscar, cfg);
      const d = await a.cardapio();
      if (!vivo) return;
      if (!d) { setRecusa('Esta loja ainda não publicou o cardápio'); return; }
      setApi(a);
      setDados(d);
      contarVisitaDoDia(a, origemDaVisita(location.search));
    })().catch((e: unknown) => { if (vivo) setRecusa(e instanceof Error ? e.message : 'Não foi possível abrir a loja'); });
    return () => { vivo = false; };
  }, [buscar]);

  useEffect(() => {
    const ler = () => setCodigo(codigoDoHash());
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, []);

  useEffect(() => { if (dados) document.title = dados.loja.nome; }, [dados]);

  const logo = <Logo className="logo-topo" imagem={marca.imagem} />;
  if (recusa) {
    return (
      <main className="app">
        <header className="topo">{logo}</header>
        <p className="recusa" role="alert">{recusa}</p>
      </main>
    );
  }
  if (!dados || !api) return <main className="app"><header className="topo">{logo}</header><p className="carregando">Carregando o cardápio…</p></main>;

  const cabeca = (
    <header className="topo">
      {logo}
      <div className="topo-info">
        <h1>{dados.loja.nome}</h1>
        <p className={`situacao ${dados.aberto ? 'aberto' : 'fechado'}`}>{dados.aberto ? 'Aberto agora' : MSG_LOJA_FECHADA}</p>
        {dados.horarioTexto && <p className="horario">{dados.horarioTexto}</p>}
        {dados.pedidoMinimoCentavos > 0 && <p className="horario">Pedido mínimo {reais(dados.pedidoMinimoCentavos)}</p>}
      </div>
    </header>
  );

  if (codigo) {
    return (
      <main className="app">
        {cabeca}
        <AcompanharOnline key={codigo} api={api} codigo={codigo} numero={numeroFeito} nomes={nomes}
          aoNovo={() => { history.replaceState(null, '', location.pathname + location.search); setCodigo(null); setNumeroFeito(null); }} />
      </main>
    );
  }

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

  async function enviar(f: DadosDoPedido) {
    if (enviando || !api) return;
    setEnviando(true);
    setErroEnvio(null);
    try {
      const r = await api.fazerPedido({
        ...f,
        itens: sacola.map((l) => ({
          produtoId: l.item.produtoId, quantidade: l.item.quantidade, precoVistoCentavos: l.unitCentavos,
          ...(l.item.observacao?.trim() ? { observacao: l.item.observacao.trim() } : {}),
          escolhas: l.item.escolhas,
          ...(l.item.escolhasCombo ? { escolhasCombo: l.item.escolhasCombo } : {}),
          ...(l.item.sabores ? { sabores: l.item.sabores } : {}),
          ...(l.item.removidos ? { removidos: l.item.removidos } : {}),
        })),
        totalVistoCentavos: totalDaSacola(sacola),
        de: origemDaVisita(location.search),
      });
      setSacola([]);
      setFinalizando(false);
      setNumeroFeito(r.numero);
      location.hash = `p=${r.codigo}`;
      setCodigo(r.codigo);
    } catch (e) {
      let msg = e instanceof Error ? e.message : 'Não foi possível enviar o pedido';
      if (e instanceof ErroOnline && MUDOU_O_CARDAPIO.includes(e.message)) {
        // o cardápio mudou desde que a página abriu: busca de novo, refaz os preços e tira o que acabou (como no QR)
        try {
          const novo = await api.cardapio();
          if (novo) {
            setDados(novo);
            setSacola((atual) => sacolaAtualizada(atual, novo.cardapio));
            msg = `${msg}. Sacola atualizada: confira e envie de novo`;
          }
        } catch { /* sem rede: fica a mensagem do banco */ }
      }
      setErroEnvio(msg);
    } finally {
      setEnviando(false);
    }
  }

  if (finalizando) {
    return (
      <main className="app">
        {cabeca}
        <Finalizar dados={dados} sacola={sacola} buscar={buscar} enviando={enviando} erro={erroEnvio}
          aoVoltar={() => { setFinalizando(false); setErroEnvio(null); }} aoEnviar={(f) => void enviar(f)} />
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
      <Vitrine cardapio={dados.cardapio} produtos={produtos} podePedir fotoDe={(p) => dados.fotos[p.id] ?? null} aoAdicionar={adicionar}
        filtro={filtro} aoFiltrar={setFiltro} />
      <Sacola linhas={sacola} enviando={false} erro={erroEnvio} aoMudar={setSacola} rotulo="Finalizar pedido"
        bloqueio={dados.aberto ? null : MSG_LOJA_FECHADA} aoEnviar={() => { setErroEnvio(null); setFinalizando(true); }} />
    </main>
  );
}
