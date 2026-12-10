import { useEffect, useState } from 'react';
import { PALETAS, temaPadrao, variaveisDoTema, type CoresPersonalizadas } from '@origem/core';
import { PreviaTema } from './PreviaTema';
import { usePrevia } from './Temas';

const HEX = /^#[0-9a-f]{6}$/i;
const CAMPOS: { chave: keyof CoresPersonalizadas; rotulo: string }[] = [
  { chave: 'destaque', rotulo: 'Destaque' }, { chave: 'alerta', rotulo: 'Alerta' }, { chave: 'tomFundo', rotulo: 'Tom do fundo' },
];

/** As 3 cores de uma paleta pronta, para começar a personalizar a partir dela. */
function coresDaPaleta(id: 'origem' | 'bandana'): CoresPersonalizadas {
  const v = variaveisDoTema({ ...temaPadrao(), paleta: id }, 'escuro');
  return { destaque: v['--cor'] ?? '#ffc400', alerta: v['--vermelho'] ?? '#e3262f', tomFundo: v['--fundo'] ?? '#0a0a0a' };
}

function CampoCor({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  return (
    <div className="temas-cor">
      <label>{rotulo}
        <input type="color" value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </label>
      <input type="text" aria-label={`${rotulo} (#rrggbb)`} value={texto} maxLength={7} spellCheck={false}
        onChange={(e) => { setTexto(e.target.value); if (HEX.test(e.target.value)) aoMudar(e.target.value.toLowerCase()); }} />
    </div>
  );
}

function Cartao({ nome, amostra, ativo, menu, aoEscolher }: {
  nome: string; amostra: string[]; ativo: boolean; menu: { rotulo: string; aoClicar: () => void }[]; aoEscolher: () => void;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className={`temas-paleta${ativo ? ' ativa' : ''}`}>
      <button type="button" className="temas-paleta-corpo" aria-pressed={ativo} onClick={aoEscolher}>
        <span className="temas-bolinhas">{amostra.map((c, i) => <span key={i} className="temas-bolinha" style={{ background: c }} />)}</span>
        <span className="temas-paleta-nome">{nome}</span>
      </button>
      <button type="button" className="temas-paleta-menu" aria-label={`Mais opções de ${nome}`} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>⋯</button>
      {aberto && (
        <ul className="temas-mini-menu" role="menu">
          {menu.map((m) => <li key={m.rotulo}><button type="button" role="menuitem" onClick={() => { setAberto(false); m.aoClicar(); }}>{m.rotulo}</button></li>)}
        </ul>
      )}
    </div>
  );
}

/** Sub-aba Paletas: paletas prontas, Personalizar (3 cores), aviso de cores parecidas e a prévia. */
export function AbaPaletas() {
  const { rascunho, mudar, aviso, variaveis } = usePrevia();
  const p = rascunho.personalizada;
  const base = p ?? coresDaPaleta(rascunho.paleta === 'bandana' ? 'bandana' : 'origem');
  const trocar = (chave: keyof CoresPersonalizadas, v: string) => mudar({ paleta: 'personalizada', personalizada: { ...base, [chave]: v } });
  const minha = p ? [p.tomFundo, p.destaque, p.alerta, '#ffffff'] : null;

  return (
    <div className="temas-paletas">
      <h3 className="temas-secao">Paletas</h3>
      <div className="temas-cartoes">
        {PALETAS.map((x) => (
          <Cartao key={x.id} nome={x.nome} amostra={x.amostra} ativo={rascunho.paleta === x.id}
            aoEscolher={() => mudar({ paleta: x.id, personalizada: null })}
            menu={[{ rotulo: 'Usar como base', aoClicar: () => mudar({ paleta: 'personalizada', personalizada: coresDaPaleta(x.id) }) }]} />
        ))}
        {minha && (
          <Cartao nome="Minha paleta" amostra={minha} ativo={rascunho.paleta === 'personalizada'}
            aoEscolher={() => mudar({ paleta: 'personalizada', personalizada: base })}
            menu={[{ rotulo: 'Remover', aoClicar: () => mudar({ paleta: 'origem', personalizada: null }) }]} />
        )}
      </div>

      <div className="temas-personalizar">
        <h3 className="temas-secao">Personalizar</h3>
        <div className="temas-cores">
          {CAMPOS.map((c) => <CampoCor key={c.chave} rotulo={c.rotulo} valor={base[c.chave]} aoMudar={(v) => trocar(c.chave, v)} />)}
        </div>
      </div>

      {aviso && <p className="temas-aviso" role="status">{aviso}</p>}
      {variaveis && <PreviaTema claro={variaveis.claro} escuro={variaveis.escuro} />}

      <button type="button" className="temas-restaurar" onClick={() => mudar({ paleta: 'origem', personalizada: null })}>Restaurar Origem</button>
    </div>
  );
}
