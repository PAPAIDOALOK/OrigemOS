// O site da loja online (`vite build --mode online`): o mesmo cardápio e a mesma sacola do QR, com o cardápio publicado
// na nuvem, o Finalizar (entrega ou retirada, pagamento na entrega) e o acompanhamento pelo `#p=<codigo>`.
import { useEffect, useMemo, useRef, useState } from 'react';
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
/**
 * a recusa do banco que pede o cardápio de novo (o item saiu ou esgotou). O preço quem confere é o caixa ao puxar: a
 * recusa dele chega pelo acompanhamento (`recusado` com o motivo), não aqui.
 */
const MUDOU_O_CARDAPIO = ['Um item não está mais disponível'];
/** com a página aberta, o cardápio (aberto, fecha às, preços, esgotados) é buscado de novo neste intervalo */
export const RELER_CARDAPIO_MS = 60_000;

/** "Aberto agora · fecha às 23:00" ou "Loja fechada agora · abre amanhã às 18:00" (sem a hora quando não há). */
export function textoDaSituacao(d: Pick<DadosOnline, 'aberto' | 'fechaAs' | 'abreEm'>): string {
  if (d.aberto) return d.fechaAs ? `Aberto agora · fecha às ${d.fechaAs}` : 'Aberto agora';
  return d.abreEm ? `${MSG_LOJA_FECHADA} · abre ${d.abreEm}` : MSG_LOJA_FECHADA;
}

const CHAVE_VISITANTE = 'origem.loja.visitante';
const CHAVE_DIA_DA_VISITA = 'origem.loja.visita';

/** De onde o cliente veio (`?de=whatsapp|instagram|qr|...`); sem o parâmetro, "direto". */
export function origemDaVisita(busca: string): string {
  const de = (new URLSearchParams(busca).get('de') ?? '').trim().slice(0, 60);
  return de === '' ? 'direto' : de;
}

/** O dia de hoje na loja (Brasília), como a nuvem conta a visita. */
const hoje = (): string => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

/**
 * Conta a visita uma vez por dia neste aparelho, com um id aleatório guardado no navegador (nada pessoal). O dia só
 * fica marcado quando a nuvem contou: sem rede, a próxima abertura tenta de novo.
 */
function contarVisitaDoDia(api: ApiOnline, de: string): void {
  try {
    const dia = hoje();
    if (localStorage.getItem(CHAVE_DIA_DA_VISITA) === dia) return;
    let id = localStorage.getItem(CHAVE_VISITANTE);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem(CHAVE_VISITANTE, id);
    }
    void api.contarVisita(id, de).then(() => {
      try { localStorage.setItem(CHAVE_DIA_DA_VISITA, dia); } catch { /* sem Storage */ }
    }, () => { /* a visita não atrapalha o cardápio */ });
  } catch { /* sem Storage: não conta */ }
}

