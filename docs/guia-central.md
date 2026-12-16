# Guia da Central do dono

A **central** é o seu Supabase, só seu, onde ficam as lojas que usam o Origem, os planos e os pagamentos. É dela que cada caixa recebe a licença. Você usa um **painel na internet** para ver as lojas, liberar, bloquear e marcar pagamentos. Reserve uns 40 minutos.

Esta central é **separada** do Supabase da loja online. Cada loja tem o seu; a central é uma só, a sua.

Você precisa de duas contas grátis: **Supabase** (a central) e **Cloudflare** (mostra o painel). Para os passos 4 e 6 você também usa o computador onde está o código do Origem, com `pnpm install` já feito.

## 1. Criar o projeto no Supabase
1. No Supabase, clique em **New project**.
2. Dê o nome **Origem Central**, escolha uma senha para o banco (anote) e a região mais perto de você.
3. Espere o projeto ficar pronto.

## 2. Colar o SQL
1. No Supabase, abra **SQL Editor** e crie uma consulta nova.
2. Abra o arquivo `supabase/central/0001_licencas.sql`, copie tudo, cole no editor e clique em **Run**.
3. Deve terminar sem erro. Isso cria as tabelas (lojas, planos, pagamentos…) e as regras de quem pode ler o quê.

## 3. Criar a sua conta de dono
1. Abra **Authentication › Users** e clique em **Add user**. Informe o seu e-mail e uma senha forte.
2. **Desligue o cadastro livre:** em **Authentication** (a parte de Sign In / Providers, em **Email**), desligue **Allow new users to sign up**. Se preferir deixar ligado, ligue **Confirm email**. Sem isso, qualquer pessoa na internet poderia criar uma conta na sua central. Mesmo assim ela não entraria no painel (só entra quem está na lista de donos), mas é melhor fechar a porta.
3. De volta ao **SQL Editor**, rode (com o seu e-mail, em letras minúsculas):

   ```sql
   insert into donos (email) values ('seu-email@exemplo.com');
   ```

Só os e-mails dessa lista entram no painel.

## 4. Gerar as chaves da licença
A licença de cada loja é assinada com uma chave secreta sua. O caixa confere a assinatura com a chave pública. Licença sem assinatura válida não vale.

1. No terminal, dentro da pasta do Origem, rode `pnpm central:chaves`.
2. Ele mostra a **chave pública**, a **chave privada** e a privada em formato JWK.
3. **Chave privada (JWK):** abra **Edge Functions › Secrets** no Supabase, crie o segredo `LICENCA_CHAVE_PRIVADA` e cole o JWK **direto no painel**. Não digite em comando de terminal.
4. Guarde uma cópia da chave privada no seu gerenciador de senhas. Sem ela, você não emite licenças novas. Nunca ponha a chave privada em arquivo do projeto, no GitHub, em mensagem ou em print.
5. **Chave pública:** troque o valor de `CHAVE_PUBLICA_PADRAO` em `apps/caixa/src/main/central.ts` pela sua (ou mande para quem mantém o programa fazer isso).

> **Atenção:** o programa vem com uma chave pública **de teste**. Se você esquecer de trocar pela sua, as licenças da sua central **não vão validar** no caixa (a ativação falha, de forma visível). Troque antes de gerar o instalador.

> Se perder ou vazar a chave privada, é preciso gerar outro par e lançar uma versão nova do programa.

### Dizer ao caixa onde fica a central
Além da chave pública, o caixa precisa saber o **endereço** da sua central e a **chave anon** (as duas estão em **Project Settings › API** no Supabase; a anon é a chave pública). Use a **anon antiga (legacy)**, a que começa com `eyJ`. Se o Supabase só mostrar a chave nova (`sb_publishable_…`), use essa, mas crie as funções com `--no-verify-jwt` (passo 5). De fábrica o programa traz valores de mentira (`https://central-nao-configurada.supabase.co` e `anon-nao-configurada`), e com eles a ativação recusa com "A central ainda não foi configurada". Há dois jeitos:

- **No programa (o definitivo):** em `apps/caixa/src/main/central.ts`, troque `URL_CENTRAL_PADRAO` pelo seu Project URL e `ANON_CENTRAL_PADRAO` pela sua anon key (junto com a `CHAVE_PUBLICA_PADRAO`). Quem mantém o programa faz isso e gera uma versão nova.
- **Sem mexer no programa (para a primeira instalação):** crie o arquivo `central.json` na pasta de dados do caixa, que no Windows é `%APPDATA%\caixa` (digite isso na barra de endereço do Explorador de Arquivos). Conteúdo:

  ```json
  { "url": "https://SEU-PROJETO.supabase.co", "anon": "SUA-CHAVE-ANON" }
  ```

  Feche e abra o caixa de novo. O endereço precisa começar com `https://` e ser só o endereço (sem caminho depois). Campo vazio ou errado volta ao valor de fábrica.

> **Atenção:** a `chavePublica` dentro do `central.json` **só funciona em desenvolvimento**. No programa instalado ela é ignorada de propósito (senão qualquer um assinaria a própria licença). Por isso a chave pública **precisa estar no `central.ts`** antes de gerar a versão instalada. Nunca ponha a service_role key em lugar nenhum do caixa.

## 5. Criar as funções `ativar` e `conferir`
São as duas portas que o caixa usa. Elas ficam em `supabase/central/functions/`.

**Importante:** as duas usam arquivos da pasta `_shared`. Por isso você **não pode** colar só o `index.ts` de cada uma no editor simples do painel. Há dois jeitos:

- **Pelo CLI do Supabase** (o mais seguro). Com o CLI instalado e ligado ao projeto, na pasta do Origem:
  1. rode `pnpm central:funcoes` (copia a lógica da licença para a pasta `_shared`);
  2. rode `supabase functions deploy ativar` e depois `supabase functions deploy conferir`.
- **Pelo editor de vários arquivos do painel** (**Edge Functions › Deploy a new function › Via Editor**, se ele deixar adicionar arquivos): crie `ativar` e `conferir`, e para cada uma adicione o `index.ts` e os arquivos `_shared/licenca.ts`, `_shared/assinar.ts` e `_shared/central.ts`, colando o conteúdo de `supabase/central/functions/…`.

Depois de criar:
- O caixa manda a chave **anon** da central como `Authorization: Bearer`, e o Supabase confere isso antes de a função rodar. Com a anon antiga (começa com `eyJ`), deixe a verificação do JWT **ligada**. Com a chave nova (`sb_publishable_…`), o Supabase recusa antes da função: crie as duas com `supabase functions deploy ativar --no-verify-jwt` e `supabase functions deploy conferir --no-verify-jwt` (ou desligue **Verify JWT** em cada função no painel). Isso é seguro: as duas funções conferem sozinhas o que recebem.
- Se a ativação mostrar "Erro na central (confira a chave anon)", é este ponto: a chave que o caixa tem não passou no Supabase.
- O Supabase já dá às funções o endereço e a chave de serviço (`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`). Só o `LICENCA_CHAVE_PRIVADA` você cria (passo 4).
- Se o Supabase mostrar a chave de serviço no formato novo (`sb_secret_…`), confira, depois de pôr no ar, que a ativação funciona de verdade (passo 7). Esse é um dos testes que ainda faltam fazer na central real.

**Antes de pôr no ar**, quem mantém o programa deve rodar o teste do vetor de ouro da assinatura, que confere que a assinatura das funções (`_shared/assinar.ts`, a mesma usada no Deno) dá os mesmos bytes que o caixa aceita. Ele roda no Node, na pasta do Origem:

```
pnpm exec vitest run supabase/central/test/funcoes.test.ts packages/core/src/licenca/licenca.test.ts
```

## 6. Publicar o painel
1. Copie `apps/central/public/config.exemplo.json` para `config.json` e preencha:
   - `url`: o **Project URL** do Supabase (**Project Settings › API**);
   - `anon`: a **anon key** (a pública). **Nunca** ponha a service_role key aqui.
