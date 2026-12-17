# Guia do instalador e das atualizações

Com este guia você gera o **instalador do Origem** (`Origem-Setup-<versão>.exe`), instala numa loja e publica versões
novas que chegam sozinhas aos caixas. Os passos 1 a 4 são feitos uma vez; o passo 5 se repete a cada versão.

Você usa o computador onde está o código do Origem, com Windows e `pnpm install` já feito.

## 1. Antes da primeira loja

1. **Ponha a central de licenças no ar**, seguindo o [guia da central](guia-central.md). Cada caixa tem **7 dias**
   desde a primeira vez que abre para ser ativado; depois disso ele bloqueia novas vendas até a ativação.
2. **Troque a chave de teste da licença.** Rode `pnpm central:chaves`, guarde a chave privada como o guia da central
   explica e ponha a chave pública no `CHAVE_PUBLICA_PADRAO` de `apps/caixa/src/main/central.ts`. Enquanto a chave de
   teste estiver lá, o `pnpm caixa:publicar` se recusa a publicar.

## 2. Gerar o instalador

1. No terminal, na pasta do Origem, rode:

   ```bash
   pnpm caixa:instalador
   ```

2. Ele monta o caixa (com o garçom, o painel, o cardápio e o catálogo) e gera
   `apps/caixa/dist-instalador/Origem-Setup-<versão>.exe`.
3. Se aparecer **"ATENÇÃO: este instalador usa a chave de TESTE da licença"**, esse .exe é só para experimentar.
   Nunca instale ele numa loja: volte ao passo 1.2.

## 3. Instalar numa loja

1. Copie o `Origem-Setup-<versão>.exe` para o computador do caixa (pendrive, e-mail ou baixando da página de
   versões do GitHub) e dê dois cliques.
2. Como o instalador ainda não tem certificado de assinatura, o Windows mostra **"O Windows protegeu o computador"**.
   Clique em **Mais informações** e depois em **Executar assim mesmo**. Isso só acontece na primeira instalação.
3. Ele instala sem pedir senha de administrador, cria o atalho **Origem** na área de trabalho e no menu Iniciar e já
   abre o programa.
4. Se a loja usa a sincronização com a nuvem ou a central, copie para a pasta `%APPDATA%\caixa` (cole esse endereço
   na barra do Explorador de Arquivos):
   - o `.env` da sincronização (veja `apps/caixa/README.md`);
   - o `central.json` com o endereço e a anon da central (veja o passo 4 do [guia da central](guia-central.md)).

   Feche e abra o Origem de novo.
5. Ative o caixa com o código da loja (tela **Ativar o Origem**).

## 4. Preparar a publicação no GitHub

As versões ficam na página **Releases** do repositório `PAPAIDOALOK/origem`, que é público. Os caixas baixam de lá.

1. No GitHub, abra **Settings › Developer settings › Personal access tokens › Fine-grained tokens** e crie um token
   só para o repositório `PAPAIDOALOK/origem`, com a permissão **Contents: Read and write** (é a que cria as versões).
2. Guarde o token num gerenciador de senhas. Ele **nunca** vai para o código nem para um arquivo do projeto.

## 5. Publicar uma versão nova

1. Aumente a versão em `apps/caixa/package.json` (por exemplo, de `0.4.0` para `0.4.1`). Cada versão só pode ser
   publicada uma vez.
2. No **PowerShell**, na pasta do Origem:

   ```powershell
   $env:GH_TOKEN = Read-Host "Token do GitHub"
   pnpm caixa:publicar
   ```

   Cole o token quando ele pedir. Assim o token não fica gravado no histórico do PowerShell. Não digite o token
   direto na linha do comando (por exemplo `$env:GH_TOKEN="..."`), porque o PowerShell guarda essa linha num arquivo.
3. Ele confere a chave da licença, o token e se a versão é nova, gera o instalador e publica como versão final.
4. **O que os caixas fazem sozinhos:** procuram versão nova 1 minuto depois de abrir e a cada 4 horas. Acharam,
   baixam em segundo plano e mostram a faixa **"Versão 0.4.1 pronta. Ela entra quando o Origem fechar."**
   - Ao fechar o Origem, a versão nova instala, mesmo com caixa ou comandas abertos: tudo fica guardado no banco e
     volta igual quando o programa abrir de novo.
   - **Instalar agora** fecha e instala na hora, e só fica liberado sem caixa nem comandas abertos.
   - Sem internet, nada aparece: ele tenta de novo mais tarde.
5. A versão instalada aparece no rodapé de **Meu plano** e na central (coluna da versão de cada loja).

## 6. Onde ficam os dados

Tudo da loja fica em `%APPDATA%\caixa`: o banco (`origem.db`), o `.env`, o `central.json` e a licença.
Atualizar não mexe nessa pasta, e **desinstalar o Origem também não apaga ela**. Para levar a loja para outro
computador, copie essa pasta inteira com o Origem fechado.

## 7. Se a atualização não chegar

- Confira se o caixa tem internet e se a versão aparece em **Releases** no GitHub como versão final (não rascunho).
- Confira se a versão publicada é maior que a instalada (veja o rodapé de **Meu plano**).
- Feche e abra o Origem: ele procura 1 minuto depois de abrir.
- Em último caso, baixe o `Origem-Setup-<versão>.exe` da página de Releases e instale por cima: os dados ficam.
