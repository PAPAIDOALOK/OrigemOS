import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { criarCliente } from './cliente';
import { criarFila } from './fila';
import { instalarRandomUUID, modoInicial } from '@origem/ui';
import { CHAVE_TEMA } from './tema';
import './estilo.css';

instalarRandomUUID();
// primeiro desenho no modo local ou do celular; o tema da loja chega logo depois (useTema)
document.documentElement.dataset['theme'] = modoInicial(CHAVE_TEMA, 'sistema') === 'escuro' ? 'dark' : 'light';

const cliente = criarCliente(location.origin, localStorage);
const fila = criarFila((cmd, comandoId) => cliente.enviar(cmd, undefined, comandoId), localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App cliente={cliente} fila={fila} />
  </StrictMode>,
);
