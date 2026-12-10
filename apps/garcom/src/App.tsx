// App do garçom: acesso do aparelho → PIN → mapa → comanda. Navegação em memória (o servidor não tem fallback de SPA).
// O celular abre comanda (mesa, cartão ou nome), lança, vê, pede conferência, cancela item, transfere e troca de mesa.
// Receber, estornar, fechar, juntar, reabrir e cancelar comanda ficam só no caixa.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { chaveNomeComanda, type Comando, type EstadoComanda, type ItemLancadoEntrada, type Mesa, type Pessoa, type Produto } from '@origem/core';
import { ComandaView, LancarItem, Logo, MapaMesas, msgErro, textoPeso, textoRemovidos, textoSabores } from '@origem/ui';
import { ErroHttp, MSG_GERENTE, type Acesso, type Cliente, type ComandaComConta, type Dados } from './cliente';
import { BotaoTema, useTema, type TemaGarcom } from './tema';
import { FALHAS_PARA_DESCARTAR, type EstadoFila, type FalhaFila, type Fila } from './fila';

const BOTAO = { minHeight: 44 } as const;
/** barra + aviso da fila juntos, presos no topo enquanto a tela rola */
const TOPO = { position: 'sticky', top: 0, zIndex: 10 } as const;
const BARRA = {
  display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between',
  padding: '8px 12px', background: 'var(--superficie)', color: 'var(--texto)', borderBottom: '1px solid var(--borda)',
} as const;
const AVISO_FILA = { padding: '6px 12px', background: '#fff3cd', color: '#5c4400' } as const;

const novoId = (): string => crypto.randomUUID();

export function App({ cliente, fila }: { cliente: Cliente; fila: Fila }) {
  const [acesso, setAcesso] = useState<Acesso | 'carregando' | 'erro'>('carregando');
  const [erro, setErro] = useState<string | null>(null);
  const [pessoa, setPessoa] = useState<Pessoa | null>(() => cliente.pessoa());
  const tema = useTema(cliente);

  const verificar = useCallback(async () => {
    try {
      const a = await cliente.acesso();
      setAcesso(a);
      setPessoa(a === 'logado' ? cliente.pessoa() : null);
      setErro(null);
    } catch (e) {
      setAcesso('erro');
      setErro(msgErro(e));
    }
  }, [cliente]);

  useEffect(() => {
    void verificar();
    return cliente.aoSair(() => {
      setPessoa(null);
      void verificar();
    });
  }, [cliente, verificar]);

  useEffect(() => {
    if (acesso !== 'pendente' && acesso !== 'erro') return;
    const t = setInterval(() => void verificar(), 3000);
    return () => clearInterval(t);
  }, [acesso, verificar]);

  if (acesso === 'carregando') return <p>Conectando ao caixa…</p>;
  if (acesso === 'erro') {
    return (
      <main>
        <p role="alert">{erro}</p>
        <button type="button" style={BOTAO} onClick={() => void verificar()}>Tentar de novo</button>
      </main>
    );
  }
  if (acesso === 'sem_aparelho') return <PedirAcesso cliente={cliente} aoPedir={() => setAcesso('pendente')} />;
  if (acesso === 'pendente') {
    return (
      <main>
        <h1>Origem Garçom</h1>
        <p>Peça para o caixa aprovar este celular</p>
        <button type="button" style={BOTAO} onClick={() => void verificar()}>Tentar de novo</button>
      </main>
    );
  }
  if (acesso === 'aprovado' || !pessoa) {
    return <Pin cliente={cliente} tema={tema} aoEntrar={(p) => { setPessoa(p); setAcesso('logado'); void fila.tentarAgora(); }} />;
  }
  return <Loja cliente={cliente} fila={fila} pessoa={pessoa} tema={tema} />;
}

// ---------- acesso ----------

function PedirAcesso({ cliente, aoPedir }: { cliente: Cliente; aoPedir: () => void }) {
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function pedir(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim() || enviando) return;
    setEnviando(true);
    try {
      await cliente.pedirAcesso(nome.trim());
      aoPedir();
    } catch (x) {
      setErro(msgErro(x));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <main>
      <h1>Origem Garçom</h1>
      <form onSubmit={(e) => void pedir(e)}>
        <label>Nome deste celular
          <input style={BOTAO} value={nome} maxLength={60} onChange={(e) => setNome(e.target.value)} />
        </label>
        <button type="submit" style={BOTAO} disabled={!nome.trim() || enviando}>Pedir acesso</button>
      </form>
      {erro && <p role="alert">{erro}</p>}
    </main>
  );
}

