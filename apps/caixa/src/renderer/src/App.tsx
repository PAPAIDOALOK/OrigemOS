import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Pessoa } from '@origem/core';
import { guardarEscolhaLocal, msgErro, reais, useTemaDaLoja, type DadosDoTema, type TemaDaLoja as TemaDoHook } from '@origem/ui';
import type { EstadoSync, TemaDaLoja } from '../../shared/api';
import { Estoque } from './telas/estoque/Estoque';
import { Cadastros } from './telas/Cadastros';
import { Administracao } from './telas/administracao/Administracao';
import { AvisoImpressao } from './telas/Cozinha';
import { PaginaCaixa } from './telas/pdv/PaginaCaixa';
import type { ResultadoFechamento } from './telas/Caixa';
import { Pdv } from './telas/pdv/Pdv';
import { Clientes } from './telas/clientes/ListaClientes';
import { Fornecedores } from './telas/fornecedores/ListaFornecedores';
import { Promocoes } from './telas/promocoes/Promocoes';
import { Pedidos } from './telas/pedidos/Pedidos';
import { Financeiro, type AbaFinanceiro } from './telas/financeiro/Financeiro';
import { Relatorios } from './telas/relatorios/Relatorios';
import { MinhaLoja } from './telas/minhaLoja/MinhaLoja';
import type { AbaEstoque } from './telas/estoque/Estoque';
import { EVENTO_OPERADOR } from './telas/comum';
import { itemDo, type IdModulo, type Situacao, type Tela } from './casca/modulos';
import { Logo, Menu } from './casca/Menu';
import { EmConstrucao } from './casca/EmConstrucao';
import { NavegacaoProvider, useNavegacao } from './casca/navegacao';
import { CascaContexto, useCasca, type DadosCasca } from './casca/contexto';
import { Topo } from './casca/Topo';
import { FaixaLeitor } from './casca/FaixaLeitor';
import { AvisoPedidoQr } from './casca/AvisoPedidoQr';
import { FaixaLicenca } from './casca/FaixaLicenca';
import { textoDoSelo, useLicenca } from './casca/useLicenca';
import { AtivarOrigem } from './telas/plano/AtivarOrigem';
import { MeuPlano } from './telas/plano/MeuPlano';

export { TELAS } from './casca/modulos';
/** telas que precisam do operador (quem lança e recebe; nos Pedidos, quem muda o status); o Estoque segue livre, menos as compras (ele pede com `exigirOperador`) */
const COM_OPERADOR: readonly Tela[] = ['Caixa', 'Clientes', 'Fornecedores', 'Promoções', 'Pedidos & Delivery', 'Financeiro', 'Relatórios', 'Minha loja'];

const horaCurta = (iso: string): string => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/**
 * Situação de cada módulo para o subtítulo do item do menu (relida a cada 15 s; o que falhar fica sem texto).
 * `chave`: muda quando o operador entra ou troca, para reler na hora (devedores só vêm com operador).
 */
function useSituacao(chave: unknown): Situacao {
  const [s, setS] = useState<Situacao>({});
  useEffect(() => {
    let vivo = true;
    const ler = async () => {
      const nova: Situacao = {};
      try {
        const sessao = await window.api.sessaoAberta();
        nova['caixa'] = sessao ? { texto: `aberto desde ${horaCurta(sessao.abertaEm)}` } : { texto: 'fechado' };
      } catch { /* sem dado */ }
      try {
        const insumos = (await window.api.listarInsumos()).filter((i) => i.ativo && i.estoqueMinimo > 0);
        const saldos = new Map((await window.api.saldos(insumos.map((i) => i.id))).map((x) => [x.insumoId, x.principal]));
        const baixo = insumos.filter((i) => (saldos.get(i.id) ?? 0) < i.estoqueMinimo).length;
        nova['estoque'] = baixo === 0 ? { texto: 'tudo acima do mínimo' } : { texto: `${baixo} abaixo do mínimo`, alerta: true };
      } catch { /* sem dado */ }
      try {
        const devendo = (await window.api.devedores()).filter((d) => d.devidoCentavos > 0).length;
        nova['clientes'] = devendo === 0 ? { texto: 'em dia' } : { texto: `${devendo} devendo`, alerta: true };
      } catch { /* sem dado (sem operador, a lista de devedores não vem) */ }
      try {
        const aPagar = (await window.api.aPagarPorFornecedor()).reduce((t, f) => t + f.saldoCentavos, 0);
        nova['fornecedores'] = aPagar === 0 ? { texto: 'nada a pagar' } : { texto: `${reais(aPagar)} a pagar`, alerta: true };
      } catch { /* sem dado (sem operador, as contas não vêm) */ }
      try {
        const n = await window.api.pedidosBalcaoAbertos();
        nova['loja'] = { texto: `${n} no balcão` };
      } catch { /* sem dado (sem operador, os pedidos do balcão não vêm) */ }
      if (vivo) setS(nova);
    };
    void ler();
    const t = setInterval(() => void ler(), 15_000);
    return () => { vivo = false; clearInterval(t); };
  }, [chave]);
  return s;
}

