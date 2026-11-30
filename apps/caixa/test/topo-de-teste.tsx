import type { ReactNode } from 'react';
import { NavegacaoProvider, useNavegacao } from '../src/renderer/src/casca/navegacao';

/** Topo mínimo para testar uma tela sozinha: o título da subpágina num h1 e o "‹" (Voltar) quando ela registra um. */
function TopoDeTeste() {
  const { titulo, voltar } = useNavegacao();
  return (
    <>
      <h1>{titulo ?? 'Página principal'}</h1>
      {voltar && <button type="button" aria-label="Voltar" onClick={voltar}>‹</button>}
    </>
  );
}

export function comTopo(tela: ReactNode) {
  return <NavegacaoProvider><TopoDeTeste />{tela}</NavegacaoProvider>;
}