function Pin({ cliente, tema, aoEntrar }: { cliente: Cliente; tema: TemaGarcom; aoEntrar: (p: Pessoa) => void }) {
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (!pin || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      aoEntrar(await cliente.entrar(pin));
    } catch (x) {
      setErro(msgErro(x));
      setPin('');
    } finally {
      setEnviando(false);
    }
  }
  const login = tema.tema?.login;
  const logo = tema.tema?.logos[tema.escuro ? 'escuro' : 'claro'] ?? null;
  return (
    <main>
      <div className="acoes"><BotaoTema escuro={tema.escuro} aoTrocar={tema.trocarTema} /></div>
      {login?.mostrarLogo && <div className="entrar-logo"><Logo imagem={logo} /></div>}
      {login && login.mensagem.trim() !== '' && <p className="entrar-mensagem">{login.mensagem}</p>}
      <h1>Origem Garçom</h1>
      <form onSubmit={(e) => void entrar(e)}>
        <label>PIN
          <input style={BOTAO} type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        <button type="submit" style={BOTAO} disabled={!pin || enviando}>Entrar</button>
      </form>
      {erro && <p role="alert">{erro}</p>}
    </main>
  );
}

// ---------- loja (logado) ----------

type Tela =
  | { nome: 'mapa' }
  | { nome: 'comanda'; id: string }
  | { nome: 'lancar'; id: string; inicial?: ItemLancadoEntrada[] }
  | { nome: 'transferir'; id: string }
  | { nome: 'trocar'; id: string };

function nomeComanda(c: { mesaId: string | null; cartao: number | null; nome?: string | null }, mesas: Mesa[]): string {
  const mesa = c.mesaId === null ? undefined : mesas.find((m) => m.id === c.mesaId);
  const partes: string[] = [];
  if (mesa) partes.push(mesa.nome ? `${mesa.nome} (mesa ${mesa.numero})` : `Mesa ${mesa.numero}`);
  if (c.cartao !== null) partes.push(`Cartão ${c.cartao}`);
  if (c.nome) partes.push(c.nome);
  return partes.join(' · ') || 'Comanda';
}

function textoFila(estado: EstadoFila, n: number, falha: FalhaFila | null): string | null {
  if (estado === 'ok') return null;
  if (estado === 'enviando') return 'Enviando…';
  const qtd = `${n} ${n === 1 ? 'pendente' : 'pendentes'}`;
  if (falha?.sessao) return `Entre com seu PIN — ${qtd}`;
  return falha && !falha.rede ? `O caixa recusou: ${falha.mensagem} — ${qtd}` : `Sem conexão — ${qtd}`;
}

const textoItens = (itens: ItemLancadoEntrada[], produtos: Produto[]): string =>
  itens.map((i) => `${i.quantidade}x ${produtos.find((p) => p.id === i.produtoId)?.nome ?? i.produtoId}`).join(', ');

/** id → nome dos insumos que dá para tirar, para o "Sem Cebola"; um caixa antigo não manda e aparece o id */
const nomesDosInsumos = (d: Dados): Map<string, string> => new Map(Object.entries(d.nomesRemoviveis ?? {}));

interface Recusa { texto: string; itens?: string }
/** itens que não chegaram ao caixa; `comandaId` quando o lançamento recusado era de uma comanda que existe */
interface Recuperado { comandaId?: string; mesaId: string | null; cartao: number | null; nome?: string | null; itens: ItemLancadoEntrada[] }