/** O código de acompanhamento do `#p=<codigo>` (estragado: nenhum). */
export const codigoDoHash = (hash: string = location.hash): string | null => {
  const m = /^#p=([^&]+)/.exec(hash);
  if (!m) return null;
  try { return decodeURIComponent(m[1]!); } catch { return null; }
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
  const [codigo, setCodigo] = useState<string | null>(() => codigoDoHash());
  const [numeroFeito, setNumeroFeito] = useState<number | null>(null);
  /** a chave do envio: a mesma nas tentativas da mesma sacola, nova quando a sacola muda */
  const chave = useRef<string | null>(null);

  const fonteDoTema = useMemo(() => ({ tema: async () => (dados && temaValido(dados.tema) ? dados.tema : null) }), [dados]);
  const marca = useTema(fonteDoTema);
  const produtos = useProdutos(dados?.cardapio ?? null);
  const nomes = useMemo(() => new Map([...produtos.porId.values()].map((p) => [p.id, p.nome])), [produtos.porId]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const a = criarApiOnline(buscar, await lerConfig(buscar));
      if (!vivo) return;
      // o acompanhamento já abre aqui, sem esperar o cardápio (nem depender dele)
      setApi(a);
      const d = await a.cardapio();
      if (!vivo) return;
      if (!d) { setRecusa('Esta loja ainda não publicou o cardápio'); return; }
      setDados(d);
      contarVisitaDoDia(a, origemDaVisita(location.search));
    })().catch((e: unknown) => { if (vivo) setRecusa(e instanceof Error ? e.message : 'Não foi possível abrir a loja'); });
    return () => { vivo = false; };
  }, [buscar]);

  // a página aberta: o cardápio é buscado de novo a cada 60 s para o topo (aberto, fecha às) não ficar velho. No
  // acompanhamento, não (ele não mostra o cardápio). Sem rede, fica o último.
  useEffect(() => {
    if (!api || codigo) return;
    let vivo = true;
    const t = setInterval(() => {
      api.cardapio().then((d) => { if (vivo && d) setDados(d); }, () => { /* sem rede: fica o último */ });
    }, RELER_CARDAPIO_MS);
    return () => { vivo = false; clearInterval(t); };
  }, [api, codigo]);

  // a sacola mudou: o próximo envio é outro pedido (a mesma chave só se repete numa nova tentativa igual)
  useEffect(() => { chave.current = null; }, [sacola]);

  useEffect(() => {
    const ler = () => setCodigo(codigoDoHash());
    window.addEventListener('hashchange', ler);
    return () => window.removeEventListener('hashchange', ler);
  }, []);

  useEffect(() => { if (dados) document.title = dados.loja.nome; }, [dados]);

  const logo = <Logo className="logo-topo" imagem={marca.imagem} />;
  const cabeca = dados ? (
    <header className="topo">
      {logo}
      <div className="topo-info">
        <h1>{dados.loja.nome}</h1>
        <p className={`situacao ${dados.aberto ? 'aberto' : 'fechado'}`}>{textoDaSituacao(dados)}</p>
        {dados.horarioTexto && <p className="horario">{dados.horarioTexto}</p>}
        {dados.pedidoMinimoCentavos > 0 && <p className="horario">Pedido mínimo {reais(dados.pedidoMinimoCentavos)}</p>}
      </div>
    </header>
  ) : <header className="topo">{logo}</header>;

  if (codigo && api) {
    return (
      <main className="app">
        {cabeca}
        <AcompanharOnline key={codigo} api={api} codigo={codigo} numero={numeroFeito} nomes={nomes}
          aoNovo={() => { history.replaceState(null, '', location.pathname + location.search); setCodigo(null); setNumeroFeito(null); }} />
      </main>
    );
  }
  if (recusa) {
    return (
      <main className="app">
        {cabeca}
        <p className="recusa" role="alert">{recusa}</p>
      </main>
    );
  }
  if (!dados || !api) return <main className="app">{cabeca}<p className="carregando">Carregando o cardápio…</p></main>;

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
    chave.current ??= crypto.randomUUID();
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
        chave: chave.current,
      });
      setSacola([]);
      setFinalizando(false);
      setNumeroFeito(r.numero);
      location.hash = `p=${r.codigo}`;
      setCodigo(r.codigo);
    } catch (e) {
      let msg = e instanceof Error ? e.message : 'Não foi possível enviar o pedido';
      const mudou = e instanceof ErroOnline && MUDOU_O_CARDAPIO.includes(e.message);
      if (mudou || (e instanceof ErroOnline && e.message === MSG_LOJA_FECHADA)) {
        // o cardápio mudou desde que a página abriu (ou a loja fechou): busca de novo para o topo e os preços; se
        // mudou, refaz os preços e tira o que acabou (como no QR)
        try {
          const novo = await api.cardapio();
          if (novo) {
            setDados(novo);
            if (mudou) {
              setSacola((atual) => sacolaAtualizada(atual, novo.cardapio));
              msg = `${msg}. Sacola atualizada: confira e envie de novo`;
            }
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
