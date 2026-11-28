# 360giro — o que o sistema faz (visto em 28/11/2026)

Conta do dono (loja "Origem", vazia: sem produtos nem vendas), só leitura. Nada foi salvo no 360giro.

## Menu
Dashboard · Caixa · Minha loja (balcão/catálogo/QR) · Estoque · Clientes · Fornecedores · Equipe · Promoções ·
Financeiro · Cupom/Nota fiscal · Relatórios · Administração · Chat · Pedidos (& Delivery) · Tutoriais em vídeo.

## Promoções
- **Combos e kits**: produto novo feito de produtos existentes (mín. 2), quantidade de cada; **utensílios** que
  vão junto sem preço (sacola, guardanapo, copo) e baixam do estoque; etapas: produtos → nome e preço → imagem
  (gera a arte do combo com as fotos, fundo branco). Card mostra "disp." = quantos combos dá para montar
  ("o item que menos tem manda"). Venda baixa cada item de dentro. Uma linha no caixa.
- **Leve N por X**: nome, status (ativa), **categorias** (várias; produtos da categoria somam entre si),
  "fecha a cada N unidades", "preço do grupo", **acompanha** (opcional: embalagem/brinde que sai do estoque a
  cada grupo fechado, sem cobrar), **vigência** de/até. O caixa fecha o grupo sozinho; o que sobra sai normal.
- **Preço promocional**: de/por com data de início e fim (agendada), preço riscado no card, vale no balcão e
  na loja online, volta sozinho ao normal.
- **Imagens geradas** (artes).

## Caixa (PDV)
- Busca por nome ou bipe de código; câmera do celular como leitor; tela cheia; modo escuro.
- Botões: fila offline (status), devolução de item vendido, modo bipe, pedidos do caixa, **orçamentos**,
  **consignado**, **mesas**, **contas a receber / a prazo**, consultar preço, cancelar venda, mudar quantidade,
  devolução e troca, fechar caixa.
- **Mesas**: estados livre / ocupada / pedido novo / na conferência / em limpeza; QR de cada mesa; buscar ficha;
  "Criar mesas" informando quantas.

### Configurações do caixa (valem para todos os terminais)
- Modo do caixa: Bipe / Catálogo / Híbrido (F2 alterna). "Mostrar combos ao bipar".
- Fechamento **simples** (conta só o dinheiro, vê se bateu) ou **completo/cego** (digita dinheiro e o total de
  cada forma pela maquininha, sem ver o sistema antes; diferença por forma; cupom para assinar).
- **Desconto máximo do operador** (%); acima pede senha de quem tem "desconto livre".
- Venda **a prazo** (tecla 5) com opção de **acréscimo** (R$ ou %, motivo no cupom); vincular cliente na venda.
- **Horário do atacado** (sempre ou só num horário, pode passar da meia-noite) e onde vale (balcão / loja online).
  No produto, atacado "a partir de 0" = toda unidade dentro do horário.
- **Vender no negativo** (desligado: produto zerado = esgotado; liberar pede senha).
- Bloquear produto **vencido** no caixa (senha para liberar).
- **Devolução** (F9) até N dias; quem autoriza = chave na ficha do operador.
- Impressão: cortar a cada página; **comprovante de sangria e reforço** com assinatura; modelos de mensagem do
  comprovante no WhatsApp.
- **Venda em fichas**: paga agora e retira aos poucos (10 chopes → 9 fichas picotadas, bipadas na retirada,
  ficha usada não passa de novo; estoque baixa a cada retirada; sobra pode ser estornada).
- Pedidos no caixa; delivery no caixa; **orçamentos** (não mexe em estoque, volta ao carrinho com os preços
  prometidos); **consignado** (sai para evento; no acerto o que volta entra, perdido vira perda, vendido é cobrado);
  **produto retornável** (casco).

### Pagamentos e maquininhas
- Parcelamento no crédito ("à vista ou parcelado?"), **sem juros até Nx** (até ali taxa e juros são da loja).
- Contas integradas (Asaas, InfinitePay, Mercado Pago, SafraPay; PagBank/SumUp em breve) para PIX no caixa e
  cartão por aproximação; só uma conta de PIX por vez.
- **Suas maquininhas**: as que não conversam com o sistema (Stone, Cielo, Rede, Ton, Getnet…) — você informa
  as taxas e o caixa pergunta qual foi usada.
