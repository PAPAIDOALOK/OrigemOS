# Instalador do Windows e atualização automática — plano de implementação

> **Para quem executa (agentes):** SUB-SKILL OBRIGATÓRIA: superpowers:subagent-driven-development (recomendada) ou superpowers:executing-plans, tarefa por tarefa. Os passos usam checkbox (`- [ ]`).

**Objetivo:** gerar o `Origem-Setup-<versão>.exe` do caixa e fazer o caixa instalado se atualizar sozinho pelo GitHub Releases de `PAPAIDOALOK/origem`.

**Arquitetura:**
- electron-builder (NSIS de um clique, por usuário) empacota `apps/caixa/out` e o catálogo; um roteiro `scripts/caixa/instalador.ts` builda, confere a chave da licença e chama o electron-builder (`--publish never` ou `always`).
- No main, `atualizacao.ts` embrulha o `autoUpdater` do electron-updater (injetado, para testar com um falso) e expõe o estado ao renderer pela API e por um evento, como `aoPedidoOnline`.
- No renderer, `casca/FaixaAtualizacao.tsx` mostra a versão pronta e o "Instalar agora"; "Meu plano" mostra a versão.

**Tecnologia:** Electron 45, electron-vite 6, electron-builder (NSIS), electron-updater, TypeScript, React, Vitest.

**Especificação:** `docs/specs/2026-12-17-instalador-design.md`.

## Restrições globais

- Pasta de dados fixa: `%APPDATA%\caixa` (`app.setPath('userData', join(app.getPath('appData'), 'caixa'))`), feita no topo do main, antes de qualquer leitura de caminho. Desinstalar não apaga essa pasta.
- `appId`: `br.com.origem.caixa`; `productName`: `Origem`; arquivo: `Origem-Setup-${version}.${ext}`; saída: `apps/caixa/dist-instalador/`.
- Versão: `apps/caixa/package.json` passa a `0.4.0`.
- Publicação: GitHub, `owner: PAPAIDOALOK`, `repo: origem`, `releaseType: release`. O token vem só de `GH_TOKEN` no ambiente, nunca do código.
- Atualização só com `app.isPackaged`. Primeira procura 60 000 ms depois de abrir; depois a cada 14 400 000 ms (4 h). Baixa sozinho; instala ao fechar o programa (`autoInstallOnAppQuit`), mesmo com caixa ou comandas abertos.
- Textos exatos:
  - faixa: `Versão <x> pronta. Ela entra quando o Origem fechar.` com o botão `Instalar agora`;
  - com caixa ou comandas abertos: `Feche o caixa e as comandas para instalar agora` (botão desabilitado; o main também recusa com esse texto);
  - "Meu plano": `Versão <x>`;
  - "Instalar agora" sem versão pronta: `Nenhuma versão nova pronta`;
  - roteiro, chave de teste no publicar: `A chave pública da licença ainda é a de teste. Rode pnpm central:chaves e troque no central.ts antes de publicar.`;
  - roteiro, chave de teste no instalador: `ATENÇÃO: este instalador usa a chave de TESTE da licença. Só para experimentar, nunca para uma loja.`;
  - roteiro, versão repetida: `A versão <x> já foi publicada. Aumente a versão em apps/caixa/package.json.`;
  - roteiro, sem token: `Falta o GH_TOKEN: crie um token do GitHub e rode com GH_TOKEN=... pnpm caixa:publicar`.
- A chave pública de teste é `sUWTDqRUDGtaRzAOn5rYoReihu4WsdEiAeGV0zHrJNo=` (o valor atual de `CHAVE_PUBLICA_PADRAO` em `apps/caixa/src/main/central.ts`).
- Dependências novas só com `/tmp/instalar.sh` (nunca `pnpm install` direto; o lockfile não pode citar `tmp/xlsx`).
- Só variáveis de tema; arquivos em LF; sem migração do SQLite; commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; nunca dar push nem merge.
- Falha conhecida e sem relação neste ambiente Linux: `apps/caixa/test/fabricar-produto.test.tsx`.

## Pontos de atenção na revisão

1. Sem internet ou download interrompido: nenhum aviso, nenhum erro na tela, tenta de novo na próxima procura (Task 2, teste `erro do updater não muda o estado`).
2. Fechar com versão pronta: o banco fecha antes de o instalador trocar os arquivos — o `before-quit` atual continua fechando servidor e banco e só depois chama `app.quit()` (Task 2, teste do `instalarAgora` + revisão do `index.ts`).
3. Em desenvolvimento (`!isPackaged`) o atualizador nunca chama o updater, sem erro de `app-update.yml` faltando (Task 2, teste `não empacotado não procura`).
4. A pasta de dados é fixada antes de `lerEnv` e do banco (Task 1, teste da pasta + posição no `index.ts`).
5. "Instalar agora" clicado quando alguém abriu o caixa entre a leitura e o clique: o main confere de novo e recusa (Task 2, teste `instalarAgora recusa com caixa aberto`).