/**
 * Com `ativo` (licença sem ativação), se há caixa aberto ou comanda aberta (relido a cada 15 s): `undefined` enquanto não
 * sabe. Leitura que falha conta como aberto, para nunca tomar a tela no meio do expediente por engano.
 */
function useAlgoAberto(ativo: boolean): boolean | undefined {
  const [aberto, setAberto] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!ativo) { setAberto(undefined); return; }
    let vivo = true;
    const ler = () => {
      Promise.resolve()
        .then(() => Promise.all([window.api.sessaoAberta(), window.api.comandasAbertas()]))
        .then(([sessao, comandas]) => sessao !== null || comandas.length > 0, () => true)
        .then((v) => { if (vivo) setAberto(v); });
    };
    ler();
    const t = setInterval(ler, 15_000);
    return () => { vivo = false; clearInterval(t); };
  }, [ativo]);
  return aberto;
}

const CHAVE_TEMA = 'origem.caixa.tema';

/** A escolha antiga ('light'/'dark') vira escolha local de hoje, sem modo salvo (versaoModo null). */
function migrarEscolhaAntiga(): void {
  try {
    const antiga = localStorage.getItem(CHAVE_TEMA);
    if (antiga === 'light' || antiga === 'dark') guardarEscolhaLocal(CHAVE_TEMA, antiga === 'light' ? 'claro' : 'escuro', null);
  } catch { /* sem Storage */ }
}

/** O que o hook compartilhado usa do tema do caixa (que traz a escolha inteira e os logos em data URL). */
const lerTemaDoCaixa = (t: TemaDaLoja): DadosDoTema => ({
  versao: t.escolha.versao, versaoModo: t.escolha.versaoModo, modo: t.escolha.modo, variaveis: t.variaveis,
});
/** o tema pela ponte (lê mesmo sem operador); falhou, fica o do estilo.css */
const buscarTemaDoCaixa = (): Promise<TemaDaLoja | null> => Promise.resolve().then(() => window.api.tema()).catch(() => null);

/**
 * O tema do caixa: o mesmo hook do garçom e do painel (`useTemaDaLoja`), com a escolha local em `origem.caixa.tema`.
 * Escuro por padrão (como o 360giro); o sol/lua guarda a escolha local, que vale até o modo salvo da loja mudar. Sem
 * tema (ou sem a API), ficam as variáveis do `estilo.css`. `chaveOperador`: muda quando alguém entra ou troca, e o
 * tema é lido de novo.
 */
function useTema(chaveOperador: unknown): TemaDoHook<TemaDaLoja> {
  // antes do primeiro desenho do hook: a escolha antiga ('light'/'dark') passa para o formato de hoje
  useState(migrarEscolhaAntiga);
  const t = useTemaDaLoja<TemaDaLoja>({ chave: CHAVE_TEMA, padrao: 'escuro', buscar: buscarTemaDoCaixa, ler: lerTemaDoCaixa });
  const { recarregarTema } = t;
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; } // a primeira leitura o hook já faz
    recarregarTema();
  }, [chaveOperador, recarregarTema]);
  return t;
}

