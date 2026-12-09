# Relatórios (design, 09/12/2026)

O dono pediu os Relatórios em 08/12, depois do Financeiro, com **todas as abas do 360giro mais o DRE**.

**Fontes:**
- `programa origem cardapio/relatorios .png`: cabeçalho, abas em pílula, cards, PORTA, busca, Balcão/Loja online, exportar e a tabela "Todas as vendas";
- `loja.360giro.com.br_reports.png`: o seletor de período com o calendário de dois meses e a aba de mesas (Salão / Garçons);
- `docs/pesquisa/360giro.md:103`: a lista completa das abas.

Os textos são literais dos prints. A paleta é a do Origem. As abas sem print seguem o mesmo padrão: cards no topo, filtros, `Exportar CSV` · `Exportar PDF` e uma tabela com título, subtítulo, contagem de registros e total.

## Por quê
O dono quer ver, num lugar só, o que vendeu, por onde entrou, quem vendeu, quanto a cozinha demora, o que está parado no estoque, para onde vai o dinheiro e se o mês deu lucro (DRE). Os dados já existem nos eventos e nos movimentos de estoque. Esta etapa **só lê**, com uma exceção: as taxas da maquininha, que o dono informa na aba Taxas.

## Sem migração
- Tudo é calculado dos eventos e dos movimentos que já existem.
- As taxas da maquininha são o evento `taxas_maquininha_definidas { percentuais: { debito, credito, pix }, desde }` (em centésimos de ponto percentual, inteiros). Vale a última definição, sem comanda, e sincroniza como os outros.

## Período (igual ao print)
- Botão no canto com o nome do período (`Este mês` por padrão).
- Ao abrir, aparece a lista `Hoje` · `Ontem` · `Últimos 7 dias` · `Últimos 14 dias` · `Últimos 30 dias` · `Este mês` · `Mês passado` · `Máximo` · `Personalizado`, mais o calendário de dois meses (ano e mês em seletores), o intervalo `dd/mm/aaaa – dd/mm/aaaa` e `Cancelar` · `Aplicar`.
- Clicar num dia do calendário vira Personalizado (o 1º clique é o início, o 2º o fim).
- `Máximo` vai do primeiro evento da loja até hoje.
- As datas são resolvidas no processo principal, no fuso da loja, como em `periodoDaLoja`.
- O período escolhido vale para todas as abas e fica lembrado enquanto a tela está aberta.

## O que é uma venda
- É uma comanda (mesa, comanda por nome ou balcão) **fechada** no período, a mesma regra de Métricas (`metricasEstoque`):
  - usa as `linhasFinais` (preço menos desconto);
  - deixa de fora os itens cancelados;
  - deixa de fora a parte paga como consumo da casa ou da equipe, que vai para Consumo interno.
- **Porta:** `Balcão` são todas as vendas de hoje (mesa, comanda e balcão). `Loja online` fica no print e conta 0 até a Minha loja existir.
- Comanda cancelada não é venda. Uma comanda reaberta e fechada de novo conta só o último fechamento.

## Abas (pílulas com rolagem lateral, na ordem)
1. **Vendas detalhadas** (igual ao print):
   - **Cards:**
     - `Vendido` ("O recebido está no Financeiro");
     - `Vendas`;
     - `Ticket médio`;
     - `Unidades vendidas` ("o pacote conta as unidades dele": combo e kit contam os itens de dentro).
   - **Filtros:** `PORTA` (Todos · Balcão · Loja online) e a busca "Nº da venda ou cliente".
   - **Cards Balcão / Loja online:** o valor e "N venda(s)" / "N pedido(s)".
   - **Tabela "Todas as vendas":** "Balcão e loja online, na ordem em que aconteceram."
     - Colunas: Nº, data e hora, tipo (Mesa N / C: nome / Balcão), cliente, operador que fechou, itens, desconto, total e formas.
     - Clicar na linha abre o detalhe (os itens com quem lançou).
     - Sem dados: "Sem registros no período."
2. **Vendas por produto:**
   - Cards: Produtos vendidos, Unidades, Vendido, Margem.
   - Tabela: produto, categoria, unidades, vendido, custo (custo médio), margem R$ e %.
   - Ordena por vendido e tem busca por nome.
   - Reusa o cálculo de Métricas.
3. **Por forma de pagamento:**
   - Um card por forma (Dinheiro, Pix, Débito, Crédito, Fiado) com valor e quantidade.
   - Tabela de pagamentos (data, venda, forma, valor, troco, quem recebeu).
   - Estornados aparecem riscados e não somam.
   - Fiado aparece com o texto "não é dinheiro: entra quando o cliente paga".
4. **Fluxo de caixa:**
   - Os cards Entradas · Saídas · Saldo do Financeiro, com as mesmas regras (`movimentosFinanceiros`).
   - Tabela por dia: entradas, saídas, saldo do dia e saldo acumulado.
   - Bloco "Previsto": A receber e A pagar que vencem no período e ainda estão em aberto (contas de fornecedor, Financeiro e recorrentes).
5. **Operador de caixa:**
   - Uma linha por abertura de caixa no período: operador, abriu, fechou, vendas, as formas, sangrias, suprimentos, esperado, contado e diferença (em vermelho quando faltou).
   - Cards: Caixas abertos, Vendido, Diferença total.
   - Usa `resumoSessao`.