---

### Task 1: Empacotamento, pasta de dados fixa e roteiro do instalador

**Arquivos:**
- Criar: `apps/caixa/electron-builder.yml`, `apps/caixa/build/icon.png` (512×512, do logo Origem já usado em `packages/ui/src/Logo.tsx`), `apps/caixa/src/main/pastaDados.ts`, `scripts/caixa/instalador.ts`
- Modificar: `apps/caixa/package.json` (versão `0.4.0`, `description`, `author`, devDependency `electron-builder`), `apps/caixa/src/main/index.ts` (chama `fixarPastaDeDados(app)` no topo, antes do `whenReady`), `package.json` da raiz (scripts), `.gitignore` (`dist-instalador/`)
- Testes: `apps/caixa/test/pasta-dados.test.ts`, `scripts/caixa/instalador.test.ts`

**Interfaces:**
- Produz: `fixarPastaDeDados(app: { getPath(n: 'appData'): string; setPath(n: 'userData', p: string): void }): string` (devolve a pasta fixada).
- Produz (em `scripts/caixa/instalador.ts`): `CHAVE_PUBLICA_DE_TESTE`, `chaveDoCentral(conteudoCentralTs: string): string` (lê o valor de `CHAVE_PUBLICA_PADRAO`), `type Modo = 'instalador' | 'publicar'`, `async function conferirAntes(modo: Modo, deps: { centralTs: string; versao: string; token: string | undefined; versaoJaPublicada(v: string): Promise<boolean> }): Promise<{ ok: true; avisos: string[] } | { ok: false; erro: string }>`.

- [ ] **Step 1: Testes que falham**
  - `pasta-dados.test.ts`: com `getPath('appData')` = `C:\\Users\\x\\AppData\\Roaming`, `setPath` recebe `userData` e `join(appData, 'caixa')`, e a função devolve esse caminho.
  - `instalador.test.ts`:
    - `chaveDoCentral` extrai `sUWTDqRUDGtaRzAOn5rYoReihu4WsdEiAeGV0zHrJNo=` do `central.ts` real (ler o arquivo).
    - `publicar` com a chave de teste → `{ ok: false, erro: <texto exato da chave de teste no publicar> }`, sem chamar `versaoJaPublicada`.
    - `publicar` com chave própria e sem token → erro exato do GH_TOKEN.
    - `publicar` com chave própria, token e `versaoJaPublicada('0.4.0') = true` → erro exato `A versão 0.4.0 já foi publicada. ...`.
    - `publicar` tudo certo → `{ ok: true, avisos: [] }`.
    - `instalador` com a chave de teste → `{ ok: true, avisos: [<texto exato do ATENÇÃO>] }`; com chave própria → `avisos: []`; nunca exige token.
- [ ] **Step 2:** `pnpm exec vitest run apps/caixa/test/pasta-dados.test.ts scripts/caixa/instalador.test.ts` → FAIL (módulos não existem).
- [ ] **Step 3: Implementar** `pastaDados.ts` e as funções acima. O `main` do roteiro (só quando rodado direto, como `scripts/central/chaves.ts`): lê `apps/caixa/package.json` e `central.ts`; `versaoJaPublicada` faz `fetch('https://api.github.com/repos/PAPAIDOALOK/origem/releases/tags/v<versão>')` (200 = já publicada); imprime os avisos; roda `pnpm --filter caixa build` e depois `electron-builder --win --x64 --publish never|always` em `apps/caixa` com `execFileSync` (stdio herdado; `shell: true` no Windows).
- [ ] **Step 4: Configurar** `electron-builder.yml` com os valores das Restrições globais: `directories.output: dist-instalador`, `directories.buildResources: build`, `files: ['out/**/*', 'package.json']`, `extraResources: [{ from: resources/catalogo, to: catalogo }]`, `win.target: nsis (x64)`, `nsis: { oneClick: true, perMachine: false, runAfterFinish: true, createDesktopShortcut: always, createStartMenuShortcut: true, shortcutName: Origem, deleteAppDataOnUninstall: false }`, `publish: { provider: github, owner: PAPAIDOALOK, repo: origem, releaseType: release }`. Dependências de runtime já vêm no bundle do main (pacotes do workspace) ou do `node_modules` do caixa: confira que `ws`, `qrcode`, `selfsigned` e `@supabase/supabase-js` entram no pacote (pnpm: `node-linker` ou `electron-builder` com dependências do workspace — se precisar, inclua `npmRebuild: false` e confira com `--dir`). Scripts da raiz: `"caixa:instalador": "tsx scripts/caixa/instalador.ts"`, `"caixa:publicar": "tsx scripts/caixa/instalador.ts --publicar"`.
- [ ] **Step 5: Ícone** `build/icon.png` 512×512 gerado do logo Origem com `sharp` (já é devDependency da raiz); sem imagem do 360giro.
- [ ] **Step 6:** testes do Step 1 → PASS; `pnpm test`, `pnpm typecheck`. Tente `pnpm --filter caixa exec electron-builder --linux dir --publish never` (ou `--win --dir` se o ambiente deixar) para conferir que o pacote monta e que `resources/catalogo` e `node_modules` necessários estão dentro; relate o resultado (o .exe de verdade é gerado no Windows do dono).
- [ ] **Step 7: Commit** `feat(caixa): instalador do Windows com pasta de dados fixa`.

