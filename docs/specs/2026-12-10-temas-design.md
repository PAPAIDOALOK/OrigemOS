# Temas e paletas (design, 10/12/2026)

O dono pediu os Temas em 29/11 e escolheu fazer agora, em 10/12, depois da Minha loja.

**Escolhas do dono:**
- **"360giro + paletas":** a aba Temas fica igual ao print, com Claro/Escuro/Sistema, Logos (claro, escuro, cupom, prévia no menu) e a aba Login. Ganha também um bloco novo de **Paletas**: as prontas e um Personalizar. O tema vale no caixa, no garçom, no painel e no cardápio do celular. "Gerar tema com IA" fica como "em breve".
- **Paletas prontas:** a **Origem** (a de hoje, que continua sendo o padrão) e a **Bandana Azul**, no clima da seda de bandana azul que ele mandou como referência.

**Fontes:**
- `programa origem cardapio/loja.360giro.com.br_admin_theme.png`: Administração › Temas › Logos.
- Referência de cor da Bandana Azul: a embalagem "Blue Paisley" (azul royal, azul-marinho, azul-gelo e branco, estampa de bandana).

Os textos são literais do print, a paleta padrão é a do Origem e não há print da sub-aba Login.

## Por quê
O dono quer o sistema com a cara dele e, mais adiante, pronto para revender a outras lojas. Cada loja precisa trocar logo e cores sem mexer no código. Hoje a paleta Origem está fixa no CSS e o logo está fixo no `packages/ui`.

## Objetivos
- **Administração em abas, como no print:** Geral (o que já existe hoje: mesas, aparelhos, impressoras, categorias da cozinha, atacado e limite de desconto), **Temas**, e **Auditoria** e **Segurança** como "em breve".
- **Aba Temas**, com o cabeçalho "Temas & Personalização" / "Identidade visual completa do sistema (whitelabel)." e:
  - **Claro | Escuro | Sistema** (o modo padrão da loja);
  - "Gerar tema com IA" desabilitado, marcado "em breve";
  - **Salvar alterações**: nada muda de verdade antes de salvar, só a prévia.
- **Três sub-abas (pílulas):** **Paletas**, **Logos** e **Login**.
- **O tema salvo chega em todo lugar:** caixa, garçom, painel e cardápio do celular.

## Fora desta etapa (anti-objetivos)
- Nenhum nome, foto, assinatura ou logotipo de artista. A paleta se chama "Bandana Azul" e só usa cores.
- Nada de IA: "Gerar tema com IA" e "Criar logo com IA" ficam "em breve".
- A prévia no WhatsApp fica "em breve", porque depende da loja online.
- Fontes, tamanhos de letra e cantos não mudam. Só cores e logos.
- Nada de tema por pessoa da equipe. O tema é da loja.
- Não pode nunca deixar o programa ilegível. Se o tema ficar ilegível mesmo funcionando, é falha.
- Sem migração do banco.

## Sub-aba Paletas (nova, não existe no 360giro)
- **Paletas prontas:** um cartão por paleta, com o nome, 4 bolinhas de cor e um mini menu no modo atual. As duas de fábrica são:
  - **Origem:** exatamente as variáveis de `apps/caixa/src/renderer/src/estilo.css` de hoje, no claro e no escuro. É a paleta padrão.
  - **Bandana Azul:**
    - no escuro: fundo azul-marinho quase preto (≈ `#07112b`), superfícies em marinho (≈ `#0d1b3f` / `#13245a`), destaque azul royal (≈ `#2f5fd0`) com texto branco em cima, e texto de destaque em azul-gelo (≈ `#9cc3ff`);
    - no claro: fundo azul-gelo bem claro (≈ `#eef4fc`), superfícies brancas e destaque royal mais escuro (≈ `#1f4fbf`);
    - o vermelho de alerta continua vermelho.
    - Os valores são ponto de partida: quem constrói ajusta para passar no contraste (abaixo).
- **Personalizar:** o dono escolhe só 3 cores:
  - **Destaque:** botões, menu ativo, abas.
  - **Alerta:** o vermelho de hoje, usado em erros e cancelar.
  - **Tom do fundo:** um matiz aplicado bem fraco às cores neutras, tanto no claro quanto no escuro.

  Todo o resto é calculado a partir dessas três:
  - `--cor-forte`, `--cor-suave`, `--tinta` e `--cor-texto` (preto ou branco, o que contrastar mais);
  - fundo, superfícies e bordas.

  Nasce como "Minha paleta" e só pode existir **uma** paleta personalizada.
