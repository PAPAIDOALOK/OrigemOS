import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { criarCliente } from './cliente';
import { criarFila } from './fila';
import './estilo.css';

// No Wi-Fi da loja a página vem por http:// (sem contexto seguro) e o navegador não oferece crypto.randomUUID.
if (typeof crypto.randomUUID !== 'function') {
  Object.defineProperty(crypto, 'randomUUID', {
    configurable: true,
    value: (): `${string}-${string}-${string}-${string}-${string}` => {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6]! & 0x0f) | 0x40;
      b[8] = (b[8]! & 0x3f) | 0x80;
      const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
  });
}

const cliente = criarCliente(location.origin, localStorage);
const fila = criarFila((cmd, comandoId) => cliente.enviar(cmd, undefined, comandoId), localStorage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App cliente={cliente} fila={fila} />
  </StrictMode>,
);
