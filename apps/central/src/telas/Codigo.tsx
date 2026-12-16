import { useState } from 'react';

/** O código de ativação: aparece só uma vez (a central guarda apenas o sha256), com Copiar e Mandar no WhatsApp. */
export function Codigo({ codigo, nomeLoja }: { codigo: string; nomeLoja?: string }) {
  const [copiado, setCopiado] = useState(false);
  const texto = `Seu código de ativação do Origem${nomeLoja ? ` (${nomeLoja})` : ''}: ${codigo}`;

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <div className="codigo-caixa">
      <p className="apagado">Anote agora: este código não aparece de novo.</p>
      <p className="codigo">{codigo}</p>
      <div className="acoes">
        <button type="button" className="botao" onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar'}</button>
        <a className="botao" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer">Mandar no WhatsApp</a>
      </div>
    </div>
  );
}
