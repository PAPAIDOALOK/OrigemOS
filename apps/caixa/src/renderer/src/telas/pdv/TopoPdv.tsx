import { useEffect, useState } from 'react';
import { MSG_RESTAURANDO } from '../../../../shared/api';
import { useCasca } from '../../casca/contexto';
import { Icone, Logo } from '../../casca/Menu';
import { textoSync } from '../../casca/Topo';

const DICA_MS = 8000;

/** `Domingo, 29 De Novembro` (como no print: cada palavra com a primeira letra maiúscula). */
export function dataDoTopo(d: Date): string {
  const texto = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto.replace(/(^|\s)(\p{L})/gu, (_, espaco: string, letra: string) => espaco + letra.toUpperCase());
}

function useRelogio(): Date {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return agora;
}

interface PropsTopoPdv { restaurando: boolean; cheia: boolean; aoTelaCheia: () => void; aoAjustes: () => void; aoCaixa: () => void; aoSair: () => void }

/** Topo do PDV igual ao print: logo; operador, data e relógio no meio; sincronização, ajustes, tema, Caixa, tela cheia e sair. */
export function TopoPdv({ restaurando, cheia, aoTelaCheia, aoAjustes, aoCaixa, aoSair }: PropsTopoPdv) {
  const { operador, sync, escuro, trocarTema } = useCasca();
  const agora = useRelogio();
  const [dica, setDica] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setDica(false), DICA_MS);
    return () => clearTimeout(t);
  }, []);
  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const erro = sync?.ativo && sync.erro ? textoSync(sync) : null;

  return (
    <header className="pdv-topo">
      <div className="pdv-topo-logo"><Logo /></div>
      <p className="pdv-topo-meio">
        {operador && <><strong>{operador.nome}</strong>{' · '}</>}
        <span>{dataDoTopo(agora)}</span>{' · '}<span className="pdv-relogio">{hora}</span>
      </p>
      <div className="pdv-topo-acoes">
        <span className={`pdv-selo${erro ? ' erro' : ''}`}>
          <Icone nome={restaurando ? 'relogio' : erro ? 'sino' : 'ok'} />{restaurando ? MSG_RESTAURANDO : erro ?? 'Tudo sincronizado'}
        </span>
        <button type="button" className="pdv-icone" aria-label="Ajustes" title="Administração" onClick={aoAjustes}><Icone nome="ajustes" /></button>
        <button type="button" className="pdv-icone" aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} onClick={trocarTema}>
          <Icone nome={escuro ? 'sol' : 'lua'} />
        </button>
        <button type="button" className="pdv-botao-caixa" onClick={aoCaixa}><Icone nome="caixa" />Caixa</button>
        <button type="button" className="pdv-icone" aria-label={cheia ? 'Sair da tela cheia' : 'Tela cheia'} onClick={aoTelaCheia}>
          <Icone nome={cheia ? 'sairTelaCheia' : 'telaCheia'} />
        </button>
        <button type="button" className="pdv-sair" aria-label="Sair do PDV" title="Sair do PDV" onClick={aoSair}><Icone nome="sairPdv" /></button>
      </div>
      {dica && !cheia && (
        <p className="pdv-dica" role="status"><Icone nome="telaCheia" />Pressione F11 para tela cheia (recomendado)</p>
      )}
    </header>
  );
}
