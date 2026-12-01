# Design: Preços e promoções (sistema Origem, parte 3a)

Data: 28/11/2026. Partes anteriores: [estoque + ficha técnica](2026-11-27-estoque-ficha-tecnica-design.md) e
[caixa + comandas](2026-11-28-caixa-comandas-design.md). Estudo do concorrente: [../pesquisa/360giro.md](../pesquisa/360giro.md).

## Por que

O dono quer as promoções que o 360giro tem, para vender mais e montar ofertas sem fazer conta na mão:
**combos e kits**, **Leve N por X** por categoria, **preço promocional com data** e **desconto** com limite do operador.
Hoje o único preço especial é o atacado por produto (faixas por quantidade, parte 2).
Esta é a primeira de três partes vindas do estudo do 360giro; as outras são "caixa e mesa"
(fechamento cego, couvert, mesa em limpeza) e "venda em fichas".

## Decisões do dono (28/11/2026)

- **Ordem fixa** quando a mesma unidade cabe em mais de uma regra: primeiro fecham os grupos do Leve N por X;
  o que sobra usa a faixa de atacado; o preço promocional só vale para o que não entrou em nenhum dos dois.
  As regras nunca se somam numa mesma unidade.
- **Combo pode ter produto com escolhas** (ex.: copão dentro do combo): ao lançar, a tela pede as escolhas de cada
  produto de dentro, como já faz no copão.
- **Leve N por X**: quando o grupo fecha, entram as unidades **mais caras**; as mais baratas saem avulsas.
- **Grupo do Leve N só fecha se economizar**: o grupo só se forma quando o preço do grupo é menor que o que aquelas
  unidades pagariam pelos passos seguintes (atacado ou promoção ou preço normal). Nunca cobra a mais.
- **Acréscimo dentro do combo cobra por cima**: o preço do combo vale para a versão básica; uma escolha com acréscimo
  (ex.: Red Bull lata +R$ 3,00) soma ao preço do combo, como no copão avulso.
- **Abordagem A**: um motor de preço único no `core`, no lugar do cálculo de atacado de hoje; combo é um tipo de produto
  feito de produtos.
- **Resumo aprovado pelo dono em 28/11/2026**, incluindo as propostas marcadas como "chamada minha".

## Objetivos

1. **Combos e kits**: produto de preço fechado feito de 2 ou mais produtos existentes (com quantidade), mais
   **utensílios** opcionais (insumos sem preço: sacola, copo, guardanapo). Uma linha na comanda. Baixa o estoque pela
   ficha de cada produto de dentro, com as escolhas feitas, mais os utensílios.
2. **Leve N por X**: regra com nome, uma ou mais **categorias**, "fecha a cada **N** unidades", **preço do grupo**,
   item que **acompanha** (opcional: insumo + quantidade, baixa a cada grupo fechado, sem cobrar), **vigência**
   de/até (opcional) e ativa/inativa.
3. **Preço promocional**: preço "por" para um produto, com início e fim (data e hora). Entra e sai sozinho.
4. **Desconto**: na conta inteira ou num item, em R$ ou %, com motivo; limite % configurável; acima pede PIN de gerente.
5. **Um motor de preço** que todas as telas usam (caixa, celular do garçom, conferência impressa, fechamento),
   mostrando em cada linha qual regra foi aplicada.

## Fora desta parte

- Arte/banner gerado do combo e vitrine/cardápio online (vem com o módulo de cardápio).
- Cupons, cashback, "mais pedidos".
- Horário do atacado (só num horário) — pode entrar depois como campo da faixa.
- Fechamento cego, couvert, mesa em limpeza, venda em fichas (próximas partes).
- Relatórios de promoções e descontos (parte de relatórios).

## O que seria um fracasso

- **Cobrar diferente do que o cliente espera**: total do mapa, do celular, da conferência e do fechamento diferentes
  entre si, ou uma regra aplicada duas vezes na mesma unidade.
- **Mudar o preço de algo já pago** (continua valendo a regra da parte 2: unidade paga congela o preço).
- **Montar um combo dar mais trabalho que na Saipos/360giro**.
- **Baixa de estoque errada** num combo (faltou um item de dentro, ou baixou a escolha errada).
- **Desconto acima do limite sem gerente**, ou desconto sem motivo.
- **Uma venda travar** por estoque (continua: nunca bloquear; "dá para montar N" é só informação).

## Abordagens consideradas

| | Como | Trade-off | Escolha |
|---|---|---|---|
| **A** | **Motor de preço único no core (amplia o cálculo de atacado de hoje); combo = produto feito de produtos, uma linha** | Um só lugar decide o preço; todas as telas iguais e ao vivo; exige reescrever `calcularConta` | **escolhida pelo dono** |
| B | Combo se desmancha nos itens de dentro, com o preço repartido | Contra "uma linha no caixa"; complica cancelar/transferir; preço repartido confunde relatórios | não escolhida |
| — | Promoções como desconto aplicado só no fechamento | Total errado no mapa e no celular até pagar | descartada |