6. **Mesas** (igual ao print), com os sub-cartões `Salão` ("Os três tempos, o giro e o pico") e `Garçons` ("Quem lançou, levou, fechou").
   - **Salão:**
     - **OS TRÊS TEMPOS** (média do período, `—` sem dado):
       - `COZINHA` "pedido até pronto": de `itens_lancados` até o 1º status depois de `em_preparo`;
       - `BALCÃO` "pronto até a mesa": de pronto até `finalizado`;
       - `MESA` "abriu até fechar": de `comanda_aberta` até `comanda_fechada`.
       - Só contam os lotes que foram para a cozinha (`numeroCozinha`).
     - **O MOVIMENTO:**
       - `MESAS` (mesas diferentes usadas);
       - `CLIENTES` (comandas: cada comanda conta uma);
       - `GIRO` "por mesa no período" (comandas ÷ mesas);
       - `GIRADO` (R$ vendido nas mesas).
     - **Pico:**
       - com pelo menos 20 comandas, mostra "Pico: das HHh às HHh" (a hora com mais comandas abertas, mais a lista por hora);
       - antes disso, "Ainda não deu para ver horário de pico.".
     - **RITMO DA MESA:** o tempo médio entre um lançamento e o seguinte da mesma comanda, com o texto literal do print.
     - **PRATO ESPERANDO NO BALCÃO:** os lotes que ficaram prontos e levaram mais de 10 minutos até `finalizado` (mesa, nº cozinha, itens, quanto esperou), ou "Nenhum prato pronto no período.".
     - **CANCELADO DEPOIS DE PRONTO:** os `item_cancelado` cujo lote já estava pronto (item, mesa, motivo, gerente, valor), ou "Nenhum. Comida feita foi comida servida.".
   - **Garçons:** uma linha por pessoa: itens lançados (unidades e R$), pedidos levados (`pedido_status` em_entrega ou finalizado feito por ela), comandas fechadas e o valor fechado.
7. **Central de custos:**
   - Saídas do período por categoria (Aluguel, Energia, Gás…), com barras e %.
   - As compras de fornecedor pagas entram como "Mercadoria (compras)".
   - Clicar na categoria lista os lançamentos dela.
8. **Descontos:**
   - Cards: Descontos dados (R$), Vendas com desconto, % do vendido.
   - Tabela: data, venda, item ou conta, motivo, quem pediu, gerente que liberou, valor.
   - Descontos removidos não contam.
   - Agrupar por motivo e por gerente.
9. **Taxas:**
   - "Taxas da maquininha": os percentuais de Débito, Crédito e Pix, editáveis com PIN de gerente.
   - Cards: Taxa estimada do período e uma por forma (valor recebido × percentual).
   - Texto: "Estimativa: confira com o extrato da maquininha."
   - "Taxa de serviço" e "Taxa de entrega" aparecem com "Ainda não cobrada no Origem." até existirem.
10. **Estoque parado:**
    - Produtos e insumos com saldo > 0 que não tiveram saída por venda no período (padrão: últimos 30 dias, mesmo seletor).
    - Mostra o saldo, o valor parado (saldo × custo médio), a última venda e os dias sem vender.
    - Card: "R$ parado".
    - Ordena por valor.
11. **Ajustes de estoque:**
    - Os movimentos `ajuste_contagem` e `perda` (com o motivo da perda), mais a `abertura_garrafa`.
    - Mostra data, item, quantidade, valor (custo médio) e quem fez.
    - Cards: Perdas R$ e Ajustes de contagem R$ (+/−).
12. **Consumo interno:** o que foi pago como consumo da casa (devedor loja) ou da equipe (devedor equipe, com a pessoa). Cards Casa e Equipe, tabela com itens, quem consumiu, quem liberou e o valor ao preço e ao custo.
13. **DRE** (sobre o vendido, regime de competência das vendas):
    - **Linhas:**
      - Receita bruta (vendido antes dos descontos);
      - (−) Descontos;
      - = Receita líquida;
      - (−) CMV (`cmvDoPeriodo`);
      - = Lucro bruto (e margem);
      - (−) Taxas da maquininha (estimadas);
      - (−) Despesas por categoria (o que foi pago no período, menos "Mercadoria" e as compras de fornecedor, que já estão no CMV);
      - = **Resultado**, verde ou vermelho, com %.
    - Consumo interno aparece abaixo, a custo, como informação.
    - Texto: "Despesas pelo que foi pago no período. Compras de mercadoria entram pelo CMV."

## Exportar
- **Exportar CSV:** em toda aba, exporta a tabela visível com o mesmo formato do CSV de Produtos (`;`, vírgula decimal, BOM).
- **Exportar PDF:** gera, pelo processo principal (`printToPDF` de uma janela escondida), um PDF A4 com o cabeçalho (Origem Porções, nome da aba, período), os cards e a tabela, e salva onde o dono escolher.

## Permissões
- Ver os relatórios exige operador.
- Editar as taxas exige gerente (PIN).

## Fora desta etapa
- Loja online, taxa de serviço e taxa de entrega reais (vêm com a Minha loja);
- gráficos além das barras simples da Central de custos;
- comparar com o período anterior;
- enviar relatório por e-mail.
