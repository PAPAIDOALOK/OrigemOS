# Fabricação própria — Etapa 3: Combinar (design, 02/12/2026)

O dono aprovou a direção em 02/12, com "continuar" depois da proposta em 6 seções.

**Fontes:**
- textos: `docs/pesquisa/360giro-fabricacao.md` §5, §6 e regras 13–14;
- prints: `novas funcoes 1.12.26/loja.360giro.com.br_fabricacao_combinar_novo.png` e `loja.360giro.com.br_inventory_aba=fabricacao&ver=combinar.png`;
- paleta: a do Origem.

## O que é e por quê
Um produto novo feito de produtos que a loja já tem, como meia porção de batata com meia de calabresa. Na venda, o cliente escolhe um sabor por parte (2, 3 ou 4 partes, sem repetir), e cada sabor tira do estoque só a sua fração da receita. Hoje o bar não consegue vender meio a meio sem errar o estoque ou o preço.

**Fora desta etapa:**
- o combo de Promoções continua como está, com produtos fixos e baixa inteira;
- "Sem X" dentro da combinação;
- foto, que fica em construção;
- loja online, que fica em construção;
- vender o sabor inteiro, que continua sendo vender o produto dele.

## Modelo (sem migração: tudo é JSON da ficha e dos eventos)
- **`FichaTecnica.combinacao?: { categorias: string[]; partes: 2 | 3 | 4; preco: 'mais_cara' | 'media'; utensilios: string[] }`**
  - Ausente nas fichas comuns.
  - `utensilios` lista os insumoIds dos `fixos` que são utensílios, só para a tela separar "Embalagem" de "Utensílios". Os dois saem do estoque igual: 1 por unidade.
- **Na ficha da combinação:**
  - `fixos`: a embalagem e os utensílios;
  - `grupos`: os opcionais, um grupo por categoria, cobrados por fora;
  - `Produto.precoCentavos` = 0, porque não é usado;
  - `faixasPreco` = [], porque a combinação não tem atacado.
- **`ItemLancado.sabores?: string[]`**
  - Uma lista de produtoIds de `partes × quantidade`, na ordem unidade a unidade.
  - Ausente nos itens comuns e nos eventos antigos.
- **Regras que o servidor confere no `decidir`:**
  - o tamanho da lista;
  - cada sabor está ativo e é de uma categoria marcada;
  - nenhum sabor é combo nem combinação;
  - nenhum sabor se repete dentro da mesma unidade.
  - Mensagem de erro: `Escolha um sabor diferente para cada parte`.
- **Receita do sabor:** são os `fixos` da ficha do sabor.
  - Se o sabor veio do assistente Fabrico na hora e o primeiro tamanho tem embalagem, ela sai da receita: é o último fixo.
  - Os grupos do sabor (tamanhos, adicionais e escolhas) ficam de fora. O sabor entra no tamanho base, como diz o print: "vem só ela".
- **Baixa por unidade:**
  - os fixos da combinação (embalagem e utensílios);
  - os opcionais escolhidos;
  - a receita de cada sabor × 1/partes.
  - Cancelar usa os movimentos gravados, como hoje.
- **Preço por unidade:**
  - "A parte mais cara" é o maior `precoCentavos` (balcão) entre os sabores da unidade;
  - "A média das partes" é a média arredondada ao centavo (meio centavo arredonda para cima);
  - a isso se somam os acréscimos dos opcionais.
  - **Minha decisão:**
    - a promoção e o atacado dos sabores não entram;
    - a promoção da própria combinação também não entra nesta etapa;
    - o preço vai no `retrato`, então editar um sabor depois não muda um item já lançado.
- **Leve N:** a combinação conta pelo próprio produto e pela categoria dela, como qualquer produto.
- **Dividir e transferir** parte de um item: `sabores` é fatiado por unidade, como já se faz com `escolhasCombo`.
- **Texto da linha** (comanda, carrinho, cozinha, conferência e fechamento): `½ Batata + ½ Calabresa`. Com 3 partes vira `⅓`, com 4 vira `¼`.

## Telas
1. **Aba Fabricação própria:** o botão `Combinar`, que hoje está em construção, abre a vista Combinar. O topo troca para `Voltar para fabricados` e `Fabricar produto`. A vista tem:
   - o banner **O que é Combinar**, com o texto da §6 e o botão `+ Nova combinação`;
   - a lista das combinações, com o nome, as partes, as categorias e `Editar`;
   - quando não há nenhuma, o estado vazio `Nenhuma combinação ainda` / `Criar a primeira combinação`.
2. **Nova combinação** (subpágina; o "‹" do topo volta) é uma página única com 6 seções numeradas, nos textos literais da §5:
   - o banner `Cadastre como um produto novo`.
   1. **Informações:**
      - `Nome` (placeholder `Dois sabores`);
      - `Uma linha de explicação` (`Metade de um, metade de outro`), que vira a observação do card;
      - a categoria do produto, uma linha a mais que é **minha decisão**, porque o Origem precisa dela no catálogo;
      - a imagem, em construção.
   2. **As partes:**
      - as chips das **categorias do Origem** (as do catálogo), com mais de uma escolha;
      - `2 partes | 3 partes | 4 partes`;
      - o texto dinâmico de cada número de partes (Duas metades / Três terços / Quatro quartos).
   3. **O preço:** os cartões `A parte mais cara` / `A média das partes` e o texto de ajuda.
   4. **Embalagem:**
      - já vem preenchida com as embalagens de Fabrico na hora dos sabores das categorias marcadas, sem repetir;
      - `+ Adicionar embalagem` (insumo × quantidade); dá para tirar.
   5. **Opcionais:**
      - já vêm preenchidos com os adicionais dos sabores marcados, juntados por nome;
      - `+ Adicionar opcional` (nome, insumo × quantidade, preço).
   6. **Utensílios:** `+ Adicionar utensílio` (insumo × quantidade, sem preço).
   - **Rodapé:** `Cancelar` e `Criar combinação`. Salvar pede o PIN do gerente, como na Etapa 1, e fica bloqueado enquanto `restaurando`.
   - **Validação:** o nome e ao menos uma categoria com 2 ou mais produtos ativos.
3. **Lançar** (celular do garçom, Catálogo do PDV e Mesas):
   - a combinação abre a escolha `Parte 1`, `Parte 2`…, cada uma com os produtos ativos das categorias marcadas;
   - o sabor escolhido numa parte sai da lista das seguintes;
   - depois vêm os opcionais;
   - o preço é mostrado já calculado;
   - no PDV, o bipe ou o clique sempre abrem a escolha.

## Riscos conhecidos
- Um sabor desativado depois de lançado continua no item, porque o retrato e os sabores ficam gravados.
- Um sabor sem ficha tira só a embalagem e os opcionais da combinação.
- Celular antigo não sabe lançar combinação. O servidor responde com o erro do tamanho dos sabores e o item não entra.
