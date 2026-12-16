import { useEffect, useState } from 'react';
import { Logo } from '@origem/ui';
import { NAO_E_DONO, type Central } from './central';
import { msg } from './formato';
import { useTema } from './tema';
import { Configuracao } from './telas/Configuracao';
import { Entrar } from './telas/Entrar';
import { Loja } from './telas/Loja';
import { Lojas } from './telas/Lojas';
import { NovaLoja } from './telas/NovaLoja';
import { Planos } from './telas/Planos';

type Tela = { t: 'lojas' } | { t: 'nova' } | { t: 'loja'; id: string } | { t: 'planos' } | { t: 'config' };
type Sessao = { estado: 'carregando' } | { estado: 'fora'; aviso: string | null } | { estado: 'dentro'; email: string }
  /** a central não respondeu ao conferir o dono: mostra o erro sem deslogar */
  | { estado: 'erro'; mensagem: string };

export function App({ central }: { central: Central }) {
  const [sessao, setSessao] = useState<Sessao>({ estado: 'carregando' });
  const [tela, setTela] = useState<Tela>({ t: 'lojas' });
  const { escuro, trocar } = useTema();

  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    central.sessao().then(
      (email) => setSessao(email ? { estado: 'dentro', email } : { estado: 'fora', aviso: null }),
      async (e: unknown) => {
        // só a conta que não é de dono sai; erro de rede ou do servidor não desloga o dono
        if (msg(e) !== NAO_E_DONO) { setSessao({ estado: 'erro', mensagem: msg(e) }); return; }
        await central.sair();
        setSessao({ estado: 'fora', aviso: msg(e) });
      },
    );
  }, [central, tentativa]);

  const botaoTema = (
    <button type="button" className="botao-tema tema-fixo" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={trocar}>
      {escuro
        ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></svg>
        : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>}
    </button>
  );

  if (sessao.estado === 'carregando') return <div className="carregando"><p className="vazio">Carregando…</p>{botaoTema}</div>;
  if (sessao.estado === 'erro') {
    return (
      <div className="carregando">
        <p className="erro" role="alert">{sessao.mensagem}</p>
        <button type="button" className="botao" onClick={() => { setSessao({ estado: 'carregando' }); setTentativa((n) => n + 1); }}>Tentar de novo</button>
        {botaoTema}
      </div>
    );
  }
  if (sessao.estado === 'fora') {
    return <>{botaoTema}<Entrar central={central} aviso={sessao.aviso} aoEntrar={(email) => { setTela({ t: 'lojas' }); setSessao({ estado: 'dentro', email }); }} /></>;
  }

  const ir = (t: Tela['t']) => () => setTela({ t } as Tela);
  const secao = tela.t === 'loja' || tela.t === 'nova' ? 'lojas' : tela.t;
  const aba = (t: 'lojas' | 'planos' | 'config', nome: string) => (
    <button type="button" className={`aba${secao === t ? ' ativa' : ''}`} aria-current={secao === t ? 'page' : undefined} onClick={ir(t)}>{nome}</button>
  );

  return (
    <>
      <header className="topo">
        <Logo className="logo-topo" />
        <nav className="abas">{aba('lojas', 'Lojas')}{aba('planos', 'Planos')}{aba('config', 'Configuração')}</nav>
        <div className="topo-acoes">
          <span className="quem">{sessao.email}</span>
          <button type="button" className="botao-tema" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={trocar}>{escuro ? '☀' : '☾'}</button>
          <button type="button" className="sair" onClick={() => void central.sair().then(() => setSessao({ estado: 'fora', aviso: null }))}>Sair</button>
        </div>
      </header>
      <main className="conteudo">
        {tela.t === 'lojas' && <Lojas central={central} aoAbrir={(id) => setTela({ t: 'loja', id })} aoCriar={() => setTela({ t: 'nova' })} />}
        {tela.t === 'nova' && <NovaLoja central={central} aoVoltar={ir('lojas')} />}
        {tela.t === 'loja' && <Loja central={central} id={tela.id} aoVoltar={ir('lojas')} />}
        {tela.t === 'planos' && <Planos central={central} />}
        {tela.t === 'config' && <Configuracao central={central} />}
      </main>
    </>
  );
}
