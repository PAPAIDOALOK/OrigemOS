# Design: Caixa + Comandas + Garçom no celular (sistema Origem, parte 2)

Data: 28/11/2026. Parte 1 (estoque + ficha técnica): [2026-11-27-estoque-ficha-tecnica-design.md](2026-11-27-estoque-ficha-tecnica-design.md).
Contexto do projeto: [../PROJETO.md](../PROJETO.md). Decisões da parte 1: [../DECISOES.md](../DECISOES.md).

## Por que

A Origem Porções quer trocar a frente de caixa e as comandas da Saipos por um sistema próprio que **não para quando a internet cai**.
Hoje o programa do caixa só tem estoque, ficha técnica e um "simular venda". Esta parte coloca a venda de verdade:
comandas de mesa e de cartão, o garçom lançando pelo celular, a cozinha recebendo o pedido impresso,
o fechamento da conta com divisão e o **preço de atacado**, que nenhum concorrente tem. Cada venda baixa o estoque da parte 1.

## Decisões do dono (28/11/2026)

- **Garçom lança pelo celular**, da mesa.
- **A internet cai às vezes e o garçom tem que continuar.** Os celulares falam com o PC do caixa pelo Wi-Fi da loja, não pela nuvem.
- **Abordagem A: o PC do caixa é o servidor da loja.** O programa do caixa serve a tela do garçom no Wi-Fi.
  O garçom abre no navegador do celular (endereço ou QR code mostrado no caixa). A nuvem recebe cópia quando a internet volta.
- **Comanda por mesa e por cartão numerado.** Uma comanda pode estar ligada a uma mesa ou não
  (cartão de quem está na sinuca, em pé ou no balcão).
- **Sem taxa de serviço (10%).** O sistema guarda o garçom de cada item, só para relatório.
- **Fechamento com as 4 formas**: dividir igual entre X pessoas; cada um paga o que consumiu; pagamento em partes até zerar
  (com troco no dinheiro); transferir itens e juntar contas entre mesas e cartões.
- **Cozinha recebe impresso**: os itens de cozinha saem na impressora térmica da cozinha. Bebidas não imprimem.
- **Resumo aprovado pelo dono em 28/11/2026**, incluindo as propostas marcadas abaixo como "chamada minha".

## Objetivos

1. **Comandas**: abrir (mesa ou cartão), lançar itens com as escolhas da ficha (copão), ver, transferir, juntar, cancelar item, fechar.
2. **Garçom no celular**: entra com PIN, vê o mapa de mesas e os cartões abertos, lança itens com a busca da parte 1 e vê a comanda.
3. **Cozinha**: cada lançamento com itens de cozinha imprime um pedido na impressora da cozinha.
4. **Caixa (PDV)**: abrir caixa com troco, venda de balcão sem comanda, receber pagamentos, sangria e suprimento, fechar caixa com conferência.
5. **Fechamento de conta**: as 4 formas de divisão, várias formas de pagamento na mesma conta, troco.
6. **Preço de atacado**: o preço unitário cai pela quantidade do mesmo produto na comanda.
7. **Estoque**: todo item lançado baixa o estoque pela ficha (regras da parte 1); item cancelado devolve.
8. **Sem internet**: tudo funciona só com o Wi-Fi da loja. Com internet, os dados vão para a nuvem sem perder nem duplicar.

## Fora desta parte (vem depois)

- Delivery, cardápio do cliente e pedido por QR code (módulo 1).
- **Fiado** (parte 3). Aqui só fica o lugar da forma de pagamento "fiado" no modelo, desligada na tela.
- **Taxas de maquininha e faturamento real** (parte 4). Aqui a forma de pagamento já é guardada em cada pagamento.
- Relatórios e dashboards, além do fechamento do caixa do dia.
- Nota fiscal, iFood, app nativo do garçom, tela de cozinha (KDS).

## O que seria um fracasso

