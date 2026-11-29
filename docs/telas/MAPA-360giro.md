# Mapa de telas — o que o dono quer (prints do 360giro) × o que o origem tem

Fonte: `Desktop/programa origem cardapio/` (99 prints, 29/11/2026). Estudo anterior: `docs/pesquisa/360giro.md`.
A marca fica **Origem**: copiamos o layout, os campos e o jeito de usar, nunca o logotipo ou o nome.

**Cara geral:** fundo escuro, menu lateral com um cartão por módulo (nome + situação em letra pequena, ex.:
"Caixa · aberto desde 11:00", "Estoque · tudo acima do mínimo"), barra de cima com título, tema claro/escuro,
avisos e o nome de quem está usando. Destaque rosa. Abas em "pílula" no topo de cada módulo.

| # | Módulo (prints) | Origem hoje | Falta |
|---|---|---|---|
| 1 | **Visual geral** (menu lateral, barra de cima, tema) | telas simples sem menu lateral | casca nova no programa do caixa e no painel |
| 2 | **Dashboard** (`dashboard*`) — total, transações, ticket, vs. período anterior, hoje; vendas por canal; vendas por dia; "Precisa de você" | painel do dono (hoje, por hora, comandas, estoque baixo) | escolher período, comparação, por canal, "Precisa de você" |
| 3 | **Caixa / PDV** (`painel caixa`, `caixa_vender=1*`, `abertura e fechamento caixa`) — busca/bipe, carrinho, atalhos F1–F11, Pedidos, Orçamentos, Consignado, Mesas; reforço, sangria, pausar, fechar | balcão, comandas, mesas, abrir/fechar, sangria, suprimento, fechamento | atalhos de teclado, orçamento, consignado, pausar, visual |
| 4 | **Promoções** (`promocoes*`) — combos e kits, leve N por X, preço promocional, imagens por IA | motor de preço pronto (branch `feat/precos-promocoes`) | as telas de cadastro; imagens por IA |
| 5 | **Estoque** (`Estoque`, `estoque *`, `inventory_*`) — produtos, insumos, fabricação própria, balança, precisa de atenção, trocas e devoluções, métricas, histórico, notas de entrada, compras sem nota, cadastrar do catálogo/manual, contagem, etiquetas | insumos, entrada, perda, contagem, posição, ficha técnica, importar | fabricação própria, balança, trocas, métricas, notas/compras, catálogo, etiquetas, visual em cartões |
| 6 | **Clientes** (`clientes`, `clientes_novo*`) | — | cadastro, fiado/contas a receber, aniversários |
| 7 | **Fornecedores** (`suppliers*`) | — | cadastro, ligado às compras |
| 8 | **Equipe** (`equipe`, `employees_*`) — usuários, cargos com permissões, tipos caixa/garçom/interno | pessoas com PIN e "gerente" | cargos e permissões por tela |
| 9 | **Financeiro** (`financeiro`, `finance_lancar-custo*`) — lançamentos, a receber, a pagar, pagos, recorrentes, CMV, lucro | — | tudo; taxas de maquininha entram aqui |
| 10 | **Pedidos & Delivery** (`pedidos e delivery*`) — fila novos/preparo/entrega/concluídos, lista ou colunas | — | tudo (depende da loja online) |
| 11 | **Minha loja** (`Minha Loja`, `products_aba=*`, `loja-online_taxa-e-area`) — QR do balcão, categorias, galeria, loja online, taxa e área de entrega | — | cardápio online e QR |
| 12 | **Chat** (`chat*`) — WhatsApp | — | conexão com WhatsApp |
| 13 | **Relatórios** (`relatorios`, `reports`) | resumo do caixa | relatórios por período |
| 14 | **Cupom / Nota fiscal** (`cupom nota fiscal`, `nota-fiscal*`) | impressão de conferência | NFC-e (precisa certificado digital e SEFAZ) |
| 15 | **Administração e extras** (`admin_*`, `notifications*`, `importar`, `marketplace`, `meu-plano`, `tutorial`, `atualizacao`) | importar cardápio | auditoria, notificações, tema; plano/marketplace não se aplicam (sistema próprio) |

## Ordem sugerida

1. **Visual geral** — a "cara" de tudo; cada tela que vier depois já nasce nela.
2. **Promoções** — o motor já está pronto, faltam só as telas.
3. **Clientes + fiado** e **Financeiro** (com taxas de maquininha).
4. **Estoque completo** (fornecedores, compras, catálogo, etiquetas, métricas).
5. **Minha loja + Pedidos & Delivery** (cardápio online).
6. **Equipe com cargos**, **Relatórios**, **Dashboard completo**.
7. **Chat (WhatsApp)** e **Nota fiscal** por último (dependem de serviços de fora).
