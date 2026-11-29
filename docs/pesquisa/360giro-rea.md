# 360giro estudado com o REA — regras das ferramentas (29/11/2026)

Fonte: código público do site (`loja.360giro.com.br/assets/*.js`, Vite + React + Supabase), carregado na conta de
teste do dono e lido sem executar. Só leitura: nenhuma tela do 360giro foi salva ou alterada (só navegação).
Mapa de rotas: `docs/pesquisa/360giro-rotas.md`. Prints: `Desktop/programa origem cardapio/`.

Evidências REA: rotas `ev_291214195ddbada49b8d9939fe029d405232af362a35125f18f1780573e29676`; navegação
`capture_browser_scenario` (21 telas, eventos de rede parciais depois do Estoque); 568 arquivos analisados
`ev_de6808a79633525b4478c73927a61bbb9a8460aded2a5aa47449d6b97e043959` (grafo parcial: grande demais para o
orçamento; os fatos abaixo vêm da leitura direta dos módulos citados).

**Observado** = está no código. **Inferido** = conclusão minha. **Desconhecido** = regra fica no servidor (funções
`rpc` do Supabase), que não é público.

## Promoções

### Leve N por X (`leveNPorX-*.js`) — observado
- Regra vale se `ativo`, `fechaACada ≥ 2` e a data de hoje está dentro de `vigenciaInicio..vigenciaFim` (sem hora).
- Alvo: **produtos escolhidos e/ou categorias** (`produtoIds`, `categoriaIds`). *O nosso só tem categorias.*
- Regras com o **mesmo conjunto de itens elegíveis** formam uma família e são resolvidas juntas por
  **programação dinâmica**: escolhe a combinação de grupos (ex.: "3 por 25" e "6 por 45" ao mesmo tempo) que dá
  o **maior desconto**; empate → menos grupos, depois grupo maior. *O nosso escolhe uma regra por vez.*
- Unidades entram no grupo das **mais caras para as mais baratas** (igual ao nosso).
- Entre famílias diferentes: resolve primeiro a que dá mais desconto e tira essas unidades das próximas.
- Desconto do grupo é **dividido entre as linhas na proporção do valor**, centavos que sobram vão um a um.
- **Acompanhamentos**: cada grupo fechado pode dar produtos junto (ex.: gelo), multiplicados pelo nº de grupos.
- Tabela de preço para mostrar na vitrine: para 1..k unidades, `min(k × preço, grupos × preçoGrupo + resto × preço)`.
- Rótulo: "Leve 3 por R$ 25" (sem centavos quando redondo).

### Preço promocional (`ofertaAtiva-*.js`) — observado
- Vale se `em_promocao`, `preco_promocional > 0` **e menor** que o preço normal, e hoje dentro de início/fim.
- Estado "agendada": marcada, preço válido, mas o início ainda não chegou.

### Atacado no horário (`atacadoNoHorario-*.js`) — observado
- Preço de atacado pode valer **sempre** ou **só num horário** (padrão 08:00–17:00), separado para **balcão** e
  **loja online**, com fuso pela UF (AC, AM, RO, RR, MT, MS têm fuso próprio). Horário que vira a noite funciona.
- É o selo do print do caixa: "Varejo · atacado volta às 8h". *O nosso atacado por faixa não tem horário.*

### Combos e kits (`combosDaLoja-*.js`, `nomeDoCombo-*.js`) — observado
- Combo = produto da categoria "Combos e kits" (ou SKU começando com COMBO) com ficha de itens.
- Mostra: itens ("Cerveja ×2 · Gelo"), **preço avulso** (soma dos itens), **economia** (avulso − preço do combo),
  **quantos dá para montar** = menor `saldo ÷ quantidade` entre os itens, e qual item está faltando.
- Avisa **combos duplicados** (mesmo nome e preço).
- **Nome automático**: "Combo Heineken + 2x Gelo", tirando números/medidas e palavras como "de/com"; se o nome
  já existe, acrescenta a 2ª palavra ou o volume ("600ml", "1L") até ficar único.

## Estoque

### Contagem (`contagem-*.js`) — observado
- Tipos: produtos, insumos, fabricação própria, balança. Nome padrão "Contagem de novembro".
- Escopo: tudo, por categoria, por fornecedor ou por marca.
- Digitação aceita **caixas**: "4 cx 6" = 4 × (unidades da caixa) + 6; também "fd", "pct". Sem caixa cadastrada,
  avisa. Garrafa só inteira. Por peso aceita vírgula (kg com 3 casas).