### Task 2: Atualizador no main

**Arquivos:**
- Criar: `apps/caixa/src/main/atualizacao.ts`
- Modificar: `apps/caixa/package.json` (dependência `electron-updater`), `apps/caixa/src/main/index.ts` (cria o atualizador depois do banco; `parar()` no `before-quit`), `apps/caixa/src/main/api.ts` e `apps/caixa/src/shared/api.ts` (novos nomes de API), `apps/caixa/src/preload/index.ts` (evento)
- Teste: `apps/caixa/test/atualizacao.test.ts`

**Interfaces:**
- Consome: `sessaoAberta`, `comandasAbertas` do `api.ts`.
- Produz (em `shared/api.ts`): `type EstadoAtualizacao = { tipo: 'nada' } | { tipo: 'baixando'; versao: string } | { tipo: 'pronta'; versao: string }`; `EVENTO_ATUALIZACAO = 'atualizacao:mudou'`; métodos da API `atualizacaoEstado(): Promise<EstadoAtualizacao>`, `instalarAtualizacaoAgora(): Promise<void>`, `versaoDoPrograma(): Promise<string>`; no preload, `window.eventos.aoMudarAtualizacao(f: (e: EstadoAtualizacao) => void): () => void`.
- Produz (em `atualizacao.ts`): `MSG_FECHE_PARA_INSTALAR = 'Feche o caixa e as comandas para instalar agora'`, `PRIMEIRA_PROCURA_MS = 60_000`, `INTERVALO_PROCURA_MS = 14_400_000`, `criarAtualizador(deps: { updater: UpdaterLike; empacotado: boolean; algoAberto(): Promise<boolean>; avisar(e: EstadoAtualizacao): void; log(msg: string): void; setTimeout; setInterval; clearTimeout; clearInterval }): { estado(): EstadoAtualizacao; instalarAgora(): Promise<void>; parar(): void }`, onde `UpdaterLike` é o subconjunto do `autoUpdater` usado (`autoDownload`, `autoInstallOnAppQuit`, `checkForUpdates()`, `quitAndInstall(isSilent?, isForceRunAfter?)`, `on(evento, f)`).

- [ ] **Step 1: Testes que falham** (updater falso com `EventEmitter` e relógio falso do Vitest):
  - `não empacotado não procura`: nenhuma chamada a `checkForUpdates` depois de 5 h; estado `nada`.
  - empacotado: liga `autoDownload` e `autoInstallOnAppQuit`; primeira procura aos 60 000 ms, depois a cada 14 400 000 ms.
  - `update-available` (`{ version: '0.4.1' }`) → `baixando` + `avisar`; `update-downloaded` → `pronta` `0.4.1` + `avisar`.
  - `erro do updater não muda o estado`: `error` e `checkForUpdates` rejeitado → estado igual, `log` chamado, nada lançado.
  - `instalarAgora recusa com caixa aberto`: `algoAberto()` true → rejeita com `MSG_FECHE_PARA_INSTALAR`, sem `quitAndInstall`.
  - `instalarAgora` com versão pronta e nada aberto → `quitAndInstall(false, true)`; sem versão pronta → rejeita com `Nenhuma versão nova pronta`.
  - `parar()` limpa os timers.
- [ ] **Step 2:** `pnpm exec vitest run apps/caixa/test/atualizacao.test.ts` → FAIL.
- [ ] **Step 3: Implementar** `criarAtualizador`; ligar no `index.ts` com o `autoUpdater` real (`import electronUpdater from 'electron-updater'; const { autoUpdater } = electronUpdater;`), `empacotado: app.isPackaged`, `algoAberto` lendo `sessaoAberta`/`comandasAbertas` do banco, `avisar` mandando `EVENTO_ATUALIZACAO` para as janelas; `parar()` no `before-quit` junto de `licenca.parar()`, sem mudar a ordem servidor → banco → `app.quit()`. Os três métodos novos na API seguem o padrão de `licencaEstado`.
- [ ] **Step 4:** teste → PASS; `pnpm test`, `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(caixa): atualização automática pelo GitHub`.

