# Estoque igual ao 360giro (Parte B) — design (30/11/2026)

## Por quê
É a continuação de "Casca igual ao 360giro" (Parte A, pronta). O dono quer o Estoque com a mesma navegação dos prints: as mesmas abas, os mesmos botões no topo e a página **"Cadastrar / Lançar produto"** como porta de entrada para notas, compras e cadastros. Hoje o Estoque do Origem tem abas próprias (Insumos, Posição, Produtos, Compras, Contagem, Perdas, Simular venda, Importar), que não existem no 360giro.

Prints usados como modelo (pasta `Desktop/programa origem cardapio/`):
- `Estoque.PNG` (Produtos), `estoque insumos.PNG`, `estoque fabricacao propria.PNG`, `estoque balanca.PNG`;
- `estoque precisa de atencao.PNG`, `estoque troca e devolucao.PNG`, `estoque metricas.PNG`, `estoque historico.PNG`;
- `Config do estoque.PNG`, `loja.360giro.com.br_inventory_novo.png` (página Cadastrar / Lançar produto);
- `loja.360giro.com.br_inventory_notas.png` (Lançar nota), `loja.360giro.com.br_inventory_compras-sem-nota_nova.png`.

Muda só a marca e a paleta (amarelo no lugar do rosa).

## Como o Origem guarda o estoque (não muda)
- O saldo e o custo ficam nos **insumos**: cerveja lata, gelo, limão, a garrafa de vodka.
- O **produto** é o que se vende: tem preço e uma ficha que diz quais insumos ele gasta.
- O 360giro mostra os dois em abas separadas, e é isso que vamos fazer. Nada no banco muda; só as telas se reorganizam.

## Desenho

### Topo do Estoque (todas as abas)
- Abas-pílula, na ordem do print: `Produtos` · `Insumos` · `Fabricação própria` · `Balança` · `Precisa de atenção` · `Trocas e devoluções` · `Métricas` · `Histórico`.
- À direita, o botão amarelo **`+ Cadastrar / Lançar produto`**, que abre a subpágina de mesmo nome. Na aba Insumos ele vira `+ Cadastrar insumo`, como no print, e fica ao lado de `Fabricar insumo` (em construção).
- **As abas somem nas subpáginas.** O topo mostra "‹" e o título, como no print de "Nova compra sem nota".

### Abas
1. **Produtos** (abre primeiro):
   - busca `Nome, código da unidade ou do pacote`, filtros `Categoria` e `Custo`;
   - ações `Exportar` (CSV), `Contagem` (abre a contagem de hoje como subpágina) e `Etiquetas de preço` (em construção), mais a engrenagem, que abre **Configurações do Estoque**;
   - contador `N de M produtos` e a escolha `Cartões` / `Lista`;
   - o cartão mostra nome, categoria, preço, custo teórico e **"dá para fazer N"** (pelo saldo dos insumos da ficha);
   - tocar no cartão abre o cadastro do produto de hoje (ficha, faixas, promoção), como subpágina;
   - vazio: `Nenhum item em estoque ainda.`
2. **Insumos**: a mesma barra, com a busca e os filtros. Os cartões mostram o saldo (o que hoje está em **Posição**), a unidade, o mínimo e o custo médio. Tocar abre o cadastro do insumo de hoje. Vazio: `Nenhum item em insumos ainda.`
3. **Fabricação própria**: produtos cuja ficha usa **mais de um insumo** (porção, drink), com o custo e o "dá para fazer N". A filtragem é minha decisão, porque o Origem não tem um tipo separado.
4. **Balança**: em construção, porque o Origem ainda não vende por quilo.
5. **Precisa de atenção**:
   - sub-abas `Tudo` · `Produtos` · `Insumos` · `Fabricação própria` · `Balança`;
   - o texto `O que atingiu o mínimo definido no cadastro, na ordem em que pede ação.`;
   - os 3 cartões `Zerado` · `Abaixo do mínimo` · `No mínimo` e a lista;
   - vazio: `Nada precisa de atenção agora: nenhum item no piso.`;
   - a nota `Item sem mínimo definido não entra pelo mínimo. Use o corte por quantidade acima para vê-lo, ou defina o mínimo na edição do item.`;
   - a escolha `Mínimo do cadastro`, a única por enquanto.