function EntrarOperador({ aoEntrar, aoCancelar }: { aoEntrar: (p: Pessoa) => void; aoCancelar: (() => void) | null }) {
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { tema } = useCasca();
  const { mostrarLogo, mensagem } = tema?.escolha.login ?? { mostrarLogo: false, mensagem: '' };
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando || pin.trim() === '') return;
    setEnviando(true);
    setErro(null);
    try {
      aoEntrar(await window.api.entrarOperador(pin.trim()));
    } catch (err) {
      setErro(msgErro(err));
    } finally {
      setEnviando(false);
    }
  }
  return (
    <form className="tela form" onSubmit={(e) => void enviar(e)}>
      {mostrarLogo && <div className="entrar-logo"><Logo /></div>}
      {mensagem.trim() !== '' && <p className="entrar-mensagem">{mensagem}</p>}
      <p><strong>Entre com seu PIN</strong></p>
      <label>PIN
        <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="submit" className="primario" disabled={enviando || pin.trim() === ''}>Entrar</button>
        {aoCancelar && <button type="button" onClick={aoCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}

export function App() {
  return <NavegacaoProvider><Casca /></NavegacaoProvider>;
}

/**
 * Um módulo aberto: qual é, em que aba, e `vez` (muda a cada abertura, para ele montar de novo na página principal).
 * `clienteId`: o Clientes abre direto no perfil desse cliente (vem do Contas a receber do PDV e do Financeiro).
 * `comandaId`: o pedido de Pedidos & Delivery que abre em foco (vindo dos Pedidos online da Minha loja).
 * `aba`: a aba interna ao abrir (Financeiro › A receber, vindo do perfil; Estoque › Métricas, vindo do Custo (CMV)).
 */
interface Aberto { id: IdModulo; tela: Tela; vez: number; clienteId?: string; aba?: string; comandaId?: string }
const MAX_HISTORICO = 20;

function Casca() {
  const [aberto, setAberto] = useState<Aberto>({ id: 'caixa', tela: 'Caixa', vez: 0 });
  /** módulos visitados antes do aberto, para o "‹" voltar */
  const [historico, setHistorico] = useState<readonly Aberto[]>([]);
  const [operador, setOperador] = useState<Pessoa | null | undefined>(undefined); // undefined: ainda perguntando ao main
  const [trocando, setTrocando] = useState(false);
  const [sync, setSync] = useState<EstadoSync | null>(null);
  /**
   * PDV em tela cheia (Acessar caixa): o menu e o topo da casca somem. `caixaFechado`: aberto por `Ver mesas e pedidos`
   * (ou pelo aviso de impressão) com o caixa fechado, só para Mesas e Pedidos, começando em `vista`.
   */
  const [pdv, setPdv] = useState<{ caixaFechado: boolean; vista?: 'mesas' | 'pedidos' } | null>(null);
  /** o último fechamento, mostrado uma vez na página Caixa (sai ao trocar de módulo ou abrir o caixa de novo) */
  const [fechamento, setFechamento] = useState<ResultadoFechamento | null>(null);
  const { estado: licenca, atualizar: atualizarLicenca } = useLicenca();
  /** a ativação aberta por uma faixa ("Ativar agora", "Ativar", "Ativar de novo") */
  const [ativando, setAtivando] = useState(false);
  const semAtivacao = licenca?.tipo === 'bloqueado' && licenca.motivo === 'sem-ativacao';
  const algoAberto = useAlgoAberto(semAtivacao);

  // sem operador (saiu ou trocou), o PDV desliga: depois do PIN volta para a página Caixa, não direto para o PDV
  useEffect(() => { if (operador === null) setPdv(null); }, [operador]);

  useEffect(() => {
    Promise.resolve().then(() => window.api.operadorAtual()).then((p) => setOperador(p ?? null), () => setOperador(null));
  }, []);

  // alguém entrou como gerente por dentro de uma tela (Atacado, Cadastros...): o nome do operador acompanha
  useEffect(() => {
    const aoEntrar = (e: Event) => setOperador((e as CustomEvent<Pessoa>).detail);
    window.addEventListener(EVENTO_OPERADOR, aoEntrar);
    return () => window.removeEventListener(EVENTO_OPERADOR, aoEntrar);
  }, []);

  const restaurando = sync?.restaurando ?? false;
  useEffect(() => {
    const ler = () => {
      window.api.estadoSync().then(setSync, () => setSync(null));
    };
    ler();
    // enquanto restaura, pergunta mais vezes para liberar os botões logo que terminar
    const t = setInterval(ler, restaurando ? 1000 : 5000);
    return () => clearInterval(t);
  }, [restaurando]);

  const situacao = useSituacao(operador?.id);
  const { escuro, trocarTema, tema, recarregarTema } = useTema(operador?.id);
  const casca: DadosCasca = { operador: operador ?? null, sync, escuro, trocarTema, tema, recarregarTema };
  const { id: ativo, tela } = aberto;
  const setTela = (t: Tela) => setAberto((a) => ({ ...a, tela: t }));
  const modulo = itemDo(ativo);
  const pagina = useNavegacao();
  /** o pedido de PIN quando falta operador (ou ainda está carregando); com operador, nada */
  const pedirOperador = (): ReactNode => (operador === undefined ? <p>Carregando…</p>
    : !operador || trocando ? (
      <EntrarOperador aoEntrar={(p) => { setOperador(p); setTrocando(false); }} aoCancelar={operador ? () => setTrocando(false) : null} />
    ) : null);

  /**
   * Abre um módulo do menu na página principal dele, na primeira tela (sem telas: Em construção). Ele monta de novo,
   * então a subpágina que estava aberta sai do topo. Trocar de módulo guarda o anterior no histórico do "‹".
   */
  function abrir(id: IdModulo, t?: Tela, clienteId?: string, aba?: string, comandaId?: string) {
    const primeira = t ?? itemDo(id).telas[0] ?? tela;
    if (id !== aberto.id) {
      // cada módulo aparece uma vez só (o mais recente vale), para o "‹" não repetir A → B → A → B
      // o perfil aberto pelo Contas a receber (clienteId) não vai junto: voltar para o módulo mostra a lista
      const { clienteId: _perfil, aba: _aba, comandaId: _foco, ...semPerfil } = aberto;
      setHistorico((h) => [...h.filter((m) => m.id !== aberto.id && m.id !== id), semPerfil].slice(-MAX_HISTORICO));
      setTrocando(false);
    }
    setPdv(null);
    setFechamento(null);
    setAberto({ id, tela: primeira, vez: aberto.vez + 1, ...(clienteId ? { clienteId } : {}), ...(aba ? { aba } : {}), ...(comandaId ? { comandaId } : {}) });
  }
  /** O aviso de impressão fora do PDV: a página Caixa; se o caixa está fechado (e há operador), o PDV na faixa Pedidos. */
  function abrirPedidosDoAviso() {
    abrir('caixa');
    if (!operador) return;
    Promise.resolve().then(() => window.api.sessaoAberta()).then((s) => { if (s === null) setPdv({ caixaFechado: true, vista: 'pedidos' }); }, () => {});
  }
  /** "‹": primeiro a subpágina, depois o módulo anterior (na aba em que estava). */
  function voltar() {
    if (pagina.voltar) { pagina.voltar(); return; }
    const anterior = historico[historico.length - 1];
    if (!anterior) return;
    setHistorico((h) => h.slice(0, -1));
    setTrocando(false); // o PIN do Trocar operador fica para trás
    setAberto({ ...anterior, vez: aberto.vez + 1 });
  }

  // a ativação toma a tela: sem ativação e nada aberto (com caixa ou comandas abertos fica a casca, com a faixa vermelha, e o
  // main já barra vender), ou aberta por uma faixa ("Ativar agora", "Ativar", "Ativar de novo"), que pode voltar
  const tomarTela = semAtivacao && algoAberto === false;
  if (licenca && (tomarTela || ativando)) {
    return (
      <CascaContexto.Provider value={casca}>
        <AtivarOrigem aoAtivar={() => { setAtivando(false); atualizarLicenca(); }} aoCancelar={tomarTela ? undefined : () => setAtivando(false)} />
      </CascaContexto.Provider>
    );
  }

  // o PDV só abre com operador (a página Caixa já pediu o PIN); se ele sair (Trocar operador), volta para a página
  if (pdv && operador) {
    return (
      <CascaContexto.Provider value={casca}>
        <Pdv restaurando={restaurando} aoSair={() => setPdv(null)} aoAbrirModulo={(id, o) => abrir(id, undefined, o?.clienteId)}
          aoCaixaFechado={(r) => { setFechamento(r ?? null); setPdv(null); }} caixaFechado={pdv.caixaFechado} vistaInicial={pdv.vista} />
        <AvisoPedidoQr />
      </CascaContexto.Provider>
    );
  }

  return (
    <CascaContexto.Provider value={casca}>
    <div className="app">
      <Menu ativo={ativo} situacao={situacao} aoAbrir={(id) => abrir(id)} />

      <Topo
        titulo={pagina.titulo ?? modulo.nome} podeVoltar={pagina.voltar !== null || historico.length > 0} aoVoltar={voltar}
        sync={sync} escuro={escuro} aoTrocarTema={trocarTema}
        operador={operador ?? null} aoTrocarOperador={() => { abrir('caixa'); setTrocando(true); }}
        selo={textoDoSelo(licenca)} aoAbrirPlano={() => abrir('plano')}
      />

      <main className="conteudo">
        {/* fora do PDV, o aviso leva à página Caixa (com o caixa fechado, ao PDV só de mesas e pedidos, na faixa Pedidos); dentro dele, abre a faixa Pedidos */}
        {/* o leitor Kanban, ativo neste computador, escuta em qualquer tela da casca (no PDV não: lá o leitor é o dos produtos) */}
        <FaixaLeitor />
        <FaixaLicenca estado={licenca} aoAbrirPlano={() => abrir('plano')} aoAtivar={() => setAtivando(true)} aoConferir={atualizarLicenca} />
        <AvisoImpressao aoAbrir={abrirPedidosDoAviso} />
        {modulo.telas.length === 0 ? <EmConstrucao nome={modulo.nome} icone={modulo.icone} /> : (
          <Fragment key={aberto.vez}>
            {modulo.telas.length > 1 && (
              <div className="abas" role="tablist" aria-label={modulo.nome}>
                {modulo.telas.map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={t === tela} className={`aba${t === tela ? ' ativa' : ''}`} onClick={() => setTela(t)}>{t}</button>
                ))}
              </div>
            )}
            {/* com abas, o nome da tela já está na aba ativa: o título fica só para leitores de tela */}
            {/* Estoque, Clientes, Fornecedores e Promoções: o topo já diz o nome e as telas internas têm o próprio título (como no 360giro) */}
            {/* Caixa: a página de boas-vindas não tem título (como no 360giro) */}
            <h2 className={modulo.telas.length > 1 || ['Caixa', 'Estoque', 'Clientes', 'Fornecedores', 'Promoções', 'Pedidos & Delivery', 'Financeiro', 'Relatórios', 'Minha loja', 'Meu plano', 'Administração'].includes(tela) ? 'so-leitor' : 'tela-titulo'}>{tela}</h2>
            {(COM_OPERADOR.includes(tela) && pedirOperador())
              || (tela === 'Caixa' ? <PaginaCaixa aoAcessar={() => { setFechamento(null); setPdv({ caixaFechado: false }); }}
                aoVerMesas={() => setPdv({ caixaFechado: true, vista: 'mesas' })} fechamento={fechamento} />
              : tela === 'Equipe' ? <Cadastros parte="equipe" />
              : tela === 'Administração' ? <Administracao />
              : tela === 'Estoque' ? <Estoque restaurando={restaurando} exigirOperador={pedirOperador} abaInicial={aberto.aba as AbaEstoque | undefined} />
              : tela === 'Clientes' ? <Clientes perfilInicial={aberto.clienteId} aoAbrirFinanceiro={() => abrir('financeiro', undefined, undefined, 'A receber')} />
              : tela === 'Financeiro' ? (
                <Financeiro abaInicial={aberto.aba as AbaFinanceiro | undefined} aoAbrirCliente={(clienteId) => abrir('clientes', undefined, clienteId)}
                  aoAbrirMetricas={() => abrir('estoque', undefined, undefined, 'Métricas')} />
              )
              : tela === 'Relatórios' ? <Relatorios />
              : tela === 'Minha loja' ? <MinhaLoja aoAbrirModulo={(id) => abrir(id)} aoAbrirPedido={(comandaId) => abrir('pedidos', undefined, undefined, undefined, comandaId)} />
              : tela === 'Meu plano' ? <MeuPlano aoConferir={atualizarLicenca} />
              : tela === 'Promoções' ? <Promocoes />
              : tela === 'Pedidos & Delivery' ? <Pedidos comandaEmFoco={aberto.comandaId} />
              : <Fornecedores />)}
          </Fragment>
        )}
      </main>
      <AvisoPedidoQr />
    </div>
    </CascaContexto.Provider>
  );
}
