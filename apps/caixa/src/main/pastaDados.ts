import { join } from 'node:path';

/**
 * Fixa a pasta de dados em `<appData>/caixa` (Windows: `%APPDATA%\caixa`; Mac: `~/Library/Application Support/caixa`; Linux: `~/.config/caixa`), onde sempre ficaram o banco
 * (`origem.db`), o `.env`, o `central.json` e a licença. O instalador chama o programa de "Origem"; sem isto o
 * Electron poderia passar a usar outra pasta e a loja abriria vazia. Chamar antes de qualquer `getPath('userData')`.
 */
export function fixarPastaDeDados(app: { getPath(nome: 'appData'): string; setPath(nome: 'userData', pasta: string): void }): string {
  const pasta = join(app.getPath('appData'), 'caixa');
  app.setPath('userData', pasta);
  return pasta;
}