- **Contraste garantido:**
  - O texto de destaque (`--tinta`) é clareado (no escuro) ou escurecido (no claro) até ter contraste de pelo menos **4,5:1** com o fundo.
  - `--cor-texto` é o que der mais contraste sobre o destaque.
  - Se o destaque e o alerta ficarem parecidos demais (diferença de matiz menor que 30°), aparece o aviso "Destaque e alerta muito parecidos: os avisos de erro podem passar despercebidos". O aviso não bloqueia.
- **Prévia:** um pedaço do menu com um item ativo, um botão principal, um botão de perigo, um cartão com texto apagado e uma pílula. Aparece no modo claro e no escuro, lado a lado. Ao clicar numa paleta, o programa inteiro muda na hora como prévia. Se sair sem salvar, volta ao salvo.
- **Restaurar Origem:** um botão que volta à paleta Origem (precisa de Salvar alterações).

## Sub-aba Logos (igual ao print)
- **Logos do sistema:**
  - Texto: "Gere os dois logos (claro e escuro) com IA ou envie manualmente." A parte da remoção de fundo sai, porque não há IA.
  - Dois quadros: **Logo (modo claro)** e **Logo (modo escuro)**, cada um com × (volta ao logo Origem) e **Enviar imagem**.
  - Aceita PNG (com transparência) ou JPG de até 2 MB. O próprio programa reduz a imagem a no máximo 600 px de largura.
  - Sem logo enviado, usa o logo Origem de hoje.
  - "Criar logo com IA" fica "em breve".
- **Cupom impresso:**
  - Prévia de um cupom de papel, como no print, com o logo em preto puro.
  - **Tamanho do logo:** de 20% a 100% da largura do papel, padrão 55%, com o texto do print sobre 58 e 80 mm. Tem **Restaurar**.
  - Quadro "Trocou o logo da marca?" com **Subir imagem do cupom** e **Regenerar logo do cupom**. Regenerar transforma o logo claro em preto e branco com pontilhado.
  - O logo do cupom sai na **conferência da conta**, no **comprovante de fiado** e no **comprovante de a receber**. Nunca sai no pedido da cozinha nem no cancelamento.
  - Sem logo de cupom, o papel sai como hoje.
- **Logos que você já usou:** os últimos 12 logos enviados ou gerados. Clicar num deles volta a usá-lo (vale depois de Salvar). Sem nenhum, aparece o texto do print: "Nenhum logo guardado ainda…".
- **Pré-visualização no menu lateral:**
  - Dois cartões, modo claro e modo escuro, com o logo e um pedaço do menu ("OPERAÇÃO", Dashboard, Caixa, Delivery), como no print.
  - **Tamanho do logo** de 50% a 150%, com **Restaurar 100%**, um por modo.
- **Pré-visualização no WhatsApp:** o título e a explicação do print, com um quadro "em breve: quando a loja online estiver no ar".

## Sub-aba Login (sem print)
O que muda é a tela de entrar com PIN (`EntrarOperador` em `App.tsx`) e a tela de entrada do garçom:
- **Logo na entrada:** liga/desliga (padrão ligado). Usa o logo do modo atual.
- **Mensagem de boas-vindas:** até 60 letras. Vazia = nenhuma.
- **Prévia** da tela de entrada com o tema escolhido.

## Claro, Escuro e Sistema
- O botão do Temas escolhe o **modo padrão da loja**. "Sistema" segue o claro ou escuro do Windows (ou do celular).
- O sol/lua do topo continua trocando **só naquele aparelho**, por cima do padrão da loja, como hoje. Ao salvar um novo modo padrão no Temas, as escolhas locais são esquecidas no caixa. Garçom e painel esquecem a deles quando recebem o tema novo.
- O cardápio do celular do cliente usa o modo padrão da loja. Com "Sistema", segue o celular.

## Como o tema chega nos outros apps
- O caixa guarda o tema e o serve pelo servidor da loja (porta 5000):
  - `GET /api/tema` é público: o modo, as cores calculadas do claro e do escuro, os endereços dos logos com versão, o tamanho do logo no menu e o Login. Nunca leva PIN nem nada da loja além disso.
  - Os logos ficam em `/tema/logo-claro.png` e `/tema/logo-escuro.png`, com `?v=` para quebrar o cache.
- **Garçom e painel:** aplicam o tema ao abrir e recebem a troca ao vivo por WebSocket (um aviso `tema`, e o app busca de novo).
- **Cardápio do celular:** aplica ao abrir.
- O tema é aplicado escrevendo as variáveis CSS em `document.documentElement`. As variáveis do `estilo.css` de cada app continuam como reserva, caso o servidor não responda.
- **PDF e cartaz** (`cartaz.ts`, `relatorioPdf.ts`) continuam com a paleta Origem nesta etapa. Usam papel branco, então só a cor de destaque mudaria. Fica anotado no DECISOES.

