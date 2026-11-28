import { useEffect, useState, type FormEvent } from 'react';
import type { Pessoa } from '@origem/core';
import { msgErro } from '@origem/ui';
import { MSG_RESTAURANDO, type EstadoSync } from '../../shared/api';
import { Insumos } from './telas/Insumos';
import { Entrada } from './telas/Entrada';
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
import { EVENTO_OPERADOR } from './telas/comum';

export const TELAS = [
  'Caixa', 'Comandas', 'Balcão', 'Cozinha', 'Cadastros', 'Insumos', 'Produtos', 'Entrada', 'Contagem', 'Perdas', 'Posição', 'Importar', 'Simular venda',
] as const;
type Tela = (typeof TELAS)[number];
/** telas que precisam do operador (quem lança e recebe); as de estoque seguem livres */
const COM_OPERADOR: readonly Tela[] = ['Caixa', 'Comandas', 'Balcão'];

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

  return (
    <div className="app">
      <nav className="menu">
        <h1>Origem</h1>
        {TELAS.map((t) => (
          <button key={t} className={t === tela ? 'ativo' : ''} onClick={() => setTela(t)}>{t}</button>
        ))}
        <div className="operador">
          {operador && <span>Operador: {operador.nome}</span>}
          {operador && <button onClick={() => { setTela('Comandas'); setTrocando(true); }}>Trocar operador</button>}
        </div>
      </nav>
      <main className="conteudo">
        <AvisoImpressao aoAbrir={() => setTela('Cozinha')} />
        <h2>{tela}</h2>
        {COM_OPERADOR.includes(tela) && operador === undefined ? <p>Carregando…</p>
          : COM_OPERADOR.includes(tela) && (!operador || trocando) ? (
          <EntrarOperador aoEntrar={(p) => { setOperador(p); setTrocando(false); }} aoCancelar={operador ? () => setTrocando(false) : null} />
        ) : tela === 'Caixa' ? <Caixa /> : tela === 'Comandas' ? <Comandas /> : tela === 'Balcão' ? <Balcao />
          : tela === 'Cozinha' ? <Cozinha /> : tela === 'Cadastros' ? <Cadastros />
          : tela === 'Insumos' ? <Insumos /> : tela === 'Entrada' ? <Entrada restaurando={restaurando} />
          : tela === 'Produtos' ? <Produtos />
          : tela === 'Contagem' ? <Contagem restaurando={restaurando} />
          : tela === 'Perdas' ? <Perdas restaurando={restaurando} />
          : tela === 'Posição' ? <Posicao />
          : tela === 'Importar' ? <Importar />
          : <SimularVenda restaurando={restaurando} />}
      </main>
      <footer className="rodape">{textoSync(sync)}</footer>
    </div>
  );
}
