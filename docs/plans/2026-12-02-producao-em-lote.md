# Produção em lote — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Fabricar insumo, Produto pronto e Produzir de novo, com baixa dos ingredientes e entrada do que foi feito com custo, como nos prints do 360giro.

**Architecture:**
- **core:** `receita`/`tarjas` no `Insumo`, as funções `custoDaReceita`, `daParaProduzir` e `movimentosDaProducao`, e o `TipoMovimento` `producao`.
- **db:** v7 e `produzir()` transacional e idempotente.
- **sync:** colunas novas, mais a migração Supabase 0006.
- **caixa:** IPC `produzir`; telas em `telas/estoque/fabricacao/`.

**Tech Stack:** TypeScript strict, Vitest, node:sqlite, React.

**Spec:** `docs/specs/2026-12-02-producao-em-lote-design.md`. A fonte dos textos é `docs/pesquisa/360giro-fabricacao.md`.

## Global Constraints
- Branch `feat/painel-dono`. Centavos inteiros. Movimentos nunca editados. Migração só no fim: SQLite **v7** e Supabase **0006**, aditivas. LF.
- Nunca bloquear por estoque: ingrediente negativo gera aviso.
- Textos literais da transcrição. Cores só pelas variáveis do tema.
- Produzir exige operador; criar ou editar o cadastro exige gerente, como os outros cadastros.

## Review Focus
1. **Custo exato:** produzir 2 lotes de um molho (receita: 1 kg de tomate a R$ 5/kg e 0,2 kg de cebola a R$ 4/kg, rende 1,5 kg) dá entrada de 3 kg com custo total R$ 11,60, e o custo médio do molho fica R$ 3,8667/kg, sem arredondar. Teste na Task 1.
2. **`Já tinha pronto`** não baixa nada, mas a entrada leva o custo da receita. Teste na Task 1.
3. **Idempotência:** repetir o mesmo `producaoId` não duplica. Teste na Task 1.
4. **Produto pronto:** vender 1 tira 1 do insumo pronto, e não os ingredientes. Teste na Task 3.
5. **Restaurando da nuvem** bloqueia Produzir e Fabricar. Teste nas Tasks 2 e 3.

---

### Task 1: core + db + sync (receita, produção, v7, 0006)
**Files:**
- Modify:
  - core `tipos.ts` (Insumo.receita/tarjas, TipoMovimento `producao`), `custo.ts` ou `producao.ts` novo, `index.ts`;
  - db `schema.ts` (v7), `repo.ts` (gravar/ler os campos), `servicos.ts` ou `producao.ts` novo;
  - sync `supabase.ts` (mapear as colunas).
- Create: `supabase/migrations/0006_fabricacao.sql`.

**Interfaces:**
```ts
type Tarja = 'zero_acucar' | 'zero_gluten' | 'zero_lactose';
interface ReceitaInsumo { componentes: ComponenteFicha[]; rendimento: number }
// Insumo += { receita?: ReceitaInsumo | null; tarjas?: Tarja[] }
function custoDaReceita(receita: ReceitaInsumo, custoBase: Map<string, number>, insumos: Map<string, Insumo>): { totalCentavos: number; porUnidadeCentavos: number; semCusto: string[] }
function daParaProduzir(receita: ReceitaInsumo, saldos: Map<string, Saldo>, insumos: Map<string, Insumo>): number // lotes inteiros
// db
function produzir(db, p: { producaoId: string; insumoId: string; quantidade: number; modo: 'agora' | 'ja_tinha'; fabricadoEm: string }, ctx): { movimentos: Movimento[]; avisos: Aviso[]; jaExecutado: boolean }
```
- Ingrediente garrafa: a quantidade é em ml, baixa da parte aberta, como na baixa de venda. Use a lógica de baixa que já existe.
- `fabricadoEm` vai na `referencia` ou num campo de texto. Escolha o que não exige outra coluna e documente.

- [ ] **Step 1:** Escrever os testes: Review Focus 1–3; garrafa como ingrediente; ingrediente sem custo aparece em `semCusto`; migração v6→v7 mantém os dados; o sync leva e traz `receita`/`tarjas`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `pnpm vitest run packages` e `pnpm -r typecheck` → PASS.
- [ ] **Step 5:** Commit `feat: produção em lote no núcleo e no banco (v7, 0006)`.

### Task 2: Fabricar insumo + Produzir (telas) + IPC
**Files:**
- Modify: `shared/api.ts`, `main/api.ts` (IPC `produzir`, que exige operador; `salvarInsumo` já existe).
- Create: `telas/estoque/fabricacao/FabricarInsumo.tsx` (2 passos), `Produzir.tsx` (o passo Produção sozinho).
- Modify: `AbaInsumos.tsx` (o botão `Fabricar insumo` sai de em construção) e o cartão do insumo com receita (botão `Produzir`).
- Test: `apps/caixa/test/fabricar-insumo.test.tsx`.

- [ ] **Step 1:** Escrever os testes: textos literais dos 2 passos; payload exato do `salvarInsumo` (receita/tarjas/estoqueMinimo); `produzir` com modo e quantidade; custo por unidade mostrado; ingrediente sem custo avisado; `restaurando` bloqueia; o "‹" do topo volta passo a passo.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar, olhando os prints `fabricacao_novo-insumo*.png`.
- [ ] **Step 4:** `pnpm vitest run apps/caixa` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): fabricar insumo e produzir`.

### Task 3: Fabricar produto (escolha + Produto pronto em 4 passos) + aba Fabricação própria
**Files:**
- Create: `telas/estoque/fabricacao/FabricarProduto.tsx` (escolha + 4 passos).
- Modify: `telas/estoque/AbaProdutos.tsx` ou `Estoque.tsx` (aba Fabricação própria: fabricados + "Montados na hora", botões `Fabricar produto` e `Combinar` em construção).
- Test: `apps/caixa/test/fabricar-produto.test.tsx`.

**Detalhes:**
- Salvar cria o insumo pronto e o produto. Use `salvarInsumo` e depois `salvarProduto`, com ids novos e `ficha.fixos = [{insumoId: pronto, quantidade: 1}]`. Se o segundo falhar, mostre o erro e deixe o insumo; tentar de novo reaproveita o mesmo id.
- Depois produza, com o modo escolhido.

- [ ] **Step 1:** Escrever os testes: textos literais da escolha e dos 4 passos; payloads exatos; `Informe o preço de balcão` bloqueia; a lista mostra o saldo, o custo e "dá para fazer"; `Produzir` no cartão; Review Focus 4 (vender 1 tira 1 do pronto — teste no db); `restaurando` bloqueia.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar, olhando os prints `fabricacao_novo-produto*.png` e `inventory_aba=fabricacao*.png`.
- [ ] **Step 4:** `pnpm vitest run` e `pnpm -r typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(caixa): produto pronto e aba fabricação própria`.

### Task 4: Prévia, prints e decisões
- [ ] Prévia (git-ignorada) com um molho fabricado e uma porção pronta.
- [ ] Seção "Produção em lote" em `docs/DECISOES.md`.
- [ ] Rodar `pnpm vitest run` e `pnpm -r typecheck`.
- [ ] Commit.
- [ ] O controller tira os prints.