function Loja({ cliente, fila, pessoa, tema }: { cliente: Cliente; fila: Fila; pessoa: Pessoa; tema: TemaGarcom }) {
  const [tela, setTela] = useState<Tela>({ nome: 'mapa' });
  const [dados, setDados] = useState<Dados | null>(null);
  const [comandas, setComandas] = useState<ComandaComConta[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [recusas, setRecusas] = useState<Recusa[]>([]);
  const [pendentes, setPendentes] = useState<Comando[]>(() => fila.pendentes());
  const [estadoFila, setEstadoFila] = useState<EstadoFila>(() => fila.estado());
  const [falha, setFalha] = useState<FalhaFila | null>(() => fila.falha());
  // comandoId do pedido que o garçom está confirmando descartar
  const [descartando, setDescartando] = useState<string | null>(null);
  // itens de lançamentos que não chegaram: com a abertura recusada, voltam ao carrinho quando abrir de novo a mesma
  // mesa/cartão; com o próprio lançamento recusado, quando lançar de novo na mesma comanda
  const [recuperados, setRecuperados] = useState<Recuperado[]>([]);
  const produtosRef = useRef<Produto[]>([]);
  produtosRef.current = dados?.produtos ?? [];
  // muda a cada aviso do caixa ou comando aceito: as telas recarregam o que mostram
  const [versao, setVersao] = useState(0);
  const quantos = useRef(pendentes.length);
  // o cardápio (/api/dados, centenas de KB) só é lido ao entrar e ao reconectar; os avisos releem só as comandas
  const lerCardapio = useRef(true);

  const carregar = useCallback(async () => {
    const tudo = lerCardapio.current;
    try {
      const [d, c] = await Promise.all([tudo ? cliente.dados() : Promise.resolve(null), cliente.comandas()]);
      if (d) setDados(d);
      setComandas(c);
      if (tudo) lerCardapio.current = false;
      setErro(null);
    } catch (e) {
      setErro(msgErro(e));
    }
  }, [cliente]);

  useEffect(() => { void carregar(); }, [carregar, versao]);
  // "Pedido do QR na Mesa N": o cliente pediu pelo QR da mesa; o aviso some sozinho
  const [avisoQr, setAvisoQr] = useState<string | null>(null);
  const timerQr = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => cliente.aoMudar((ids) => {
    // lista vazia = (re)conectou e pode ter perdido avisos: lê o cardápio também
    if (ids.length === 0) lerCardapio.current = true;
    setVersao((v) => v + 1);
  }, (mesa) => {
    setAvisoQr(`Pedido do QR na Mesa ${mesa}`);
    clearTimeout(timerQr.current);
    timerQr.current = setTimeout(() => setAvisoQr(null), 10_000);
  }, tema.recarregarTema), [cliente, tema.recarregarTema]);
  useEffect(() => () => clearTimeout(timerQr.current), []);
  useEffect(() => {
    // acabou de entrar: as falhas de antes (sessão expirada, por exemplo) não contam mais
    fila.esquecerFalha();
    const sair = fila.assinar(() => {
      const p = fila.pendentes();
      setPendentes(p);
      setEstadoFila(fila.estado());
      setFalha(fila.falha());
      if (p.length < quantos.current) setVersao((v) => v + 1);
      quantos.current = p.length;
    });
    const recusou = fila.aoRecusar((c, m, junto) => {
      const itens = junto.flatMap((x) => (x.tipo === 'lancar' ? x.itens : []));
      if (c.tipo === 'lancar') {
        // o próprio lançamento foi recusado: lista os itens e guarda para o próximo Lançar nesta comanda
        setRecusas((r) => [...r, { texto: `Não foi possível lançar: ${m}`, itens: textoItens(c.itens, produtosRef.current) }]);
        setRecuperados((r) => [...r, { comandaId: c.comandaId, mesaId: null, cartao: null, itens: c.itens }]);
      } else if (junto.length === 0) setRecusas((r) => [...r, { texto: `Não foi possível: ${m}` }]);
      else {
        setRecusas((r) => [...r, {
          texto: `${m}. Os itens não foram enviados: abra a comanda de novo.`,
          ...(itens.length > 0 ? { itens: textoItens(itens, produtosRef.current) } : {}),
        }]);
        if (itens.length > 0 && c.tipo === 'abrir') setRecuperados((r) => [...r, { mesaId: c.mesaId, cartao: c.cartao, nome: c.nome ?? null, itens }]);
      }
      // a comanda que estava abrindo não existe: sai da tela dela
      if (c.tipo === 'abrir') setTela((t) => ('id' in t && t.id === c.comandaId ? { nome: 'mapa' } : t));
    });
    return () => { sair(); recusou(); };
  }, [fila]);

  const aviso = textoFila(estadoFila, pendentes.length, falha);
  const podeDescartar = falha !== null && !falha.rede && !falha.sessao && falha.seguidas >= FALHAS_PARA_DESCARTAR;
  // a confirmação vale só para o pedido que estava travando quando ela abriu
  const confirmando = podeDescartar && descartando === falha.comandoId;
  const abertas = comandas.map((c) => c.estado).filter((c) => c.situacao === 'aberta' && !c.balcao);

  function abrirComanda(mesaId: string | null, cartao: number | null, nome: string | null = null) {
    const chave = nome === null ? null : chaveNomeComanda(nome);
    const mesmoNome = (n: string | null | undefined) => (n ? chaveNomeComanda(n) : null) === chave;
    // já tem abertura esperando na fila para a mesma mesa/cartão/nome: vai para ela em vez de abrir outra
    const naFila = pendentes.find((c): c is Extract<Comando, { tipo: 'abrir' }> => c.tipo === 'abrir'
      && (mesaId !== null ? c.mesaId === mesaId : c.mesaId === null && c.cartao === cartao && mesmoNome(c.nome)));
    if (naFila) return setTela({ nome: 'comanda', id: naFila.comandaId });
    const comandaId = novoId();
    fila.adicionar({ tipo: 'abrir', comandaId, mesaId, cartao, ...(nome !== null ? { nome } : {}) });
    // mesma mesa/cartão/nome da abertura recusada: os itens dela voltam ao carrinho, com ids novos (lançamento novo)
    const mesmo = (r: Recuperado) => r.comandaId === undefined && r.mesaId === mesaId && r.cartao === cartao && mesmoNome(r.nome);
    const inicial = recuperados.filter(mesmo).flatMap((r) => r.itens).map((i) => ({ ...i, id: novoId() }));
    if (inicial.length > 0) setRecuperados(recuperados.filter((r) => !mesmo(r)));
    setTela({ nome: 'lancar', id: comandaId, ...(inicial.length > 0 ? { inicial } : {}) });
  }

  /** Navega; ao lançar numa comanda que teve lançamento recusado, os itens dele voltam ao carrinho (uma vez, ids novos). */
  function ir(t: Tela) {
    if (t.nome !== 'lancar' || t.inicial) return setTela(t);
    const daComanda = (r: Recuperado) => r.comandaId === t.id;
    const inicial = recuperados.filter(daComanda).flatMap((r) => r.itens).map((i) => ({ ...i, id: novoId() }));
    if (inicial.length > 0) setRecuperados(recuperados.filter((r) => !daComanda(r)));
    setTela(inicial.length > 0 ? { ...t, inicial } : t);
  }

  let conteudo;
  if (!dados) {
    conteudo = erro ? <><p role="alert">{erro}</p><button type="button" style={BOTAO} onClick={() => void carregar()}>Tentar de novo</button></>
      : <p>Carregando…</p>;
  } else if (tela.nome === 'mapa') {
    conteudo = (
      <MapaMesas mesas={dados.mesas} abertas={abertas} contas={new Map(comandas.map((c) => [c.estado.id, c.conta]))}
        aoAbrirMesa={(id) => abrirComanda(id, null)}
        aoAbrirCartao={(n) => {
          const ja = abertas.find((c) => c.cartao === n);
          if (ja) setTela({ nome: 'comanda', id: ja.id });
          else abrirComanda(null, n);
        }}
        aoAbrirNome={(nome) => {
          // já tem comanda aberta com esse nome: vai para ela
          const ja = abertas.find((c) => c.nome && chaveNomeComanda(c.nome) === chaveNomeComanda(nome));
          if (ja) setTela({ nome: 'comanda', id: ja.id });
          else abrirComanda(null, null, nome);
        }}
        aoVerComanda={(id) => setTela({ nome: 'comanda', id })} />
    );
  } else {
    const titulo = tituloDe(tela.id, comandas, pendentes, dados.mesas);
    const voltar = () => setTela({ nome: 'comanda', id: tela.id });
    if (tela.nome === 'lancar') {
      conteudo = (
        <>
          <h2>{titulo}</h2>
          <LancarItem key={tela.id} produtos={dados.produtos.filter((p) => p.ativo)}
            componentes={new Map(dados.produtos.map((p) => [p.id, p]))} nomesInsumos={nomesDosInsumos(dados)} carrinhoInicial={tela.inicial} aoLancar={async (itens: ItemLancadoEntrada[]) => {
            fila.adicionar({ tipo: 'lancar', comandaId: tela.id, loteId: novoId(), itens });
            voltar();
          }} />
          <button type="button" style={BOTAO} onClick={voltar}>Voltar para a comanda</button>
        </>
      );
    } else if (tela.nome === 'comanda') {
      conteudo = (
        <ComandaTela key={tela.id} id={tela.id} titulo={titulo} cliente={cliente} dados={dados} versao={versao}
          pendentes={pendentes} ir={ir} aoMudar={() => setVersao((v) => v + 1)}
          aoRenomear={(nome) => fila.adicionar({ tipo: 'renomear', comandaId: tela.id, nome })} />
      );
    } else if (tela.nome === 'transferir') {
      const origem = comandas.find((c) => c.estado.id === tela.id);
      conteudo = origem
        ? <Transferir origem={origem} destinos={abertas.filter((c) => c.id !== tela.id)} dados={dados}
            aoTransferir={(cmd) => { fila.adicionar(cmd); voltar(); }} aoVoltar={voltar} />
        : <p>Comanda ainda não chegou no caixa</p>;
    } else {
      const ocupadas = new Set(abertas.map((c) => c.mesaId));
      conteudo = (
        <>
          <h2>Trocar mesa: {titulo}</h2>
          <ul aria-label="Mesas livres">
            {dados.mesas.filter((m) => m.ativo && !ocupadas.has(m.id)).map((m) => (
              <li key={m.id}>
                <button type="button" style={BOTAO} onClick={() => {
                  fila.adicionar({ tipo: 'trocar_mesa', comandaId: tela.id, mesaId: m.id });
                  voltar();
                }}>{nomeComanda({ mesaId: m.id, cartao: null }, dados.mesas)}</button>
              </li>
            ))}
          </ul>
          <button type="button" style={BOTAO} onClick={voltar}>Voltar para a comanda</button>
        </>
      );
    }
  }

  return (
    <>
      <div style={TOPO} data-testid="topo">
        <header style={BARRA}>
          <button type="button" style={BOTAO} onClick={() => setTela({ nome: 'mapa' })}>Mapa</button>
          <span>{pessoa.nome}</span>
          <BotaoTema escuro={tema.escuro} aoTrocar={tema.trocarTema} />
          <button type="button" style={BOTAO} onClick={() => cliente.sair()}>Sair</button>
        </header>
        {avisoQr && <div style={AVISO_FILA}><span role="status">{avisoQr}</span></div>}
        {aviso && (
          <div style={AVISO_FILA}>
            <span role="status">{aviso}</span>
            {podeDescartar && !confirmando && (
              <> <button type="button" style={BOTAO} onClick={() => setDescartando(falha.comandoId)}>Descartar este pedido</button></>
            )}
            {confirmando && (
              <p>
                Descartar o pedido que está travando a fila? Ele não vai para o caixa.{' '}
                <button type="button" style={BOTAO} onClick={() => {
                  const alvo = descartando;
                  setDescartando(null);
                  // só se ainda é ele que trava a fila (a falha é sempre do primeiro)
                  if (alvo !== null && fila.falha()?.comandoId === alvo) fila.descartar(alvo);
                }}>Sim, descartar</button>{' '}
                <button type="button" style={BOTAO} onClick={() => setDescartando(null)}>Não</button>
              </p>
            )}
          </div>
        )}
      </div>
      {recusas.length > 0 && (
        <div role="alert" className="erro">
          {recusas.map((r, i) => <div key={i}><p>{r.texto}</p>{r.itens && <p>Itens: {r.itens}</p>}</div>)}
          <button type="button" style={BOTAO} onClick={() => { setRecusas([]); setRecuperados([]); }}>Ok</button>
        </div>
      )}
      {dados && erro && <p role="alert">{erro}</p>}
      <main>{conteudo}</main>
    </>
  );
}