## Onde guarda (sem migração)
- **Cores, modo, tamanhos e Login:** um evento de configuração da loja, do mesmo jeito da Minha loja (sem comanda, o último vale). Guarda só o que o dono escolheu: qual paleta (`origem`, `bandana` ou `personalizada`), as 3 cores da personalizada, o modo, os tamanhos e o Login. As variáveis calculadas não são guardadas, são refeitas sempre pela mesma função do `core`.
- **Arquivos dos logos:** na pasta de dados do caixa, `marca/`:
  - `logo-claro.png`, `logo-escuro.png` e `cupom.png` (1 bit, largura já no tamanho do papel);
  - `historico/<id>.png` para os logos já usados, no máximo 12 (o mais antigo sai);
  - um evento registra cada troca, para o sync.
- **Arquivos dos logos entre lojas/aparelhos (Supabase):** não vão nesta etapa. Só o evento vai. Num segundo caixa, sem o arquivo, o logo Origem aparece.

## Permissões
- Qualquer operador vê a aba Temas.
- **Salvar alterações** pede o PIN do gerente (`autorGerente`).
- Garçom, painel e cardápio só leem.

## Abordagens consideradas
1. **Variáveis CSS calculadas no `core`, guardadas como escolha (a escolhida).** O programa já usa só variáveis (`--cor`, `--tinta`, `--superficie`…), então trocar o tema é trocar ~35 valores. A mesma função serve os 4 apps e os testes. Custo: um cálculo de cor no `core`.
2. **Guardar o CSS inteiro por paleta.** É mais simples de escrever, mas o Personalizar precisaria guardar ~70 valores, e o contraste não seria garantido. Descartada.
3. **Deixar o dono editar todas as variáveis.** Dá liberdade total, mas é fácil deixar o programa ilegível, o que vai contra um dos anti-objetivos. Descartada.

## Garçom (escolha do dono: "Passar para a paleta")
O `apps/garcom/src/estilo.css` hoje é fixo em branco e verde, sem variáveis e sem modo escuro. Ele passa a usar as mesmas variáveis dos outros apps, com claro e escuro e o sol/lua no topo. Por padrão fica com a paleta Origem, então a cara do garçom muda já nesta etapa. As cores de status das mesas (livre, ocupada, conta pedida…) continuam como estão. Os textos e o lugar de cada coisa não mudam.

## Decisões de quem escreveu (depois da leitura do construtor)
- **Loja sem tema salvo:** cada app continua como hoje. O caixa abre no escuro, e o painel e o cardápio seguem o sistema. Depois que o dono salva um modo, o modo salvo vale em todos os apps.
- **Cores de status fixas:** as cores de status dos mapas e quadros (livre, ocupada, pronto, atrasado) não mudam com a paleta, porque têm significado.
- **Aviso `tema` no WebSocket:** só vai para garçom e painel já autenticados. O cardápio usa só HTTP. `/api/tema` e `/tema/*` são públicos, como `/cardapio/`.
- **Versão do tema:** o tema leva uma versão (o id do evento). O aparelho só esquece a escolha local de sol/lua quando o **modo** mudou em relação à versão anterior.
- **Prévia é só local:** nada é salvo nem enviado aos outros apps antes de "Salvar alterações".
- **Onde o logo aparece:** o `Logo` do `packages/ui` passa a usar o logo do tema, com o Origem de reserva. Hoje ele aparece no menu, no PDV (topo, área de venda e página Caixa), no painel e no cardápio. O cartaz do QR continua com o logo Origem nesta etapa. O tamanho de 50% a 150% vale só para o menu lateral. A tela de PIN do caixa e a entrada do garçom mostram o logo do tema quando "Logo na entrada" está ligado.
- **Imagem no papel é novidade:** o `packages/impressao` ainda não imprime imagem. Entra uma rotina nova de imagem em 1 bit (`GS v 0`) com testes dos bytes.
- **Em outro caixa:** o histórico de logos e os arquivos são só deste caixa. No outro, o histórico fica vazio e o logo é o Origem.
- **Contraste:** todo par de texto sobre fundo (texto, apagado, tinta e cor-texto sobre o destaque) precisa de 4,5:1. As bordas ficam livres. Um teste confere as paletas prontas e uma amostra de cores aleatórias no Personalizar.

## Fica para quem constrói
- O ajuste fino dos valores da Bandana Azul, desde que passe no contraste.
- A fórmula para derivar as cores neutras do "tom do fundo", desde que fique bem fraca (saturação baixa) e passe no contraste.
- O pontilhado do logo do cupom (Floyd–Steinberg ou limiar) e o comando ESC/POS de imagem (`GS v 0`).
- O formato exato do evento e o nome dos comandos.
