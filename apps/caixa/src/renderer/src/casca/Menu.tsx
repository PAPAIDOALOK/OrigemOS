import { useEffect, useState } from 'react';
import { ICONES, MENU, type IdModulo, type ItemMenu, type NomeIcone, type Situacao } from './modulos';
import './casca.css';

export { ICONES, type NomeIcone } from './modulos';

export function Icone({ nome }: { nome: NomeIcone }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[nome]} /></svg>;
}

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 220 64" role="img" aria-label="Origem">
      <circle cx="32" cy="32" r="27" className="logo-marca" />
      <circle cx="32" cy="32" r="12" fill="none" stroke="#0a0a0a" strokeWidth="6" />
      <text x="68" y="44"><tspan className="logo-claro">orig</tspan><tspan className="logo-cor">em</tspan></text>
    </svg>
  );
}

const CHAVE_RECOLHIDO = 'origem.caixa.menuRecolhido';

/** Menu recolhido (só ícones): a escolha fica guardada. */
function useRecolhido(): [boolean, () => void] {
  const [recolhido, setRecolhido] = useState(() => {
    try { return localStorage.getItem(CHAVE_RECOLHIDO) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(CHAVE_RECOLHIDO, recolhido ? '1' : '0'); } catch { /* sem Storage */ }
  }, [recolhido]);
  return [recolhido, () => setRecolhido((r) => !r)];
}

interface PropsMenu { ativo: IdModulo; situacao: Situacao; aoAbrir: (id: IdModulo) => void }

export function Menu({ ativo, situacao, aoAbrir }: PropsMenu) {
  const [recolhido, trocar] = useRecolhido();

  function item(m: ItemMenu) {
    const sit = m.subtitulo !== undefined ? { texto: m.subtitulo } : situacao[m.id];
    const eh = m.id === ativo;
    return (
      <button
        key={m.id} type="button" aria-label={m.nome} aria-current={eh ? 'page' : undefined} title={recolhido ? m.nome : undefined}
        className={`modulo${eh ? ' ativo' : ''}`} onClick={() => aoAbrir(m.id)}
      >
        <span className="modulo-icone"><Icone nome={m.icone} /></span>
        <span className="modulo-texto">
          <span className="modulo-nome">{m.nome}</span>
          {sit && <span className={`modulo-sit${sit.alerta ? ' alerta' : ''}`}>{sit.texto}</span>}
        </span>
      </button>
    );
  }

  return (
    <nav className={`menu${recolhido ? ' recolhido' : ''}`} aria-label="Módulos">
      <div className="menu-logo"><Logo /></div>
      <div className="menu-lista" role="group" aria-label="Módulos">
        {MENU.filter((m) => !m.fixo).map(item)}
      </div>
      <div className="menu-fixos" role="group" aria-label="Fixos">
        {MENU.filter((m) => m.fixo).map(item)}
        <button type="button" className="menu-recolher" aria-label={recolhido ? 'Abrir menu' : 'Recolher menu'} onClick={trocar}>
          <Icone nome={recolhido ? 'avancar' : 'voltar'} />
        </button>
      </div>
    </nav>
  );
}
