# Caixa

App Electron do caixa (`pnpm --filter caixa dev`).

- Depois de clonar: se o binário do Electron não existir, rode `pnpm rebuild electron`
  (ou `node node_modules/electron/install.js` dentro de `apps/caixa`).
- Sincronização: copie `.env.example` para `.env` e preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_EMAIL` e `SUPABASE_SENHA`. Sem todos os quatro, o app funciona offline (sincronização desligada).
  O app procura o `.env` primeiro na pasta de dados do usuário (`<userData>`: `%APPDATA%\caixa` no Windows, `~/Library/Application Support/caixa` no Mac, `~/.config/caixa` no Linux) —
  é onde ele fica no app instalado — e, se não achar, na pasta do app (`apps/caixa/.env`, em desenvolvimento).
  Vale o primeiro que existir.
- Reinstalação: com a sincronização configurada e o banco local vazio (sem movimentos, sem comandas/caixa e nunca
  restaurado), o app primeiro puxa da nuvem os cadastros, os movimentos e os eventos das comandas da loja; até terminar,
  os botões de registrar mostram "Restaurando dados da nuvem…" e ficam desabilitados (sem rede, ele tenta de novo a
  cada 30 s). Um banco que já tem qualquer registro local nunca é restaurado por cima, então reiniciar sem internet
  não trava o caixa.
- O banco fica em `<userData>/origem.db`. No app instalado (Windows, Mac ou Linux) a pasta
  continua a mesma, mesmo com o programa chamado "Origem"; copie para lá o `.env` da sincronização. Veja `docs/guia-instalador.md`.
- App do garçom: `pnpm --filter caixa build` builda `apps/garcom` antes e copia `apps/garcom/dist` para
  `out/garcom`, que o servidor da loja serve no Wi-Fi (porta 5000). Em `pnpm --filter caixa dev`, rode antes
  `pnpm --filter garcom build`; sem ele o servidor mostra a página "App do garçom ainda não instalado".

## Primeiro uso

1. Abra o caixa. Sem nenhuma pessoa cadastrada, a tela de **Cadastros** deixa criar a primeira pessoa; ela precisa
   ser **gerente** (com PIN de 4 a 6 dígitos). Depois que existe um gerente ativo, tudo o que é cadastro (pessoas,
   mesas, impressoras, categorias da cozinha, aprovar celular, produtos) exige entrar com o PIN de um gerente.
   O último gerente ativo não pode ser rebaixado nem desativado.
2. Cadastre as mesas, as demais pessoas (garçons, caixas) e as categorias que imprimem na cozinha.
3. Entre com o seu PIN no topo da tela ("Entre com seu PIN"); toda ação do caixa fica registrada em nome de quem entrou.
4. Abra o caixa (troco inicial) na tela **Caixa** antes de receber qualquer pagamento.

## Como o garçom conecta

O caixa serve o app do garçom no Wi-Fi da loja (o celular e o PC precisam estar na mesma rede).

1. No caixa, abra a tela **Caixa**: ela mostra o **endereço** (por exemplo `http://192.168.0.10:5000`) e o **QR code**.
2. No celular, leia o QR ou digite o endereço no navegador. Dá para "Adicionar à tela inicial".
3. O celular aparece em **Cadastros > Aparelhos pendentes**; um gerente aprova (e dá um nome, como "Celular da Ana").
   Sem aprovação o celular recebe 403 em tudo.
   Os aprovados ficam em **Cadastros > Aparelhos aprovados**. **Revogar** (gerente, com confirmação) tira o acesso na
   hora — celular perdido, garçom que saiu: o celular é desconectado e precisa pedir acesso de novo.
4. No celular, a pessoa entra com o **PIN**. A sessão vale 12 horas. Cinco PINs errados bloqueiam o aparelho por 5 minutos.
5. O celular lança pedidos, cancela itens e pede conferência. Receber, estornar, reabrir e fechar caixa é só no caixa (PC).
   Sem rede, os comandos ficam numa fila no celular e seguem sozinhos quando o Wi-Fi volta.

### Firewall do Windows

Na primeira vez que o caixa sobe, o Windows pergunta se deixa o app receber conexões na rede. Marque **Redes privadas**
e permita. Se o aviso foi fechado ou negado, o celular não conecta: libere a porta do servidor em
*Segurança do Windows > Firewall > Permitir um aplicativo* (ou crie uma regra de entrada TCP para a porta abaixo).

### Mac e Linux

- **Mac:** na primeira vez, o macOS pergunta se o Origem pode aceitar conexões de rede: clique em **Permitir**. Se negou,
  libere em *Ajustes do Sistema > Rede > Firewall > Opções*.
- **Linux:** a maioria das distribuições vem sem firewall ligado. Com o `ufw` ligado, libere as portas:
  `sudo ufw allow 5000:5001/tcp`.

### Porta