6. **Trocas e devoluções**:
   - sub-abas `Cliente` · `Fornecedor` e os botões `Buscar venda` e `Devolver ao fornecedor`;
   - as seções `AGUARDANDO DECISÃO` e `HISTÓRICO DO BALCÃO`, com os textos do print;
   - a troca de verdade fica para depois, e por ora os botões mostram "em construção";
   - **a tela Perdas de hoje entra aqui como o botão `Registrar perda`**, porque perda é saída que não é venda. Essa decisão é minha.
7. **Métricas**: as sub-abas, o texto `Quanto entrou no período…`, os cartões **Classe A, B e C** (curva ABC pelo faturamento) e a lista `Quantas unidades saíram no período…`. Tudo é calculado pelas vendas que o Origem já registra; o período padrão é `Este mês`.
8. **Histórico**:
   - busca `Buscar pelo nome do produto`, filtros `Módulo` (Produtos/Insumos) e `Tipo` (Todos, Entrada, Venda, Perda, Ajuste de contagem, Abertura de garrafa) e o período `Este mês`;
   - uma linha por movimento;
   - vazio: `Nenhuma movimentação com estes filtros. Amplie o período ou troque o módulo.`;
   - o histórico de compras de hoje sai daqui e vai para a página Lançar nota.

### Subpágina "Cadastrar / Lançar produto" (igual ao print `inventory_novo`)
- Título `Cadastrar ou lançar produto` e subtítulo `O que você tem na mão?`.
- **Cartão 1 `Tenho a nota ou a lista`**:
  - `Lançar nota fiscal` abre a tela Lançar nota de hoje. Logo abaixo dela fica o **Histórico**, com as compras e notas e o botão Estornar, como no print `inventory_notas`;
  - `Importar lista de outro sistema` abre a tela Importar de hoje.
- **Cartão 2 `Um produto por vez`**:
  - `Do catálogo Origem` fica em construção (o catálogo dos prints é um pedido para depois);
  - `Cadastro manual` abre o cadastro de produto em branco.
- **Cartão 3 `Comprei sem nota`**: `Lançar compra sem nota` abre a Nova compra sem nota de hoje.
- Os textos dos cartões são copiados do print, trocando "360giro" por "Origem".

### Configurações do Estoque (engrenagem)
- Bloco **`Estoque mínimo`**, igual ao print: escolhe a aba, digita o número e usa `Aplicar aos N itens de produtos/insumos`. Ele define o mínimo de todos os insumos de uma vez.
- Bloco **`Controle de validade`**: aparece, mas fica desligado e em construção, porque o Origem não tem lote nem validade.
- **Simular venda** vai para o fim desta página como `Simular venda (teste)`, porque é uma ferramenta de conferência e não um menu do 360giro. Essa decisão é minha.

## O que some / muda de lugar
| Hoje | Vai para |
|---|---|
| Aba Insumos | Aba Insumos (cadastro + saldo) |
| Aba Posição | Saldo nos cartões de Insumos + Precisa de atenção |
| Aba Produtos | Aba Produtos (+ Fabricação própria) |
| Aba Compras | Cadastrar / Lançar produto → Lançar nota (com histórico) / Lançar compra sem nota |
| Aba Contagem | Botão `Contagem` na barra de Produtos/Insumos (subpágina) |
| Aba Perdas | Trocas e devoluções → `Registrar perda` |
| Aba Simular venda | Configurações do Estoque, no fim |
| Aba Importar | Cadastrar / Lançar produto → Importar lista |

## Fora da Parte B
- Balança, validade e lotes, etiquetas, troca e devolução de verdade, fabricar insumo e o catálogo: aparecem como **Em construção**.
- O Caixa fica para a Parte C.

## Fica para quem vai construir
- Reaproveitar os componentes de hoje (Insumos, Produtos, FichaEditor, Contagem, Perdas, Posição, Importar, compras/*) dentro da nova estrutura, sem reescrever a regra de negócio.
- A curva ABC: A = itens que somam até 80% do faturamento, B = os próximos 15% e C = o resto.