## Modelo (o que muda)

- **Produto** ganha:
  - `combo: { componentes: { produtoId, quantidade }[]; utensilios: { insumoId, quantidade }[] } | null`.
    Um produto com `combo` não tem ficha técnica própria nem faixas de atacado. *(chamada minha)*
  - `promocao: { precoCentavos, inicio, fim } | null` (o preço promocional; início/fim em ISO com hora).
- **Regra Leve N** (cadastro novo, sincroniza como produto — "última edição vence"): id, loja, nome, categorias[],
  n, precoGrupoCentavos, acompanha `{ produtoId, quantidade } | null` (o produto que vai junto; a baixa usa a ficha dele), inicio/fim opcionais, ativa, atualizadoEm.
- **Item da comanda** de um combo guarda as escolhas **por unidade de cada componente**: um combo com 2 copões pede
  as escolhas de cada copão separadamente. Formato: lista de `{ produtoId, escolhas }`, uma entrada por unidade de
  componente, por combo. *(chamada minha)* Itens comuns continuam com `escolhas`.
- **Retrato no lançamento** *(chamada minha)*: o evento de lançamento guarda, por item, o **preço base** do produto
  naquele momento, a **promoção** vigente (preço e fim) e, no combo, a **composição** (componentes, quantidades,
  utensílios) e os acréscimos das escolhas. Editar o produto, a promoção ou o combo depois **não muda** itens já
  lançados. As regras Leve N são lidas ao vivo para comandas abertas (julgadas pela hora de lançamento).
- **Conta congelada no fechamento** *(chamada minha)*: ao fechar, o evento de fechamento grava o preço final de cada
  linha e os descontos; uma comanda fechada (ou reaberta e fechada de novo) é sempre lida desses valores, nunca
  recalculada com regras atuais.
- **Desconto**: eventos novos no livro da comanda (`desconto_aplicado` com alvo conta|item, tipo R$|%, valor, motivo,
  gerenteId opcional; `desconto_removido`). Nada é apagado, como o resto da parte 2.
- **Configuração da loja**: `descontoMaximoPercentual` (padrão 0 = operador não dá desconto sem gerente). *(chamada minha)*

## Regras do motor de preço

Entrada: a comanda (itens não cancelados, unidades pagas com preço congelado), os produtos, as regras Leve N,
os descontos e a hora de lançamento de cada item. Saída: para cada item, as unidades abertas com seu preço unitário e a
regra aplicada ("Cervejas 3 por R$ 25", "Atacado 6+", "Promoção", "Combo"), mais as linhas de desconto e o total.

1. **Combos** têm preço próprio (o do produto combo), mais os acréscimos das escolhas de dentro (decisão do dono).
   Um combo **pode ter preço promocional** (de/por com data) *(chamada minha)*, mas não entra em Leve N nem atacado.
   Os produtos de dentro não entram em nenhuma outra regra.
2. **Leve N por X**, por regra ativa e vigente: junta as unidades (de itens comuns) cujo produto é de uma categoria da
   regra e cujo item foi lançado dentro da vigência. Ordena da mais cara para a mais barata (preço base do produto,
   mais acréscimos das escolhas) e forma grupos de N com as mais caras; as que não completam grupo ficam para os passos
   seguintes. Uma unidade entra em no máximo um grupo. Se duas regras disputam a mesma unidade, vale a regra com
   **maior economia por grupo**, depois a mais antiga. *(chamada minha)*
   O preço do grupo é repartido entre as unidades **proporcionalmente ao preço de cada uma**; os centavos que sobram
   vão para a última unidade do grupo. *(chamada minha — necessário para "pagar por itens" da parte 2)*
   **Só fecha se economizar** (decisão do dono): antes de formar um grupo, compara o preço do grupo com o que aquelas N
   unidades pagariam pelos passos 3–4; se não for menor, não forma. A "economia por grupo" do desempate entre regras é
   medida contra esse mesmo valor.
   **Grupo com unidades já pagas** *(chamada minha)*: o total do grupo é respeitado — as unidades abertas do grupo
   dividem (preço do grupo − soma das pagas dele), proporcionalmente, nunca abaixo de zero.
3. **Atacado**: entre as unidades que não entraram em grupo, a faixa é escolhida pela quantidade **dessas unidades** do
   mesmo produto. *(chamada minha)*
4. **Preço promocional**: as unidades que não entraram em grupo nem em faixa usam o preço "por" se o item foi lançado
   dentro da vigência; senão, o preço normal.
5. **Acréscimos das escolhas** somam por unidade em cima do preço do passo 3 ou 4 (como hoje). No passo 2 eles já
   entram no preço usado para ordenar e repartir.
6. **Validade pela hora do lançamento**: promoção e Leve N valem se o item foi lançado dentro da vigência, mesmo que
   a vigência acabe antes de a conta fechar. *(chamada minha)*