- **Diferença grande** (para revisar): ≥ R$ 50 de custo, ou ≥ 3 un (0,5 kg por peso) e mais de 20% do sistema.
- Resumo: produtos contados, quantos bateram, falta e sobra em unidades e em R$ (pelo custo).

### Fabricação própria / produto montado (`produtoFabricado-*.js`) — observado
- Custo = Σ quantidade × custo unitário dos itens; **quantos dá para fazer** = menor `saldo ÷ quantidade`.
- Margem = (preço − custo) ÷ preço.
- Bloqueia: receita dentro de receita, venda por ml fora do regime de dose, versão de outro produto.

### Garrafa (`fracaoDaGarrafa-*.js`) — observado
- Quantidade fracionada de produto com volume vira ml legível ("0,25" de 1 L → "250 ml").

### Outras telas vistas (campos; regras no servidor = desconhecido)
- Notas de entrada, compras sem nota, etiquetas de preço e balança, catálogo-360 (código de barras), trocas e
  devoluções ao fornecedor (`devolucoes_fornecedor`), lotes e validade (`produto_lotes`), garrafas abertas.

## Financeiro, Clientes, Equipe, Entregas — o que dá para ver

Tabelas usadas pelo site (observado, nomes do banco deles): `fin_lancamentos`, `fin_categorias`,
`fin_recorrencias`, `fin_recebimentos`; `clientes`, `clientes_enderecos`; `funcionarios`, `cargos`,
`cargo_modulos`, `user_cargos`, `funcionario_descontos`, `funcionario_fechamentos`; `fornecedores`;
`pedidos`, `tenant_delivery_config`; `caixas`, `caixa_movimentacoes`, `comandas`, `comanda_parciais`, `mesas`;
`vendas`, `vendas_itens`, `vendas_pagamentos`, `vendas_promocoes`; `promocoes_leve_n`, `produto_precos_faixa`.

Funções de servidor com nome que diz o que fazem (regra **desconhecida**): `receber_fiado`, `recebiveis_do_cliente`,
`resumo_do_caixa`, `turno_do_caixa`, `retomar_caixa`, `saidas_em_dinheiro_dos_caixas`, `tirar_couvert`,
`tirar_taxa_de_servico`, `receber_conta_dividida`, `receber_parte_da_mesa`, `receber_do_garcom`, `trocar_item_da_mesa`,
`registrar_troca`, `troca_da_venda`, `vales_de_troco_em_aberto`, `relatorio_vendas_resumo`,
`relatorio_vendas_por_produto`, `relatorio_de_entregas`, `registrar_cobranca_na_entrega`, `receber_repasse_do_entregador`,
`registrar_vale_do_entregador`, `acertar_estoque_do_produto`, `destino_do_estoque_no_cancelamento`, `registrar_producao`.

Fiado (`FiadoClienteModal`, observado nos textos): venda a prazo pede "Para quem fica a conta?" — cliente
cadastrado (busca por nome, telefone, CPF/CNPJ ou e-mail) ou cadastro novo; opção **"Consumo da loja"** (não é de
ninguém, pede senha do administrador) e consumo de **funcionário** (busca na equipe).

## O que muda no nosso plano (inferido)

1. **Promoções (próxima parte)** — adotar: Leve N por **produto e/ou categoria**; **várias regras na mesma família
   resolvidas juntas** pelo maior desconto; acompanhamento como **produto** (não só insumo); desconto rateado
   proporcional; tabela "1, 2, 3… unidades" na vitrine; combo com **avulso, economia, quantos dá para montar e nome
   automático**; aviso de combo duplicado.
2. **Atacado no horário** por canal (balcão/online), com o selo no caixa.
3. **Contagem**: digitar em caixas ("4 cx 6"), escopo por categoria/fornecedor/marca, marcar diferença grande.
4. **Fiado com "consumo da loja" e consumo de funcionário** entra na parte de Clientes/Fiado.
5. O que o 360giro faz no servidor (fiado, couvert, taxa de serviço, troca, entregador) vamos desenhar nós, usando
   os nomes acima e os prints como guia.
