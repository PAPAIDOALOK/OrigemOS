import type { CSSProperties } from 'react';
import type { VariaveisTema } from '@origem/core';

/** Um lado da prévia: pintado com as variáveis daquele modo, no próprio elemento (não no :root). */
function Lado({ titulo, variaveis }: { titulo: string; variaveis: VariaveisTema }) {
  return (
    <div className="previa-lado" style={variaveis as CSSProperties} aria-label={`Prévia ${titulo}`}>
      <p className="previa-rotulo">{titulo}</p>
      <div className="previa-corpo">
        <ul className="previa-menu">
          <li className="ativo">Início</li>
          <li>Mesas</li>
          <li>Estoque</li>
        </ul>
        <div className="previa-conteudo">
          <div className="previa-botoes">
            <button type="button" className="previa-principal" tabIndex={-1}>Salvar</button>
            <button type="button" className="previa-perigo" tabIndex={-1}>Excluir</button>
          </div>
          <div className="previa-cartao">
            <strong>Cartão</strong>
            <span className="previa-apagado">Texto apagado de exemplo</span>
            <span className="previa-pilula">Pílula</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Prévia: claro e escuro lado a lado. */
export function PreviaTema({ claro, escuro }: { claro: VariaveisTema; escuro: VariaveisTema }) {
  return (
    <section className="previa" aria-label="Prévia">
      <h3 className="temas-secao">Prévia</h3>
      <div className="previa-lados">
        <Lado titulo="Claro" variaveis={claro} />
        <Lado titulo="Escuro" variaveis={escuro} />
      </div>
    </section>
  );
}