7. **Unidades pagas** continuam congeladas (parte 2). Elas **contam** para formar grupos e faixas, mas seu preço não muda;
   só as unidades abertas são recalculadas. *(chamada minha, mesma regra do atacado de hoje)*
8. **Desconto** entra depois de tudo *(chamada minha)*: no momento em que é dado, o desconto (R$ ou %) é convertido
   em **redução por unidade** das unidades abertas do alvo (o item, ou todos os itens abertos da conta),
   proporcional ao valor de cada unidade, centavos na última; o evento grava essa repartição. Assim "pagar por itens"
   já inclui o desconto, cada unidade paga leva a sua parte, e uma unidade transferida leva a sua redução junto.
   Itens lançados depois do desconto não recebem nada dele. O desconto nunca deixa uma unidade com preço negativo.
9. O motor é **determinístico**: mesma entrada, mesmo resultado, em qualquer tela.

## Combos: lançar e estoque

- Ao lançar um combo, a tela mostra os produtos de dentro e pede as escolhas obrigatórias de cada um (mesma tela do
  copão, uma seção por produto). Quantidade do combo multiplica tudo.
- A baixa é a soma: para cada componente, a ficha do produto × quantidade × quantidade do combo, com as escolhas daquele
  componente; mais os utensílios × quantidade do combo. Cancelar o combo devolve tudo (regras da parte 2).
- **Na cozinha**: o pedido impresso mostra o combo e, embaixo, os produtos de dentro que são de categoria da cozinha,
  com as escolhas. *(chamada minha)*
- **"Dá para montar N"**: no cadastro e na busca, calculado pelo componente/utensílio com menos estoque. Só informação.

## Leve N: acompanha

- A cada grupo fechado, o item "acompanha" baixa do estoque (sem cobrar) — no momento em que o grupo se forma.
  Como os grupos podem mudar com lançamentos e cancelamentos, a baixa do acompanha é **recalculada como ajuste**:
  o sistema mantém o número de grupos fechados da comanda e gera movimentos de diferença (+/−) quando ele muda.
  *(chamada minha)*

## Desconto

- Só no **caixa** (quem recebe). O celular do garçom não dá desconto.
- Sempre com **motivo**. Até o limite % configurado, qualquer operador; acima (ou se o limite é 0), **PIN de gerente**.
- O limite vale por desconto, comparado com o valor em aberto do alvo. *(chamada minha)*
- Desconto pode ser removido (evento `desconto_removido`), pelo caixa, enquanto a comanda está aberta.

## Telas

**No caixa:**
1. **Produtos → Combo**: criar/editar combo em 3 passos curtos (produtos e quantidades → utensílios → nome, categoria e
   preço), com o "avulso R$ X · no combo R$ Y" e o "dá para montar N" na hora.
2. **Promoções**: lista com abas "Leve N por X" e "Preço promocional"; criar/editar/ativar/desativar; mostra se está
   valendo agora.
3. **Comanda / Fechamento**: cada linha mostra a regra aplicada; botão **Desconto** (conta ou item; R$ ou %; motivo;
   PIN de gerente quando passar do limite); linhas de desconto removíveis.
4. **Configurações**: limite de desconto do operador (%).

**No celular do garçom:** lançar combo (com as escolhas de cada produto de dentro); ver as regras aplicadas na comanda.

**Conferência impressa**: mostra a regra de cada linha e os descontos.

## Sincronização e banco

- Regras Leve N e os campos novos de produto sincronizam como os cadastros da parte 1 ("última edição vence").
- Descontos são eventos da comanda (livro que só cresce, parte 2).
- Migrações novas no fim (SQLite v4 e Supabase 0003); nunca editar as já publicadas.

## O que fica para o construtor

Layout das telas, nomes internos, formato exato dos eventos novos, como o motor é dividido em funções, e as
migrações — desde que sigam as regras acima e as das partes 1 e 2.

## Chamadas minhas (o dono pode mudar)

- Produto combo não tem ficha própria nem atacado; itens de dentro não entram em outras regras.
- Disputa entre duas regras Leve N: maior economia por grupo, depois a mais antiga.
- Preço do grupo repartido proporcionalmente ao preço das unidades; centavos na última.
- Faixa de atacado contada só sobre as unidades que sobraram dos grupos.
- Vigência julgada pela hora de lançamento do item.
- Unidades pagas contam para formar grupos/faixas, mas não mudam de preço.
- Acompanha do Leve N baixado como ajuste quando o número de grupos muda.
- Limite de desconto por desconto, padrão 0%; só o caixa dá desconto; desconto removível enquanto aberta.
- Cozinha imprime os produtos de dentro do combo que são de categoria da cozinha.
- Sem arte gerada do combo nesta parte.
- Escolhas do combo por unidade de cada componente (2 copões = 2 escolhas).
- Retrato do preço no lançamento; regras Leve N ao vivo; conta congelada no fechamento.
- Grupo com unidades pagas respeita o total do grupo.
- Desconto convertido em redução por unidade na hora em que é dado.
- Combo pode ter preço promocional.
