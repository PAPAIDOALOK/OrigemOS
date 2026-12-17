# Guia do instalador e das atualizações

Com este guia você gera o **instalador do Origem** (`Origem-Setup-<versão>.exe`), instala numa loja e publica versões
novas que chegam sozinhas aos caixas. O Origem é gratuito: não há ativação, plano nem cobrança. Os passos 1 a 3 são
feitos uma vez; o passo 4 se repete a cada versão.

Você usa o computador onde está o código do Origem, com Windows e `pnpm install` já feito.

## 1. Gerar o instalador

1. No terminal, na pasta do Origem, rode:

   ```bash
   pnpm caixa:instalador
   ```

2. Ele monta o caixa (com o garçom, o painel, o cardápio e o catálogo) e gera
   `apps/caixa/dist-instalador/Origem-Setup-<versão>.exe`.

## 2. Instalar numa loja

1. Copie o `Origem-Setup-<versão>.exe` para o computador do caixa (pendrive, e-mail ou baixando da página de
   versões do GitHub) e dê dois cliques.
2. Como o instalador ainda não tem certificado de assinatura, o Windows mostra **"O Windows protegeu o computador"**.
   Clique em **Mais informações** e depois em **Executar assim mesmo**. Isso só acontece na primeira instalação.
3. Ele instala sem pedir senha de administrador, cria o atalho **Origem** na área de trabalho e no menu Iniciar e já
   abre o programa.
4. Se a loja usa a sincronização com a nuvem, copie o `.env` da sincronização (veja `apps/caixa/README.md`) para a
   pasta `%APPDATA%\caixa` (cole esse endereço na barra do Explorador de Arquivos) e abra o Origem de novo.

## 3. Preparar a publicação no GitHub

As versões ficam na página **Releases** do repositório `PAPAIDOALOK/origem`, que é público. Os caixas baixam de lá.

1. No GitHub, abra **Settings › Developer settings › Personal access tokens › Fine-grained tokens** e crie um token
   só para o repositório `PAPAIDOALOK/origem`, com a permissão **Contents: Read and write** (é a que cria as versões).
2. Guarde o token num gerenciador de senhas. Ele **nunca** vai para o código nem para um arquivo do projeto.

## 4. Publicar uma versão nova

1. Aumente a versão em `apps/caixa/package.json` (por exemplo, de `0.4.0` para `0.4.1`). Cada versão só pode ser
   publicada uma vez.
2. No **PowerShell**, na pasta do Origem:

   ```powershell
   $env:GH_TOKEN = Read-Host "Token do GitHub"
   pnpm caixa:publicar
   ```

   Cole o token quando ele pedir. Assim o token não fica gravado no histórico do PowerShell. Não digite o token
   direto na linha do comando (por exemplo `$env:GH_TOKEN="..."`), porque o PowerShell guarda essa linha num arquivo.
3. Ele confere o token e se a versão é nova, gera o instalador e publica como versão final.
4. **O que os caixas fazem sozinhos:** procuram versão nova 1 minuto depois de abrir e a cada 4 horas. Acharam,
   baixam em segundo plano e mostram a faixa **"Versão 0.4.1 pronta. Ela entra quando o Origem fechar."**
   - Ao fechar o Origem, a versão nova instala, mesmo com caixa ou comandas abertos: tudo fica guardado no banco e
     volta igual quando o programa abrir de novo.
   - **Instalar agora** fecha e instala na hora, e só fica liberado sem caixa nem comandas abertos.
   - Sem internet, nada aparece: ele tenta de novo mais tarde.
5. A versão instalada aparece no pé do menu, embaixo do botão de recolher.

## 5. Onde ficam os dados

Tudo da loja fica em `%APPDATA%\caixa`: o banco (`origem.db`) e o `.env`.
Atualizar não mexe nessa pasta, e **desinstalar o Origem também não apaga ela**. Para levar a loja para outro
computador, copie essa pasta inteira com o Origem fechado.

## 6. Se a atualização não chegar

- Confira se o caixa tem internet e se a versão aparece em **Releases** no GitHub como versão final (não rascunho).
- Confira se a versão publicada é maior que a instalada (veja o pé do menu).
- Feche e abra o Origem: ele procura 1 minuto depois de abrir.
- Em último caso, baixe o `Origem-Setup-<versão>.exe` da página de Releases e instale por cima: os dados ficam.
