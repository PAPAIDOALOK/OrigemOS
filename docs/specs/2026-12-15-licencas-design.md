# Dono do software: licenças, painel do dono e "Meu plano" (design, 15/12/2026)

O dono pediu isso em 29/11, para poder vender o Origem para outras lojas e ser o único a mandar no software. Escolheu fazer agora, em 15/12, depois do catálogo.

**Escolhas do dono:**
- **"Licenças + painel seu":**
  - cada loja tem uma licença com teste, plano e validade;
  - ele tem um painel só dele, na internet, onde vê as lojas, libera, bloqueia e muda o plano;
  - o caixa mostra "Meu plano" igual ao 360giro;
  - vencida a licença, o caixa bloqueia vender, mas guarda tudo;
  - o caixa funciona alguns dias sem internet.
- **"Você marca no painel":** a loja paga por Pix ou transferência, como ele combinar, e ele marca "pago até" no painel. Não há gateway nem taxa.
- **"Licenças primeiro":** o instalador do Windows e a atualização automática pelo GitHub ficam para a **próxima** etapa.
- **"Planos só com preço":** os planos (Balcão, Loja, Giro, Fiscal…) existem com nome e preço definidos por ele e aparecem no "Meu plano". Nesta etapa todas as funções ficam liberadas, e só o vencimento bloqueia.

**Fontes:**
- `programa origem cardapio/loja.360giro.com.br_meu-plano.png` e `… (1).png`: a tela "Meu plano".
- `loja.360giro.com.br_admin_security.png`: Administração › Segurança, como referência de layout. Não é construída nesta etapa.

## Por quê
O dono quer revender o Origem. Para isso, precisa:
- saber quais lojas usam o programa;
- liberar o teste e cobrar;
- bloquear quem não pagou, sem apagar os dados de ninguém.

O próprio bar dele (Origem Porções) também vira uma loja no painel, com licença sem vencimento.

## Objetivos
- **Central do dono:** um projeto Supabase **só dele**, separado do Supabase que cada loja usa na loja online. Ele guarda:
  - as lojas clientes;
  - os planos com preço;
  - os pagamentos marcados.

  Uma migração própria fica em `supabase/central/0001_licencas.sql`.
- **Painel do dono:** um app web novo, `apps/central`, publicado no Cloudflare Pages como o site da loja online. Ele tem:
  - **Entrar:** e-mail e senha do dono, pelo Supabase Auth. Só entram os e-mails da tabela `donos`. O dono cria a própria conta; o programa não guarda a senha dele.
  - **Lojas:** a lista com nome, situação, plano, "pago até", último contato e versão do programa, com busca e o filtro por situação (Em teste, Ativa, Vencida, Bloqueada).
  - **Nova loja:** nome, plano e o número de dias de teste (7, mudável). Gera o **código de ativação**, com 10 letras e números em grupos (`ORIG-7K3M-9QXA`), mostrado uma vez, com "Copiar" e "Mandar no WhatsApp".
  - **Na loja:**
    - **Registrar pagamento:** valor, período (mensal, semestral ou anual) e data. O "pago até" estende a partir da data maior entre hoje e o "pago até" atual.
    - **Mudar plano.**
    - **Bloquear / Liberar.**
    - **Gerar novo código:** invalida o anterior e desativa os caixas ligados àquele código.
    - **Histórico de pagamentos.**
    - **Licença sem vencimento:** para a loja do próprio dono.
  - **Planos:** editar nome, preço mensal, semestral e anual, a frase "Para quem…" e a lista de itens de cada plano. Também se escolhe o plano "Mais escolhido" e se edita o cartão "Implementação feita por nós", que é opcional, com preço único.
  - **Configuração:** o WhatsApp de vendas do dono (para "Assinar") e o texto de contato.
