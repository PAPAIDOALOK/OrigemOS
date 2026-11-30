import { useEffect, useState, type FormEvent } from 'react';
import type { Pessoa } from '@origem/core';
import { msgErro, reais } from '@origem/ui';
import { MSG_RESTAURANDO, type EstadoSync } from '../../shared/api';
import { Insumos } from './telas/Insumos';
import { Produtos } from './telas/Produtos';
import { SimularVenda } from './telas/SimularVenda';
import { Contagem } from './telas/Contagem';
import { Perdas } from './telas/Perdas';
import { Posicao } from './telas/Posicao';
import { Importar } from './telas/Importar';
import { Comandas } from './telas/Comandas';
import { Balcao } from './telas/Balcao';
import { Caixa } from './telas/Caixa';
import { Cadastros } from './telas/Cadastros';
import { AvisoImpressao, Cozinha } from './telas/Cozinha';
import { Clientes } from './telas/clientes/ListaClientes';
import { Fornecedores } from './telas/fornecedores/ListaFornecedores';
import { Compras } from './telas/compras/Compras';
import { EVENTO_OPERADOR } from './telas/comum';

export const TELAS = [
  'Caixa', 'Comandas', 'Balcão', 'Cozinha', 'Cadastros', 'Insumos', 'Produtos', 'Compras', 'Contagem', 'Perdas', 'Posição', 'Importar', 'Simular venda', 'Clientes', 'Fornecedores',
] as const;
type Tela = (typeof TELAS)[number];
/** telas que precisam do operador (quem lança e recebe); as de estoque seguem livres, menos Compras */
const COM_OPERADOR: readonly Tela[] = ['Caixa', 'Comandas', 'Balcão', 'Clientes', 'Fornecedores', 'Compras'];

const ICONES = {
  caixa: 'M3 6h18v12H3zM3 10h18M7 15h3',
  estoque: 'M12 3 3 7.5l9 4.5 9-4.5L12 3zM3 7.5v9L12 21l9-4.5v-9M12 12v9',
  equipe: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M22 21v-1a5 5 0 0 0-4-4.9',
  promocao: 'M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01M12 2l2.4 2.1 3.2-.3.6 3.1 2.8 1.6-1.3 2.9 1.3 2.9-2.8 1.6-.6 3.1-3.2-.3L12 22l-2.4-2.1-3.2.3-.6-3.1-2.8-1.6 1.3-2.9-1.3-2.9 2.8-1.6.6-3.1 3.2.3z',
  clientes: 'M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21a8 8 0 0 1 16 0',
  fornecedor: 'M1 4h14v12H1zM15 9h4l3 3v4h-7M5.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  financeiro: 'M3 5h18v14H3zM3 10h18M16 15h2',
  pedidos: 'M6 2h12l2 4v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6zM4 6h16M9 10a3 3 0 0 0 6 0',
  loja: 'M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8',
  relatorio: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  lua: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z',
  ok: 'M20 6 9 17l-5-5',
} as const;
type NomeIcone = keyof typeof ICONES;

/** Menu lateral: cada módulo é um cartão com a situação em letra pequena; as telas dele viram abas no topo. */
interface Modulo { id: string; nome: string; icone: NomeIcone; telas: readonly Tela[] }
export const MODULOS: readonly Modulo[] = [
  { id: 'caixa', nome: 'Caixa', icone: 'caixa', telas: ['Caixa', 'Balcão', 'Comandas', 'Cozinha'] },
  { id: 'estoque', nome: 'Estoque', icone: 'estoque', telas: ['Insumos', 'Posição', 'Produtos', 'Compras', 'Contagem', 'Perdas', 'Simular venda', 'Importar'] },
  { id: 'clientes', nome: 'Clientes', icone: 'clientes', telas: ['Clientes'] },
  { id: 'fornecedores', nome: 'Fornecedores', icone: 'fornecedor', telas: ['Fornecedores'] },
  { id: 'cadastros', nome: 'Equipe e loja', icone: 'equipe', telas: ['Cadastros'] },
];
/** módulos do mapa (docs/telas/MAPA-360giro.md) que ainda vão ser construídos */
const EM_BREVE: readonly { nome: string; icone: NomeIcone }[] = [
  { nome: 'Promoções', icone: 'promocao' },
  { nome: 'Financeiro', icone: 'financeiro' }, { nome: 'Pedidos & Delivery', icone: 'pedidos' }, { nome: 'Minha loja', icone: 'loja' },
  { nome: 'Relatórios', icone: 'relatorio' },
];
const moduloDa = (t: Tela): Modulo => MODULOS.find((m) => m.telas.includes(t))!;

