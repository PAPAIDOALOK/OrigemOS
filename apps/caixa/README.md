# Caixa

App Electron do caixa (`pnpm --filter caixa dev`).

- Depois de clonar: se o binário do Electron não existir, rode `pnpm rebuild electron`
  (ou `node node_modules/electron/install.js` dentro de `apps/caixa`).
- Sincronização: copie `.env.example` para `.env` e preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_EMAIL` e `SUPABASE_SENHA`. Sem todos os quatro, o app funciona offline (sincronização desligada).
- O banco fica em `<userData>/origem.db` (no Windows: `%APPDATA%\caixa`).