- **Um item lançado pelo garçom sumir ou aparecer duas vezes**, por queda de Wi-Fi, toque duplo ou celular travado.
- **Cobrar errado**: atacado calculado errado, item de uma mesa cobrado em outra, troco errado.
- **A cozinha não receber o pedido**, ou receber em dobro, sem ninguém perceber.
- **Lançar pelo celular ser mais lento que anotar no papel.** Lançar um copão tem que levar poucos toques.
- **A venda travar por estoque.** Continua valendo a regra da parte 1: estoque pode ficar negativo e o sistema avisa.
- Qualquer celular no Wi-Fi da loja conseguir lançar ou cancelar sem ser um garçom cadastrado.

## Abordagens consideradas

| | Como | Trade-off | Escolha |
|---|---|---|---|
| **A** | **PC do caixa serve a tela do garçom pelo Wi-Fi; banco único no caixa; nuvem como cópia** | Funciona sem internet, uma fonte só da verdade, tempo real entre aparelhos. Se o PC desligar, os celulares param (mas sem o PC já não se cobra nem imprime) | **escolhida pelo dono** |
| B | App Android do garçom falando com o caixa | Igual ao A, com vibração e segundo plano melhores; mais um programa para instalar e atualizar em cada celular | não escolhida |
| C | Celulares falam com a nuvem (Supabase); caixa como reserva | Dois caminhos para cada ação; itens somem ou duplicam na troca; não serve com internet que cai | não escolhida |
| — | Cada celular com banco próprio sincronizando entre si | Mais difícil de acertar, nada que o A não dê | descartada |

## Arquitetura (o que muda em relação à parte 1)

- **Servidor da loja dentro do caixa**: o processo principal do Electron sobe um servidor HTTP + WebSocket na rede local
  (porta fixa configurável). Ele serve a tela do garçom (React, build próprio) e uma API de comandas.
  As regras ficam no `core` e as gravações no `db` (SQLite do caixa), as mesmas que a tela do caixa usa.
- **Tempo real**: toda alteração numa comanda é avisada por WebSocket a todas as telas abertas (caixa e celulares).
- **Celular sem conexão por instantes**: cada lançamento tem id gerado no celular (UUID). O celular guarda o lançamento
  e reenvia até o caixa confirmar. Reenviar o mesmo id não duplica. A tela mostra claramente "enviando…" e "sem conexão".
- **Acesso**: cada garçom tem nome e PIN. Um celular novo só entra depois de ser **aprovado uma vez no caixa**
  (aparece "novo aparelho pedindo acesso"). *(chamada minha)*
- **Impressão**: o caixa imprime direto nas impressoras térmicas (ESC/POS) da cozinha e do caixa.
  Cada categoria de produto é marcada como "imprime na cozinha" ou não. *(chamada minha)*
  **A loja ainda não tem as impressoras (dono, 28/11/2026).** O programa aceita os dois tipos, escolhidos no cadastro de impressoras:
  **rede** (TCP porta 9100, o recomendado na compra) e **USB/Windows** (pela impressora instalada no Windows).
  Largura do papel configurável (58 ou 80 mm, padrão 80). Gaveta de dinheiro opcional, aberta pelo comando ESC/POS da impressora do caixa.
  Detectar "sem papel/desligada" é obrigatório só na impressora de rede; na USB vale o erro que o Windows devolver.
  Sem impressora cadastrada, os pedidos da cozinha aparecem numa lista na tela do caixa, para a loja funcionar antes da compra.
- **Nuvem**: comandas fechadas, pagamentos e sessões de caixa vão para o Supabase pelo mesmo esquema da parte 1
  (registros com id do aparelho, reenviar não duplica). A loja funciona sem o Supabase configurado.
- **Várias lojas**: toda tabela nova tem `loja_id`, como na parte 1.

## Regras

### Comanda

- Comanda tem: número (cartão) **ou** mesa, ou os dois (cartão que sentou numa mesa); estado `aberta` | `fechada` | `cancelada`;
  quem abriu e quando.
- **Mesa**: cadastro simples de mesas (número e nome opcional). Uma mesa pode ter mais de uma comanda aberta
  (ex.: dois cartões na mesma mesa). O mapa mostra a mesa como ocupada se tiver alguma comanda aberta.
- **Cartão**: número digitado. Não pode haver duas comandas abertas com o mesmo número.
- **Item da comanda**: produto, quantidade, escolhas da ficha, acréscimos, observação livre ("sem cebola"),
  garçom que lançou, data e hora, se já foi impresso na cozinha, e se foi cancelado (com motivo e por quem).