function Icone({ nome }: { nome: NomeIcone }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[nome]} /></svg>;
}

function Logo() {
  return (
    <svg className="logo" viewBox="0 0 220 64" role="img" aria-label="Origem">
      <circle cx="32" cy="32" r="27" className="logo-marca" />
      <circle cx="32" cy="32" r="12" fill="none" stroke="#0a0a0a" strokeWidth="6" />
      <text x="68" y="44"><tspan className="logo-claro">orig</tspan><tspan className="logo-cor">em</tspan></text>
    </svg>
  );
}

const horaCurta = (iso: string): string => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
type Situacao = Record<string, { texto: string; alerta?: boolean } | undefined>;

/** Situação de cada módulo para o cartão do menu (relida a cada 15 s; o que falhar fica sem texto). */
/** `chave`: muda quando o operador entra ou troca, para reler na hora (devedores só vêm com operador). */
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
      if (vivo) setS(nova);
    };
    void ler();
    const t = setInterval(() => void ler(), 15_000);
    return () => { vivo = false; clearInterval(t); };
  }, [chave]);
  return s;
}

/** Tema escuro por padrão (como o 360giro); a escolha fica guardada. */
function useTema(): [boolean, () => void] {
  const [escuro, setEscuro] = useState(() => {
    try { return localStorage.getItem('origem.caixa.tema') !== 'light'; } catch { return true; }
  });
  useEffect(() => {
    document.documentElement.dataset['theme'] = escuro ? 'dark' : 'light';
    try { localStorage.setItem('origem.caixa.tema', escuro ? 'dark' : 'light'); } catch { /* sem Storage */ }
  }, [escuro]);
  return [escuro, () => setEscuro((e) => !e)];
}