- **No caixa:**
  - **Ativar o Origem:** na primeira vez, e quando a licença some, aparece a tela "Ativar o Origem", com o campo do código de ativação. Sem ativar, nada abre, exceto essa tela.
  - **Selo no topo**, como o do 360giro:
    - "Plano trial · N dias";
    - "Plano <nome>";
    - "Vence em N dias" (aparece nos últimos 7 dias);
    - "Plano vencido".

    Clicar no selo abre "Meu plano".
  - **"Meu plano"**, igual ao print:
    - o cartão de situação ("Você está no teste grátis… Tudo liberado até DD/MM/AAAA…", ou "Seu plano <nome> vale até…", ou "Seu plano venceu em…");
    - "Escolha o plano da sua loja", com os cartões dos planos, os preços mensal, semestral e anual, o selo "Mais escolhido" e as listas "+ Tudo do plano …";
    - o cartão "Implementação feita por nós", quando o dono preencheu;
    - "Histórico de pagamentos", vindo da central.

    Os botões "Assinar mensal", "Assinar semestral" e "Assinar anual" abrem o WhatsApp de vendas do dono com a mensagem pronta: "Quero assinar o plano <nome> <período> para a loja <nome da loja>". Não há pagamento dentro do programa.
- **Conferência:** o caixa consulta a central ao abrir e a cada 6 h, com internet. Guarda a última resposta assinada e conferida. **Sem internet, continua liberado por até 7 dias** desde a última conferência ok. Depois disso, bloqueia como vencido, com o aviso "Conecte à internet para conferir a licença".
- **Bloqueio (vencido ou bloqueado):**
  - fica **proibido**:
    - abrir caixa;
    - vender no PDV;
    - lançar em comanda pelo caixa, pelo garçom, pelo QR e pela loja online;
    - receber pedido online (a loja online fecha, com `aceita_ate` nulo).
  - fica **liberado**:
    - ver tudo;
    - fechar o caixa que já está aberto;
    - receber o que já está lançado (pagar a conta de uma comanda aberta);
    - Relatórios, Financeiro;
    - Administração e "Meu plano".

    Nada é apagado.
  - A faixa vermelha no topo diz "Plano vencido em DD/MM. Vender está bloqueado; seus dados estão guardados." e tem o botão "Meu plano".

## Fora desta etapa (anti-objetivos)
- **Instalador e atualização automática:** são a próxima etapa.
- **Travar módulos por plano:** todas as funções ficam liberadas.
- **Pagamento dentro do programa** (cartão, Pix automático, gateway).
- **Nota fiscal:** o cartão de Nota fiscal do print fica de fora.
- **A área de Segurança do print** (perfil, troca de senha e de e-mail, autenticação em dois fatores): fica "em breve". O painel do dono usa o login do Supabase.
- **Ilustração e personagem:** não se copia a figura de pessoa do 360giro. O cartão de implementação fica sem foto.
- **O que nunca pode acontecer:**
  - apagar ou esconder dados de uma loja por falta de pagamento;
  - bloquear uma loja que pagou porque a internet caiu (por isso a tolerância de 7 dias);
  - uma loja conseguir ver as outras.

## Como funciona (visão geral)
```
Painel do dono (Cloudflare) ── login Supabase Auth ──> Central (Supabase do dono)
                                                          ^
Caixa de cada loja ── funções públicas (chave anon) ───────┘
   ativar(código) → token da loja      conferir(token) → licença assinada
```
- **A central tem duas portas:**
  - o **dono**, autenticado, com RLS que só deixa quem está em `donos`, lê e escreve tudo;
  - o **caixa**, anônimo, usa só **duas funções** `security definer`:
    - `ativar_licenca(codigo, aparelho)`: confere o código e devolve um **token da loja** (32 bytes aleatórios; a central guarda só o hash);
    - `conferir_licenca(token, versao_app)`: devolve a licença e os planos, e registra o último contato e a versão.
