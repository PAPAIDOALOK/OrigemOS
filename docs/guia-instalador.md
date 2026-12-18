# Guia do instalador e das atualizações

O caixa do Origem roda no **Windows**, no **Mac** e no **Linux**. Com este guia você gera o instalador, instala numa
loja e publica versões novas que chegam aos caixas. O Origem é gratuito: não há ativação, plano nem cobrança. O jeito
mais simples de publicar é o passo 3: o próprio GitHub monta os instaladores dos três sistemas a cada versão.

| Sistema | Arquivo | Atualização |
|---|---|---|
| Windows 10 e 11 (64 bits) | `Origem-Setup-<versão>.exe` | sozinha |
| Mac com Apple Silicon (M1, M2, M3, M4) | `Origem-<versão>-mac-arm64.dmg` | o caixa avisa; você baixa o .dmg novo |
| Mac com Intel | `Origem-<versão>-mac-x64.dmg` | o caixa avisa; você baixa o .dmg novo |
| Linux (qualquer distribuição, 64 bits) | `Origem-<versão>-linux-x86_64.AppImage` | sozinha |
| Ubuntu, Debian, Mint (64 bits) | `Origem-<versão>-linux-amd64.deb` | sozinha (pede a senha do computador) |

## 1. Gerar o instalador no seu computador

1. No terminal, na pasta do Origem (com `pnpm install` já feito), rode:

   ```bash
   pnpm caixa:instalador
   ```

2. Ele monta o caixa (com o garçom, o painel, o cardápio e o catálogo) e gera, em `apps/caixa/dist-instalador/`, o
   instalador **do sistema em que você está**: o `.exe` no Windows, os `.dmg` no Mac, o `.AppImage` e o `.deb` no
   Linux. Para ter os três de uma vez, use o passo 3.

## 2. Instalar numa loja

### Windows

1. Copie o `Origem-Setup-<versão>.exe` para o computador do caixa e dê dois cliques.
2. Como o instalador ainda não tem certificado de assinatura, o Windows mostra **"O Windows protegeu o computador"**.
   Clique em **Mais informações** e depois em **Executar assim mesmo**. Isso só acontece na primeira instalação.
3. Ele instala sem pedir senha de administrador, cria o atalho **Origem** na área de trabalho e no menu Iniciar e já
   abre o programa.

### Mac

1. Baixe o `.dmg` do seu Mac: **arm64** para Apple Silicon (M1, M2, M3, M4) ou **x64** para Intel (menu  › Sobre
   este Mac mostra qual é).
2. Abra o `.dmg` e arraste o **Origem** para a pasta **Aplicativos**.
3. Na primeira vez, o Mac avisa que não pode verificar o desenvolvedor (o Origem ainda não tem o certificado da
   Apple). Em **Aplicativos**, clique com o **botão direito** no Origem › **Abrir** › **Abrir**. No macOS 15
   (Sequoia) ou mais novo, esse botão não aparece: tente abrir uma vez, depois vá em **Ajustes do Sistema ›
   Privacidade e Segurança**, role até o aviso do Origem e clique em **Abrir Mesmo Assim**. Das próximas vezes ele
   abre normalmente.
   - Se mesmo assim o Mac disser que o app "está danificado", abra o Terminal e rode
     `xattr -dr com.apple.quarantine /Applications/Origem.app`, depois abra de novo.

### Linux

- **AppImage** (qualquer distribuição): clique com o botão direito no arquivo › **Propriedades › Permissões ›
  Permitir executar como programa** (ou `chmod +x Origem-*.AppImage`) e dê dois cliques. Em algumas distribuições é
  preciso instalar o `libfuse2` (`sudo apt install libfuse2`).
- **.deb** (Ubuntu, Debian, Mint): dê dois cliques no arquivo ou rode `sudo apt install ./Origem-<versão>-linux-amd64.deb`.
  O Origem aparece no menu de aplicativos.

### Sincronização com a nuvem

Se a loja usa a sincronização, copie o `.env` da sincronização (veja `apps/caixa/README.md`) para a pasta de dados
(seção 4) e abra o Origem de novo.

## 3. Publicar uma versão nova (o GitHub monta sozinho)

As versões ficam na página **Releases** do repositório `PAPAIDOALOK/OrigemOS`, que precisa ser **público** para os
caixas baixarem sem senha. Quem monta os instaladores é o próprio GitHub, num computador Windows, num Mac e num
Linux dele: você não precisa rodar nada no seu.

