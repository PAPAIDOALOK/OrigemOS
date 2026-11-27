# Design: Estoque + Ficha Técnica (sistema Origem, parte 1)

Data: 27/11/2026. Contexto completo em [busca/PROJETO.md](../../busca/PROJETO.md).

## Por que

A Origem Porções (bar, porções e delivery em São Vicente) quer trocar a Saipos por um sistema próprio
e saber o **ganho real**. Sem estoque confiável, não há como calcular CMV nem ganho real.
O estoque também é onde ficam duas novidades que nenhum concorrente tem:

- **copão com baixa automática** do que o cliente escolheu;
- **dose com garrafa aberta**.

Esta é a primeira parte de um sistema maior. As próximas são caixa/PDV com comandas e preço de atacado,
clientes e fiado, financeiro com taxas de maquininha, e relatórios e dashboards.

## Decisões do dono (27/11/2026)

- **Uso**: feito para a Origem, mas preparado para várias lojas, para poder ser vendido depois.
- **Onde roda**: programa instalado no PC do caixa, com banco próprio no PC, que funciona **sem internet**
  e sincroniza com a nuvem. Garçom e dono usam uma versão web à parte.
- **Começo**: estoque + ficha técnica.
- **Locais**: um estoque só para a loja inteira. Separar depósito e bar fica para depois, se precisar.
- **Cadastro inicial**: importar a planilha exportada do cardápio da Saipos (nome, categoria, preço).
  As fichas técnicas são montadas depois, no sistema.
- **Design aprovado pelo dono em 27/11/2026.**
- **Dose**: desconta ml da garrafa aberta. Sem garrafa aberta, abre uma fechada. Quando acaba, a vazia sai do estoque,
  e na contagem o sistema mostra quanto sobrou ou faltou.

## Objetivos

1. Cadastro de **insumos** com unidade de controle (un, ml, g) e de compra (garrafa de 965 ml, fardo de 12 latas, pacote de 5 kg).
2. **Ficha técnica** de cada produto vendável:
   - componentes fixos;
   - **grupos de escolha** (escolha 1 entre…);
   - componentes alternativos (dose de energético **ou** lata).
3. **Baixa automática**: cada venda gera as saídas de estoque exatas do que foi escolhido.
4. **Garrafas abertas**: insumos do tipo garrafa têm estoque de fechadas (un) e da aberta (ml).
5. **Entradas** (compra/nota), **perdas**, **contagem** com divergência, **posição** e **histórico** de estoque.
6. **Custo**: custo médio de cada insumo e custo teórico de cada produto pela ficha.
7. Funciona sem internet no caixa e sincroniza sem perder nem duplicar movimentos.

## Fora desta parte (vem depois)

Não fazem parte desta entrega, mas o modelo de dados já tem lugar para eles:
- Tela de venda/PDV, comandas e preço de atacado. Aqui existe só a função de venda e uma tela de "simular venda".
- Fiado, financeiro, taxas de maquininha e DRE.
- Ordem de compra, lista de compras e CMV real por período.
- Nota fiscal, iFood e importação automática (por API) da Saipos. A importação da planilha do cardápio **entra** nesta parte.

## O que seria um fracasso

- **Uma venda travar porque o estoque está zerado ou errado.** Nunca bloquear venda: o estoque pode ficar negativo e o sistema avisa.
- **Perder movimentos quando a internet volta**, ou contar a mesma venda duas vezes.
- **Cadastrar o copão dar mais trabalho que a Saipos.** A ficha técnica precisa ser montada em poucos cliques.

## Abordagens consideradas

| | Como | Trade-off | Escolha |
|---|---|---|---|
| A | App web instalável + Supabase, com banco local no navegador | Um só código; sem internet exige mais cuidado | não escolhida |
| **B** | **Programa no PC do caixa (banco local) + nuvem; web para garçom e dono** | O caixa nunca para e acessa impressora e gaveta; são dois apps para manter | **escolhida pelo dono** |
| C | App web + Firebase | Sem internet pronto de fábrica, mas relatórios difíceis e custo por uso | não escolhida |

## Arquitetura (chamada minha, a confirmar na aprovação)

- **Linguagem**: TypeScript em tudo, com o código de regras compartilhado (`core`) entre o caixa, a web e o servidor.
  A busca (`busca.js`) entra no `core`.
