# Fabricação própria — Etapa 2: fabrico na hora (design, 02/12/2026)

Aprovado pelo dono em 02/12. Os textos vêm de `docs/pesquisa/360giro-fabricacao.md` §1 e §3, e as telas dos prints `novas funcoes 1.12.26/loja.360giro.com.br_fabricacao_novo-produto (5)…(8).png`. A paleta é a do Origem.

## O que é
Um produto montado quando o cliente pede: nada sai do estoque na hora de cadastrar, e cada venda tira a receita do tamanho escolhido, mais os adicionais, menos o que o cliente tirou. O Origem já tem a base disso: a **ficha técnica** (`fixos` + `grupos` de escolha com `acrescimoCentavos`). Esta etapa traz três coisas:
1. o assistente de 4 passos;
2. os tamanhos, com a receita proporcional;
3. o "o que tira".

## Modelo
- **`GrupoEscolha.papel?: 'tamanho' | 'adicionais'`**: é opcional, e os grupos antigos não têm.
- **`FichaTecnica.removiveis?: string[]`**: os insumoIds da receita que o cliente pode pedir "sem".
- **`ItemLancado.removidos?: string[]`**: é opcional; os eventos antigos não têm. O servidor confere que cada id está em `removiveis`, senão responde `Não dá para tirar esse ingrediente`.
- **Tamanhos:**
  - os `fixos` guardam a receita do **primeiro tamanho** (a unidade);
  - o grupo `papel: 'tamanho'` (min 1, max 1) tem uma opção por tamanho;
  - a opção do primeiro tamanho tem `componentes` = só a embalagem dele, e acréscimo 0;
  - as outras têm `componentes` = o que falta além do primeiro (a receita × (tamanho/unidade − 1)) mais a embalagem delas, com `acrescimoCentavos` = preço do tamanho − preço do primeiro;
  - `Produto.precoCentavos` = preço do primeiro tamanho;
  - um produto sem tamanhos extras não tem esse grupo.
- **Baixa:** um insumo que está em `removidos` não sai **nem dos fixos nem das opções do grupo `tamanho`**. Os adicionais continuam saindo normalmente. Os removidos não mudam o preço.
- **Impressão da cozinha e conferência:** cada removido vira uma linha `- sem <nome do insumo>` depois das escolhas.
- **Adicionais:** são um grupo `papel: 'adicionais'` (min 0, max = número de opções). Cada opção tem nome, componentes (insumo × quantidade) e preço (acréscimo).

## Telas
1. **Fabricar produto › Fabrico na hora** abre o assistente, que hoje está em construção. Os 4 passos são:
   1. **O produto:** nome, categoria e o fabricante "Origem", só leitura.
   2. **Tamanho e embalagem:**
      - unidade (`ml`, `g`, `un`) e `Quanto tem uma unidade`;
      - **`+ Tamanho`**, com nome opcional (padrão "500 ml") e quantidade;
      - a embalagem por tamanho (um insumo × quantidade, que vai para o componente do tamanho);
      - os textos de ajuda do print.
   3. **A receita:**
      - o card `O que sai do estoque a cada venda`, com ingredientes por unidade e a mesma escolha de insumo da Etapa 1;
      - a marca **`dá para tirar`** em cada ingrediente;
      - **Adicionais**: `+ Adicional`, com nome, insumo × quantidade e preço;
      - as tarjas.
      - O passo fica travado até informar a unidade, com a pílula do print.
   4. **Preço de venda:**
      - uma tabela `TAMANHO | CUSTO | BALCÃO | LOJA ONLINE | ATACADO`. O custo é calculado. O balcão é obrigatório (`Informe o preço de balcão`). A loja online fica desligada, em construção. O atacado é opcional e liga uma faixa no produto, só para o primeiro tamanho; essa é **minha decisão**;
      - a prévia `Assim o seu cliente vê`;
      - o card `Antes de publicar`, uma lista do que falta;
      - o botão `Publicar na vitrine`, que salva o produto e pede o PIN do gerente se precisar, como na Etapa 1.
2. **Editar:** na aba Fabricação própria, os itens **Montados na hora** abrem esse assistente. Uma ficha antiga sem `papel` é tratada como receita sem tamanhos; os grupos que ela já tem ficam como estão e aparecem como "outras escolhas", somente leitura nesta etapa.
3. **Lançar** (celular do garçom, Catálogo do PDV e Mesas):
   - quando o produto tem `removiveis`, a tela de escolha mostra os botões **`Sem <ingrediente>`**, que ligam e desligam;
   - o item lançado leva `removidos`;
   - o carrinho e a comanda mostram "sem cebola" na linha;
   - no PDV, um produto com tamanhos abre a escolha, porque o tamanho é obrigatório.

## Fora
Foto (IA ou busca) e loja online ficam em construção. Combinar fica para a Etapa 3. Editar ou recriar os grupos antigos de fichas que não vieram do assistente também fica fora.
