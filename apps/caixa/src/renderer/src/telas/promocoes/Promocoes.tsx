import { useState } from 'react';
import type { Produto } from '@origem/core';
import { EmConstrucao } from '../../casca/EmConstrucao';
import { Icone } from '../../casca/Menu';
import { AbaCombos } from './AbaCombos';
import { EditorCombo } from './EditorCombo';
import '../telas.css';
import './promocoes.css';

export type AbaPromocoes = 'Combos e kits' | 'Leve N por X' | 'Preço promocional' | 'Imagens geradas';
export const ABAS_PROMOCOES: readonly AbaPromocoes[] = ['Combos e kits', 'Leve N por X', 'Preço promocional', 'Imagens geradas'];

/** Subpágina aberta: Novo combo (`combo` nulo) ou Editar combo. */
type Sub = { tipo: 'combo'; combo: Produto | null };

/**
 * Módulo Promoções (print `promocoes combos e kits.PNG` do 360giro): título, subtítulo e abas-pílula. Só Combos e kits
 * funciona por enquanto; Novo/Editar combo abre como subpágina (as abas somem; o topo mostra o título e o "‹").
 */
export function Promocoes() {
  const [aba, setAba] = useState<AbaPromocoes>('Combos e kits');
  const [sub, setSub] = useState<Sub | null>(null);
  const [versao, setVersao] = useState(0);

  if (sub) {
    return (
      <div className="tela promocoes promo-sub">
        <EditorCombo combo={sub.combo} aoCancelar={() => setSub(null)} aoSalvar={() => { setSub(null); setVersao((v) => v + 1); }} />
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
            onClick={() => setAba(a)}>{a}</button>
        ))}
      </div>
      {aba === 'Combos e kits'
        ? <AbaCombos versao={versao} aoNovo={() => setSub({ tipo: 'combo', combo: null })} aoEditar={(p) => setSub({ tipo: 'combo', combo: p })} />
        : <EmConstrucao nome={aba} icone="promocao" />}
    </div>
  );
}
