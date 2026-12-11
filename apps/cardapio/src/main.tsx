import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import { App } from './App';
import { instalarRandomUUID } from '@origem/ui';
import './estilo.css';

instalarRandomUUID();
document.documentElement.dataset['theme'] = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

// `vite build --mode online` monta o site da loja online (lê o config.json ao lado do index.html); o resto é o cardápio
// do QR no Wi-Fi da loja. O modo é trocado no build: o que não é usado sai do bundle.
async function iniciar() {
  const Raiz = import.meta.env.MODE === 'online' ? (await import('./online/AppOnline')).AppOnline : App;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Raiz />
    </StrictMode>,
  );
}
void iniciar();
