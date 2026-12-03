# Financeiro (design, 03/12/2026)

O dono pediu o Financeiro em 03/12, depois de Pedidos.

**Fontes:**
- `programa origem cardapio/financeiro.PNG`, com as abas e os cards;
- `loja.360giro.com.br_finance_lancar-custo.png`, a escolha do que lançar;
- `(3)`, `(5)` e `(6)`: "Por foto ou na mão?" para A pagar, Pago e Recorrente;
- `(4)`: "Confira e lance" do A pagar;
- `(1)`: "Confira e lance" do A receber.

Os textos são literais dos prints. A paleta é a do Origem.

## Por quê
O dono quer ver num lugar só o que entrou, o que saiu, o que tem a receber e a pagar, o custo e o lucro, e lançar as despesas do bar (luz, aluguel, gás, mercado). Hoje esses dados estão espalhados:
- as vendas no caixa;
- o fiado em Clientes;
- as compras e contas em Fornecedores.

## Modelo: tudo em eventos (sem tabela nova; sincroniza como os outros)
- **Lançamento financeiro:** o evento `financeiro_lancado`, sem comanda, como o `compra_lancada`, com:
  - `lancamentoId` e `tipo: 'a_receber' | 'a_pagar' | 'pago'`;
  - `itens: { descricao, quantidade, valorUnitarioCentavos, categoria, produtoId? }[]`;
  - `clienteId?` (A receber) ou `fornecedorId?` + `fornecedorNome?` (A pagar e Pago);
  - `emitidoEm`, `parcelas: Parcela[]` (A receber e A pagar), `forma?` e `pagoEm?` (Pago);
  - `observacao` e `comprovante?`.
  - **"Um lançamento por categoria":** ao salvar um A pagar ou Pago com itens de categorias diferentes, a tela grava um lançamento por categoria, com os itens dela. As parcelas são divididas na proporção, centavo por centavo, e a sobra vai na última.
  - **A receber com produto:** baixa o estoque como uma venda, com movimentos `venda` e `referencia financeiro:<id>`. Usa o mesmo cálculo de baixa do caixa e o preço de balcão do produto. "Valor avulso" não mexe no estoque.
- **Quitar:** `financeiro_quitado { lancamentoId, parcela, quitacaoId, valorCentavos, forma, em }`, que é receber no A receber e pagar no A pagar.
  - Também existe `financeiro_quitacao_estornada { quitacaoId, motivo }`.
  - `financeiro_estornado { lancamentoId, motivo }` cancela o lançamento inteiro. Se ele baixou estoque, devolve com os movimentos gravados, como o cancelamento.
- **Recorrente:** `financeiro_recorrente_criado { recorrenteId, descricao, categoria, valorCentavos, dia, fornecedorId?, forma?, desde }` e `financeiro_recorrente_encerrado { recorrenteId, em }`.
  - Cada mês, desde o `desde` até o mês atual, vira uma **ocorrência** A pagar derivada, com vencimento no dia escolhido (dia 31 cai no último dia do mês).
  - Pagar uma ocorrência é `financeiro_quitado` com `lancamentoId = recorrente:<id>:<AAAA-MM>`.
- **Categorias:**
  - a lista padrão é Aluguel, Energia, Água, Internet e telefone, Gás, Funcionários, Mercadoria, Impostos e taxas, Manutenção, Marketing, Vendas e Outros;
  - mais as que o dono criar (`+ nova`), que valem a partir do primeiro uso, guardadas nos próprios eventos.
  - A receber usa "Vendas" por padrão.
- **Cliente:** um A receber com cliente soma no "devendo" do cliente (Clientes e o selo do menu) e aparece no perfil dele, em "A receber (Financeiro)".
  - É recebido pelo Financeiro.
  - O "Receber" do fiado em Clientes continua só para o fiado das comandas. Ruling: os dois não se misturam, e o perfil mostra os dois.
- **O que entra nos cards do período:**
  - **Entradas:**
    - pagamentos de comandas e vendas do caixa, menos os estornados e o fiado, que não é dinheiro;
    - recebimentos de fiado;
    - quitações de A receber.
  - **Saídas:**
    - compras pagas à vista;
    - pagamentos de contas de fornecedor;
    - lançamentos Pago;
    - quitações de A pagar e de ocorrências recorrentes.
  - Sangria e suprimento são movimento de gaveta, não entram.
  - **Saldo** = Entradas − Saídas.
  - **Custo (CMV)** = o custo das mercadorias que saíram em venda no período, pelos movimentos `venda` × o custo médio, como em Métricas.
  - **Lucro recebido** = Entradas de venda − CMV. O subtítulo é literal: "Sobre o que entrou. No DRE, sobre o vendido."