function tituloDe(id: string, comandas: ComandaComConta[], pendentes: Comando[], mesas: Mesa[]): string {
  const c = comandas.find((x) => x.estado.id === id)?.estado
    ?? pendentes.find((x): x is Extract<Comando, { tipo: 'abrir' }> => x.tipo === 'abrir' && x.comandaId === id);
  return c ? nomeComanda(c, mesas) : 'Comanda';
}

// ---------- comanda ----------

function ComandaTela({ id, titulo, cliente, dados, versao, pendentes, ir, aoMudar, aoRenomear }: {
  id: string; titulo: string; cliente: Cliente; dados: Dados; versao: number; pendentes: Comando[];
  ir: (t: Tela) => void; aoMudar: () => void; aoRenomear: (nome: string) => void;
}) {
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [atual, setAtual] = useState<ComandaComConta | null>(null);
  const [situacao, setSituacao] = useState<'carregando' | 'ok' | 'nao_chegou' | 'erro'>('carregando');
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cancelando, setCancelando] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    cliente.comanda(id).then((c) => {
      if (!vivo) return;
      setAtual(c);
      setSituacao('ok');
      setErro(null);
    }, (e: unknown) => {
      if (!vivo) return;
      if (e instanceof ErroHttp && e.status === 404) setSituacao('nao_chegou');
      else {
        setErro(msgErro(e));
        setSituacao((s) => (s === 'ok' ? 'ok' : 'erro'));
      }
    });
    return () => { vivo = false; };
  }, [cliente, id, versao]);

  const produtos = new Map(dados.produtos.map((p) => [p.id, p]));
  const pessoas = new Map(dados.pessoas.map((p) => [p.id, p]));
  const lancamentos = pendentes.flatMap((c) => (c.tipo === 'lancar' && c.comandaId === id ? c.itens : []));
  const esperandoAbrir = pendentes.some((c) => c.tipo === 'abrir' && c.comandaId === id);
  const aberta = atual?.estado.situacao === 'aberta';

  async function conferencia() {
    setErro(null);
    try {
      await cliente.conferencia(id);
      setAviso('Conferência pedida');
    } catch (e) {
      setErro(msgErro(e));
    }
  }

  return (
    <div data-testid="comanda">
      <h2>{titulo}{atual?.estado.numeroNome != null && ` (C: ${atual.estado.numeroNome})`}</h2>
      {renomeando !== null && (
        <form aria-label="Renomear comanda" onSubmit={(e) => {
          e.preventDefault();
          const novo = renomeando.trim();
          if (!novo) return;
          aoRenomear(novo);
          setRenomeando(null);
        }}>
          <label>Nome da comanda
            <input style={BOTAO} value={renomeando} maxLength={40} onChange={(e) => setRenomeando(e.target.value)} />
          </label>
          <button type="submit" style={BOTAO} className="primario" disabled={!renomeando.trim()}>Salvar</button>
          <button type="button" style={BOTAO} onClick={() => setRenomeando(null)}>Voltar</button>
        </form>
      )}
      {situacao === 'carregando' && <p>Carregando…</p>}
      {situacao === 'nao_chegou' && <p>{esperandoAbrir ? 'Comanda ainda não chegou no caixa' : 'Comanda não encontrada'}</p>}
      {atual && !aberta && <p>Comanda {atual.estado.situacao}</p>}
      {atual && (
        <ComandaView estado={atual.estado} conta={atual.conta} produtos={produtos} pessoas={pessoas} regras={dados.regras}
          nomesInsumos={nomesDosInsumos(dados)}
          acoes={aberta ? {
            cancelar: (itemId) => setCancelando(itemId),
            transferir: () => ir({ nome: 'transferir', id }),
            trocarMesa: () => ir({ nome: 'trocar', id }),
          } : {}} />
      )}
      {cancelando && atual && (
        <CancelarItem cliente={cliente} comandaId={id} itemId={cancelando}
          nome={produtos.get(atual.estado.itens.find((i) => i.id === cancelando)?.produtoId ?? '')?.nome ?? 'item'}
          aoTerminar={(feito) => { setCancelando(null); if (feito) aoMudar(); }} />
      )}
      {lancamentos.length > 0 && (
        <>
          <h3>Aguardando envio</h3>
          <ul aria-label="Aguardando envio">
            {lancamentos.map((i) => {
              const detalhe = [textoPeso(i, produtos), textoSabores(i.sabores, i.quantidade, produtos), textoRemovidos(i.removidos, nomesDosInsumos(dados))]
                .filter((t) => t !== '').join(', ');
              return <li key={i.id}>{i.quantidade}x {produtos.get(i.produtoId)?.nome ?? i.produtoId}{detalhe && ` (${detalhe})`}</li>;
            })}
          </ul>
        </>
      )}
      <div className="acoes">
        {(aberta || esperandoAbrir) && (
          <button type="button" style={BOTAO} className="primario" onClick={() => ir({ nome: 'lancar', id })}>Lançar</button>
        )}
        {aberta && <button type="button" style={BOTAO} onClick={() => void conferencia()}>Pedir conferência</button>}
        {aberta && renomeando === null && (
          <button type="button" style={BOTAO} onClick={() => setRenomeando(atual?.estado.nome ?? '')}>Renomear</button>
        )}
      </div>
      {aviso && <p role="status">{aviso}</p>}
      {erro && <p role="alert">{erro}</p>}
    </div>
  );
}

