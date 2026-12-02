# Fabricação própria — Etapa 1: produção em lote (design, 02/12/2026)

Aprovado pelo dono em 02/12. Fonte das telas: `docs/pesquisa/360giro-fabricacao.md`, que é a transcrição dos prints `Desktop/programa origem cardapio/novas funcoes 1.12.26/loja.360giro.com.br_fabricacao_*.png`. Copie os textos literalmente dessa transcrição. A paleta é a do Origem.

## Por quê
O bar faz coisas antes de vender (molho da casa, porção pré-preparada, caldo) e quer que o estoque e o custo reflitam isso:
- a fabricação tira os ingredientes;
- o que foi feito entra no estoque com o custo certo;
- cada venda tira 1 do que foi feito.

## Modelo (o estoque do Origem continua nos insumos)
- **Insumo fabricado**: `Insumo` ganha os campos opcionais abaixo; nenhum dos dois muda o que existe hoje:
  - `receita: { componentes: ComponenteFicha[]; rendimento: number } | null`, em que o rendimento está na unidade do insumo;
  - `tarjas: ('zero_acucar' | 'zero_gluten' | 'zero_lactose')[]`.
- **Produzir** (comando novo no db):
  - **`Produzi agora`** grava, numa transação:
    - um movimento `producao` **negativo** para cada ingrediente (quantidade × lotes/rendimento);
    - um movimento `entrada` positivo do insumo fabricado, com `custoTotalCentavos` = soma do custo base de cada ingrediente × quantidade usada. Assim o custo médio funciona como numa compra.
    - Os dois movimentos levam `referencia = producao:<id>`.
  - **`Já tinha pronto`** grava só a `entrada`, com o custo calculado pela receita, e não baixa nada.
  - Estoque de ingrediente que fica negativo gera aviso, não erro. A regra do Origem é nunca bloquear.
  - O comando tem chave de idempotência.
- **Produto pronto**: o assistente cria duas coisas e as liga:
  - o insumo fabricado (unidade `un`, o "pronto");
  - um `Produto` cuja ficha fixa é `[{ insumoId: pronto, quantidade: 1 }]`.
  - Na lista aparece como um item só. `Produzir` aponta para o insumo pronto.
- **Tipo de movimento novo `producao`**: aparece no Histórico (filtro Tipo `Produção`). Na nuvem, `movimentos.tipo` é texto livre, então não precisa mudar nada lá.
- **Migração SQLite v7** (aditiva: colunas `receita` e `tarjas` em `insumos`) e **Supabase `0006_fabricacao.sql`** (as mesmas colunas). A sincronização dos insumos leva os campos novos, e a 0006 tem que ser aplicada antes de sincronizar.

## Telas
1. **Fabricar insumo** (botão já existente na aba Insumos), subpágina com 2 passos:
   - **Passo 1 — O insumo e a receita:** nome, categoria, `Quanto esta produção rende` com unidade, ingredientes (seletor de insumos com quantidade), tarjas.
   - **Passo 2 — Produção:** `Esta quantidade` (`Produzi agora` / `Já tinha pronto`), a quantidade produzida (padrão = rendimento), `Data de fabricação`, a imagem em construção e `Me avise quando restarem` (= `estoqueMinimo`).
   - Mostra o custo por unidade calculado e o aviso quando algum ingrediente não tem custo.
2. **Fabricar produto** (botão em Fabricação própria):
   - **Primeira tela:** a escolha entre `Produto pronto` e `Fabrico na hora`. O segundo fica em construção até a Etapa 2.
   - **Produto pronto, 4 passos:**
     1. O produto: nome, categoria. O fabricante aparece como o nome da loja, só para leitura.
     2. Tamanho e embalagem: `Quanto tem uma unidade`, quantidade e unidade, apenas descritivo.
     3. A receita: ingredientes por unidade e tarjas.
     4. Produção: `Produzi agora` / `Já tinha pronto`, a quantidade, a data e os preços.
   - **Preços:** só a linha `Balcão`, que é obrigatória (`Informe o preço de balcão`). O atacado liga para entrar com uma faixa. A loja online aparece desligada, em construção.
   - **Também no passo 4:** a prévia `Assim o seu cliente vê` (foto em construção) e o aviso de reposição.
   - O botão final é `Fabricar`.
3. **Produzir de novo:** cada item fabricado tem `Produzir` no cartão, que abre só o passo Produção para o próximo lote.
4. **Aba Fabricação própria:**
   - lista os insumos com receita e os produtos prontos: nome, saldo do pronto, custo por unidade, "dá para fazer N" (pelos ingredientes) e `Produzir`;
   - o botão `Fabricar produto` fica no topo;
   - o `Combinar` aparece em construção até a Etapa 3;
   - os produtos com ficha de 2 ou mais componentes, que a aba mostra hoje, continuam listados abaixo como "Montados na hora".

## Fora da Etapa 1
Validade e lotes, foto (IA ou busca), loja online, Fabrico na hora (Etapa 2), Combinar (Etapa 3).
