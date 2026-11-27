# Projeto: sistema próprio da Origem Porções

Objetivo: um sistema semelhante a Saipos, InstaDelivery e Brendi, e melhor que eles,
para a Origem Porções (São Vicente, SP). A busca de cardápio (`busca.js`) é a primeira peça pronta.
Análise técnica dos concorrentes: [EVIDENCIAS.md](EVIDENCIAS.md).

## O que a Origem usa hoje (visto em 27/11/2026)

**Saipos** — https://origemporcoes.saipos.com/home
- Endereço na Rua José Bonifácio, 64; abre às 16:00; entrega e retirada com cálculo de taxa por endereço.
- Categorias: Lanche, Porções, Molhos, Bebidas, Tabacaria, Gelo, Doces (cerca de 200 itens, a maioria bebidas).
- Porções cadastradas como itens separados por tamanho: "Batata Frita (500g)" e "Batata Frita (1kg)".
  Melhor: um item com opções de tamanho e preço por tamanho.

**InstaDelivery** — https://instadelivery.com.br/origem
- Pedido mínimo de R$ 25,00, nota 5.0, **7% de cashback**, botão de WhatsApp.
- Seções: Porções, Drinks e Coquetéis, Bebidas Alcoólicas, Bebidas, Mercadinho, Molhos, Doses.
- "Mais pedidos" no topo, preço promocional riscado, itens marcados **+18**.
- A loja física tem mesa de sinuca, máquinas de brinquedo, chopp, vinhos e tabacaria/head shop.

## Módulos pedidos

1. **Cardápio digital e delivery**: busca (pronta), tamanhos/variações, +18, cashback, mais pedidos, pedido mínimo.
2. **Comandas**: mesa/balcão, abrir, lançar itens, fechar e dividir conta. O Brendi já tem comanda por QR code e app do garçom.
3. **Fiado**: conta a prazo por cliente, com limite, saldo, histórico e baixa de pagamentos.
4. **Taxas de maquininha**: cadastrar taxa por bandeira, débito, crédito à vista/parcelado e Pix,
   e descontar do valor bruto de cada venda.
5. **Faturamento real**: bruto − taxas de maquininha − taxas de app/entrega − descontos/cashback
   (e, depois, custo dos produtos) = ganho real por dia e por período.
6. "Outras coisas" de gestão: a definir com o dono.

## Painel da Saipos que o dono usa hoje (prints de 27/11/2026)

O dono quer todas estas funções no nosso programa:

- **Pedidos (kanban)**: abas Delivery, Balcão e Atendimento por ficha. Colunas: Cozinha, Aguardando entrega,
  Saiu para entrega, Entregue. Também tem venda de balcão sem cliente, busca de cliente por telefone ou nome,
  roteirizar entrega, abrir frente de caixa, tempo de entrega e de retirada e modo leitor de status.
- **Cadastro de clientes com saldo (o fiado)**: qtd. de pedidos, valor consumido, ticket médio, última compra,
  saldo financeiro total e do período, filtro "apenas saldos negativos", exportar para Excel.
- **Financeiro**: acerto de entregadores e de garçons, categorias financeiras, conciliação bancária, contas bancárias,
  fluxo de caixa, formas e métodos de pagamento, fornecedores, frentes de caixa, lançamentos financeiros.
- **Relatórios**: cupons, desempenho por atendente e por garçom, DRE, faturamento por dia, itens consumidos e vendidos,
  tempo de produção e por status, vendas por área de entrega, por forma de pagamento e por período.
- **Dashboards**: acompanhamento de vendas (também multilojas), canais, faturamento, vendas por data e hora.
- **Estoque**: ficha técnica, ingredientes e insumos, grupos de ingrediente, contagem, posição e histórico,
  movimentação, notas de entrada, ordem de compra, lista de compras, CMV real, análise e simulação de CMV.
- **Opções da loja**: áreas de entrega, canais de venda e integrações (iFood), comandas, mesas, garçons, entregadores,
  turnos, usuários e permissões, modelos de impressão, motivos de cancelamento, status da venda, dados fiscais
  e inutilização de notas fiscais.

## Inovações só nossas

1. **Preço por quantidade (atacado)**: o preço unitário cai conforme a quantidade. Ex.: 1 lata a R$ 5,00, 6 latas a R$ 4,50 cada.
2. **Baixa automática do copão**: o copão é uma receita com escolhas
   (copo + dose de álcool + dose de energético **ou** lata + gelo de sabor). Cada venda baixa do estoque
   exatamente o que foi escolhido.
3. **Dose com garrafa aberta**: uma dose de 51 baixa os ml da garrafa aberta. Se não há garrafa aberta, abre uma
   fechada e baixa a dose dela. Quando a aberta acaba, a garrafa vazia sai do estoque. *(Interpretação a confirmar.)*

## Diferenciais já confirmados contra os concorrentes

- Busca: ignora acentos (o Brendi não ignora), aceita palavras em qualquer ordem, ordena por relevância,
  sugere correção e procura por código no PDV. Nenhum dos quatro faz isso tudo.
- Nenhum dos cardápios públicos mostra fiado nem taxa de maquininha; isso fica nos painéis do lojista,
  que não foram analisados.
