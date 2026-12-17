import { useEffect, useState } from 'react';
import { ICONES, MENU, type IdModulo, type ItemMenu, type NomeIcone, type Situacao } from './modulos';
import { Logo as LogoImagem } from '@origem/ui';
import { useCasca } from './contexto';
import './casca.css';

export { ICONES, type NomeIcone } from './modulos';

export function Icone({ nome }: { nome: NomeIcone }) {
  return <svg className="icone" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONES[nome]} /></svg>;
}

/**
 * O logo da loja (do modo de agora) quando ela enviou um; senão a marca Origem. `escala` (%) é só do menu.
 * `imagem` força a imagem (ou null: a marca Origem), para as prévias do tema.
 */
export function Logo({ escala, imagem: forcada }: { escala?: number; imagem?: string | null }) {
  const { tema, escuro } = useCasca();
  const imagem = forcada !== undefined ? forcada : (tema?.logos[escuro ? 'escuro' : 'claro'] ?? null);
  if (imagem) return <LogoImagem imagem={imagem} escala={escala} />;
  return (
    <svg className="logo" viewBox="0 0 220 64" role="img" aria-label="Origem">
      <circle cx="32" cy="32" r="27" className="logo-marca" />
      <circle cx="32" cy="32" r="12" className="logo-furo" />
      <text x="68" y="44"><tspan className="logo-claro">orig</tspan><tspan className="logo-cor">em</tspan></text>
    </svg>
  );
}

const CHAVE_RECOLHIDO = 'origem.caixa.menu';

/** Menu recolhido (só ícones): a escolha fica guardada. */
/** A versão do programa no rodapé (só a leitura; sem a API, como nos testes antigos, não aparece). */
function useVersao(): string | null {
  const [versao, setVersao] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve().then(() => window.api.versaoDoPrograma()).then((v) => { if (vivo) setVersao(v); }, () => {});
    return () => { vivo = false; };
  }, []);
  return versao;
}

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
  const versao = useVersao();
  const { tema, escuro } = useCasca();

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
      <div className="menu-logo"><Logo escala={tema?.escolha.logoMenu[escuro ? 'escuro' : 'claro']} /></div>
      <div className="menu-lista" role="group" aria-label="Lista de módulos">
        {MENU.filter((m) => !m.fixo).map(item)}
      </div>
      <div className="menu-fixos" role="group" aria-label="Fixos">
        {MENU.filter((m) => m.fixo).map(item)}
        <button type="button" className="menu-recolher" aria-label={recolhido ? 'Abrir menu' : 'Recolher menu'} onClick={trocar}>
          <Icone nome={recolhido ? 'avancar' : 'voltar'} />
        </button>
        {versao && <span className="menu-versao">Versão {versao}</span>}
      </div>
    </nav>
  );
}
