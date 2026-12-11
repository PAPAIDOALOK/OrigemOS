# Novidades

## 0.2 — dezembro de 2026

2609 testes em 179 arquivos (antes: 1841).

### Loja online na internet
- **Site do cliente** num endereço grátis do Cloudflare Pages:
  - mostra o cardápio com fotos, promoções, Leve N e esgotados;
  - no topo, "Aberto agora · fecha às HH:MM" ou "Loja fechada agora · abre …".
- **Finalizar pedido:**
  - **Retirar na loja** ou **Receber em casa**;
  - endereço pelo CEP, com pino no mapa;
  - a taxa de entrega sai da faixa de km ou de fixa + por km, dentro do raio;
  - pedido mínimo;
  - pagamento na entrega: Dinheiro com troco, Cartão ou Pix.
- **Acompanhar o pedido** por um link secreto: recebido, em preparo, saiu para entrega ou pronto para retirar, e entregue.
- **Nuvem grátis (Supabase):** a migração `0009_loja_online.sql` cria tabelas que o público não consegue ler. O site só usa 4 funções seguras: ver o cardápio, fazer o pedido, ver o status e contar a visita. Elas aplicam:
  - limites por celular, por loja e por conexão;
  - pedido sem duplicar se a internet cair;
  - limpeza dos dados pessoais depois de 30 dias.
- **No caixa:**
  - publica o cardápio sozinho;
  - puxa os pedidos a cada 10 s, e cada pedido vira uma comanda de **Entrega** ou **Retirada** com a taxa na conta;
  - devolve o status ao site;
  - fecha a loja online junto com o caixa.
- **Via do entregador** na impressora térmica, com endereço, telefone, forma de pagamento e troco.
- **Aba Loja online:**
  - Conectar à nuvem em 4 passos, com as chaves guardadas criptografadas e conferidas para não ficarem trocadas;
  - link, QR e Mandar no WhatsApp;
  - desempenho real: visitas, pedidos, faturamento, ticket, conversão e clientes que voltaram;
  - mais vendidos, de onde vieram e pedidos online;
  - aviso "Atualize o site".
- Guia do dono: `docs/guia-loja-online.md`.

### Minha loja
- **QR:**
  - QR do balcão, com cartaz e QR do Wi-Fi;
  - QR de cada mesa;
  - o cliente pede pelo celular e o pedido cai na cozinha e na conta.
- **Telas:** horário do balcão, desempenho, catálogo do balcão, Categorias, Galeria de fotos, Pedido mínimo e Taxa e área de entrega com mapa.

### Temas e paletas
- **Administração em abas:** Geral, Temas, Auditoria e Segurança.
- **Paletas:**
  - Origem e Bandana Azul;
  - Personalizar com 3 cores, com contraste de leitura garantido;
  - prévia ao vivo.
- **Logos e tela de entrada:**
  - logos claro e escuro;
  - logo em 1 bit no cupom;
  - histórico de logos e tamanho no menu;
  - logo e mensagem na tela de entrada.
- O tema vale no caixa, no garçom (que passou para a paleta), no painel e no cardápio.

### Relatórios
- 13 abas mais DRE, com período por calendário, exportação em CSV e PDF, e taxas da maquininha.

### Pedidos & Delivery e PDV
- Tipos **Entrega** e **Retirada**, com etiqueta Online e caminho de status próprio.
- O PDV já abre com a forma de pagamento prevista do pedido online.

## 0.1

Primeira versão publicada: caixa e PDV, comandas, pedidos e delivery, estoque com ficha técnica, fabricação, balança, promoções, financeiro, clientes e fiado, fornecedores e compras, e o painel do dono.