- Grupos de escolha obrigatórios precisam ser escolhidos para o item ser lançado (regra da parte 1).

### Estoque

- O item **baixa o estoque quando é lançado**, não quando a conta fecha, porque é quando o produto é feito e servido. *(chamada minha)*
- Item cancelado gera os movimentos contrários aos da baixa, com a mesma referência do item. O saldo volta ao que era.
- Transferir ou juntar não mexe no estoque: só muda a comanda do item.

### Preço de atacado

- O produto tem faixas de preço por quantidade (campo `faixasPreco` da parte 1, ainda vazio nos 804 produtos;
  esta parte cria a tela para preencher).
- O preço unitário de um produto na comanda é o da maior faixa atingida pela **soma das quantidades daquele produto
  em toda a comanda**, contando itens lançados em momentos diferentes. Ex.: 2 + 4 latas lançadas em vezes diferentes = 6 latas a R$ 4,50 cada.
- Os acréscimos das escolhas somam por unidade, por cima do preço da faixa.
- O preço é recalculado a cada lançamento, cancelamento, transferência ou junção, e fica congelado quando a conta fecha.
- Itens cancelados não contam para a faixa.
- **Unidades já pagas congelam o preço que pagaram.** *(chamada minha)* A faixa continua sendo decidida pela soma de todas as unidades
  não canceladas do produto na comanda (pagas ou não), mas só as unidades **ainda não pagas** são recalculadas.
  Ex.: pagaram 2 latas a R$ 5,00; depois lançam mais 4; as 4 novas saem a R$ 4,50 e as 2 pagas ficam como foram. Ninguém recebe crédito
  nem é cobrado de novo por unidade já paga.

### Fechamento da conta

- A conta mostra os itens, o total e o que falta pagar. Pode-se imprimir a **conferência** na impressora do caixa antes de pagar.
- **Pagamento em partes**: cada pagamento tem forma (dinheiro, Pix, débito, crédito) e valor. O valor pode ser menor que o restante.
  No dinheiro, o caixa informa o recebido e o sistema mostra o troco. A conta fecha quando o restante chega a zero.
- **Dividir igual**: o caixa informa X pessoas e o sistema mostra o valor de cada parte; cada parte é um pagamento.
  Centavos que sobram vão na última parte.
- **Cada um paga o que consumiu**: o caixa marca itens (ou parte da quantidade de um item) e recebe só aqueles.
  Os itens pagos ficam marcados como pagos. *(chamada minha: o desconto de atacado de um produto é repartido
  proporcionalmente entre as unidades, para que pagar por item nunca dê mais que o total da comanda.)*
- **Transferir itens**: move itens (ou parte da quantidade) para outra comanda aberta. **Juntar contas**: move todos os itens
  e fecha a comanda de origem sem pagamento. Itens já pagos não se transferem.
- Só o caixa recebe e fecha conta. O garçom lança, vê e pede a conferência. *(chamada minha)*

### Caixa (sessão)

- **Abrir caixa** com o valor de troco inicial. Sem caixa aberto não se recebe pagamento; o garçom continua lançando.
- **Sangria** (retirada) e **suprimento** (entrada de dinheiro), com motivo.
- **Fechar caixa**: o sistema mostra o esperado por forma de pagamento; a pessoa informa o contado do dinheiro e
  o sistema mostra a diferença. Comandas abertas passam para o próximo caixa, não impedem o fechamento. *(chamada minha)*
- **Venda de balcão**: venda direta sem comanda, com pagamento na hora. Por dentro é uma comanda que abre e fecha na mesma tela. *(chamada minha)*

### Cozinha

- Ao lançar, os itens de categorias "imprime na cozinha" saem num pedido impresso com: mesa e/ou cartão, garçom, hora,
  itens, escolhas e observações.
- Item cancelado depois de impresso imprime um aviso de cancelamento na cozinha.
- Se a impressora falhar (sem papel, desligada), o caixa mostra o alerta e o pedido fica numa fila para reimprimir.
  O lançamento não é perdido nem bloqueado.

### Cancelamento e correções *(chamadas minhas)*

