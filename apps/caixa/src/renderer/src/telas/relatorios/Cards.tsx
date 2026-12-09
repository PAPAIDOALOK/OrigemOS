import type { CSSProperties } from 'react';
import type { CardRelatorio } from './exportar';

/** Os cards do topo de cada aba (rótulo, valor e a nota pequena), como no print. */
export function Cards({ itens }: { itens: readonly CardRelatorio[] }) {
  return (
    <div className="rel-cards" style={{ '--rel-colunas': String(itens.length) } as CSSProperties}>
      {itens.map((c) => (
        <div key={c.rotulo} className="rel-card">
          <span className="rel-card-rotulo">{c.rotulo}</span>
          <strong className={`rel-card-valor${c.negativo ? ' rel-negativo' : ''}${c.positivo ? ' rel-positivo' : ''}`}>{c.valor}</strong>
          {c.nota && <span className="rel-card-nota">{c.nota}</span>}
          {c.aviso && <span className="rel-card-nota rel-card-aviso">{c.aviso}</span>}
        </div>
      ))}
    </div>
  );
}
