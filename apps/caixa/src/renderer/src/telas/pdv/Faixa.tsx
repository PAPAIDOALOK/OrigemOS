import { Icone } from '../../casca/Menu';

/**
 * A faixa amarela que toma o lugar da barra quando a área da esquerda mostra outra coisa (print `caixa_vender=1 (4)`):
 * `‹ Voltar ao caixa  Esc`, o título e o subtítulo.
 */
export function Faixa({ titulo, subtitulo, aoVoltar }: { titulo: string; subtitulo: string; aoVoltar: () => void }) {
  return (
    <section className="pdv-faixa" aria-label={`Faixa ${titulo}`}>
      <button type="button" className="pdv-faixa-voltar" onClick={aoVoltar}>
        <span aria-hidden="true">‹</span> Voltar ao caixa <kbd>Esc</kbd>
      </button>
      <div className="pdv-faixa-texto">
        <h2>{titulo}</h2>
        <p>{subtitulo}</p>
      </div>
    </section>
  );
}

/** Conteúdo da faixa de algo que ainda vai ser construído (Orçamentos, Consignado). */
export function FaixaEmConstrucao({ icone }: { icone: 'orcamento' | 'consignado' }) {
  return (
    <section className="em-construcao">
      <span className="em-construcao-icone"><Icone nome={icone} /></span>
      <p>Este módulo está sendo construído. Em breve ele aparece aqui.</p>
    </section>
  );
}