- Cancelar item exige motivo. Cancelar item **já impresso na cozinha** exige também o PIN de um gerente, no celular e no PC.
- Item já pago não se cancela direto: primeiro estorna-se o pagamento.
- **Estornar pagamento** (forma ou valor errados): só com a comanda aberta, com motivo. Não apaga nada: grava um pagamento de estorno
  com valor negativo apontando para o original. O caixa da sessão desconta o estorno nos totais.
- **Reabrir comanda fechada**: só gerente, com motivo, e só enquanto a sessão de caixa em que ela fechou estiver aberta.
  Depois de fechado o caixa, a correção vira estorno na sessão atual.
- **Cancelar comanda inteira**: só gerente, com motivo, e só sem pagamentos válidos (estornados primeiro). Cancela todos os itens
  (devolvendo o estoque).
- Comandas, itens e pagamentos nunca são apagados nem editados na nuvem: toda correção é um registro novo (como os movimentos da parte 1).

### Quem faz o quê *(chamadas minhas)*

- **No PC do caixa**, o operador entra com PIN ao abrir o caixa. Sessão de caixa, sangrias, suprimentos, pagamentos e itens lançados no PC
  registram esse operador. Na venda de balcão, o "garçom" é o operador. Trocar de operador = digitar outro PIN.
- **Garçom no celular** pode: abrir comanda, lançar, ver, pedir conferência, cancelar item ainda não impresso (com motivo),
  cancelar item impresso (com PIN de gerente), transferir itens e mudar a comanda de mesa. Não pode: receber, estornar, reabrir nem fechar.
- **Gerente** é um garçom/operador marcado como gerente; o PIN dele libera as ações acima.

## Telas desta parte

**No caixa (PC):**
1. **Mapa de mesas + cartões abertos**, com total e tempo de cada comanda.
2. **Comanda**: lançar (busca da parte 1 + escolhas), cancelar, transferir, juntar, imprimir conferência.
3. **Fechamento**: pagamentos em partes, dividir igual, pagar por itens, troco.
4. **Venda de balcão**.
5. **Caixa**: abrir, sangria/suprimento, fechar com conferência.
6. **Cadastros**: mesas, garçons (nome, PIN, gerente sim/não), aparelhos aprovados, impressoras, categorias que imprimem na cozinha,
   faixas de atacado dos produtos.

**No celular do garçom:**
1. Entrar com PIN.
2. Mapa de mesas e cartões; abrir comanda por mesa ou número de cartão.
3. Lançar item: busca, escolhas do copão em poucos toques, quantidade, observação.
4. Ver a comanda e pedir conferência.
5. Cancelar item, transferir itens e mudar a comanda de mesa (regras em "Quem faz o quê").

## O que fica para o construtor

Layout das telas, nomes internos, bibliotecas (servidor HTTP/WebSocket, impressão ESC/POS), porta, como o celular descobre o caixa
(QR code com o endereço é o mínimo), formato da fila de impressão, estrutura das novas migrações SQLite e Supabase,
e divisão em tarefas — desde que sigam as regras acima e as da parte 1.

## Chamadas minhas (o dono pode mudar)

- Baixa de estoque no lançamento do item, devolução no cancelamento.
- Atacado pela soma do produto na comanda inteira; acréscimos por cima; desconto repartido ao pagar por item.
- Só o caixa recebe e fecha; garçom lança e pede conferência.
- Celular novo precisa ser aprovado no caixa; garçom entra com PIN.
- Cancelar item impresso exige PIN de gerente.
- Unidades pagas congelam o preço; só as não pagas seguem a faixa de atacado.
- Correções por estorno (pagamento negativo), reabrir só com gerente e com o caixa ainda aberto; nada é apagado.
- Operador do PC entra com PIN; garçom no celular pode cancelar (gerente se impresso), transferir e mudar de mesa, mas não recebe.
- Impressoras de rede e USB aceitas; sem impressora, pedidos da cozinha numa lista na tela.
- Categoria decide se imprime na cozinha.
- Venda de balcão é uma comanda que abre e fecha na hora.
- Comandas abertas passam de um caixa para o próximo.
- Formas de pagamento: dinheiro, Pix, débito, crédito; "fiado" reservado para a parte 3.