### Task 3: Faixa da atualização e versão no "Meu plano"

**Arquivos:**
- Criar: `apps/caixa/src/renderer/src/casca/FaixaAtualizacao.tsx`, `apps/caixa/src/renderer/src/casca/useAlgoAberto.ts` (o `useAlgoAberto` sai do `App.tsx` para cá, sem mudar o comportamento), `apps/caixa/src/renderer/src/casca/useAtualizacao.ts`
- Modificar: `apps/caixa/src/renderer/src/App.tsx` (faixa abaixo do topo, junto das outras faixas), `apps/caixa/src/renderer/src/telas/plano/MeuPlano.tsx` (rodapé `Versão <x>`), CSS da casca
- Teste: `apps/caixa/test/atualizacao-tela.test.tsx`

**Interfaces:**
- Consome: `EstadoAtualizacao`, `atualizacaoEstado`, `instalarAtualizacaoAgora`, `versaoDoPrograma`, `window.eventos.aoMudarAtualizacao` (Task 2).
- Produz: `useAlgoAberto(ativo: boolean): boolean | undefined` exportado de `casca/useAlgoAberto.ts`.

- [ ] **Step 1: Testes que falham** (App real com `window.api`/`window.eventos` falsos, como os testes de `plano.test.tsx`):
  - estado `nada` ou `baixando` → nenhuma faixa de atualização.
  - estado `pronta` `0.4.1` → texto exato `Versão 0.4.1 pronta. Ela entra quando o Origem fechar.` e botão `Instalar agora` habilitado (sem caixa nem comandas abertos); clicar chama `instalarAtualizacaoAgora` uma vez.
  - com `sessaoAberta` não nula ou uma comanda aberta → botão desabilitado e o texto `Feche o caixa e as comandas para instalar agora`.
  - `instalarAtualizacaoAgora` rejeitado → a mensagem do erro aparece com `role="alert"`.
  - evento `aoMudarAtualizacao` com `pronta` faz a faixa aparecer sem recarregar.
  - "Meu plano" mostra `Versão 0.4.0` quando `versaoDoPrograma` devolve `0.4.0`.
- [ ] **Step 2:** `pnpm exec vitest run apps/caixa/test/atualizacao-tela.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** a faixa (no estilo da `FaixaLicenca`, só variáveis de tema, sem cor de perigo — é aviso calmo), o hook que lê o estado e ouve o evento, e o rodapé do "Meu plano". Os testes existentes que usam `useAlgoAberto` continuam passando.
- [ ] **Step 4:** teste → PASS; `pnpm test`, `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(caixa): aviso de versão nova e versão no Meu plano`.

### Task 4: Guia do instalador, DECISOES, README e CHANGELOG

**Arquivos:**
- Criar: `docs/guia-instalador.md`
- Modificar: `docs/DECISOES.md` (seção `## Instalador e atualização automática` no fim), `README.md` (como gerar o instalador; link do guia; "Novidades da versão 0.4"), `CHANGELOG.md` (0.4.0), `apps/caixa/README.md` (o `.env` no app instalado vai em `%APPDATA%\caixa`)

- [ ] **Step 1: Escrever o guia** em português simples, conferindo cada comando e caminho no código: (1) antes da primeira loja, pôr a central no ar (link para `guia-central.md`) e trocar a chave de teste (`pnpm central:chaves`); (2) gerar o .exe (`pnpm caixa:instalador`) no Windows, onde ele fica; (3) instalar na loja, incluindo "O Windows protegeu o computador" › "Mais informações" › "Executar assim mesmo", e copiar o `.env` da sincronização e o `central.json` para `%APPDATA%\caixa`; (4) criar o token do GitHub (permissão de escrever em releases do `PAPAIDOALOK/origem`) e publicar (`GH_TOKEN=... pnpm caixa:publicar`, no PowerShell `$env:GH_TOKEN="..."`); (5) versão nova: aumentar a versão em `apps/caixa/package.json` e publicar; o que o caixa mostra; (6) onde ficam os dados e o que desinstalar não apaga; (7) se a atualização não chegar: internet, versão publicada como final, log.
- [ ] **Step 2: DECISOES** com as decisões do dono (versões no próprio repositório público, instalar ao fechar mesmo com caixa aberto, procurar ao abrir e a cada 4 h, central antes de instalar), as do Claude (versão final e não rascunho, chave própria antes de publicar, sem certificado por enquanto, pasta fixa), e "Falta testar de verdade": gerar o .exe no Windows, instalar, publicar 0.4.0 e 0.4.1, ver o caixa atualizar, desinstalar e conferir que o banco ficou.
- [ ] **Step 3:** conferir LF e os links; commit `docs: guia do instalador e versão 0.4`.
