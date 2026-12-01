# Caixa e PDV iguais ao 360giro (Parte C) — design (01/12/2026)

## Por quê
É a última parte de "clonar ao máximo parecido". No 360giro, o item **Caixa** do menu mostra uma tela de boas-vindas com **Acessar caixa**, e esse botão abre o **PDV em tela cheia**. O PDV tem topo próprio, a área de venda, o carrinho à direita e os atalhos **F1–F11** no rodapé. No Origem de hoje, o Caixa é um conjunto de abas (Caixa, Balcão, Comandas e Cozinha) dentro da casca.

Prints usados como modelo (pasta `Desktop/programa origem cardapio/`):
- `loja.360giro.com.br_caixa.png` (boas-vindas);
- `loja.360giro.com.br_caixa_vender=1.png` e `painel caixa.PNG` (PDV vazio);
- `..._vender=1 (1).png` (devolução ou troca), `(2)` (número do cupom), `(3)` (troca: qual foi a venda) e `(4)` (Pedidos);
- `abertura e fechamento caixa.PNG` (janela Caixa aberto).

Muda só a marca, a paleta (amarelo no lugar do rosa) e o que o bar precisa.

## Regras que não mudam
- Venda de balcão, comandas e mesas, pagamento, fiado, desconto, atacado, sangria, suprimento e fechamento continuam com as mesmas regras e APIs.
- Muda só **onde** cada coisa aparece.
- O celular do garçom não muda.

## Desenho

### 1. Página Caixa (dentro da casca, igual ao print `caixa.png`)
- No centro: o logo Origem grande e a saudação `Bom dia, <primeiro nome>!` (`Boa tarde` a partir das 12h, `Boa noite` a partir das 18h).
- **Caixa aberto:**
  - o selo verde `Seu caixa está aberto há <XhYY> · R$ <dinheiro esperado> na gaveta`;
  - o botão amarelo `Acessar caixa →`.
- **Caixa fechado:**
  - o selo `Caixa fechado`, o campo `Troco inicial (R$)` e o botão `Abrir caixa`;
  - depois de aberto, o botão vira `Acessar caixa`.
- Sem operador, pede o PIN como hoje.

### 2. PDV em tela cheia (`Acessar caixa`)
O menu lateral e o topo da casca **somem**: o PDV ocupa a janela toda, como no print.

**Topo do PDV:**
- à esquerda, o logo;
- no centro, `<Operador> · <Dia da semana, D De Mês> · HH:MM:SS` (o relógio anda);
- à direita, nesta ordem:
  - o selo `Tudo sincronizado` (ou o erro em vermelho);
  - o ícone de ajustes, que abre Administração e sai do PDV;
  - o tema;
  - o botão `Caixa`, que abre a janela Caixa aberto;
  - a tela cheia;
  - o botão amarelo quadrado **sair do PDV**, que volta para a página Caixa.
- A dica `Pressione F11 para tela cheia (recomendado)` aparece uma vez por abertura e some sozinha.

**Coluna da esquerda:**
- A barra de cima tem, nesta ordem:
  - a busca `Buscar produto ou código de barras`;
  - `↶` (devolução e troca);
  - o botão **Bipe/Catálogo**, que alterna o modo; o ativo fica destacado;
  - `Pedidos`, `Orçamentos`, `Consignado` e `Mesas`.
- **Modo Bipe** (padrão): mostra o logo e `Bipe um produto para adicionar ao carrinho`. Digitar ou bipar o código e dar Enter adiciona o produto. Um código desconhecido mostra `Produto não encontrado`.
- **Modo Catálogo**: grade de produtos por categoria, que é a mesma escolha de produto de hoje (`LancarItem`), com as opções da ficha. Tocar adiciona ao carrinho.
- **Mesas**, **Pedidos**, **Orçamentos** e **Consignado** trocam a área da esquerda por uma faixa amarela `‹ Voltar ao caixa  Esc` com o título e o subtítulo, e embaixo o conteúdo:
  - Mesas: o mapa de mesas e comandas de hoje (a tela Comandas inteira, com detalhe, lançar e fechar);
  - Pedidos: a fila da cozinha de hoje, com o título `Pedidos` e o subtítulo `Fila da cozinha · atualiza sozinho`. O quadro Novos/Em preparo/Em entrega/Finalizados do print vem com o módulo Pedidos & Delivery; até lá esta é a fila;
  - Orçamentos e Consignado: Em construção.

