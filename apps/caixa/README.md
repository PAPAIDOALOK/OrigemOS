# Caixa

App Electron do caixa (`pnpm --filter caixa dev`).

- Depois de clonar: se o binário do Electron não existir, rode `pnpm rebuild electron`
  (ou `node node_modules/electron/install.js` dentro de `apps/caixa`).
- Sincronização: copie `.env.example` para `.env` e preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_EMAIL` e `SUPABASE_SENHA`. Sem todos os quatro, o app funciona offline (sincronização desligada).
  O app procura o `.env` primeiro na pasta de dados do usuário (`<userData>`, no Windows `%APPDATA%\caixa`) —
  é onde ele fica no app instalado — e, se não achar, na pasta do app (`apps/caixa/.env`, em desenvolvimento).
  Vale o primeiro que existir.
- Reinstalação: com a sincronização configurada e o banco local sem movimentos, o app primeiro puxa da nuvem os
  cadastros e todos os movimentos da loja; até terminar, os botões de registrar mostram
  "Restaurando dados da nuvem…" e ficam desabilitados (sem rede, ele tenta de novo a cada 30 s).
- O banco fica em `<userData>/origem.db` (no Windows: `%APPDATA%\caixa`).
- App do garçom: `pnpm --filter caixa build` builda `apps/garcom` antes e copia `apps/garcom/dist` para
  `out/garcom`, que o servidor da loja serve no Wi-Fi (porta 5000). Em `pnpm --filter caixa dev`, rode antes
  `pnpm --filter garcom build`; sem ele o servidor mostra a página "App do garçom ainda não instalado".