- **Vale-refeição/alimentação** (Ben, Flash, Caju, iFood Benefícios, Swile, Up): botão "Vale", cada bandeira com
  acréscimo cobrado do cliente e taxa cobrada da loja.

### Mesas (configuração)
- Criar N mesas (diminuir desativa as últimas, nada é apagado); **cartão de QR** por mesa (headline, número no
  centro do QR, tamanho 3/4/5 cm, PDF).
- **Cliente pede pelo QR da mesa** (cai na conta da mesa).
- Troca e cancelamento na mesa: **só o caixa** ou **o garçom também** (registrado com o nome).
- Como fecha a conta: garçom leva a conta; garçom confere na mesa e paga no caixa; **garçom fecha e recebe pelo
  celular**.
- **Couvert por pessoa**; taxa de serviço % (sugerida, cliente pode recusar); garçom pode tirar a taxa;
  **liberar mesa após limpeza** (estado "em limpeza").

## Estoque
Abas: Produtos · Insumos · **Fabricação própria** · **Balança** · Precisa de atenção · **Trocas e devoluções** ·
Métricas · Histórico. Filtros por categoria e custo.

## Minha loja
QR do balcão (cliente pede do celular), imprimir/WhatsApp/baixar/personalizar; horário do balcão; desempenho
do balcão (pedidos, faturamento, ticket médio, 7 dias); categorias; galeria; ativar loja online.

## Comparação com o nosso sistema (parte 1 + parte 2 em construção)

| Função do 360giro | Nosso sistema | Situação |
|---|---|---|
| Combos e kits (baixa item por item, utensílios sem preço, "disp." pelo item que menos tem) | Ficha técnica com fixos + escolhas baixa insumos; não existe "produto feito de produtos" | **Falta** — pedido do dono |
| Leve N por X por categoria, com "acompanha" e vigência | Atacado por produto (faixas por quantidade do mesmo produto) | **Falta** — pedido do dono |
| Preço promocional de/por com data | — | Falta |
| Horário do atacado | Atacado sempre vale | Falta (pequeno) |
| Fechamento simples ou cego | Fechamento simples (dinheiro contado) | Falta o cego |
| Desconto máximo do operador + senha acima | Sem desconto na comanda | Falta |
| Mesas: QR por mesa, cliente pede pelo QR | Planejado para depois (módulo 1) | Já no roteiro |
| Mesa "em limpeza", couvert por pessoa | — | Falta (pequeno) |
| Garçom fecha e recebe pelo celular | Decidido: só o caixa recebe | Decisão do dono (pode mudar) |
| Maquininhas sem integração com taxa por bandeira; vale-refeição | Parte 4 (taxas de maquininha) | Já no roteiro |
| Venda a prazo com acréscimo | Parte 3 (fiado) | Já no roteiro |
| Venda em fichas (paga 10 chopes, retira aos poucos) | — | Falta — combina com bar |
| Orçamentos, consignado (evento) | — | Falta |
| Devolução e troca com prazo e quem autoriza | Cancelar item / estorno na comanda aberta | Parcial |
| Vender no negativo bloqueado / produto vencido | Nunca bloqueia (decisão da parte 1) | Diferente de propósito |
| Fabricação própria, balança | Ficha técnica / — | Parcial |
| Relatórios: estoque parado, consumo interno, central de custos, operador | Parte 5 | Já no roteiro |
| Modo bipe / leitor de código / câmera como leitor | Busca por nome e código | Parcial |

## Clientes / Equipe / Financeiro / Relatórios
- Clientes: todos, **aniversariantes**.
- Equipe: pessoas, **cargos**, usuários do sistema; situação (ativos, férias, afastados, inativos); chaves por
  pessoa (desconto livre, vende no negativo, libera vencido, autoriza devolução, cuida do delivery).
- Financeiro: lançamentos, a receber, a pagar, pagos, **recorrentes**; entradas, saídas, saldo, **CMV**, lucro recebido.
- Relatórios: vendas detalhadas, por produto, por forma de pagamento, fluxo de caixa, **operador de caixa**, mesas,
  **central de custos**, descontos, **taxas**, **estoque parado**, ajustes de estoque, **consumo interno**;
  exportar CSV/PDF; porta (balcão / loja online).
- Administração: dados da empresa, temas, **auditoria**, segurança.
