import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/montserrat/800.css';
import { modoInicial } from '@origem/ui';
import { App } from './App';
import { criarCentral } from './central';
import { carregarConfig } from './config';
import { CHAVE_TEMA } from './tema';
import './estilo.css';

document.documentElement.dataset['theme'] = modoInicial(CHAVE_TEMA, 'sistema') === 'escuro' ? 'dark' : 'light';
const raiz = createRoot(document.getElementById('root')!);

carregarConfig().then(
  (c) => {
    const sb = createClient(c.url, c.anon);
    raiz.render(<StrictMode><App central={criarCentral(sb)} /></StrictMode>);
  },
  (e: unknown) => {
    raiz.render(<div className="carregando"><p className="erro" role="alert">{e instanceof Error ? e.message : String(e)}</p></div>);
  },
);