- **Licença assinada:**
  - a resposta de `conferir_licenca` vem **assinada** com uma chave Ed25519 do dono. A chave privada fica num segredo da central (`app.licenca_chave_privada`, guardado com `vault` ou como configuração do Postgres) e a assinatura é feita no banco com `pgsodium`/`pgcrypto`;
  - **se a central não tiver como assinar**, a assinatura fica a cargo de uma **Edge Function** com a chave em segredo de ambiente;
  - a chave **pública** vai embutida no programa;
  - o caixa só aceita uma licença com assinatura válida e guarda a última no `userData`.

  Assim, ninguém fabrica uma licença editando o arquivo local, e a tolerância sem internet usa a última licença verdadeira. Quem constrói escolhe a forma de assinar, mas a regra é fixa: **licença sem assinatura válida não vale**.
- **O que a licença diz:**
  - `lojaId`, `nomeLoja`, `plano`;
  - `situacao`: `teste`, `ativa`, `vencida`, `bloqueada` ou `vitalicia`;
  - `validaAte`;
  - `emitidaEm`;
  - os planos para "Meu plano";
  - o WhatsApp de vendas;
  - os pagamentos (data, valor, período).

  O caixa calcula os dias restantes e a tolerância sem internet com `emitidaEm` e o relógio. Se o relógio do computador voltar para antes de `emitidaEm`, o caixa trata como sem conferência e precisa de internet.
- **Endereço da central:** a URL e a chave anon da central do dono ficam **embutidas no programa** (`apps/caixa/src/main/central.ts`), porque são públicas por natureza. Um arquivo `central.json` no `userData` pode trocá-las (para testes ou para mudar de projeto).

## Onde guarda
- **Central (Supabase do dono):**
  - `donos(email)`;
  - `planos(id, nome, ordem, preco_mensal, preco_semestral, preco_anual, frase, itens jsonb, mais_escolhido)`;
  - `config(whatsapp_vendas, implementacao jsonb)`;
  - `lojas_clientes(id, nome, plano_id, situacao_manual (null|'bloqueada'|'vitalicia'), teste_ate, pago_ate, codigo_hash, codigo_gerado_em, criado_em, ultimo_contato, versao_app)`;
  - `aparelhos(id, loja_id, token_hash, nome, ativado_em, ultimo_contato)`;
  - `pagamentos(id, loja_id, valor_centavos, periodo, pago_em, ate, observacao)`.

  O RLS dá acesso total só para `auth.email() in (select email from donos)`; anon não lê nada.
- **Caixa:** `<userData>/licenca.json`, com o token criptografado por `safeStorage` e a última licença assinada. **Sem migração do SQLite.**

## Abordagens consideradas
1. **Central própria no Supabase do dono, com licença assinada (a escolhida).** Ela aguenta a revenda, funciona sem internet por um tempo e não é fácil de burlar. O custo é que o dono mantém mais um projeto Supabase grátis e mais um site, o painel.
2. **Código de licença offline gerado pelo dono, sem servidor.** É simples, mas não tem bloqueio remoto nem lista de lojas, e o "pago até" só muda gerando um código novo. Descartada.
3. **Usar o Supabase de cada loja.** A loja controlaria a própria licença, o que derruba a ideia. Descartada.

## Decisões de quem escreveu (a conferir)
- **Tolerância sem internet:** 7 dias.
- **Conferência:** ao abrir o caixa e a cada 6 h.
- **Código de ativação:** vale para quantos caixas a loja tiver. Cada caixa vira um aparelho na lista, e "Gerar novo código" desliga todos.
- **Loja do dono:** "Origem Porções" é criada no painel como **vitalícia**.
- **Bloqueado pelo dono:** tem o mesmo efeito de vencido, e a faixa diz "Sua licença foi bloqueada. Fale com o suporte.", com o botão do WhatsApp.
- **Garçom e cardápio:** não mostram tela de licença. Quando o caixa está bloqueado, recusam o lançamento com "O caixa está com o plano vencido".
- **Desenvolvimento e testes:** com a variável `ORIGEM_SEM_LICENCA=1`, o caixa pula a conferência, só em `!app.isPackaged`.

