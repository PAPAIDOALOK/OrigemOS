# Guia da Loja online

Para pôr a loja na internet você precisa de duas contas grátis: **Supabase** (guarda o cardápio e os pedidos) e **Cloudflare** (mostra o site para o cliente). Tudo é feito na aba **Minha loja › Loja online**, no botão **Conectar à nuvem**. Reserve uns 20 minutos.

## 1. Criar a conta e o projeto no Supabase
1. Em **Conectar à nuvem** (Passo 1 de 4), clique em **Criar a conta no Supabase** e faça o cadastro grátis.
2. Clique em **Criar um projeto**. Dê um nome (por exemplo, `origem-porcoes`), escolha uma senha para o banco (anote) e a região mais perto de você.
3. Espere o projeto ficar pronto (uns 2 minutos) e clique em **Próximo** no caixa.

## 2. Colar as chaves
1. No Supabase, abra **Project Settings › API** (o link **Onde achar as chaves** leva direto).
2. Copie e cole no caixa:
   - **Project URL** (parece `https://xxxx.supabase.co`);
   - **anon key**;
   - **service_role key**.
3. Digite o **PIN do gerente** e clique em **Salvar chaves**.

> **Atenção:** a **service_role key** é secreta. Ela dá poder total sobre o banco. Cole **só no caixa**, nunca no WhatsApp, em e-mail ou em site nenhum. O caixa guarda criptografada neste computador.

## 3. Preparar o banco
1. Passo 3 de 4: clique em **Copiar o SQL**.
2. Clique em **Abrir o SQL Editor do Supabase**, cole o texto (Ctrl+V) e clique em **Run**.
3. Volte ao caixa e clique em **Conferir**. Deve aparecer "Tudo certo: a nuvem respondeu e o banco está pronto." Clique em **Próximo** (ele só libera com o "Tudo certo").

## 4. Preparar e enviar o site
1. Passo 4 de 4: digite o **PIN do gerente** e clique em **Escolher pasta e preparar o site**. Escolha, por exemplo, a Área de Trabalho. O caixa cria a pasta `site-loja-online`.
2. No Cloudflare (**Criar a conta no Cloudflare**, se ainda não tem), abra **Workers e Pages**, clique em **Criar** e escolha **Pages › Upload assets**.
3. Dê um nome ao projeto (por exemplo, `origem-porcoes`), arraste a pasta `site-loja-online` e conclua o envio.
4. Copie o endereço que o Cloudflare deu (termina em `.pages.dev`), cole em **Endereço do site** e clique em **Salvar endereço**.

## 5. Ligar a loja
1. Na aba Loja online, ligue **Ligar loja online** (só liga depois de conectar).
2. Preencha **Endereço para retirada** (rua, número e bairro) e clique em **Salvar endereço**.
3. Configure **Taxa e área de entrega** e **Pedido mínimo**. Sem a taxa, o cliente só consegue retirar.
4. A loja só recebe pedido com o **caixa aberto** e dentro do horário do balcão. Fora disso o site mostra "Loja fechada agora".

## 6. Divulgar o link
- **Copiar link**: cola em qualquer lugar (por exemplo, na bio do Instagram).
- **Mandar no WhatsApp**: abre o WhatsApp com o link pronto.
- **Baixar QR**: para imprimir no folheto, na porta e na sacola.

O link do QR e do WhatsApp leva `?de=qr` e `?de=whatsapp`. Isso diz de onde o cliente veio e alimenta o quadro "De onde vieram". Na bio do Instagram, use o link com `?de=instagram` no final (por exemplo, `https://origem-porcoes.pages.dev/?de=instagram`) para contar as visitas do Instagram.

## 7. O que as mensagens querem dizer
Elas aparecem embaixo do link, na aba Loja online:
- **Conectado · cardápio publicado às HH:MM · último pedido às HH:MM**: está tudo certo.
- **Sem internet: os pedidos esperam na nuvem**: o caixa está sem internet. Os clientes continuam pedindo; os pedidos chegam quando a internet voltar. Confira o Wi-Fi.
- **Falta preparar o banco (passo 3)**: o SQL não foi colado ou deu erro. Abra **ajustar a conexão**, vá ao passo 3, **Copiar o SQL**, cole no SQL Editor, **Run** e **Conferir**.
- **Chave inválida: confira o passo 2**: uma chave foi colada errada ou veio cortada. Abra **ajustar a conexão**, cole as três de novo (sem espaços) e **Salvar chaves**.
- **As chaves estão trocadas ou inválidas: confira o passo 2** (ao salvar as chaves): a anon key foi colada no campo da service_role key, ou o contrário, ou a mesma chave nos dois. Confira em **Project Settings › API** qual é qual e cole cada uma no seu campo. O caixa não salva chaves trocadas, porque a anon key vai para o site público.
- **Confira o banco (passo 3) antes de preparar o site**: volte ao passo 3 e clique em **Conferir** até aparecer "Tudo certo".

## 8. Quando o programa for atualizado
Se uma atualização do Origem mudar o site da loja, a aba Loja online mostra **Atualize o site**. Clique em **Atualizar o site**: o assistente abre no passo 4. Digite o **PIN do gerente**, clique em **Escolher pasta e preparar o site** e envie a pasta de novo ao Cloudflare (no projeto que você já criou, em **Create deployment**). O aviso some assim que a pasta é preparada. O endereço continua o mesmo. Os pedidos e o cardápio não se perdem.
