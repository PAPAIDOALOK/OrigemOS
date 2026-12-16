import { useEffect, useRef, useState } from 'react';
import type { Pessoa } from '@origem/core';
import { MSG_RESTAURANDO, type EstadoSync } from '../../../shared/api';
import { Icone } from './Menu';

export function textoSync(s: EstadoSync | null): string {
  if (!s || !s.ativo) return 'Sincronização: desligada';
  if (s.restaurando) return `Sincronização: ${MSG_RESTAURANDO.toLowerCase()}${s.erro ? ` (erro: ${s.erro})` : ''}`;
  if (s.erro) return `Sincronização: erro: ${s.erro}`;
  if (s.ultimo) {
    const hora = new Date(s.ultimo).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Sincronização: ok às ${hora}`;
  }
  return 'Sincronização: aguardando';
}

const iniciais = (nome: string): string => nome.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

/** Liga e desliga a tela cheia da janela, acompanhando também o Esc do sistema. */
export function useTelaCheia(): [boolean, () => void] {
  const [cheia, setCheia] = useState(() => document.fullscreenElement != null);
  useEffect(() => {
    const aoMudar = () => setCheia(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', aoMudar);
    return () => document.removeEventListener('fullscreenchange', aoMudar);
  }, []);
  function trocar() {
    const pedido = cheia ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.();
    void pedido?.catch(() => { /* a janela recusou: fica como está */ });
  }
  return [cheia, trocar];
}

/** Janelinha que abre sob um botão do topo e fecha ao clicar fora ou no Esc. */
function useJanelinha() {
  const [aberta, setAberta] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberta) return;
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberta(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberta(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [aberta]);
  return { aberta, caixa, trocar: () => setAberta((a) => !a), fechar: () => setAberta(false) };
}

interface PropsTopo {
  titulo: string; podeVoltar: boolean; aoVoltar: () => void; sync: EstadoSync | null; escuro: boolean; aoTrocarTema: () => void;
  operador: Pessoa | null; aoTrocarOperador: () => void;
  /** o selo do plano ('Plano trial · 5 dias'); `null` sem licença que valha. Clicar abre Meu plano */
  selo?: string | null; aoAbrirPlano?: () => void;
}

/** Barra do topo igual ao 360giro: "‹" e título à esquerda; selo, tela cheia, tema, sino e avatar à direita. */
export function Topo({ titulo, podeVoltar, aoVoltar, sync, escuro, aoTrocarTema, operador, aoTrocarOperador, selo = null, aoAbrirPlano }: PropsTopo) {
  const [cheia, trocarTelaCheia] = useTelaCheia();
  const sino = useJanelinha();
  const avatar = useJanelinha();

  return (
    <header className="topo">
      <div className="topo-esquerda">
        {podeVoltar && (
          <button type="button" className="topo-voltar" aria-label="Voltar" onClick={aoVoltar}><Icone nome="voltar" /></button>
        )}
        <h1 className="topo-titulo">{titulo}</h1>
      </div>
      <div className="topo-acoes">
        {selo && <button type="button" className="topo-selo plano" onClick={aoAbrirPlano}>{selo}</button>}
        <span className={`topo-selo${sync?.erro ? ' erro' : ''}`}><Icone nome="ok" />{textoSync(sync)}</span>
        <button type="button" className="topo-icone" aria-label={cheia ? 'Sair da tela cheia' : 'Tela cheia'} onClick={trocarTelaCheia}>
          <Icone nome={cheia ? 'sairTelaCheia' : 'telaCheia'} />
        </button>
        <button type="button" className="topo-icone" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={aoTrocarTema}>
          <Icone nome={escuro ? 'sol' : 'lua'} />
        </button>
        <div className="topo-janelinha-ancora" ref={sino.caixa}>
          <button type="button" className="topo-icone" aria-label="Notificações" aria-expanded={sino.aberta} onClick={sino.trocar}>
            <Icone nome="sino" />
          </button>
          {sino.aberta && <div className="topo-janelinha" role="status">Sem notificações</div>}
        </div>
        {operador && (
          <div className="topo-janelinha-ancora" ref={avatar.caixa}>
            <button type="button" className="topo-quem" aria-haspopup="menu" aria-expanded={avatar.aberta} onClick={avatar.trocar}>
              <span className="topo-avatar" aria-hidden="true">{iniciais(operador.nome)}</span>
              <span className="topo-nome">{operador.nome}</span>
            </button>
            {avatar.aberta && (
              <div className="topo-janelinha" role="menu" aria-label={operador.nome}>
                <button type="button" role="menuitem" onClick={() => { avatar.fechar(); aoTrocarOperador(); }}>Trocar operador</button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