## Decisões depois da leitura do construtor
- **Quem faz valer o bloqueio:** o próprio caixa, que é quem tem a licença.
  - O `servidor.ts` recusa os lançamentos do garçom e do QR.
  - O `api.ts` recusa abrir caixa, vender e lançar.
  - A loja online recebe o batimento com `aceita_ate = null` e recusa os pedidos puxados com "A loja não pode aceitar pedidos agora".
  - O Supabase da loja não fica sabendo da licença.
  - Custo: quem mexer no programa da própria loja consegue fugir do bloqueio. Isso é aceito: a licença assinada protege contra o uso casual, não contra quem altera o programa.
- **Com o bloqueio ativo:**
  - Não entra item novo em comanda nenhuma, aberta ou não.
  - Receber o pagamento de uma comanda aberta e fechar o caixa continuam liberados.
  - Pedido online que chegar durante o bloqueio é recusado.
- **Lojas que já usam o programa,** como o bar do dono, ao receber esta versão:
  - No primeiro uso sem licença, aparece a faixa amarela "Ative o Origem até DD/MM", com 7 dias de prazo, contados da primeira vez que esta versão abriu. Essa data fica guardada em `licenca.json`.
  - Durante o prazo, tudo funciona.
  - Depois do prazo, só a tela "Ativar o Origem".
  - Uma instalação nova também ganha esse prazo, então nunca existe tranca no primeiro dia.
- **Assinatura:**
  - `ativar_licenca` e `conferir_licenca` são **Edge Functions** do Supabase central, porque o pgsodium está saindo e o pgcrypto não tem Ed25519. Elas leem e gravam com a service role.
  - A lógica (montar e assinar a licença, conferir os prazos) fica num módulo TypeScript puro, testado com Vitest e com o `crypto` do Node. O arquivo Deno só embrulha esse módulo.
  - O par de chaves Ed25519 é gerado pelo dono com `pnpm central:chaves`, um roteiro que escrevemos e que imprime as duas chaves:
    - a privada vai para o segredo da Edge Function;
    - a pública vai para o programa, como constante, ou para o `central.json`.
  - Trocar a chave exige uma versão nova do programa, e isso fica fora desta etapa.
- **Relógio:**
  - O `licenca.json` guarda `ultimoVisto`, o maior horário já visto pelo caixa.
  - Se o relógio estiver mais de 5 minutos antes desse valor, o caixa trata a licença como sem conferência e precisa de internet.
  - A tolerância e os dias restantes usam o maior valor entre agora e `ultimoVisto`.
- **Bloqueio e "Gerar novo código" vistos de um caixa sem internet:**
  - Na central, valem na hora, porque os tokens dos aparelhos são apagados.
  - Um caixa sem internet só fica sabendo na próxima conferência, o que pode levar até 7 dias. Isso é aceito.
- **Pagamentos:**
  - O `pago_ate` fica guardado na loja.
  - "Registrar pagamento" estende o `pago_ate` e grava o pagamento. O valor é livre, digitado pelo dono.
  - Um pagamento não se edita nem se apaga.
  - Para um erro, há "Corrigir pago até", com o motivo obrigatório, que também fica no histórico.
- **Testes:**
  - O SQL da central é testado no PGlite, com `auth.email()` simulado, como na loja online.
  - As Edge Functions, por serem só um embrulho, não têm teste próprio. O módulo de lógica tem.

## Fica para quem constrói
- O jeito exato de assinar a licença, seguindo a regra acima.
- O layout do painel, que segue o tema do Origem e o padrão do resto do programa.
- O passo a passo do dono para criar a central, em `docs/guia-central.md`: criar o projeto Supabase, colar o SQL, criar a conta de dono, gerar o par de chaves e publicar o painel.
