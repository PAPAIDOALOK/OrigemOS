import type { WebContents } from 'electron';

type Evento = { preventDefault(): void };
/** O mínimo de WebContents que a proteção usa (facilita testar sem Electron). */
export interface ConteudoJanela {
  on(evento: 'will-navigate' | 'will-frame-navigate' | 'will-redirect', f: (e: Evento) => void): unknown;
  setWindowOpenHandler: WebContents['setWindowOpenHandler'];
}

export const EVENTOS_NAVEGACAO = ['will-navigate', 'will-frame-navigate', 'will-redirect'] as const;

/**
 * O renderer é uma página só: nenhuma navegação é legítima (links, arquivos soltos na janela, redirecionamentos,
 * iframes). Também nega toda janela nova. Carregamentos via loadURL/loadFile não disparam estes eventos.
 */
export function protegerNavegacao(wc: ConteudoJanela): void {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const evento of EVENTOS_NAVEGACAO) wc.on(evento, (e) => e.preventDefault());
}
