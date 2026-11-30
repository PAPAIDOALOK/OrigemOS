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
import { itemDo, type IdModulo, type Situacao, type Tela } from './casca/modulos';
import { Icone, Menu } from './casca/Menu';
import { EmConstrucao } from './casca/EmConstrucao';

export { TELAS } from './casca/modulos';
/** telas que precisam do operador (quem lança e recebe); as de estoque seguem livres, menos Compras */
const COM_OPERADOR: readonly Tela[] = ['Caixa', 'Comandas', 'Balcão', 'Clientes', 'Fornecedores', 'Compras'];

const horaCurta = (iso: string): string => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/** Situação de cada módulo para o subtítulo do item do menu (relida a cada 15 s; o que falhar fica sem texto). */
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
  const [ativo, setAtivo] = useState<IdModulo>('caixa');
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
  const modulo = itemDo(ativo);
  /** abre um módulo do menu na primeira tela dele (sem telas: Em construção) */
  function abrir(id: IdModulo, t?: Tela) {
    setAtivo(id);
    const primeira = t ?? itemDo(id).telas[0];
    if (primeira) setTela(primeira);
  }
  const iniciais = operador ? operador.nome.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase() : '';

  return (
    <div className="app">
      <Menu ativo={ativo} situacao={situacao} aoAbrir={(id) => abrir(id)} />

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
              <button type="button" className="botao-texto" onClick={() => { abrir('caixa', 'Comandas'); setTrocando(true); }}>Trocar operador</button>
            </div>
          )}
        </div>
      </header>

      <main className="conteudo">
        <AvisoImpressao aoAbrir={() => abrir('caixa', 'Cozinha')} />
        {modulo.telas.length === 0 ? <EmConstrucao nome={modulo.nome} icone={modulo.icone} /> : (
          <>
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
              : tela === 'Cozinha' ? <Cozinha /> : tela === 'Equipe' ? <Cadastros parte="equipe" />
              : tela === 'Administração' ? <Cadastros parte="administracao" />
              : tela === 'Insumos' ? <Insumos /> : tela === 'Compras' ? <Compras restaurando={restaurando} />
              : tela === 'Produtos' ? <Produtos />
              : tela === 'Contagem' ? <Contagem restaurando={restaurando} />
              : tela === 'Perdas' ? <Perdas restaurando={restaurando} />
              : tela === 'Posição' ? <Posicao />
              : tela === 'Importar' ? <Importar />
              : tela === 'Clientes' ? <Clientes />
              : tela === 'Fornecedores' ? <Fornecedores />
              : <SimularVenda restaurando={restaurando} />}
          </>
        )}
      </main>
    </div>
  );
}
