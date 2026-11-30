# Casca igual ao 360giro (Parte A) — design (30/11/2026)

## Por quê
O dono olhou o programa e viu que **a navegação, os menus e o estilo** estão diferentes dos prints. Ele pediu: "tenta clonar ao máximo parecido". Esta é a **Parte A**, a base que vale para todas as telas: menu lateral, barra do topo e navegação por páginas com voltar. Depois vêm a Parte B (Estoque como o 360giro) e a Parte C (Caixa com o PDV em tela cheia).

Prints de referência (pasta `Desktop/programa origem cardapio/`): `loja.360giro.com.br_dashboard.png`, `Estoque.PNG`, `clientes.PNG`, `loja.360giro.com.br_inventory_novo.png`, `loja.360giro.com.br_caixa.png` e `loja.360giro.com.br_suppliers.png`.

O que **não muda**: a marca Origem e a paleta preto/branco/amarelo/vermelho. O item ativo do menu e os botões principais continuam amarelos com texto preto, no lugar do rosa do 360giro.

## Abordagens consideradas
1. **Escolhida: refazer a casca do app e manter as telas.**
   - O menu, o topo e a navegação mudam num lugar só (`App.tsx`, `estilo.css`).
   - As telas internas param de desenhar o próprio "‹" e passam a avisar o topo do título e do voltar.
   - É rápido e todas as telas ganham o mesmo comportamento.
2. **Trocar para rotas de verdade** (um roteador com URL por página). É mais parecido por dentro, mas no Electron não há barra de endereço, e isso mexeria em todas as telas sem ganho visível. Fica descartado.
3. **Copiar só o visual** (cores e espaçamentos) e manter as abas. Isso não atende o pedido, porque o dono reclamou justamente do jeito de navegar.

## Desenho

### 1. Menu lateral (igual ao print)
- **Logo** no alto.
- **Lista rolável, nesta ordem**, cada item com ícone num quadrado, o nome e, embaixo, a situação em letra pequena quando houver:
  `Dashboard` (os números de hoje) · `Caixa` (aberto desde HH:MM / fechado) · `Chat` · `Pedidos & Delivery` · `Minha loja` · `Estoque` (tudo acima do mínimo / N abaixo do mínimo) · `Promoções` · `Clientes` (em dia / N devendo) · `Fornecedores` (nada a pagar / R$ X a pagar) · `Equipe` · `Financeiro` · `Cupom/Nota fiscal` · `Relatórios`.
- **Fixos embaixo**, separados por uma linha: `Administração` · `Ajuda e tutorial` · `Suporte ao vivo` (fale com a equipe).
- Botão redondo **"‹"** na borda do menu, que recolhe o menu para só os ícones e volta com "›". A escolha fica guardada.
- **Sai o grupo "Em breve".** Módulo que ainda não existe aparece no menu igual aos outros. Ao clicar, abre a página **Em construção**: ícone, nome do módulo e o texto `Este módulo está sendo construído. Em breve ele aparece aqui.`
- **Ligação de cada item:**
  - Caixa: as telas de hoje (Caixa, Balcão, Comandas, Cozinha), até a Parte C.
  - Estoque: as telas de hoje, até a Parte B.
  - Clientes e Fornecedores: os módulos prontos.
  - **Equipe**: a parte de pessoas e PIN da tela "Equipe e loja" de hoje.
  - **Administração**: o resto dessa tela (mesas, aparelhos, impressoras, categorias da cozinha, atacado para todos).
  - Os demais itens: **Em construção**. Dashboard vira o painel do dono numa parte futura.

### 2. Barra do topo (igual ao print)
- **À esquerda:** o botão **"‹"** (voltar) e o **título da página**. O título é o nome do módulo ou da subpágina aberta, por exemplo `Nova compra sem nota`, `Lançar nota` ou `Novo cliente`.
  - O "‹" volta para a página anterior: primeiro a subpágina dentro do módulo, depois o módulo anterior.
  - Na primeira página aberta o "‹" fica escondido.
- **À direita, na ordem do print:**
  - **Selo de sincronização**, no lugar do "Plano trial", com o mesmo formato de pílula com contorno amarelo e o texto de hoje (`Sincronização: ok às HH:MM`, erro em vermelho).
  - Botão de **tela cheia**, que liga e desliga.
  - Botão de **tema** claro/escuro.
  - **Sino**. Ainda não há avisos, então ele mostra `Sem notificações` ao clicar.
  - **Avatar** com as iniciais e o **nome do operador**. Ao clicar, abre um menu com `Trocar operador`.
- Some o texto "Operador:" e o botão solto "Trocar operador".

### 3. Navegação por páginas
- Cada módulo abre na sua página principal.
- As telas que hoje desenham o próprio "‹" dentro do conteúdo passam a usar o topo: Clientes (novo/editar/perfil), Fornecedores (perfil) e Compras (compra sem nota, lançar nota, conferência).
  - Elas avisam o topo, com o título da subpágina e o que fazer ao voltar.
  - O "‹" de dentro do conteúdo some.
- As abas de Caixa e Estoque continuam por enquanto, iguais às pílulas do print `Estoque.PNG`. Elas mudam nas Partes B e C.

### 4. Estilo
- Tamanhos e espaçamentos copiados dos prints: menu de 232 px, itens com 48 px de altura e cantos arredondados, topo de 56 px, títulos em peso 800.
- Cores só pelas variáveis do tema, nunca fixas no código.

## Fica para quem vai construir
- Como guardar a pilha de páginas (contexto React simples).
- Os ícones novos (Dashboard, Chat, Cupom/Nota fiscal, Administração, Ajuda, Suporte, tela cheia, sino), em traço simples como os de hoje.

## Fora da Parte A
- Reorganizar o Estoque e a página "Cadastrar / Lançar produto" (Parte B).
- A tela "Acessar caixa" e o PDV em tela cheia com F1–F11 (Parte C).
- O Dashboard de verdade.
