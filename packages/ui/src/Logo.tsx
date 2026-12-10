/**
 * A marca do Origem, ou o logo da loja quando vem `imagem` (URL ou data URL). Só classes: as cores vêm do tema do app
 * (`.logo-marca`, `.logo-furo`, `.logo-escuro` e `.logo-cor`, com `--cor`, `--cor-texto`, `--logo-escuro` e `--vermelho`).
 * `escala` (50 a 150, em %) muda a altura do logo da loja: o app define `.logo-imagem` a partir de `--logo-escala`.
 */
import type { CSSProperties } from 'react';

export function Logo({ className, imagem, escala }: { className?: string; imagem?: string | null; escala?: number }) {
  if (imagem) {
    const estilo = escala === undefined ? undefined : ({ '--logo-escala': escala / 100 } as CSSProperties);
    return <img className={`logo logo-imagem ${className ?? ''}`} src={imagem} alt="Logo da loja" style={estilo} />;
  }
  return (
    <svg className={`logo ${className ?? ''}`} viewBox="0 0 220 64" role="img" aria-label="Origem">
      <circle cx="32" cy="32" r="27" className="logo-marca" />
      <circle cx="32" cy="32" r="12" fill="none" strokeWidth="6" className="logo-furo" />
      <text x="68" y="44"><tspan className="logo-escuro">orig</tspan><tspan className="logo-cor">em</tspan></text>
    </svg>
  );
}