A porta padrão é **5000** (no Mac, **5050**, porque a 5000 é do Receptor AirPlay). Para mudar, defina `PORTA_LOJA` no `.env` (veja `.env.example`). Se a porta estiver ocupada,
o caixa continua funcionando, só sem os celulares (o motivo aparece no log do app).

## Impressoras

Cadastre em **Cadastros > Impressoras**; cada uma tem um papel (**cozinha** ou **caixa**), largura (58 ou 80 mm) e um destes tipos:

- **Rede (recomendado):** informe o IP da impressora, e a porta se não for a padrão (`192.168.0.50` ou
  `192.168.0.50:9100`). A maioria das térmicas ESC/POS de rede usa a porta **9100**.
- **Instalada neste computador (USB ou compartilhada):** informe o nome exatamente como o sistema mostra.
  - Windows: como aparece em *Impressoras e scanners*. Vai pelo spooler (PowerShell, RAW).
  - Mac e Linux: o nome da fila do CUPS (`lpstat -p`). Vai por `lp -d <nome> -o raw`; instale a impressora como
    **Raw**/genérica para o CUPS não converter os comandos ESC/POS. No Linux, falta o `lp`? `sudo apt install cups-client`.
  Ainda não foi testado em impressora real.

Use o botão de página de teste depois de cadastrar. A loja funciona sem impressora: os pedidos ficam na fila da tela
da cozinha, onde dá para imprimir depois ou marcar como visto.

- **Remover impressora:** em Cadastros, **Remover** (com confirmação) tira a impressora da lista e ela para de imprimir;
  o que estava na fila vai para outra impressora ativa do mesmo papel. Cadastrar de novo com os mesmos dados a traz de volta.
- **Erro de impressão:** uma linha com erro espera antes de tentar de novo (6 s, 12 s, 24 s… até 60 s entre tentativas);
  **Reimprimir** na tela Cozinha tenta na hora.
- **Aviso em todas as telas:** com impressora em erro ou pedido da cozinha parado (mais de 10 s sem sair), aparece uma
  faixa vermelha no topo de qualquer tela ("Impressora com erro: …", "N pedidos da cozinha sem imprimir"). Clicar nela
  abre a tela Cozinha.
- **Item cancelado antes de sair na cozinha:** sai do pedido que ainda está na fila (sem PIN de gerente e sem aviso de
  cancelamento); se o pedido ficar vazio, ele não imprime. Item que já saiu continua pedindo gerente e imprime o aviso.
- **Gaveta de dinheiro:** marque "Tem gaveta de dinheiro" na impressora do caixa. O botão **Abrir gaveta** (no fechamento
  da comanda) manda o comando de abrir (`ESC p 0 25 250`) para ela; precisa de operador entrado. Se a impressora estiver
  desligada, o erro aparece ao lado do botão.

## Clientes e fiado

> **Antes de atualizar o caixa para esta versão (com sincronização ligada):** aplique
> `supabase/migrations/0004_clientes.sql` no Supabase (SQL Editor do projeto, ou `supabase db push`) **antes** de abrir o
> caixa novo. O caixa novo envia os clientes junto com os cadastros; sem a tabela `clientes` na nuvem o envio falha e
> **toda** a sincronização de cadastros para (produtos, insumos, pessoas, mesas…) até a migração ser aplicada.

> **Antes de atualizar o caixa para a versão com Fornecedores e compras (com sincronização ligada):** aplique
> `supabase/migrations/0005_fornecedores.sql` no Supabase (depois da 0004) **antes** de abrir o caixa novo. Sem as tabelas
> `fornecedores` e `codigos_insumo` na nuvem o envio dos cadastros falha e **toda** a sincronização de cadastros para.

- **Cadastrar:** menu **Clientes** > **+**. Nome e telefone são obrigatórios; o CEP preenche o endereço (ViaCEP, só o CEP
  vai na consulta; sem internet é só digitar à mão). Cliente que não vai mais comprar é **arquivado** (nunca apagado) e
  volta pela aba **Arquivados**. Quem ainda deve não pode ser arquivado nem anonimizado: receba antes.
- **Fiado no fechamento:** em **Fechamento** (ou no balcão) escolha **Fiado**; a janela **Para quem fica a conta?**
  pergunta se é Cliente (busca ou cadastro rápido), Equipe ou Consumo da loja. Consumo da loja pede PIN de gerente. Não há
  limite de fiado. Só o caixa lança fiado; o celular do garçom recebe `Só o caixa pode fazer isso`.
- **Receber fiado:** no perfil do cliente, **Receber** (dinheiro, pix, débito ou crédito, total ou parcial). O que entra
  em dinheiro conta no esperado em dinheiro do fechamento do caixa (a tela **Caixa** mostra o **Fiado (a prazo)** entre as
  vendas e o bloco **Recebimento de fiado** por forma). Recebeu errado? Na lista **Recebimentos** do perfil, **Estornar**
  pede o motivo e o PIN de um gerente (precisa do caixa aberto); o valor volta a ficar em aberto e o recebimento aparece
  como **Estornado**. Um fiado já recebido só é estornado depois de estornar o recebimento. **Cobrar no WhatsApp** só abre a conversa no
  navegador com a mensagem pronta (nada é enviado sozinho) e **Comprovante da dívida** imprime na impressora do caixa
  (datas dd/mm/aa; só as compras a prazo em aberto e os recebimentos desde a mais antiga delas).