2. Rode `pnpm central:build`. Isso cria a pasta `apps/central/dist`.
3. Ponha o `config.json` dentro de `apps/central/dist`, ao lado do `index.html`.
4. No Cloudflare, abra **Workers e Pages › Criar › Pages › Upload assets**, dê um nome (por exemplo, `origem-central`) e arraste a pasta `dist`.
5. Abra o endereço `.pages.dev` que o Cloudflare deu e entre com o e-mail e a senha do passo 3. Se faltar o `config.json`, o painel avisa.

## 7. Criar a sua loja e ativar o seu caixa
1. No painel, clique em **Nova loja**. Nome: **Origem Porções**. Escolha o plano e os dias de teste.
2. O **código de ativação** (parece `ORIG-7K3M-9QXA`) aparece **uma vez só**. Copie agora. Depois só dá para gerar outro.
3. Abra a loja e clique em **Ligar vitalícia**. A licença da sua loja nunca vence.
4. Confirme que o caixa já sabe o endereço e a anon da central (fim do passo 4). No caixa, na tela **Ativar o Origem**, digite o código. O selo do plano aparece no topo.

Quem já usa o Origem ganha **7 dias** com a faixa "Ative o Origem até DD/MM" para ativar. Durante esse prazo tudo funciona.

## 8. No dia a dia
No painel, em cada loja:
- **Registrar pagamento:** valor, período (mensal, semestral ou anual) e data. O "pago até" estende a partir da data maior entre hoje e o "pago até" atual. Um pagamento não se edita nem se apaga.
- **Corrigir pago até:** para um erro. O motivo é obrigatório e fica no histórico.
- **Mudar plano**, **Bloquear / Liberar** e **Gerar novo código** (invalida o anterior e desliga os caixas ligados a ele).
- **Planos** e **Configuração:** preços, textos e o WhatsApp de vendas (usado no botão **Assinar** do "Meu plano").
- Para uma loja nova: **Nova loja**, mande o código pelo WhatsApp e a loja ativa no caixa dela.

## 9. O que acontece quando a licença vence ou é bloqueada
- **Bloqueado:** abrir caixa, vender no PDV, lançar em qualquer comanda (caixa, garçom, QR e loja online) e aceitar pedido online.
- **Liberado:** ver tudo, receber o pagamento de comanda já aberta, fechar o caixa aberto, Relatórios, Financeiro, Administração e "Meu plano".
- **Nunca** apaga dado. Pagou e marcou no painel, volta ao normal na próxima conferência, ou na hora com o botão **Conferir agora** (na faixa vermelha e no "Meu plano").
- O caixa confere a licença ao abrir e a cada 6 horas. **Sem internet, continua liberado por até 7 dias** desde a última conferência boa. Depois disso, mostra "Conecte à internet para conferir a licença".
- Se você bloquear uma loja ou gerar um novo código, vale na hora na central, mas um caixa sem internet só fica sabendo na próxima conferência (até 7 dias).
- Bloquear uma loja vitalícia e depois liberar devolve a vitalícia.
- O prazo "Ative o Origem até DD/MM" vale até o fim desse dia. Depois dele, se o caixa ou alguma comanda estiver aberta, o programa continua na tela com uma faixa vermelha e o botão **Ativar** (vender fica bloqueado); com tudo fechado, só aparece a tela **Ativar o Origem**. O mesmo vale quando você gera um novo código.
- Se o computador não conseguir ler o que guardou da ativação (por exemplo, depois de trocar o usuário do Windows), aparece "Este computador precisa ser ativado de novo." com o botão **Ativar de novo**: digite o código da loja outra vez.

## 10. Segurança, em poucas palavras
- Quem digita o código errado muito é barrado: no máximo 10 erros por internet (IP) por hora e 300 no total por hora. Durante um ataque, ativações verdadeiras podem esperar até 1 hora.
- A senha do painel é a do Supabase Auth; o Origem não guarda senha sua.
- Se o relógio do computador da loja for voltado, o caixa trata como "sem conferência" e pede internet. Se o relógio estiver atrasado em relação à central, a faixa diz "Acerte o relógio do computador": vender volta depois de acertar o relógio.