function EntrarOperador({ aoEntrar, aoCancelar }: { aoEntrar: (p: Pessoa) => void; aoCancelar: (() => void) | null }) {
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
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

function textoSync(s: EstadoSync | null): string {
  if (!s || !s.ativo) return 'Sincronização: desligada';
  if (s.restaurando) return `Sincronização: ${MSG_RESTAURANDO.toLowerCase()}${s.erro ? ` (erro: ${s.erro})` : ''}`;
  if (s.erro) return `Sincronização: erro: ${s.erro}`;
  if (s.ultimo) {
    const hora = new Date(s.ultimo).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Sincronização: ok às ${hora}`;
  }
  return 'Sincronização: aguardando';
}

export function App() {
  const [tela, setTela] = useState<Tela>('Caixa');
  const [operador, setOperador] = useState<Pessoa | null | undefined>(undefined); // undefined: ainda perguntando ao main
  const [trocando, setTrocando] = useState(false);
  const [sync, setSync] = useState<EstadoSync | null>(null);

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
  const [escuro, trocarTema] = useTema();
  const modulo = moduloDa(tela);
  const iniciais = operador ? operador.nome.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() : '';

  return (
    <div className="app">
      <nav className="menu" aria-label="Módulos">
        <div className="menu-logo"><Logo /></div>
        <div className="menu-lista">
          {MODULOS.map((m) => {
            const sit = situacao[m.id];
            return (
              <button
                key={m.id} type="button" aria-label={m.nome} aria-current={m === modulo ? 'page' : undefined}
                className={`modulo${m === modulo ? ' ativo' : ''}`} onClick={() => setTela(m.telas[0]!)}
              >
                <span className="modulo-icone"><Icone nome={m.icone} /></span>
                <span className="modulo-texto">
                  <span className="modulo-nome">{m.nome}</span>
                  {sit && <span className={`modulo-sit${sit.alerta ? ' alerta' : ''}`}>{sit.texto}</span>}
                </span>
              </button>
            );
          })}
          <p className="menu-secao">Em breve</p>
          {EM_BREVE.map((m) => (
            <div key={m.nome} className="modulo em-breve" title="Ainda em construção">
              <span className="modulo-icone"><Icone nome={m.icone} /></span>
              <span className="modulo-texto"><span className="modulo-nome">{m.nome}</span></span>
            </div>
          ))}
        </div>
      </nav>

      <header className="topo">
        <h1 className="topo-titulo">{modulo.nome}</h1>
        <div className="topo-acoes">
          <span className={`sync${sync?.erro ? ' erro' : ''}`}><Icone nome="ok" />{textoSync(sync)}</span>
          <button type="button" className="botao-icone" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={trocarTema}>
            <Icone nome={escuro ? 'sol' : 'lua'} />
          </button>
          {operador && (
            <div className="quem">
              <span className="avatar" aria-hidden="true">{iniciais}</span>
              <span>Operador: {operador.nome}</span>
              <button type="button" className="botao-texto" onClick={() => { setTela('Comandas'); setTrocando(true); }}>Trocar operador</button>
            </div>
          )}
        </div>
      </header>

      <main className="conteudo">
        <AvisoImpressao aoAbrir={() => setTela('Cozinha')} />
        {modulo.telas.length > 1 && (
          <div className="abas" role="tablist" aria-label={modulo.nome}>
            {modulo.telas.map((t) => (
              <button key={t} type="button" role="tab" aria-selected={t === tela} className={`aba${t === tela ? ' ativa' : ''}`} onClick={() => setTela(t)}>{t}</button>
            ))}
          </div>
        )}
        {/* com abas, o nome da tela já está na aba ativa: o título fica só para leitores de tela */}
        {/* Clientes e Fornecedores: o topo já diz o nome e as telas internas têm o próprio título (como no 360giro) */}
        <h2 className={modulo.telas.length > 1 || tela === 'Clientes' || tela === 'Fornecedores' ? 'so-leitor' : 'tela-titulo'}>{tela}</h2>
        {COM_OPERADOR.includes(tela) && operador === undefined ? <p>Carregando…</p>
          : COM_OPERADOR.includes(tela) && (!operador || trocando) ? (
          <EntrarOperador aoEntrar={(p) => { setOperador(p); setTrocando(false); }} aoCancelar={operador ? () => setTrocando(false) : null} />
        ) : tela === 'Caixa' ? <Caixa /> : tela === 'Comandas' ? <Comandas /> : tela === 'Balcão' ? <Balcao />
          : tela === 'Cozinha' ? <Cozinha /> : tela === 'Cadastros' ? <Cadastros />
          : tela === 'Insumos' ? <Insumos /> : tela === 'Compras' ? <Compras restaurando={restaurando} />
          : tela === 'Produtos' ? <Produtos />
          : tela === 'Contagem' ? <Contagem restaurando={restaurando} />
          : tela === 'Perdas' ? <Perdas restaurando={restaurando} />
          : tela === 'Posição' ? <Posicao />
          : tela === 'Importar' ? <Importar />
          : tela === 'Clientes' ? <Clientes />
          : tela === 'Fornecedores' ? <Fornecedores />
          : <SimularVenda restaurando={restaurando} />}
      </main>
    </div>
  );
}