/** Cancelar item: online, com motivo. Item já impresso → o caixa pede PIN de gerente e o mesmo comando vai de novo com ele. */
function CancelarItem({ cliente, comandaId, itemId, nome, aoTerminar }: {
  cliente: Cliente; comandaId: string; itemId: string; nome: string; aoTerminar: (feito: boolean) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [pedirGerente, setPedirGerente] = useState(false);
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const comandoId = useRef(novoId());

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    if (enviando || !motivo.trim() || (pedirGerente && !pin)) return;
    setEnviando(true);
    setErro(null);
    try {
      await cliente.enviar({ tipo: 'cancelar_item', comandaId, itemId, motivo: motivo.trim() }, pedirGerente ? pin : undefined, comandoId.current);
      aoTerminar(true);
    } catch (x) {
      if (x instanceof ErroHttp && x.message === MSG_GERENTE) setPedirGerente(true);
      setPin('');
      setErro(msgErro(x));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={(e) => void confirmar(e)} aria-label={`Cancelar ${nome}`}>
      <h3>Cancelar {nome}</h3>
      <label>Motivo
        <input style={BOTAO} value={motivo} disabled={pedirGerente} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {pedirGerente && (
        <label>PIN do gerente
          <input style={BOTAO} type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
      )}
      <button type="submit" style={BOTAO} disabled={enviando || !motivo.trim() || (pedirGerente && !pin)}>Confirmar cancelamento</button>
      <button type="button" style={BOTAO} onClick={() => aoTerminar(false)}>Voltar</button>
      {erro && <p role="alert">{erro}</p>}
    </form>
  );
}

// ---------- transferir ----------

function Transferir({ origem, destinos, dados, aoTransferir, aoVoltar }: {
  origem: ComandaComConta; destinos: EstadoComanda[]; dados: Dados;
  aoTransferir: (cmd: Comando) => void; aoVoltar: () => void;
}) {
  const produtos = new Map<string, Produto>(dados.produtos.map((p) => [p.id, p]));
  const linhas = origem.conta.linhas.filter((l) => l.quantidadeAberta > 0);
  const [qtd, setQtd] = useState<Record<string, number>>({});
  const [para, setPara] = useState('');
  const itens = linhas.filter((l) => (qtd[l.itemId] ?? 0) > 0);

  function transferir(e: FormEvent) {
    e.preventDefault();
    if (!para || itens.length === 0) return;
    aoTransferir({
      tipo: 'transferir', comandaId: origem.estado.id, paraComandaId: para,
      itens: itens.map((l) => ({ itemId: l.itemId, quantidade: qtd[l.itemId]!, novoItemId: novoId() })),
    });
  }

  return (
    <form onSubmit={transferir}>
      <h2>Transferir de {nomeComanda(origem.estado, dados.mesas)}</h2>
      <ul>
        {linhas.map((l) => {
          const item = origem.estado.itens.find((i) => i.id === l.itemId);
          const nome = produtos.get(item?.produtoId ?? '')?.nome ?? item?.produtoId ?? l.itemId;
          return (
            <li key={l.itemId}>
              <label>{nome} (até {l.quantidadeAberta})
                <input type="number" style={BOTAO} min={0} max={l.quantidadeAberta} step={1} value={qtd[l.itemId] ?? 0}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(l.quantidadeAberta, Math.floor(Number(e.target.value) || 0)));
                    setQtd({ ...qtd, [l.itemId]: n });
                  }} />
              </label>
            </li>
          );
        })}
      </ul>
      <label>Para
        <select style={BOTAO} value={para} onChange={(e) => setPara(e.target.value)}>
          <option value="">Escolha a comanda</option>
          {destinos.map((c) => <option key={c.id} value={c.id}>{nomeComanda(c, dados.mesas)}</option>)}
        </select>
      </label>
      <button type="submit" style={BOTAO} className="primario" disabled={!para || itens.length === 0}>Confirmar transferência</button>
      <button type="button" style={BOTAO} onClick={aoVoltar}>Voltar para a comanda</button>
    </form>
  );
}