## Telas
1. **Financeiro** (o módulo do menu, hoje em construção), igual ao print:
   - **Abas** `Lançamentos` · `A receber` · `A pagar` · `Pagos` · `Recorrentes`; o filtro (ícone) e `+ Lançar`.
   - **Lançamentos:**
     - "Lançamentos do período" + o texto do print;
     - o período `Hoje` · `Últimos 7 dias` (padrão) · `Últimos 30 dias` · `Este mês` · `Mês passado`;
     - os 5 cards, com `>` nos que abrem a lista filtrada;
     - a lista do que foi lançado, pago ou recebido no período (data, descrição, categoria, origem — Caixa, Fiado, Fornecedores, Financeiro — e valor com sinal), ou "Sem movimentações no período selecionado.".
   - **A receber:** o fiado por cliente, só leitura, com link para o perfil, e os A receber do Financeiro por parcela: vence em, cliente, valor, saldo, `Receber` (forma e valor, que pode ser parcial) e `Estornar`. Os vencidos aparecem em vermelho.
   - **A pagar:** as contas de fornecedor, que já existem e são pagas aqui com o mesmo `pagarConta`, os A pagar do Financeiro e as ocorrências recorrentes em aberto. Cada linha tem `Pagar`. Os vencidos aparecem em vermelho e os que vencem em 3 dias em amarelo.
   - **Pagos:** o que foi pago no período (o mesmo seletor), com `Estornar`.
   - **Recorrentes:** a lista com descrição, dia, valor, categoria, próxima ocorrência e `Encerrar`.
2. **Lançar** (subpágina; `Voltar` e o "‹" do topo):
   - **Os 4 cartões do print:** A receber, A pagar, Pago, Recorrente (pago todo mês).
   - **A pagar / Pago / Recorrente** vão para "Por foto ou na mão?" com a pílula do tipo + `trocar`:
     - `Tirar foto agora` e `Enviar imagem ou PDF` ficam em construção (a IA lê depois);
     - `Digitar na mão` abre o "Confira e lance".
   - **Confira e lance do A pagar e do Pago**, igual ao print (4):
     - Fornecedor (busca cadastrado ou digita), Forma de pagamento, Data de emissão e Vence em (texto "É nesta data que o aviso chega.");
     - `Uma vez só` | `Parcelado` (número de parcelas, a primeira no vencimento e as outras a cada 30 dias, editáveis);
     - Observação;
     - **Categoria de tudo**, com o texto do print;
     - **Itens (N)**: o que é, quantidade, valor unitário, total e lixeira, mais a categoria de cada item e `Adicionar item`;
     - o painel TOTAL com `Lançar em A pagar`.
     - No Pago, o vencimento vira `Pago em`, sem parcelas, e o botão é `Lançar em Pagos`.
   - **Confira e lance do Recorrente:** descrição, valor, dia do vencimento, categoria, fornecedor (opcional), forma e `Começa em` (o mês). O botão é `Lançar em Recorrentes`.
   - **Confira e lance do A receber**, igual ao print (1):
     - **O que ela está levando:** a busca de produto ou bipe, e `Valor avulso`;
     - **Quem vai pagar:** `Vincular cliente`, buscando por nome, telefone ou CPF, com cadastrar na hora como no Caixa;
     - **Prazo:** `7 dias` · `15 dias` · `30 dias`, a data, e `Uma vez só` | `Parcelado`;
     - **Categoria e observação**;
     - **Comprovante:** as duas chaves (Imprimir ao lançar, 2 vias), lembradas neste aparelho;
     - o painel TOTAL, Itens, Cliente, Prazo, Comprovante e `Lançar e imprimir`, com o texto "Sem cliente, entra em Outros a receber…".
     - O comprovante sai na impressora do caixa: os itens, o bloco "A prazo" com as parcelas e a linha de assinatura na 1ª via.
   - **Permissões:** lançar exige operador; estornar exige gerente (PIN), como no resto do Origem.

## Fora desta etapa
- leitura por foto ou PDF com IA;
- DRE e Fluxo de caixa (vão para Relatórios);
- conciliação bancária;
- anexos.