- **Atacado por cliente:** a chave **Atacado para todos** (gerente) vale para a loja inteira; desligada, só pagam
  atacado os clientes com **Atacado liberado** vinculados à comanda (botão **Cliente** no topo da comanda ou do balcão).
- **LGPD:** **Mais ações** no perfil tem **Exportar dados** (arquivo com tudo do cliente) e **Anonimizar** (gerente; apaga
  os dados pessoais e mantém o histórico de valores, e a nuvem não desfaz).

## Preços e promoções

> **Antes de atualizar o caixa para esta versão (com sincronização ligada):** aplique
> `supabase/migrations/0003_precos.sql` no Supabase **antes** de abrir o caixa novo. Sem as colunas novas na nuvem o envio
> dos produtos e das regras falha. O banco do caixa migra sozinho (v4) ao abrir.

Tudo isto fica no menu **Promoções** (pede o PIN; salvar pede gerente). O preço de cada unidade é decidido sempre na mesma
ordem: **grupos Leve N → atacado → preço promocional → preço normal**, e uma unidade recebe uma regra só. O que já foi
lançado guarda o preço e a composição do momento: editar o combo ou a promoção depois não muda o que está nas comandas.
As regras Leve N são lidas ao vivo.

- **Criar um combo:** aba **Combos e kits** > **Novo combo**. Passo 1: escolha os produtos (mínimo 2, com quantidade) e os
  **utensílios** que vão junto sem preço (sacola, guardanapo: saem do estoque, mas não aparecem na conta). Passo 2: nome
  (já vem sugerido), categoria e **preço do combo**; a tela mostra o avulso, o preço do combo e quanto economiza. O passo 3
  (imagem) ainda está em construção. Na venda cada item sai do estoque dele; o **disp.** é quanto dá para montar (o item
  que menos tem manda; `sem controle` quando nenhum item tem ficha). Um combo com escolhas (sabor, base) pede as escolhas
  **de cada unidade**, e o acréscimo de uma escolha cobra **por cima** do preço do combo. Combo não contém outro combo.
- **Leve N por X:** aba **Leve N por X** > **Nova regra**. Escolha as categorias e/ou os produtos que entram, o N e o preço
  do grupo (`Leve 3 por R$ 25`) e, se quiser, um produto que **acompanha** cada grupo (um copo, por exemplo, que sai do
  estoque a cada grupo fechado; não pode ter escolhas nem ser combo) e a vigência. O grupo só fecha se economizar contra o
  que as mesmas unidades pagariam, entram as unidades **mais caras** e o que sobra sai no preço normal. A comanda e o
  carrinho mostram a regra em cada linha (`Leve 3 por R$ 25`).
- **Preço promocional:** aba **Preço promocional** > **Novo preço promocional**: o produto, o preço **menor** que o normal
  e o início e o fim (o fim não entra; passou dele, o preço volta ao normal sozinho). Vale a hora em que o item foi lançado.
- **Atacado no horário:** em **Administração**, **Atacado no horário**: `Sempre` ou `Só no horário` (das HH:MM às HH:MM,
  pode virar a noite). Fora da janela a venda é varejo: a unidade não recebe a faixa nem conta para formá-la.
- **Desconto e limite:** o botão **Desconto** fica no fechamento da venda (PDV, F4, e Mesas) e só o caixa aplica, sempre com
  **motivo**: na conta toda ou num item, em R$ ou em %. Em **Administração**, **Limite de desconto** é o % que o caixa dá
  sozinho (padrão 0: tudo pede gerente). Acima do limite a tela pede o **PIN de um gerente**. O desconto se reparte pelas
  unidades em aberto e não passa do valor em aberto. **Remover desconto** também pede o motivo.
- **Conta fechada:** é lida dos valores gravados no fechamento, nunca recalculada: mudar promoção, preço ou regra depois não
  mexe nas vendas já fechadas.

## Pendências

- **Empacotamento:** o `electron-builder` ainda não está configurado, então ainda não existe instalador. Rodar pelo
  `pnpm --filter caixa dev` funciona; a cópia do app do garçom (`out/garcom`) para dentro de um app empacotado ainda
  não foi verificada.
- **Teste no celular de verdade:** o fluxo completo está coberto por teste automatizado (`test/ponta-a-ponta.test.ts`)
  e o servidor serviu o app do garçom buildado numa execução sem janela, mas ainda falta o dono abrir o QR num
  celular, aprovar o aparelho e repetir o fluxo à mão (incluindo o aviso do Firewall e a impressora real).
