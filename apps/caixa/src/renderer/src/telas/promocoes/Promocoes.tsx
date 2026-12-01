import { useState } from 'react';
import type { Produto, RegraLeveN } from '@origem/core';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { Icone } from '../../casca/Menu';
import { AbaCombos } from './AbaCombos';
import { AbaLeveN } from './AbaLeveN';
import { AbaPrecoPromocional } from './AbaPrecoPromocional';
import { EditorCombo } from './EditorCombo';
import { EditorLeveN } from './EditorLeveN';
import { EditorPrecoPromocional } from './EditorPrecoPromocional';
import { Traco, TRACOS } from './pecas';
import '../telas.css';
import './promocoes.css';

export type AbaPromocoes = 'Combos e kits' | 'Leve N por X' | 'Preço promocional' | 'Imagens geradas';
export const ABAS_PROMOCOES: readonly AbaPromocoes[] = ['Combos e kits', 'Leve N por X', 'Preço promocional', 'Imagens geradas'];
const ICONE_ABA: Record<AbaPromocoes, string> = {
  'Combos e kits': TRACOS.combo, 'Leve N por X': TRACOS.camadas, 'Preço promocional': TRACOS.etiqueta, 'Imagens geradas': TRACOS.imagem,
};

/** Subpágina aberta (nulo dentro = Novo/Nova; com o registro = Editar). */
type Sub =
  | { tipo: 'combo'; combo: Produto | null }
  | { tipo: 'regra'; regra: RegraLeveN | null }
  | { tipo: 'preco'; produto: Produto | null };

/**
 * Módulo Promoções (prints `promocoes *.PNG` do 360giro): título, subtítulo e abas-pílula. Os editores abrem como
 * subpágina (as abas somem; o topo mostra o título e o "‹"); ao salvar, `versao` sobe e a lista recarrega.
 */
export function Promocoes() {
  const [aba, setAba] = useState<AbaPromocoes>('Combos e kits');
  const [sub, setSub] = useState<Sub | null>(null);
  const [versao, setVersao] = useState(0);
  const fechar = () => setSub(null);
  const salvou = () => { setSub(null); setVersao((v) => v + 1); };

  if (sub) {
    return (
      <div className="tela promocoes promo-sub">
        {sub.tipo === 'combo' && <EditorCombo combo={sub.combo} aoCancelar={fechar} aoSalvar={salvou} />}
        {sub.tipo === 'regra' && <EditorLeveN regra={sub.regra} aoCancelar={fechar} aoSalvar={salvou} />}
        {sub.tipo === 'preco' && <EditorPrecoPromocional produto={sub.produto} aoCancelar={fechar} aoSalvar={salvou} />}
      </div>
    );
  }

  return (
    <div className="tela promocoes">
      <header className="promo-cabeca">
        <h2 className="promo-titulo"><Icone nome="promocao" />Promoções</h2>
        <p className="promo-subtitulo">Tudo que faz a loja vender mais barato o conjunto: combo, leve N e preço promocional.</p>
      </header>
      <div className="abas" role="tablist" aria-label="Promoções">
        {ABAS_PROMOCOES.map((a) => (
          <button key={a} type="button" role="tab" aria-selected={a === aba} className={`aba${a === aba ? ' ativa' : ''}`}
            onClick={() => setAba(a)}><Traco d={ICONE_ABA[a]} />{a}</button>
        ))}
      </div>
      {aba === 'Combos e kits' && (
        <AbaCombos versao={versao} aoNovo={() => setSub({ tipo: 'combo', combo: null })} aoEditar={(p) => setSub({ tipo: 'combo', combo: p })} />
      )}
      {aba === 'Leve N por X' && (
        <AbaLeveN versao={versao} aoNova={() => setSub({ tipo: 'regra', regra: null })} aoEditar={(r) => setSub({ tipo: 'regra', regra: r })} />
      )}
      {aba === 'Preço promocional' && (
        <AbaPrecoPromocional versao={versao} aoNovo={() => setSub({ tipo: 'preco', produto: null })}
          aoEditar={(p) => setSub({ tipo: 'preco', produto: p })} />
      )}
      {aba === 'Imagens geradas' && <EmConstrucao nome={aba} icone="promocao" />}
    </div>
  );
}
