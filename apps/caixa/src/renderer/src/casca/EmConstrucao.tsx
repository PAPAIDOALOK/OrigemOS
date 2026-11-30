import { Icone } from './Menu';
import type { NomeIcone } from './modulos';

/** Página de um módulo do menu que ainda vai ser construído. */
export function EmConstrucao({ nome, icone }: { nome: string; icone: NomeIcone }) {
  return (
    <section className="em-construcao">
      <span className="em-construcao-icone"><Icone nome={icone} /></span>
      <h2>{nome}</h2>
      <p>Este módulo está sendo construído. Em breve ele aparece aqui.</p>
    </section>
  );
}
