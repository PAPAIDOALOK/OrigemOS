# Instalador do Windows e atualização automática — design

Data: 17/12/2026. Pedido do dono: "instalador do Windows com atualização automática" (o próximo passo da nota 62/100).

## Por quê

Hoje o Origem só roda pelo `pnpm` no computador de quem programa. Para usar de verdade na Origem Porções e, depois,
vender para outras lojas, ele precisa de um instalador comum e de versões novas que chegam sozinhas, sem ninguém ir
até a loja.

## Objetivos

- Um `Origem-Setup-<versão>.exe` que instala com dois cliques, sem pedir senha de administrador, cria o atalho
  "Origem" na área de trabalho e no menu Iniciar e já abre o programa.
- Atualização automática: o caixa procura versão nova ao abrir e a cada 4 horas, baixa em segundo plano e instala
  quando o programa fecha, ou na hora pelo botão "Instalar agora".
- Dois comandos para quem mantém o programa: `pnpm caixa:instalador` (gera o .exe na pasta) e `pnpm caixa:publicar`
  (gera e publica a versão nova para os caixas).

## Não objetivos

- Certificado de assinatura de código (pago). Sem ele, o Windows mostra "O Windows protegeu o computador" na primeira
  instalação ("Mais informações" › "Executar assim mesmo"); o guia explica. Fica para quando for vender.
- Instalador de Mac ou Linux.
- Escolher a versão, voltar para a anterior ou canais de teste (beta).
- Travar a atualização por plano ou licença.

## Anti-objetivos (seria falha mesmo funcionando)

- A loja abrir vazia depois de instalar ou atualizar: a pasta de dados continua `%APPDATA%\caixa`
  (banco `origem.db`, `.env`, `central.json`, licença).
- Desinstalar apagar o banco da loja.
- Atualizar sozinho no meio do expediente, fechando o caixa com comandas abertas.
- Publicar para as lojas uma versão com a chave pública de teste da licença.
- Pôr o código do programa num lugar público.

## Restrições

- Nada de compilação nativa: o banco é `node:sqlite` (do Electron) e a impressão usa PowerShell; o instalador não
  precisa de `electron-rebuild`.
- Vão dentro do instalador: o caixa (`out/`, que já inclui garçom, painel, cardápio e o site da loja online) e o
  catálogo (`apps/caixa/resources/catalogo` → `process.resourcesPath/catalogo`, como já espera `pastaDoCatalogo`).
- O nome técnico do app continua "caixa". O main fixa `userData` em `%APPDATA%\caixa` antes de abrir qualquer coisa,
  para que o nome "Origem" do instalador não mude a pasta.
- Versão do programa: `apps/caixa/package.json` sai de `0.0.0` para `0.4.0` e passa a ser a versão mostrada em
  "Meu plano" e enviada à central (já vai por `app.getVersion()`).
- Textos em português do Brasil, só variáveis de tema, arquivos em LF, sem migração do SQLite.

## Abordagens

1. **electron-builder (NSIS) + electron-updater, versões no GitHub Releases** — escolhida. É o padrão do
   electron-vite, gera um .exe comum, faz atualização diferencial e instala ao fechar. Sem custo.
2. electron-forge (Squirrel.Windows) — instala em `%LOCALAPPDATA%` com atualização própria, mas o atalho e a
   desinstalação são piores e não combina com o electron-vite já usado.
3. Atualizador próprio (baixar o .exe da central ou do Cloudflare e rodar) — mais código nosso para manter e testar,
   sem ganho.

Onde ficam as versões: o código está em `PAPAIDOALOK/origem` (pode ser privado). As versões vão num repositório
**público e separado, `PAPAIDOALOK/origem-versoes`**, só com os instaladores, sem código. Assim o caixa baixa sem
senha e o código continua fechado, seja o repositório principal privado ou não. (Decisão do Claude; o dono não disse
se o repositório é privado. Se for público, dá para trocar depois para o próprio repositório.)

## Como funciona

### Instalador

- NSIS de um clique por usuário (sem pedir administrador), nome "Origem", ícone do logo Origem, atalhos na área de
  trabalho e no menu Iniciar, abre ao terminar.
- Desinstalar remove o programa e mantém `%APPDATA%\caixa`.
- `appId`: `br.com.origem.caixa`. Nome do arquivo: `Origem-Setup-<versão>.exe`.

### Atualização no caixa

- Só no app instalado (`app.isPackaged`); em desenvolvimento nada roda.
- Procura ao abrir (depois de 1 minuto) e a cada 4 horas; baixa sozinho em segundo plano.
- Sem internet ou com erro: não mostra nada e tenta na próxima vez (o erro vai para o log).
- Versão baixada: faixa discreta no topo "Versão <x> pronta. Ela entra quando o Origem fechar." com o botão
  "Instalar agora".
- "Instalar agora" só fica liberado quando não há caixa aberto nem comandas abertas (o mesmo teste da tela de
  ativação); senão mostra "Feche o caixa e as comandas para instalar agora".
- Ao fechar o programa, a versão baixada instala sozinha e o Origem abre de novo na próxima vez já atualizado.
- "Meu plano" mostra "Versão <x>" no rodapé.

### Publicar

- `pnpm caixa:instalador`: builda tudo (`pnpm --filter caixa build`) e gera o .exe em `apps/caixa/dist-instalador/`,
  sem publicar. Pode usar a chave de teste (avisa no terminal).
- `pnpm caixa:publicar`: igual, mais publica no GitHub Releases de `origem-versoes`, usando o `GH_TOKEN` que quem
  publica põe no terminal (nunca no código). **Recusa** publicar se a chave pública da licença no `central.ts` ainda
  for a de teste, ou se a versão já existir.
- Versão nova: muda o número em `apps/caixa/package.json` e roda `pnpm caixa:publicar`.

### Guia

`docs/guia-instalador.md`, em português simples: gerar o .exe, instalar numa loja (incluindo o aviso do Windows),
criar o repositório `origem-versoes` e o token, publicar uma versão nova, onde ficam os dados, e o que fazer se a
atualização falhar.

## Testes

- Unitários: a regra de quando procurar, o estado da faixa (pronta/instalando/bloqueada por caixa aberto), a recusa
  de publicar com a chave de teste e a pasta de dados fixa.
- O instalador e a atualização de verdade só dá para testar no Windows: fica em "Falta testar de verdade" (instalar,
  publicar 0.4.0 e 0.4.1, ver o caixa atualizar, desinstalar e conferir que o banco ficou).

## O que fica para quem constrói

Nomes de arquivos e módulos, como o main fala com o renderer sobre a atualização (seguir o padrão do `api.ts` e do
preload), como gerar o `.ico` a partir do logo existente, e o formato do log.
