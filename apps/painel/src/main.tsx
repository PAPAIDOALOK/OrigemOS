import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import { App } from './App';
import { criarCliente } from './cliente';
import './estilo.css';

try {
  const tema = localStorage.getItem('origem.painel.tema');
  document.documentElement.dataset['theme'] = tema === 'dark' || (tema === null && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
} catch { /* sem Storage */ }

const cliente = criarCliente(location.origin, localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App cliente={cliente} />
  </StrictMode>,
);