**Coluna da direita, o Carrinho (a venda de balcão de hoje):**
- O título `Carrinho`, a contagem `N itens` e o selo de atacado: `Atacado até 17h` em verde quando vale, ou `Varejo · atacado volta às 8h` em amarelo fora do horário, igual ao print, com o horário da configuração.
- Os itens: nome, quantidade, preço e o botão de cancelar item, que pede motivo e PIN como hoje.
- Vazio: `Selecione produtos para adicionar à venda.`
- No rodapé, `TOTAL` e o valor grande.
- `F4 Finalizar` abre o fechamento da venda de hoje (formas de pagamento, fiado, desconto, "Para quem fica a conta?") numa janela por cima do PDV.
- Ao terminar, o carrinho começa vazio para a próxima venda.

**Rodapé de atalhos** (duas linhas, como no print):
- `F1` Ajuda: abre uma janela com a lista de atalhos;
- `F2` Catálogo/Bipe;
- `F3` Buscar: põe o cursor na busca;
- `F4` Finalizar;
- `Shift+F4` Orçamento: Em construção;
- `F6` Consultar preço: janela com busca que mostra o preço, a faixa de atacado e a promoção do produto, sem adicionar nada;
- `F7` Cancelar venda: com o carrinho cheio, pede motivo e PIN de gerente, como cancelar a comanda hoje;
- `F8` Contas a receber: janela com os clientes que devem (nome e valor); tocar sai do PDV e abre o perfil do cliente;
- `*` Mudar quantidade: muda a quantidade do último item do carrinho;
- `F9` Devolução e troca: a janela do print, `O cliente voltou com um produto. É devolução ou troca?`, com `Devolução` e `Troca` e as teclas 1 e 2. Cada uma abre a janela do número do cupom do print. Procurar a venda mostra `Em construção`, porque a troca de verdade vem com Trocas e devoluções;
- `F10` Fechar caixa: abre a janela Caixa aberto;
- `F11` Tela cheia.

As teclas funcionam em qualquer lugar do PDV, menos quando o foco está num campo de texto. `Esc` fecha a janela aberta ou volta da faixa (Mesas/Pedidos) para o caixa.

### 3. Janela "Caixa aberto" (igual ao print `abertura e fechamento caixa.PNG`)
- `● Caixa aberto`, `há XhYY • DD/MM/AAAA` e `Operador: <nome>`.
- Quatro números:
  - `VENDAS`: o total das vendas da sessão, fiado incluído;
  - `SALDO`: o dinheiro esperado na gaveta;
  - `ENTRADAS`: suprimentos mais recebimentos de fiado;
  - `SAÍDAS`: sangrias.
- Os botões `Reforço` (é o suprimento de hoje), `Sangria` e `Pausar` (Em construção).
- O botão vermelho `🔒 Fechar o meu caixa` leva ao fechamento de hoje: resumo por forma, dinheiro contado e fechar. Depois de fechar, volta para a página Caixa, já com o caixa fechado.

### 4. O que muda de lugar
| Hoje (abas do Caixa) | Vai para |
|---|---|
| Caixa (resumo, sangria, suprimento, fechar) | Janela "Caixa aberto" do PDV + página Caixa (abrir) |
| QR code do garçom | Administração › Aparelhos (no topo da seção) |
| Balcão | PDV: busca/catálogo + Carrinho + F4 |
| Comandas | PDV › `Mesas` |
| Cozinha (fila de impressão) | PDV › `Pedidos` |
| Aviso de impressão com erro | continua aparecendo no topo, também dentro do PDV |

## Fora da Parte C
- O quadro de pedidos (Novos/Em preparo/Em entrega/Finalizados).
- Orçamentos, Consignado e Pausar.
- A devolução e a troca de verdade.

Esses itens aparecem como **Em construção**.

## Fica para quem vai construir
- Como o App entra e sai do modo tela cheia do PDV (um estado no App que esconde o menu e o topo).
- Reaproveitar `LancarItem`, `ComandaView`, `Fechamento`, `Comandas`, `Cozinha` e `Atacado` sem reescrever a regra de negócio.