1. Aumente a versão em `apps/caixa/package.json` (por exemplo, de `0.4.0` para `0.4.1`).
2. Envie para a `main` (commit e push; ou peça ao Claude: "publica a versão 0.4.1"). Não precisa criar tag: o GitHub
   cria a tag `v0.4.1` junto com a Release.
3. Na aba **Actions** do GitHub aparece o trabalho **Instalador**. Se a versão ainda não está nas Releases, ele roda
   os testes nos três sistemas, monta os instaladores e publica tudo numa só **Release**. Leva uns 15 a 25 minutos.
   Se algum sistema falhar, nada é publicado. Para tentar de novo sem mudar nada, abra o trabalho na aba **Actions**
   e use **Run workflow**.
4. **O que os caixas fazem sozinhos:** procuram versão nova 1 minuto depois de abrir e a cada 4 horas.
   - **Windows e Linux:** baixam em segundo plano e mostram a faixa **"Versão 0.4.1 pronta. Ela entra quando o
     Origem fechar."** Ao fechar o Origem, a versão nova instala, mesmo com caixa ou comandas abertos: tudo fica
     guardado no banco e volta igual. **Instalar agora** fecha e instala na hora, e só fica liberado sem caixa nem
     comandas abertos.
   - **Mac:** mostra a faixa **"Versão 0.4.1 disponível."** com o botão **Baixar**, que abre a página de downloads.
     Baixe o `.dmg` novo e arraste o Origem para **Aplicativos** de novo, substituindo o antigo: os dados ficam.
   - Sem internet, nada aparece: ele tenta de novo mais tarde.
5. A versão instalada aparece no pé do menu, embaixo do botão de recolher.

A cada envio para a `main` e a cada pull request, o trabalho **Testes** também roda sozinho nos três sistemas, para
avisar cedo se algo quebrou.

### Publicar pelo seu computador (alternativa)

`pnpm caixa:publicar` publica **só o instalador do sistema em que você está**, e recusa uma versão que já está nas
Releases. Para os três sistemas, use o passo 3. Crie um token em **Settings › Developer settings › Personal access
tokens › Fine-grained tokens**, só para `PAPAIDOALOK/OrigemOS`, com **Contents: Read and write**, e rode:

```powershell
# Windows (PowerShell)
$env:GH_TOKEN = Read-Host "Token do GitHub"
pnpm caixa:publicar
```

```bash
# Mac e Linux (Terminal)
read -s -p "Token do GitHub: " GH_TOKEN && export GH_TOKEN
pnpm caixa:publicar
```

Cole o token quando ele pedir (assim ele não fica no histórico do terminal).

## 4. Onde ficam os dados

Tudo da loja fica na pasta de dados: o banco (`origem.db`), o `.env`, as fotos e a marca.

| Sistema | Pasta |
|---|---|
| Windows | `%APPDATA%\caixa` (cole esse endereço na barra do Explorador de Arquivos) |
| Mac | `~/Library/Application Support/caixa` (no Finder: **Ir › Ir para a Pasta…**) |
| Linux | `~/.config/caixa` |

Atualizar não mexe nessa pasta, e **desinstalar o Origem também não apaga ela**. Para levar a loja para outro
computador, copie essa pasta inteira com o Origem fechado, inclusive de um sistema para outro (por exemplo, de um
Windows para um Mac). As chaves da nuvem são cifradas por usuário e computador: no computador novo, conecte a nuvem
de novo em **Minha loja**.

## 5. Impressoras

- **De rede** (com IP): funcionam igual nos três sistemas. Cadastre com o IP, por exemplo `192.168.0.50`.
- **Instalada neste computador** (USB ou compartilhada): instale a impressora no sistema e cadastre no Origem com o
  **nome exato** dela.
  - Windows: o nome que aparece em **Configurações › Impressoras e scanners**.
  - Mac e Linux: o Origem imprime pelo CUPS (`lp`). O nome é o da fila, que aparece no Terminal com `lpstat -p`
    (por exemplo, `EPSON_TM_T20`). Instale a impressora como **Raw** / **Genérica (texto)**, para o CUPS não
    converter os comandos da impressora térmica. No Linux, se faltar o comando `lp`, instale o `cups-client`
    (`sudo apt install cups cups-client`).

## 6. Se a atualização não chegar

- Confira se o caixa tem internet, se o repositório está público e se a versão aparece em **Releases** no GitHub
  como versão final (não rascunho). Veja também, na aba **Actions**, se o trabalho **Instalador** terminou sem erro.
- Confira se a versão publicada é maior que a instalada (veja o pé do menu).
- Feche e abra o Origem: ele procura 1 minuto depois de abrir.
- Em último caso, baixe o instalador do seu sistema na página de Releases e instale por cima: os dados ficam.
