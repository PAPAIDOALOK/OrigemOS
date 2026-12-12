# Código repetido no cadastro (design curto, 12/12/2026)

**Pedido:** o dono escolheu em 12/12 ("Cadastro manual sem repetidos"), depois do catálogo. A revisão final do catálogo apontou que o cadastro manual aceita qualquer código. Como o PDV pega o primeiro produto ativo com aquele código, o caixa pode bipar o produto errado.

**Escolha do dono:** "Aprovo, pode fazer". A conferência vai no salvar de todos os cadastros e só roda quando o código muda ou quando o produto volta a ficar ativo.

## O que muda
- **Onde:** no `salvarProduto` do processo principal (`apps/caixa/src/main/api.ts`). É o salvar único que serve o cadastro manual, a edição, o por quilo, a fabricação, a combinação, o atacado e a importação.
- **Quando confere:** só quando o `codigo` mudou em relação ao gravado, ou quando o produto passa de inativo para ativo. Produto novo também conta como mudança. O código vazio ou nulo não é conferido. É o mesmo cuidado que já existe para o código da balança: um repetido que veio da nuvem não pode travar a edição de outro campo.
- **O que conta como repetido:**
  1. Outro produto **ativo**, de id diferente, com código igual. Se os dois códigos são de barras válidos (`eanValido`), vale também o mesmo GTIN (`mesmoGtin`, por exemplo os 12 e os 13 dígitos do Monster).
  2. Código ligado em `codigos_insumo` a um insumo que **não** está na ficha deste produto e está na ficha de outro produto ativo. Vale a mesma regra de igualdade.
- **Mensagem:** `ErroComando('Esse código já é de <nome do outro produto>')`. Nada é gravado.
- **Código interno:** um código curto, como "101", não precisa ser código de barras válido. Ele só é conferido contra repetidos, por igualdade exata.
- **Importação:** cada produto repetido entra na lista de falhas com essa mensagem. O `Importar.tsx` já mostra o motivo.
- **Reuso:** a regra de "mesmo código" é a mesma `mesmoCodigo` do cadastro pelo catálogo (`apps/caixa/src/main/cadastroDoCatalogo.ts`). Ela é extraída para um lugar comum, sem duplicar.

## Abordagens consideradas
1. **Conferir no `salvarProduto` do main (escolhida).** Pega todos os caminhos de uma vez e não depende da tela.
2. **Conferir só na tela do cadastro manual.** É mais simples, mas deixa a edição, a importação e os outros cadastros abertos. Descartada.
3. **Índice único no banco.** Seria a garantia mais forte, mas exige migração, e os dados vindos da nuvem com repetido travariam a sincronização. Descartada.

## Fora
- Conferir o dígito verificador no cadastro manual (o dono não pediu).
- Limpar os repetidos que já existem no banco.
- As telas que criam produto por outros caminhos, como compra e nota, continuam como estão. Elas passam pelo `salvarProduto`, e se passarem, já ficam cobertas.
