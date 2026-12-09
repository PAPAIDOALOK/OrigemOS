/**
 * A marca do Origem. Só classes: as cores vêm do tema do app (`.logo-marca`, `.logo-furo`, `.logo-escuro` e `.logo-cor`,
 * com `--cor`, `--cor-texto`, `--logo-escuro` e `--vermelho`).
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg className={`logo ${className ?? ''}`} viewBox="0 0 220 64" role="img" aria-label="Origem">
      <circle cx="32" cy="32" r="27" className="logo-marca" />
      <circle cx="32" cy="32" r="12" fill="none" strokeWidth="6" className="logo-furo" />
      <text x="68" y="44"><tspan className="logo-escuro">orig</tspan><tspan className="logo-cor">em</tspan></text>
    </svg>
  );
}
