import { useState } from 'react';
import type { Produto } from '@origem/core';
import { Atacado } from './Atacado';
import { FichaEditor } from './FichaEditor';
import './telas.css';

/** Cadastro de um produto (subpágina do Estoque): a ficha (FichaEditor) e o botão do preço de atacado. */
export function EditarProduto({ produto, aoFechar }: { produto: Produto; aoFechar: () => void }) {
  const [atacado, setAtacado] = useState(false);
  if (atacado) return <Atacado produto={produto} aoFechar={aoFechar} />;
  return (
    <>
      <div className="tela"><button type="button" onClick={() => setAtacado(true)}>Preço de atacado</button></div>
      <FichaEditor produto={produto} aoFechar={aoFechar} />
    </>
  );
}
