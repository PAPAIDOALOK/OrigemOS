import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { criarCliente } from './cliente';
import { criarFila } from './fila';
import { instalarRandomUUID } from '@origem/ui';
import './estilo.css';

instalarRandomUUID();

const cliente = criarCliente(location.origin, localStorage);
const fila = criarFila((cmd, comandoId) => cliente.enviar(cmd, undefined, comandoId), localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App cliente={cliente} fila={fila} />
  </StrictMode>,
);
