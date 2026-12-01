import type { WebContents } from 'electron';

type Evento = { preventDefault(): void };
/** O mínimo de WebContents que a proteção usa (facilita testar sem Electron). */
export interface ConteudoJanela {
  on(evento: 'will-navigate' | 'will-frame-navigate' | 'will-redirect', f: (e: Evento) => void): unknown;
  setWindowOpenHandler: WebContents['setWindowOpenHandler'];
}

/** O mínimo de BrowserWindow que `prepararJanela` usa. */
export interface JanelaCaixa { removeMenu(): void; webContents: ConteudoJanela }

/**
 * A janela do caixa não tem barra de menu: sem o menu padrão do Electron, o F11 (Ver › Tela cheia) não briga com o F11 do PDV,
 * que é o único jeito de ligar a tela cheia. Também protege a navegação.
 */
export function prepararJanela(win: JanelaCaixa): void {
  win.removeMenu();
  protegerNavegacao(win.webContents);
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
