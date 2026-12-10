import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import { App } from './App';
import { modoInicial } from '@origem/ui';
import { criarCliente } from './cliente';
import { CHAVE_TEMA, migrarEscolhaAntiga } from './tema';
import './estilo.css';

// primeiro desenho no modo local ou do sistema; o tema da loja chega logo depois (useTema)
migrarEscolhaAntiga();
document.documentElement.dataset['theme'] = modoInicial(CHAVE_TEMA, 'sistema') === 'escuro' ? 'dark' : 'light';

const cliente = criarCliente(location.origin, localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App cliente={cliente} />
  </StrictMode>,
);
