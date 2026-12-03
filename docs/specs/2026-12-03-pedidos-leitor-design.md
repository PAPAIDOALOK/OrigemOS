# Pedidos & Delivery + Modo leitor status (design, 03/12/2026)

O dono escolheu em 03/12 que o quadro mostra **só o que vai para a cozinha**.

**Fontes:**
- `programa origem cardapio/pedidos e delivery 1.PNG`, a vista Lista;
- `programa origem cardapio/pedidos e delivery 2.PNG`, a vista Colunas;
- `novas funcoes 1.12.26/Leitor Kanban.PNG` e `Leitor pelo Celular.PNG`, o modal "Modo leitor status".

Os textos são literais dos prints. A paleta é a do Origem.

## Por quê
Hoje a cozinha só recebe o papel, e ninguém sabe em que pé está cada pedido. O quadro mostra cada pedido da cozinha andando de status. O leitor deixa a cozinha avançar o status bipando o papel, sem tocar na tela.

## Modelo (sem tabela nova de pedidos: tudo em eventos)
- **Pedido** = um lançamento (`itens_lancados`, pelo `loteId`) que tem pelo menos um item de categoria da cozinha. No quadro entram só os itens da cozinha desse lançamento.
  - **Número:** o evento `itens_lancados` ganha `numeroPedido?: number`, sequencial por loja.
    - É dado pelo caixa no `executarComando` (o caixa é o único que grava), só quando há item da cozinha.
    - Os eventos antigos não têm número e não entram no quadro.
- **Status:** o evento novo é `pedido_status { loteId, status: 'em_preparo' | 'em_entrega' | 'finalizado' }`, na comanda do pedido. É append-only e sincroniza como os outros eventos.
  - O status atual é o último evento. Sem nenhum evento, o pedido está em `novo`.
  - **Cancelado** é derivado: todos os itens da cozinha do lançamento foram cancelados.
  - Itens transferidos para outra comanda continuam no pedido de origem, porque o pedido é o papel que foi para a cozinha.
- **Tipo de venda**, tirado da comanda:
  - `Mesa`: tem `mesaId`;
  - `Comanda`: aberta por cartão ou por nome;
  - `Balcão`: `balcao`.
- **Caminho por tipo (Configurar):** cada tipo diz se usa `Em preparo` e `Em entrega`. `Finalizado` é sempre o último. O padrão é:
  - Mesa e Comanda: Novo → Em preparo → Em entrega → Finalizado;
  - Balcão: Novo → Em preparo → Finalizado.
  - A configuração mora em `config_loja.fluxo_pedidos`, uma coluna JSON nova. A migração é **SQLite v9** mais a **Supabase `0008_fluxo_pedidos.sql`**, as duas aditivas.
- **Avançar** = ir para o próximo status do caminho do tipo. No último status não faz nada e avisa `Este pedido já está finalizado`.
  - Dá para avançar pelo cartão, pelo detalhe, pelo leitor (Kanban ou celular) ou arrastando entre colunas.
  - Arrastar pode voltar um status, e isso grava um evento com o status de destino.
- **Código de barras no papel da cozinha:** cada papel da cozinha imprime o número do pedido em CODE128 (ESC/POS `GS k`).
  - O conteúdo é o número com 6 dígitos (`000123`). Ruling: só dígitos, para o leitor em modo teclado funcionar em qualquer layout.
  - Também sai o texto `Pedido 123`.
  - A reimpressão sai com o mesmo código.

## Telas
1. **Pedidos & Delivery** (o módulo do menu, que hoje está em construção), igual aos prints:
   - **Cabeçalho:**
     - o título;
     - o resumo ("Nada na fila agora: nenhum pedido esperando aceite, preparo ou entregador." ou a contagem);
     - `ao vivo · N pedidos`;
     - `Recolher resumo`, `Lista` | `Colunas`, `Configurar` e o botão do leitor.
   - **Filtro** `Mostrando:` `Todas` · `Mesa` · `Comanda` · `Balcão`, com a contagem de cada um. O chip `360giro` do print vira `Loja online`, desligado e em construção.
   - **Lista:**
     - abas `Todos` · `Novos` · `Preparo` · `Entrega` · `Concluídos` · `Cancelados`, com contagem;
     - à esquerda, a lista;
     - à direita, o detalhe: mesa ou comanda, hora, itens com escolhas, "sem X", sabores e peso, status, `Avançar` e `Imprimir de novo`;
     - "Escolha um pedido na lista.";
     - vazio: "Nenhum pedido novo agora. Quando chegar, ele entra aqui."
   - **Colunas:** `Novos`, `Em preparo`, `Em entrega` e `Finalizados`, com cartões arrastáveis. Uma coluna vazia mostra "Sem pedidos".
   - **Atualização:** a tela atualiza sozinha ("ao vivo"), lendo a cada poucos segundos como a Cozinha.
   - **Finalizados** mostra só os do dia (desde as 0h no fuso da loja). Ruling, para a coluna não crescer sem fim.
   - O botão **Pedidos** do PDV, que hoje mostra a fila da cozinha, passa a abrir este quadro. A fila de impressão continua acessível pelo aviso do topo.
2. **Configurar:** para cada tipo (Mesa, Comanda, Balcão), as chaves `Em preparo` e `Em entrega`. Salvar pede o PIN do gerente.
3. **Modo leitor status** (o modal do print, com o selo `INATIVO`/`ATIVO`):
   - **LEITOR KANBAN:**
     - os 4 itens "Como funciona" do print;
     - `CANCELAR` e `ATIVAR NESTE COMPUTADOR`.
     - A ativação vale para este computador e fica guardada no próprio aparelho.
     - Com o leitor ativo, uma leitura (dígitos digitados rápido e terminados com Enter, fora de campos de texto) avança o pedido.
     - Qualquer clique ou digitação manual pausa a escuta. Uma **faixa verde** no topo diz `Leitor ativo` / `Leitor pausado — clique para reativar`.
     - Cada leitura mostra um aviso curto: `Pedido 123 → Em preparo`, ou o erro (`Pedido 123 não encontrado`).
   - **LEITOR NO CELULAR:**
     - o QR code e os itens "Como funciona" do print;
     - o aviso `Gerar um novo QR code desconecta os dispositivos já ligados.`;
     - `FECHAR`.
     - O QR leva ao endereço do servidor do caixa na rede, com um token.
     - O celular abre a página do leitor, sem instalar nada, e lê com a câmera pelo `BarcodeDetector` do navegador. Cada leitura avança o pedido do mesmo jeito.
     - Um QR novo troca o token e desliga os celulares antigos.
     - **Câmera exige HTTPS no celular:** a página do leitor é servida em HTTPS com um certificado gerado pelo próprio caixa, autoassinado e criado uma vez. Na primeira vez o celular mostra o aviso de "conexão não particular", e o dono aceita uma vez. Ruling.
     - Celular sem `BarcodeDetector` (iPhone, por exemplo) mostra um campo para digitar o número do pedido.

## Fora desta etapa
- loja online e delivery de verdade (entregador, taxa, endereço);
- aceitar ou recusar pedido;
- som de pedido novo;
- tempo médio por status.