- **Caixa**: Electron + SQLite local (`better-sqlite3`). A interface é React, a mesma da web.
- **Nuvem**: Supabase (Postgres + login). Cada tabela tem `loja_id`, para servir várias lojas no futuro.
- **Web (garçom/dono)**: o mesmo React, falando direto com o Supabase.
- **Sincronização**: o estoque é um **livro de movimentos** que só cresce. Cada movimento tem um id gerado no aparelho (UUID),
  e o saldo é a soma dos movimentos.
  - O caixa grava localmente e envia os pendentes quando há internet. Reenviar não duplica, porque o id é o mesmo.
  - Cadastros (insumos, produtos, fichas) usam "última edição vence", por registro.
- **Monorepo**: `apps/caixa`, `apps/web`, `packages/core` e `supabase/` (migrações). Testes com `vitest`.

## Modelo de dados (resumo)

- **Insumo**: nome, unidade de controle (`un` | `ml` | `g`), tipo (`simples` | `garrafa`), volume da garrafa em ml (se garrafa),
  embalagens de compra (nome e fator, ex.: "fardo" = 12 un), estoque mínimo, custo médio.
- **Produto**: nome, categoria, preço, código PDV e ficha técnica. Já tem campo para faixas de preço por quantidade (atacado).
- **Ficha técnica**:
  - **componentes fixos**: insumo e quantidade (ex.: copo 1 un, gelo comum 200 g);
  - **grupos de escolha**: nome, mínimo/máximo e opções. Cada opção tem um ou mais insumos com quantidade
    e um acréscimo de preço opcional.
    Ex.: grupo "Energético", escolha 1 entre "Dose de energético (Red Bull 2 L, 200 ml)" e "Lata (Red Bull lata, 1 un)".
- **Movimento de estoque**: id (UUID), insumo, quantidade (+/−), tipo (`entrada` | `venda` | `perda` | `ajuste_contagem` | `abertura_garrafa`),
  custo unitário (nas entradas), referência (venda, nota ou contagem), aparelho, data e hora.
- **Garrafa**: o saldo de um insumo garrafa tem duas partes. `fechadas` (un) é a soma dos movimentos em un.
  `aberta_ml` é a soma dos movimentos em ml da garrafa aberta.

### Regra da dose (garrafa aberta)

Venda de N ml de um insumo garrafa:
1. Baixa da aberta o que ela tiver, até N.
2. Se faltar, gera `abertura_garrafa`: −1 fechada e +volume ml na aberta. Repete até cobrir N.
3. Se não houver garrafa fechada, a aberta fica negativa e o sistema avisa. A venda nunca é bloqueada.
4. Quando a aberta chega a 0 ml, a garrafa conta como vazia e consumida (sem movimento extra).

Na **contagem**, a pessoa informa as fechadas e estima a aberta (cheia, 3/4, 1/2, 1/4 ou em ml).
O sistema gera `ajuste_contagem` e mostra a sobra ou falta em ml e em R$.

### Regra do copão

A venda traz o produto e as opções escolhidas. A baixa é a soma dos componentes fixos e dos insumos de cada opção escolhida.
Se o grupo for obrigatório e não houver escolha, a venda não fecha: a tela de venda exige a escolha.

## Telas desta parte

1. Insumos: lista com saldo, mínimo e alerta, e cadastro.
2. Produtos e ficha técnica: montar grupos e opções, com custo teórico e margem na hora.
3. Entrada de estoque: manual, por embalagem de compra, com custo.
4. Contagem de estoque, com divergência.
5. Posição e histórico de movimentos, com filtros.
6. Perdas.
7. Importar cardápio: lê a planilha (.xlsx/.csv) exportada da Saipos e cria produtos e categorias, sem duplicar se rodar de novo.
8. Simular venda: escolhe o produto e as opções e mostra a baixa que seria feita. Serve para testar antes de existir o PDV.

## O que fica para o construtor

Layout das telas, nomes internos, bibliotecas de UI, empacotamento do Electron e a estrutura das migrações do Supabase,
desde que sigam as regras acima.

## Chamadas minhas (o dono pode mudar)

- Estoque negativo é permitido e avisa, porque vender nunca pode travar.
- No máximo **uma garrafa aberta por insumo** por vez.
- Custo pelo **custo médio ponderado** das entradas.
- Gelo de sabor e copo são insumos simples em un. O gelo comum é em g.
- O energético de 2 L é tratado como insumo garrafa, igual às bebidas de dose.
- Electron + SQLite no caixa, Supabase na nuvem, TypeScript em tudo.
